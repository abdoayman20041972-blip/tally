/**
 * قراءة مبلغ من نص الشاشة (المرحلة 2، بند 8): جنيه ← قروش.
 *
 * الأرقام العربية والفارسية بتتحول، والمسافات وفاصل الآلاف العربي بيتشالوا،
 * والفاصلة الغامضة بتترفض بدل ما تتخمّن (نفس قاعدة أسعار اليوم): «1,5» مش
 * واحد ونص ولا ألف وخمسمية. ممنوع `toFixed` — التحويل حساب صحيح.
 */

/** نفس سقف السيرفر: 100,000,000 قرش. */
export const AMOUNT_MAX_PIASTRES = 100000000;

export type AmountProblem = 'empty' | 'ambiguous' | 'bad' | 'too-big';

export type AmountParse = { ok: true; piastres: number } | { ok: false; problem: AmountProblem };

function asciiDigits(text: string): string {
  return text.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (char) => {
    const code = char.codePointAt(0) ?? 0;
    const base = code >= 0x06f0 ? 0x06f0 : 0x0660;
    return String(code - base);
  });
}

/** «1,250» أو «1250» أو «95.5» ← 125000 / 125000 / 9550. */
function fromParts(whole: string, fraction: string): AmountParse {
  if (!/^\d+$/.test(whole)) return { ok: false, problem: 'bad' };
  if (!/^\d{0,2}$/.test(fraction)) return { ok: false, problem: 'bad' };
  const pounds = Number(whole);
  const cents = Number(fraction.padEnd(2, '0'));
  const piastres = pounds * 100 + cents;
  if (!Number.isFinite(piastres) || piastres > AMOUNT_MAX_PIASTRES) {
    return { ok: false, problem: 'too-big' };
  }
  return { ok: true, piastres };
}

export function parseMoneyInput(raw: string): AmountParse {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, problem: 'empty' };
  // المسافات بتتشال. فاصل الآلاف العربي (U+066C) بيتحوّل لفاصلة عادية بدل ما
  // يتشال: شيله كان بيحوّل «1٬5» لـ«15» بصمت، بينما prices.ts بيرفضها كغامضة
  // (مراجعة جيمناي هليوم، متوسط-11). القاعدة نفسها في الحالتين.
  const text = asciiDigits(trimmed)
    .replace(/[\s\u00a0]/g, '')
    .replace(/\u066c/g, ',');
  if (/[^\d.,]/.test(text)) return { ok: false, problem: 'bad' };

  const commas = text.split(',').length - 1;
  const dots = text.split('.').length - 1;
  // الفاصلة والنقطة مع بعض: مش عارفين أي واحدة العلامة العشرية.
  if (commas > 0 && dots > 0) return { ok: false, problem: 'ambiguous' };

  if (commas > 0) {
    const parts = text.split(',');
    // أكتر من فاصلتين مش صيغة آلاف مفهومة.
    if (parts.length > 2) return { ok: false, problem: 'ambiguous' };
    const whole = parts[0] ?? '';
    const fraction = parts[1] ?? '';
    // «1,500» آلاف؛ «1,5» و«12,50» غامضة؛ «1,5000» غلط.
    if (fraction.length !== 3) return { ok: false, problem: 'ambiguous' };
    if (!/^\d{1,3}$/.test(whole)) return { ok: false, problem: 'ambiguous' };
    return fromParts(`${whole}${fraction}`, '');
  }

  if (dots > 1) return { ok: false, problem: 'bad' };
  const whole = text.split('.')[0] ?? '';
  const fraction = text.split('.')[1] ?? '';
  return fromParts(whole, fraction);
}

/** النص اللي بيتكتب في الخانة من قيمة بالقروش (من غير `toFixed`). */
export function moneyInputText(piastres: number): string {
  const value = Math.trunc(Number.isFinite(piastres) ? piastres : 0);
  const pounds = Math.trunc(value / 100);
  const cents = Math.abs(value % 100);
  return cents === 0 ? String(pounds) : `${pounds}.${String(cents).padStart(2, '0')}`;
}
