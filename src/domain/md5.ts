/**
 * MD5 نصي (RFC 1321) — نسخة صغيرة للحساب المحلي لملخّص السطور.
 *
 * ليه MD5 محلي: السيرفر بيحسب `lines_digest` بـ`md5(string_agg(...))` جوه
 * `sale_lines_digest` (0067)، والجهاز محتاج يبني نفس `base_snapshot` أوفلاين
 * عشان التعديل يشتغل من غير نت. `crypto.subtle` مش فيه MD5، والمكتبة هنا
 * بتشتغل على UTF-8 بنفس ترتيب البايتات اللي Postgres بيحسبه.
 *
 * الاختبار `tests/unit/edit-digest.test.ts` بيثبت القيمة، وpgTAP بيقارن نفس
 * القيمة بدالة السيرفر — فأي اختلاف بين الاتنين بيرجع أحمر.
 */

const SHIFTS = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14,
  20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6,
  10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const K = Array.from(
  { length: 64 },
  (_, index) => Math.floor(Math.abs(Math.sin(index + 1)) * 2 ** 32) >>> 0,
);

function utf8(text: string): number[] {
  const bytes: number[] = [];
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code < 0x80) bytes.push(code);
    else if (code < 0x800) bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return bytes;
}

function toHex(value: number): string {
  let hex = '';
  for (let index = 0; index < 4; index += 1) {
    hex += ((value >>> (index * 8)) & 0xff).toString(16).padStart(2, '0');
  }
  return hex;
}

export function md5(text: string): string {
  const bytes = utf8(text);
  const bitLength = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let index = 0; index < 8; index += 1) {
    bytes.push(Math.floor(bitLength / 2 ** (index * 8)) & 0xff);
  }

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let chunk = 0; chunk < bytes.length; chunk += 64) {
    const words: number[] = [];
    for (let index = 0; index < 16; index += 1) {
      const offset = chunk + index * 4;
      words.push(
        ((bytes[offset] ?? 0) |
          ((bytes[offset + 1] ?? 0) << 8) |
          ((bytes[offset + 2] ?? 0) << 16) |
          ((bytes[offset + 3] ?? 0) << 24)) >>>
          0,
      );
    }
    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;
    for (let index = 0; index < 64; index += 1) {
      let f: number;
      let g: number;
      if (index < 16) {
        f = (b & c) | (~b & d);
        g = index;
      } else if (index < 32) {
        f = (d & b) | (~d & c);
        g = (5 * index + 1) % 16;
      } else if (index < 48) {
        f = b ^ c ^ d;
        g = (3 * index + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * index) % 16;
      }
      const sum = (a + f + (K[index] ?? 0) + (words[g] ?? 0)) >>> 0;
      const shifted = ((sum << (SHIFTS[index] ?? 0)) | (sum >>> (32 - (SHIFTS[index] ?? 0)))) >>> 0;
      a = d;
      d = c;
      c = b;
      b = (b + shifted) >>> 0;
    }
    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }

  return toHex(a0) + toHex(b0) + toHex(c0) + toHex(d0);
}
