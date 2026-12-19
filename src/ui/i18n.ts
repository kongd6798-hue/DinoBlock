import type { Language } from '../core/types';

let messages: Record<string, string> = {};
let resolvedLanguage = 'en';

function resolveLanguage(language: Language): string {
  if (language === 'en' || language === 'it') return language;
  try {
    return chrome.i18n.getUILanguage().toLowerCase().startsWith('it') ? 'it' : 'en';
  } catch {
    return 'en';
  }
}

async function loadMessages(lang: string): Promise<Record<string, string>> {
  const response = await fetch(chrome.runtime.getURL(`_locales/${lang}/messages.json`));
  if (!response.ok) throw new Error(`Locale ${lang} could not be loaded.`);
  const raw = (await response.json()) as Record<string, { message?: unknown }>;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (value && typeof value.message === 'string') out[key] = value.message;
  }
  return out;
}

export async function initI18n(language: Language): Promise<string> {
  const wanted = resolveLanguage(language);
  try {
    messages = await loadMessages(wanted);
    resolvedLanguage = wanted;
  } catch {
    messages = await loadMessages('en');
    resolvedLanguage = 'en';
  }
  document.documentElement.lang = resolvedLanguage;
  return resolvedLanguage;
}

export function getResolvedLanguage(): string {
  return resolvedLanguage;
}

export function t(key: string, substitutions: Array<string | number> = []): string {
  let value = messages[key] ?? key;
  substitutions.forEach((sub, index) => {
    value = value.replaceAll(`$${index + 1}`, String(sub));
  });
  return value;
}

export function applyI18n(root: ParentNode = document): void {
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n]')) {
    const key = el.dataset.i18n;
    if (key) el.textContent = t(key);
  }
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-title]')) {
    const key = el.dataset.i18nTitle;
    if (key) el.title = t(key);
  }
  for (const el of root.querySelectorAll<HTMLElement>('[data-i18n-aria-label]')) {
    const key = el.dataset.i18nAriaLabel;
    if (key) el.setAttribute('aria-label', t(key));
  }
  for (const el of root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-i18n-placeholder]')) {
    const key = el.dataset.i18nPlaceholder;
    if (key) el.placeholder = t(key);
  }
}

export function formatNumber(value: number): string {
  try {
    return new Intl.NumberFormat(resolvedLanguage).format(value);
  } catch {
    return String(value);
  }
}

export function formatDateTime(timestamp: number | null): string {
  if (!timestamp) return t('never');
  try {
    return new Intl.DateTimeFormat(resolvedLanguage, { dateStyle: 'medium', timeStyle: 'short' }).format(timestamp);
  } catch {
    return new Date(timestamp).toLocaleString();
  }
}
