/**
 * تفضيلات الواجهة المؤقتة (خطة 3): المظهر وحجم الخط بس — مش بيانات محل.
 * الفاتورة المفتوحة وأي حالة عمل تتحفظ في قاعدة البيانات مش هنا.
 */
import { create } from 'zustand';

export type ThemePreference = 'light' | 'dark' | 'system';
export type FontSizePreference = 'small' | 'medium' | 'large';

const STORAGE_KEY = 'tally.ui_prefs.v1';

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
    if (!raw) return { theme: 'system', fontSize: 'medium' };
    const parsed = JSON.parse(raw) as Partial<StoredPrefs>;
    return {
      theme: parsed.theme ?? 'system',
      fontSize: parsed.fontSize ?? 'medium',
    };
  } catch {
    return { theme: 'system', fontSize: 'medium' };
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
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...get(), theme }));
    set({ theme });
  },
  setFontSize: (fontSize) => {
    applyFontSize(fontSize);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...get(), fontSize }));
    set({ fontSize });
  },
}));

/** يتنادى مرة عند الإقلاع. */
export function initUiPrefs(): void {
  const { theme, fontSize } = useUiPrefs.getState();
  applyTheme(theme);
  applyFontSize(fontSize);
}
