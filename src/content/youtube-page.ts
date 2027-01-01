/**
 * Packaged MAIN-world YouTube script. It runs at document_start on YouTube
 * pages, before the page scripts. The content script keeps it informed of the
 * "Block YouTube ad requests" setting through a custom event; the default is on.
 *
 * It has two narrow jobs:
 * - remove ad metadata (adPlacements, playerAds, adSlots, adBreakHeartbeatParams)
 *   from parsed JSON, fetched/XHR InnerTube responses, and ytInitialPlayerResponse,
 * - report real removals so the content script can count them.
 *
 * It does not modify outgoing player request bodies. The old isInlinePlaybackNoAd
 * request flag made YouTube return invalid stream URLs and stall playback, so it
 * was removed in 1.7.0. It never blocks video streams, never touches the video
 * element, and never changes normal player data.
 */
import {
  isYouTubePlayerResponseUrl,
  pruneYouTubeAdFields,
} from '../core/youtube-prune';

const CONFIG_EVENT = 'dinoblock:youtube-config';

let blocking = true;
const patchedXhr = new WeakSet<XMLHttpRequest>();

function notifyBlocked(): void {
  try {
    window.dispatchEvent(new CustomEvent('dinoblock:youtube-blocked'));
  } catch {
    // Ignore pages that reject custom events.
  }
}

function install(): void {
  const nativeParse = JSON.parse;
  const nativeStringify = JSON.stringify;

  window.addEventListener(CONFIG_EVENT, (event) => {
    const detail = (event as CustomEvent<{ enabled?: unknown }>).detail;
    blocking = detail?.enabled !== false;
  });

  // 1. Parsed JSON (inline data, cached responses, response.json() helpers).
  try {
    const patchedParse = function (this: unknown, text: string, reviver?: unknown): unknown {
      const result = Reflect.apply(nativeParse, this, reviver === undefined ? [text] : [text, reviver]);
      if (blocking && result && typeof result === 'object') {
        try {
          if (pruneYouTubeAdFields(result)) notifyBlocked();
        } catch {
          // Never break the caller's parse.
        }
      }
      return result;
    };
    JSON.parse = patchedParse as typeof JSON.parse;
  } catch {
    // Keep the native parser if the page locks JSON first.
  }

  // 2. Inline first-paint player response (cold page loads).
  try {
    let stored: unknown;
    Object.defineProperty(window, 'ytInitialPlayerResponse', {
      configurable: true,
      enumerable: true,
      get() {
        return stored;
      },
      set(value: unknown) {
        try {
          if (blocking && value && typeof value === 'object') {
            if (pruneYouTubeAdFields(value)) notifyBlocked();
          }
        } catch {
          // Never reject the assignment.
        }
        stored = value;
      },
    });
  } catch {
    // The property already exists; JSON.parse and fetch hooks still apply.
  }

  // 3. fetch(): prune InnerTube JSON responses. Request bodies are left unchanged.
  try {
    const nativeFetch = window.fetch;
    if (typeof nativeFetch === 'function') {
      const rewriteResponse = async (response: Response): Promise<Response> => {
        try {
          if (!response || response.type === 'opaque' || response.type === 'error') return response;
          const text = await response.clone().text();
          if (!text) return response;
          const first = text.trimStart().charAt(0);
          if (first !== '{' && first !== '[') return response;
          const data: unknown = nativeParse(text);
          if (!pruneYouTubeAdFields(data)) return response;
          notifyBlocked();
          const headers = new Headers(response.headers);
          headers.delete('content-length');
          headers.delete('content-encoding');
          headers.set('content-type', 'application/json; charset=utf-8');
          const body = nativeStringify(data);
          if (typeof body !== 'string') return response;
          const rewritten = new Response(body, {
            status: response.status,
            statusText: response.statusText,
            headers,
          });
          try {
            Object.defineProperty(rewritten, 'url', { value: response.url });
          } catch {
            // Ignore; url is informational here.
          }
          return rewritten;
        } catch {
          return response;
        }
      };

      const patchedFetch = function (
        this: unknown,
        input: RequestInfo | URL,
        init?: RequestInit,
      ): Promise<Response> {
        const url =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.href
              : typeof (input as Request | undefined)?.url === 'string'
                ? (input as Request).url
                : '';
        const pending = Reflect.apply(nativeFetch, this, [input, init]) as Promise<Response>;
        if (!blocking || !isYouTubePlayerResponseUrl(url)) return pending;
        return pending.then(rewriteResponse, (error: unknown) => Promise.reject(error));
      };
      window.fetch = patchedFetch as typeof window.fetch;
    }
  } catch {
    // Keep the native fetch.
  }

  // 4. XMLHttpRequest: prune InnerTube responses. Request bodies are left unchanged.
  try {
    const proto = XMLHttpRequest.prototype;
    const nativeOpen = proto.open;
    const responseTextGetter = Object.getOwnPropertyDescriptor(proto, 'responseText')?.get;
    const responseGetter = Object.getOwnPropertyDescriptor(proto, 'response')?.get;

    const patchInstance = (xhr: XMLHttpRequest): void => {
      if (!responseTextGetter || !responseGetter) return;
      if (patchedXhr.has(xhr)) return;
      try {
        patchedXhr.add(xhr);
        Object.defineProperty(xhr, 'responseText', {
          configurable: true,
          get(this: XMLHttpRequest) {
            const raw = responseTextGetter.call(this) as string;
            try {
              if (!blocking || this.readyState !== 4 || typeof raw !== 'string' || !raw) return raw;
              const data: unknown = nativeParse(raw);
              if (pruneYouTubeAdFields(data)) {
                notifyBlocked();
                const body = nativeStringify(data);
                if (typeof body === 'string') return body;
              }
            } catch {
              // Fall through to the raw response.
            }
            return raw;
          },
        });
        Object.defineProperty(xhr, 'response', {
          configurable: true,
          get(this: XMLHttpRequest) {
            const raw = responseGetter.call(this);
            try {
              if (blocking && this.readyState === 4 && raw && typeof raw === 'object') {
                if (pruneYouTubeAdFields(raw)) notifyBlocked();
              }
            } catch {
              // Ignore.
            }
            return raw;
          },
        });
      } catch {
        // Ignore instances that cannot be wrapped.
      }
    };

    const patchedOpen = function (
      this: XMLHttpRequest,
      method: string,
      url: string | URL,
      ...rest: unknown[]
    ): void {
      try {
        const href = typeof url === 'string' ? url : url.href;
        if (blocking && isYouTubePlayerResponseUrl(href)) patchInstance(this);
      } catch {
        // Ignore.
      }
      Reflect.apply(nativeOpen, this, [method, url, ...rest]);
    };
    proto.open = patchedOpen as typeof proto.open;
  } catch {
    // Keep the native XMLHttpRequest.
  }
}

try {
  install();
} catch {
  // If the page restricts globals, leave normal playback alone.
}
