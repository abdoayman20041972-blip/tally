/**
 * تفضيلات الواجهة المؤقتة (خطة 3): المظهر وحجم الخط بس — مش بيانات محل.
 * الفاتورة المفتوحة وأي حالة عمل تتحفظ في قاعدة البيانات مش هنا.
 */
import { create } from 'zustand';

export type ThemePreference = 'light' | 'dark' | 'system';
export type FontSizePreference = 'small' | 'medium' | 'large';

const STORAGE_KEY = 'tally.ui_prefs.v1';
const THEMES: ThemePreference[] = ['light', 'dark', 'system'];
const SIZES: FontSizePreference[] = ['small', 'medium', 'large'];
const DEFAULTS: StoredPrefs = { theme: 'system', fontSize: 'medium' };

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function writePrefs(prefs: StoredPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    /* التخزين ممكن يكون ممنوع أو ممتلئ — التفضيل بيفضل شغال في الجلسة دي */
  }
}

const rootFontPx: Record<FontSizePreference, string> = {
  small: '14px',
  medium: '16px',
  large: '18px',
};

interface StoredPrefs {
  theme: ThemePreference;
  fontSize: FontSizePreference;
}

interface UiPrefs extends StoredPrefs {
  setTheme: (theme: ThemePreference) => void;
  setFontSize: (size: FontSizePreference) => void;
}

function readStored(): StoredPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULTS;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULTS;
    const stored = parsed as Partial<Record<keyof StoredPrefs, unknown>>;
    // أي قيمة مش من المجموعة المسموحة بترجع للافتراضي بدل ما تتقبل زي ما هي.
    return {
      theme: pick(stored.theme, THEMES, DEFAULTS.theme),
      fontSize: pick(stored.fontSize, SIZES, DEFAULTS.fontSize),
    };
  } catch {
    return DEFAULTS;
  }
}

function prefersDark(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
}

export function applyTheme(theme: ThemePreference): void {
  const effective = theme === 'system' ? (prefersDark() ? 'dark' : 'light') : theme;
  document.documentElement.dataset.theme = effective;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    const cssVar = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim();
    if (cssVar) meta.setAttribute('content', cssVar);
  }
}

export function applyFontSize(size: FontSizePreference): void {
  document.documentElement.style.setProperty('--font-size-root', rootFontPx[size]);
  document.documentElement.dataset.fontSize = size;
}

export const useUiPrefs = create<UiPrefs>((set, get) => ({
  ...readStored(),
  setTheme: (theme) => {
    applyTheme(theme);
    writePrefs({ theme, fontSize: get().fontSize });
    set({ theme });
  },
  setFontSize: (fontSize) => {
    applyFontSize(fontSize);
    writePrefs({ theme: get().theme, fontSize });
    set({ fontSize });
  },
}));

/** يتنادى مرة عند الإقلاع. */
export function initUiPrefs(): void {
  const { theme, fontSize } = useUiPrefs.getState();
  applyTheme(theme);
  applyFontSize(fontSize);
}
