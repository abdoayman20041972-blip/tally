/**
 * حساب البيع (المرحلة 3، بند 4): كل الفلوس هنا، ونقي — مفيش React ولا قاعدة.
 *
 * القاعدة الملزمة (خطة 6.1): السعر بالقروش، والوزن بالجرام، والتقريب على
 * **السطر** مش على الفاتورة:
 *   كيلو: floor((grams * price + 50000) / 100000) * 100
 *   قطعة/راس: floor((qty * price + 50) / 100) * 100
 * نفس الصيغة على السيرفر في `sale_line_total` (0047) — أي انحراف بينهم =
 * `total_mismatch` على السيرفر.
 */

export type Unit = 'kg' | 'piece' | 'head';

export interface SaleLineInput {
  lineId: string;
  unit: Unit;
  /** كيلو: جرام. قطعة/راس: عدد صحيح. */
  qty: number;
  /** بالقروش. */
  price: number;
  removed?: boolean;
}

/** إجمالي سطر واحد بالقروش — تقريب لنفس السطر. */
export function lineTotal(unit: Unit, qty: number, price: number): number {
  if (!Number.isFinite(qty) || !Number.isFinite(price)) return 0;
  if (unit === 'kg') {
    return Math.floor((qty * price + 50000) / 100000) * 100;
  }
  return Math.floor((qty * price + 50) / 100) * 100;
}

/** إجمالي الفاتورة: مجموع السطور غير المشالة، كل سطر مقرّب لوحده. */
export function saleTotals(lines: SaleLineInput[]): number {
  return lines
    .filter((line) => line.removed !== true)
    .reduce((sum, line) => sum + lineTotal(line.unit, line.qty, line.price), 0);
}

/** عدد السطور غير المشالة — `lines_count` في العقد. */
export function linesCount(lines: SaleLineInput[]): number {
  return lines.filter((line) => line.removed !== true).length;
}

/**
 * «100 ج كبدة» بسعر الكيلو ← الوزن بالجرام.
 * `pricePerKg = 0` مرفوض (قسمة على صفر)، والنتيجة جرام صحيح.
 */
export function gramsForAmount(targetPiastres: number, pricePerKg: number): number | null {
  if (!Number.isFinite(targetPiastres) || targetPiastres <= 0) return null;
  if (!Number.isFinite(pricePerKg) || pricePerKg <= 0) return null;
  return Math.floor((targetPiastres * 1000) / pricePerKg);
}

/** حدود الكمية: كيلو 1..100,000 جرام، وقطعة/راس 1..10,000. */
export function qtyRange(unit: Unit): { min: number; max: number } {
  return unit === 'kg' ? { min: 1, max: 100000 } : { min: 1, max: 10000 };
}

export function qtyOk(unit: Unit, qty: number): boolean {
  const range = qtyRange(unit);
  return Number.isInteger(qty) && qty >= range.min && qty <= range.max;
}

const ARABIC_DIGITS = /[\u0660-\u0669\u06f0-\u06f9]/g;

/** أرقام عربية/هندية ← إنجليزية (الخطة: «أرقام عربي و٫ بتتحول»). */
export function asciiDigits(value: string): string {
  return value.replace(ARABIC_DIGITS, (digit) => {
    const code = digit.codePointAt(0) ?? 0;
    const base = code >= 0x06f0 ? 0x06f0 : 0x0660;
    return String(code - base);
  });
}

export type QtyParse =
  { ok: true; qty: number } | { ok: false; problem: 'empty' | 'bad' | 'range' };

/**
 * قراءة كمية من الشاشة.
 * - كيلو: «1.25» أو «1٫25» = 1250 جرام (3 كسور كحد أقصى). «12,5» مرفوضة —
 *   نفس قاعدة الفلوس: الفاصلة الغامضة ما تتخمّنش.
 * - قطعة/راس: عدد صحيح بس.
 */
export function parseQtyInput(raw: string, unit: Unit): QtyParse {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, problem: 'empty' };
  const text = asciiDigits(trimmed)
    .replace(/[\s\u00a0]/g, '')
    .replace(/\u066c/g, ',')
    .replace(/\u066b/g, '.');
  if (!/^\d+([.,]\d+)?$/.test(text)) return { ok: false, problem: 'bad' };
  const separator = text.includes(',') ? ',' : text.includes('.') ? '.' : '';
  const [wholePart = '', fractionPart = ''] = separator ? text.split(separator) : [text, ''];
  if (separator === ',' && fractionPart.length !== 3) return { ok: false, problem: 'bad' };
  if (unit !== 'kg') {
    if (separator) return { ok: false, problem: 'bad' };
    const qty = Number(wholePart);
    if (!qtyOk(unit, qty)) return { ok: false, problem: 'range' };
    return { ok: true, qty };
  }
  if (fractionPart.length > 3) return { ok: false, problem: 'bad' };
  const grams = Number(wholePart) * 1000 + Number(fractionPart.padEnd(3, '0'));
  if (!qtyOk(unit, grams)) return { ok: false, problem: 'range' };
  return { ok: true, qty: grams };
}

/** نص الكمية للعرض: كيلو بثلاث كسور (1.250)، والعدد صحيح. */
export function formatQty(unit: Unit, qty: number): string {
  if (unit !== 'kg') return String(qty);
  // الوزن بأرقام عادية من غير أصفار زيادة: «2»، «4.5»، «10» — والوحدة في
  // عمودها (طلب المستخدم، 1 يناير 2027). من غير `toFixed` (خطة 4.3).
  const grams = Math.trunc(qty);
  const kilos = Math.trunc(grams / 1000);
  const rest = grams % 1000;
  if (rest === 0) return String(kilos);
  return `${kilos}.${String(rest).padStart(3, '0').replace(/0+$/, '')}`;
}

/** «2 كجم» / «4.5 كجم» — للأماكن اللي مفيهاش عمود وحدة (الإيصال). */
export function formatQtyUnit(unit: Unit, qty: number): string {
  const value = formatQty(unit, qty);
  return unit === 'kg' ? `${value} ${UNIT_KG_LABEL}` : value;
}

/** علامة الكيلو في الكميات: «2 كجم» (طلب المستخدم، 1 يناير 2027). */
export const UNIT_KG_LABEL = 'كجم';

/** عدد أسماء الأسطر الحرّة المقترحة في ورقة «صنف حرّ» (0094). */
export const FREE_NAME_SUGGESTIONS = 10;

/** مفاتيح بصمة الأسطر: `line_id|qty|price|removed` مرتبة بـline_id. */
export function digestPayload(lines: SaleLineInput[]): string {
  return [...lines]
    .sort((a, b) => (a.lineId < b.lineId ? -1 : a.lineId > b.lineId ? 1 : 0))
    .map((line) => `${line.lineId}|${line.qty}|${line.price}|${line.removed === true ? 1 : 0}`)
    .join('\n');
}

/** SHA-256 للأسطر (بند 2: متجهات الاختبار في الخطة). */
export function linesDigest(lines: SaleLineInput[]): string {
  return sha256Hex(digestPayload(lines));
}

// ---------- SHA-256 نقي (بدون Web Crypto) ----------
// السبب: البصمة بتتحسب على الجهاز وفي الاختبارات وفي المتصفح، والاعتماد على
// `crypto.subtle` بيربط الحساب ببيئة معيّنة (jsdom مفيهاش). التنفيذ هنا ثابت
// ومختبر بمتجهات الخطة.

const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function utf8(text: string): number[] {
  const out: number[] = [];
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x80) out.push(code);
    else if (code < 0x800) out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000) {
      out.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      out.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return out;
}

function rotr(value: number, shift: number): number {
  return (value >>> shift) | (value << (32 - shift));
}

/** SHA-256 على UTF-8 ← سداسي عشري صغير (64 حرف). */
export function sha256Hex(text: string): string {
  const bytes = utf8(text);
  const bitLength = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let shift = 56; shift >= 0; shift -= 8) {
    bytes.push((bitLength / 2 ** shift) & 0xff);
  }

  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const w = new Array<number>(64).fill(0);

  for (let offset = 0; offset < bytes.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      const index = offset + i * 4;
      w[i] =
        ((bytes[index] ?? 0) << 24) |
        ((bytes[index + 1] ?? 0) << 16) |
        ((bytes[index + 2] ?? 0) << 8) |
        (bytes[index + 3] ?? 0);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15] ?? 0, 7) ^ rotr(w[i - 15] ?? 0, 18) ^ ((w[i - 15] ?? 0) >>> 3);
      const s1 = rotr(w[i - 2] ?? 0, 17) ^ rotr(w[i - 2] ?? 0, 19) ^ ((w[i - 2] ?? 0) >>> 10);
      w[i] = ((w[i - 16] ?? 0) + s0 + (w[i - 7] ?? 0) + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + (K[i] ?? 0) + (w[i] ?? 0)) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = ((H[0] ?? 0) + a) >>> 0;
    H[1] = ((H[1] ?? 0) + b) >>> 0;
    H[2] = ((H[2] ?? 0) + c) >>> 0;
    H[3] = ((H[3] ?? 0) + d) >>> 0;
    H[4] = ((H[4] ?? 0) + e) >>> 0;
    H[5] = ((H[5] ?? 0) + f) >>> 0;
    H[6] = ((H[6] ?? 0) + g) >>> 0;
    H[7] = ((H[7] ?? 0) + h) >>> 0;
  }

  return H.map((value) => value.toString(16).padStart(8, '0')).join('');
}
