/**
 * Packaged MAIN-world YouTube script. It runs at document_start on YouTube
 * pages, before the page scripts, and only acts while the content script has
 * not set data-dinoblock-youtube="0" on the document element.
 *
 * It has three narrow jobs:
 * - remove ad metadata (adPlacements, playerAds, adSlots, adBreakHeartbeatParams)
 *   from parsed JSON, fetched/XHR InnerTube responses, and ytInitialPlayerResponse,
 * - add "isInlinePlaybackNoAd": true to outgoing player requests,
 * - report real removals so the content script can count them.
 *
 * It never blocks video streams, never touches the video element, and never
 * changes normal player data.
 */
import {
  addInlinePlaybackNoAd,
  isYouTubePlayerRequestUrl,
  isYouTubePlayerResponseUrl,
  pruneYouTubeAdFields,
} from '../core/youtube-prune';

declare global {
  interface Window {
    __dinoblockYoutubePage?: boolean;
  }
}

function blockingEnabled(): boolean {
  try {
    return document.documentElement?.dataset.dinoblockYoutube !== '0';
  } catch {
    return true;
  }
}

function notifyBlocked(): void {
  try {
    window.dispatchEvent(new CustomEvent('dinoblock:youtube-blocked'));
  } catch {
    // Ignore pages that reject custom events.
  }
}

function install(): void {
  if (window.__dinoblockYoutubePage) return;
  window.__dinoblockYoutubePage = true;

  const nativeParse = JSON.parse;
  const nativeStringify = JSON.stringify;

  // 1. Parsed JSON (inline data, cached responses, response.json() helpers).
  try {
    const patchedParse = function (this: unknown, text: string, reviver?: unknown): unknown {
      const result = Reflect.apply(nativeParse, this, reviver === undefined ? [text] : [text, reviver]);
      if (blockingEnabled() && result && typeof result === 'object') {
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

  // 2. Outgoing JSON strings for player requests.
  try {
    const patchedStringify = function (this: unknown, ...args: unknown[]): string | undefined {
      const out = Reflect.apply(nativeStringify, this, args) as string | undefined;
      if (typeof out === 'string' && out.includes('"contentPlaybackContext"') && blockingEnabled()) {
        const modified = addInlinePlaybackNoAd(out);
        if (modified !== null) return modified;
      }
      return out;
    };
    JSON.stringify = patchedStringify as typeof JSON.stringify;
  } catch {
    // Keep the native serializer.
  }

  // 3. Inline first-paint player response (cold page loads).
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
          if (blockingEnabled() && value && typeof value === 'object') {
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

  // 4. fetch(): rewrite outgoing player bodies and prune InnerTube JSON responses.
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
        let nextInit = init;
        try {
          if (init && typeof init.body === 'string' && blockingEnabled()) {
            const body = addInlinePlaybackNoAd(init.body);
            if (body !== null) nextInit = { ...init, body };
          }
        } catch {
          nextInit = init;
        }
        const url =
          typeof input === 'string'
            ? input
            : input instanceof URL
              ? input.href
              : typeof (input as Request | undefined)?.url === 'string'
                ? (input as Request).url
                : '';
        const pending = Reflect.apply(nativeFetch, this, nextInit === init ? [input, init] : [input, nextInit]) as Promise<Response>;
        if (!blockingEnabled() || !isYouTubePlayerResponseUrl(url)) return pending;
        return pending.then(rewriteResponse, (error: unknown) => Promise.reject(error));
      };
      window.fetch = patchedFetch as typeof window.fetch;
    }
  } catch {
    // Keep the native fetch.
  }

  // 5. XMLHttpRequest: rewrite player bodies and prune InnerTube responses.
  try {
    const proto = XMLHttpRequest.prototype;
    const nativeOpen = proto.open;
    const nativeSend = proto.send;
    const responseTextGetter = Object.getOwnPropertyDescriptor(proto, 'responseText')?.get;
    const responseGetter = Object.getOwnPropertyDescriptor(proto, 'response')?.get;
    const requestUrls = new WeakMap<XMLHttpRequest, string>();

    const patchInstance = (xhr: XMLHttpRequest): void => {
      if (!responseTextGetter || !responseGetter) return;
      if ((xhr as unknown as Record<string, unknown>).__dinoblockPatched) return;
      try {
        Object.defineProperty(xhr, '__dinoblockPatched', { value: true, configurable: true });
        Object.defineProperty(xhr, 'responseText', {
          configurable: true,
          get(this: XMLHttpRequest) {
            const raw = responseTextGetter.call(this) as string;
            try {
              if (!blockingEnabled() || this.readyState !== 4 || typeof raw !== 'string' || !raw) return raw;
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
              if (blockingEnabled() && this.readyState === 4 && raw && typeof raw === 'object') {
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
        requestUrls.set(this, href);
        if (blockingEnabled() && isYouTubePlayerResponseUrl(href)) patchInstance(this);
      } catch {
        // Ignore.
      }
      Reflect.apply(nativeOpen, this, [method, url, ...rest]);
    };
    proto.open = patchedOpen as typeof proto.open;

    const patchedSend = function (
      this: XMLHttpRequest,
      body?: Document | XMLHttpRequestBodyInit | null,
    ): void {
      let nextBody = body;
      try {
        const url = requestUrls.get(this) ?? '';
        if (blockingEnabled() && typeof body === 'string' && isYouTubePlayerRequestUrl(url)) {
          const modified = addInlinePlaybackNoAd(body);
          if (modified !== null) nextBody = modified;
        }
      } catch {
        nextBody = body;
      }
      nativeSend.call(this, nextBody);
    };
    proto.send = patchedSend as typeof proto.send;
  } catch {
    // Keep the native XMLHttpRequest.
  }
}

try {
  install();
} catch {
  // If the page restricts globals, leave normal playback alone.
}
