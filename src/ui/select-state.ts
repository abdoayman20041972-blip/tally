/** حركة الاختيار في `Select` — منطق نقي عشان يتختبر لوحده (زي sync-state). */
export type SelectKey = 'ArrowDown' | 'ArrowUp' | 'Home' | 'End';

export const SELECT_KEYS: SelectKey[] = ['ArrowDown', 'ArrowUp', 'Home', 'End'];

export function isSelectKey(key: string): key is SelectKey {
  return (SELECT_KEYS as string[]).includes(key);
}

/**
 * الفهرس النشط الجديد. `-1` معناها «مفيش اختيار»؛ أول سهم لتحت بيبدأ من الأول،
 * وأول سهم لفوق بيبدأ من الآخر، والحدود بتوقف مش بتلف.
 */
export function nextActiveIndex(current: number, count: number, key: SelectKey): number {
  if (count <= 0) return -1;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key === 'ArrowDown') return current < 0 ? 0 : Math.min(current + 1, count - 1);
  return current < 0 ? count - 1 : Math.max(current - 1, 0);
}
