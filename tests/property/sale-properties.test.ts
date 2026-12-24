/**
 * المرحلة 3 — خواص الحساب (بند 4) على مدى عشوائي متكرر (بذرة ثابتة).
 *
 * الأمثلة الثابتة في `tests/unit/phase3-sale.test.ts` بتغطي أرقام الخطة،
 * والملف ده بيسأل سؤال تاني: هل القاعدة نفسها متماسكة على أي رقم؟ الشرطين
 * اللي السيرفر بيعتمد عليهم: السطر مقرّب لأقرب جنيه، والإجمالي = مجموع
 * السطور المقرّبة (مش تقريب المجموع).
 */
import { describe, expect, it } from 'vitest';
import {
  digestPayload,
  lineTotal,
  linesCount,
  linesDigest,
  saleTotals,
  type Unit,
} from '../../src/domain/sale';

/** مولد أرقام شبه عشوائي ببذرة ثابتة — الاختبار لازم يفضل نفسه كل مرة. */
function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

const next = rng(20261225);

function randomLine(index: number): { unit: Unit; qty: number; price: number } {
  const units: Unit[] = ['kg', 'piece', 'head'];
  const unit = units[Math.floor(next() * 3)] as Unit;
  const qty = unit === 'kg' ? 1 + Math.floor(next() * 100000) : 1 + Math.floor(next() * 10000);
  const price = 1 + Math.floor(next() * 500000);
  return { unit, qty, price };
}

/** القيمة الدقيقة بالقروش قبل التقريب. */
function exactTotal(unit: Unit, qty: number, price: number): number {
  return unit === 'kg' ? (qty * price) / 1000 : qty * price;
}

describe('خواص حساب السطر', () => {
  it('كل إجمالي سطر مضاعف 100 قرش ومش سالب', () => {
    for (let i = 0; i < 500; i += 1) {
      const { unit, qty, price } = randomLine(i);
      const total = lineTotal(unit, qty, price);
      expect(total % 100).toBe(0);
      expect(total).toBeGreaterThanOrEqual(0);
    }
  });

  it('الفرق عن القيمة الدقيقة ما يعديش نص جنيه', () => {
    for (let i = 0; i < 500; i += 1) {
      const { unit, qty, price } = randomLine(i);
      const diff = Math.abs(lineTotal(unit, qty, price) - exactTotal(unit, qty, price));
      expect(diff).toBeLessThanOrEqual(50);
    }
  });
});

describe('خواص إجمالي الفاتورة', () => {
  it('الإجمالي = مجموع السطور المقرّبة، والمشال مش محسوب', () => {
    for (let round = 0; round < 100; round += 1) {
      const lines = Array.from({ length: 1 + Math.floor(next() * 8) }, (_, index) => {
        const { unit, qty, price } = randomLine(index);
        return { lineId: `l${index}`, unit, qty, price, removed: next() < 0.3 };
      });
      const kept = lines.filter((line) => !line.removed);
      const expected = kept.reduce(
        (sum, line) => sum + lineTotal(line.unit, line.qty, line.price),
        0,
      );
      expect(saleTotals(lines)).toBe(expected);
      expect(linesCount(lines)).toBe(kept.length);
    }
  });

  it('ترتيب السطور ما بيغيّرش لا الإجمالي ولا البصمة', () => {
    const lines = [
      { lineId: 'b', unit: 'kg' as Unit, qty: 1250, price: 10000 },
      { lineId: 'a', unit: 'piece' as Unit, qty: 3, price: 3550 },
      { lineId: 'c', unit: 'head' as Unit, qty: 1, price: 50000, removed: true },
    ];
    expect(saleTotals([...lines].reverse())).toBe(saleTotals(lines));
    expect(linesDigest([...lines].reverse())).toBe(linesDigest(lines));
    expect(digestPayload(lines)).toBe('a|3|3550|0\nb|1250|10000|0\nc|1|50000|1');
  });

  it('أي تغيير في كمية أو سعر أو إشالة بيغيّر البصمة', () => {
    const base = [{ lineId: 'a', unit: 'kg' as Unit, qty: 1250, price: 10000 }];
    const digest = linesDigest(base);
    expect(linesDigest([{ ...base[0]!, qty: 1251 }])).not.toBe(digest);
    expect(linesDigest([{ ...base[0]!, price: 10001 }])).not.toBe(digest);
    expect(linesDigest([{ ...base[0]!, removed: true }])).not.toBe(digest);
    expect(linesDigest([])).toBe(linesDigest([]));
  });
});
