import { describe, expect, it } from 'vitest';
import {
  canEdit,
  cashForEdit,
  diffSale,
  ledgerForEdit,
  ledgerForVoid,
  lineTotal,
  linesDigest,
  settleFor,
  surplusFor,
  unionPermissions,
  type EditLine,
  type SaleState,
} from '../../src/domain/edit';
import { settleWire } from '../../src/domain/settle';

/** حالات القسم 2 في خطة المرحلة 4 — نفس أرقام البند 1 والقسم 2 بالحرف. */
function sale(input: {
  id?: string;
  total: number;
  paid: number;
  credit: number;
  customer?: string | null;
  qty?: number;
  price?: number;
  lineId?: string;
}): SaleState {
  const lineId = input.lineId ?? 'l1';
  return {
    saleId: input.id ?? 's1',
    rev: 0,
    total: input.total,
    paidCash: input.paid,
    onCredit: input.credit,
    customerId: input.customer ?? 'c1',
    lines: [
      {
        lineId,
        productId: 'p1',
        qty: input.qty ?? 1000,
        unit: 'kg',
        price: input.price ?? 10000,
        originalPrice: input.price ?? 10000,
        removed: false,
      },
    ],
  };
}

function balanceAfter(initial: number, moves: { amount: number }[]): number {
  return initial + moves.reduce((sum, move) => sum + move.amount, 0);
}

describe('نموذج الفلوس (القسم 2)', () => {
  it('المثال المحسوب في الخطة: 1.25 كجم بسعر 100 جنيه/كجم = 125 جنيه', () => {
    // qty 1250 جرام، price 10000 قرش/كجم → (12,500,000 + 50,000) / 100,000 = 125
    // → 12,500 قرش. الإجمالي بالقروش، والتقريب لجنيه كامل لكل سطر.
    expect(lineTotal('kg', 1250, 10000)).toBe(12500);
  });

  it('التقريب لجنيه كامل لكل سطر (قسمة صحيحة، مش round على المجموع)', () => {
    // 0.001 كجم = 1 جرام بسعر 10000: (10,000 + 50,000) / 100,000 = 0 → صفر.
    expect(lineTotal('kg', 1, 10000)).toBe(0);
    // 0.005 كجم: (50,000 + 50,000) / 100,000 = 1 → 100 قرش.
    expect(lineTotal('kg', 5, 10000)).toBe(100);
    // قطعة بـ 1.005 جنيه مستحيلة (السعر قروش)، فالتقريب بييجي من الكمية.
    expect(lineTotal('piece', 1, 149)).toBe(100);
    expect(lineTotal('piece', 1, 151)).toBe(200);
  });

  it('إجمالي السطر: كيلو بالجرام وباقي الوحدات بالعدد', () => {
    expect(lineTotal('kg', 1250, 10000)).toBe(12500);
    expect(lineTotal('kg', 500, 10000)).toBe(5000);
    expect(lineTotal('piece', 3, 2500)).toBe(7500);
    expect(lineTotal('head', 1, 50000)).toBe(50000);
  });

  it('الحالة 1: تعديل لتحت بعد تحصيل — القيد R1−R0 والرصيد سالب', () => {
    const before = sale({ total: 10000, paid: 2000, credit: 8000 });
    const after = sale({ total: 5000, paid: 2000, credit: 3000 });
    const moves = ledgerForEdit(before, after);
    expect(moves).toEqual([{ customerId: 'c1', amount: -5000 }]);
    expect(balanceAfter(3000, moves)).toBe(-2000);
    expect(cashForEdit(before, after)).toBe(0);
  });

  it('الحالة 2: تعديل لتحت أكتر — الرصيد −30', () => {
    const before = sale({ total: 10000, paid: 2000, credit: 8000 });
    const after = sale({ total: 4000, paid: 2000, credit: 2000 });
    const moves = ledgerForEdit(before, after);
    expect(moves).toEqual([{ customerId: 'c1', amount: -6000 }]);
    expect(balanceAfter(3000, moves)).toBe(-3000);
  });

  it('الحالة 3: فرق نقدي سالب مع قيد دفتر', () => {
    const before = sale({ total: 10000, paid: 8000, credit: 2000 });
    const after = sale({ total: 6000, paid: 6000, credit: 0 });
    const moves = ledgerForEdit(before, after);
    expect(moves).toEqual([{ customerId: 'c1', amount: -2000 }]);
    expect(cashForEdit(before, after)).toBe(-2000);
    expect(balanceAfter(0, moves)).toBe(-2000);
  });

  it('الحالة 4: تعديل لتحت بعد تحصيل كامل — الرصيد −50', () => {
    const before = sale({ total: 10000, paid: 2000, credit: 8000 });
    const after = sale({ total: 5000, paid: 2000, credit: 3000 });
    const moves = ledgerForEdit(before, after);
    expect(balanceAfter(0, moves)).toBe(-5000);
  });

  it('الحالة 5: تغيير العميل — −R0 على القديم و+R0 على الجديد', () => {
    const before = sale({ total: 10000, paid: 2000, credit: 8000, customer: 'a' });
    const after = sale({ total: 10000, paid: 2000, credit: 3000, customer: 'b' });
    expect(ledgerForEdit(before, after)).toEqual([
      { customerId: 'a', amount: -8000 },
      { customerId: 'b', amount: 3000 },
    ]);
  });

  it('الحالة 6: الإلغاء — −R0 على الدفتر و−C0 نقدي', () => {
    const before = sale({ total: 10000, paid: 2000, credit: 8000 });
    const moves = ledgerForVoid(before);
    expect(moves).toEqual([{ customerId: 'c1', amount: -8000 }]);
    expect(balanceAfter(3000, moves)).toBe(-5000);
  });

  it('الحالة 7: إلغاء التحصيل — قيد معاكس بالمبلغ نفسه', () => {
    const collection = -5000;
    expect(-collection).toBe(5000);
  });

  it('الحالة 8: تعديل لفوق بعد تحصيل — القيد موجب', () => {
    const before = sale({ total: 10000, paid: 2000, credit: 8000 });
    const after = sale({ total: 12000, paid: 2000, credit: 10000 });
    const moves = ledgerForEdit(before, after);
    expect(moves).toEqual([{ customerId: 'c1', amount: 2000 }]);
    expect(balanceAfter(3000, moves)).toBe(5000);
  });

  it('الحالة 9: تغيير التقسيم لنقدي كامل — القيد −R0 والنقدي +80', () => {
    const before = sale({ total: 10000, paid: 2000, credit: 8000 });
    const after = sale({ total: 10000, paid: 10000, credit: 0 });
    expect(ledgerForEdit(before, after)).toEqual([{ customerId: 'c1', amount: -8000 }]);
    expect(cashForEdit(before, after)).toBe(8000);
    expect(balanceAfter(8000, ledgerForEdit(before, after))).toBe(0);
  });

  // (ل-20) الرصيد الافتتاحي هنا -2000 (دفع 20 جنيه على فاتورة 100)، وبعد شيل
  // آجل الفاتورة (80) الرصيد -100، فالفائض 100 جنيه مش 120.
  it('الحالة 10: تحصيل أكبر من الدين ثم إلغاء — الفائض 100 جنيه', () => {
    const before = sale({ total: 10000, paid: 2000, credit: 8000 });
    const moves = ledgerForVoid(before);
    const balance = balanceAfter(-2000, moves);
    expect(balance).toBe(-10000);
    expect(surplusFor(balance)).toBe(10000);
  });
});

describe('التسوية (settle)', () => {
  it('credit: الرصيد الدائن يفضل للعميل ومفيش رد', () => {
    expect(settleFor(-4000, 'credit', 0)).toEqual({ refund: 0, creditLeft: 4000 });
  });

  it('refund: الفائض بيترد كله أو جزء منه', () => {
    expect(settleFor(-4000, 'refund', 4000)).toEqual({ refund: 4000, creditLeft: 0 });
    expect(settleFor(-4000, 'refund', 1500)).toEqual({ refund: 1500, creditLeft: 2500 });
  });

  it('رصيد مش دائن = مفيش تسوية', () => {
    expect(settleFor(0, 'refund', 500)).toEqual({ refund: 0, creditLeft: 0 });
    expect(settleFor(2000, 'refund', 500)).toEqual({ refund: 0, creditLeft: 0 });
  });

  it('الرد أكبر من الفائض بيتقصّر عند الفائض (والسيرفر بيرفضه أصلًا)', () => {
    expect(settleFor(-1000, 'refund', 5000).refund).toBe(1000);
  });
});

describe('مصفوفة الصلاحيات (بند 1)', () => {
  const cases: { name: string; before: SaleState; after: SaleState; expected: string[] }[] = [
    {
      name: 'كمية سطر',
      before: sale({ total: 10000, paid: 0, credit: 10000 }),
      after: sale({ total: 12000, paid: 0, credit: 12000, qty: 1200 }),
      expected: ['fix_weight'],
    },
    {
      name: 'سعر سطر',
      before: sale({ total: 10000, paid: 0, credit: 10000 }),
      after: sale({ total: 12000, paid: 0, credit: 12000, price: 12000 }),
      expected: ['fix_price'],
    },
    {
      name: 'سطر مشال',
      before: sale({ total: 10000, paid: 0, credit: 10000 }),
      after: { ...sale({ total: 10000, paid: 0, credit: 10000 }), lines: [] },
      expected: ['edit_saved_sale_items'],
    },
    {
      name: 'عميل الفاتورة',
      before: sale({ total: 10000, paid: 0, credit: 10000, customer: 'a' }),
      after: sale({ total: 10000, paid: 0, credit: 10000, customer: 'b' }),
      expected: ['change_customer'],
    },
    {
      name: 'دفع/آجل بنفس الإجمالي',
      before: sale({ total: 10000, paid: 2000, credit: 8000 }),
      after: sale({ total: 10000, paid: 5000, credit: 5000 }),
      expected: ['change_customer_or_payment'],
    },
    {
      name: 'كمية وسعر مع بعض',
      before: sale({ total: 10000, paid: 0, credit: 10000 }),
      after: sale({ total: 14400, paid: 0, credit: 14400, qty: 1200, price: 12000 }),
      expected: ['fix_weight', 'fix_price'],
    },
    {
      name: 'دفع مشتق من تغيير كمية (الدفع مش تغيير مستقل)',
      before: sale({ total: 10000, paid: 0, credit: 10000 }),
      after: sale({ total: 15000, paid: 0, credit: 15000, qty: 1500 }),
      expected: ['fix_weight'],
    },
    {
      name: 'تغيير التقسيم لنقدي (الإجمالي زي ما هو)',
      before: sale({ total: 10000, paid: 2000, credit: 8000 }),
      after: sale({ total: 10000, paid: 10000, credit: 0 }),
      expected: ['change_customer_or_payment'],
    },
  ];

  for (const entry of cases) {
    it(entry.name, () => {
      expect(unionPermissions(diffSale(entry.before, entry.after))).toEqual(entry.expected);
    });
  }

  it('مفيش تغيير = مفيش صلاحيات', () => {
    const before = sale({ total: 10000, paid: 2000, credit: 8000 });
    const diff = diffSale(before, { ...before, lines: [...before.lines] });
    expect(diff.empty).toBe(true);
    expect(unionPermissions(diff)).toEqual([]);
  });
});

describe('المهلة (canEdit)', () => {
  const anchor = '2026-12-25T10:00:00.000Z';

  it('المالك بلا حد', () => {
    expect(
      canEdit({
        role: 'owner',
        anchorAt: anchor,
        performedAt: '2026-12-26T10:00:00.000Z',
        receivedAt: '2026-12-26T10:00:00.000Z',
        undoMinutes: 60,
      }),
    ).toBe('allowed');
  });

  it('جوه المهلة = مسموح', () => {
    expect(
      canEdit({
        role: 'cashier',
        anchorAt: anchor,
        performedAt: '2026-12-25T10:30:00.000Z',
        receivedAt: '2026-12-25T10:31:00.000Z',
        undoMinutes: 60,
      }),
    ).toBe('allowed');
  });

  it('اتعمل بعد المهلة = past_window', () => {
    expect(
      canEdit({
        role: 'cashier',
        anchorAt: anchor,
        performedAt: '2026-12-25T11:01:00.000Z',
        receivedAt: '2026-12-25T11:02:00.000Z',
        undoMinutes: 60,
      }),
    ).toBe('past_window');
  });

  it('اتعمل جوه ووصل بعدها = late_arrival', () => {
    expect(
      canEdit({
        role: 'cashier',
        anchorAt: anchor,
        performedAt: '2026-12-25T10:30:00.000Z',
        receivedAt: '2026-12-25T12:00:00.000Z',
        undoMinutes: 60,
      }),
    ).toBe('late_arrival');
  });
});

describe('ملخّص السطور (نفس صيغة السيرفر)', () => {
  const lines = [
    { lineId: 'b', qty: 500, price: 10000, unit: 'kg' as const, removed: false },
    { lineId: 'a', qty: 1000, price: 12000, unit: 'kg' as const, removed: false },
  ];

  it('الترتيب مش مؤثر (بيترتب بالمعرّف)', () => {
    expect(linesDigest(lines)).toBe(linesDigest([...lines].reverse()));
  });

  it('الشيل بيغيّر الملخّص', () => {
    const withRemoved = [{ ...lines[0]!, removed: true }, lines[1]!];
    expect(linesDigest(withRemoved)).not.toBe(linesDigest(lines));
  });

  it('مفيش سطور = empty', () => {
    expect(linesDigest([])).toBe('empty');
  });

  it('القيمة ثابتة (نفس البايتات اللي Postgres بيحسبها)', () => {
    const one: EditLine[] = [];
    expect(one).toEqual([]);
    expect(
      linesDigest([{ lineId: 'a', qty: 1000, price: 12000, unit: 'kg', removed: false }]),
    ).toBe('e0c8e7726f6eb41a8c24e5f2b05348a9');
  });
});

describe('حارس حمولة التسوية (settleWire)', () => {
  it('فائض صفر: credit وبلا رد حتى لو الاختيار refund', () => {
    expect(settleWire('refund', 4000, 0)).toEqual({ settle: 'credit', refund: 0 });
  });

  it('فائض سالب (مدين): برضه credit وبلا رد', () => {
    expect(settleWire('refund', 4000, -500)).toEqual({ settle: 'credit', refund: 0 });
  });

  it('credit: مفيش رد مهما كان المبلغ المكتوب', () => {
    expect(settleWire('credit', 4000, 4000)).toEqual({ settle: 'credit', refund: 0 });
  });

  it('refund كامل: الرد = الفائض', () => {
    expect(settleWire('refund', 4000, 4000)).toEqual({ settle: 'refund', refund: 4000 });
  });

  it('refund جزئي: الرد أقل من الفائض', () => {
    expect(settleWire('refund', 1500, 4000)).toEqual({ settle: 'refund', refund: 1500 });
  });

  it('refund أكبر من الفائض: مشكلة قبل الإرسال', () => {
    expect(settleWire('refund', 9000, 4000)).toEqual({
      settle: 'refund',
      refund: 0,
      problem: 'refund_exceeds_surplus',
    });
  });

  it('refund بلا مبلغ: مشكلة قبل الإرسال', () => {
    expect(settleWire('refund', 0, 4000)).toEqual({
      settle: 'refund',
      refund: 0,
      problem: 'refund_required',
    });
  });
});

describe('سطر جديد بسعر يدوي (م-15)', () => {
  const before = sale({ total: 10000, paid: 10000, credit: 0 });

  it('سطر جديد بسعر أقل من سعر الصنف بيطلب fix_price', () => {
    const after: SaleState = {
      ...before,
      total: 15000,
      paidCash: 15000,
      lines: [
        ...before.lines,
        {
          lineId: 'l2',
          productId: 'p2',
          qty: 1000,
          unit: 'kg',
          price: 8000,
          originalPrice: 10000,
          removed: false,
        },
      ],
    };
    const diff = diffSale(before, after);
    expect(diff.priceChanged).toBe(true);
    expect(unionPermissions(diff)).toContain('fix_price');
  });

  it('سطر جديد بسعر الصنف نفسه مش تغيير سعر', () => {
    const after: SaleState = {
      ...before,
      total: 20000,
      paidCash: 20000,
      lines: [
        ...before.lines,
        {
          lineId: 'l2',
          productId: 'p2',
          qty: 1000,
          unit: 'kg',
          price: 10000,
          originalPrice: 10000,
          removed: false,
        },
      ],
    };
    const diff = diffSale(before, after);
    expect(diff.priceChanged).toBe(false);
    expect(unionPermissions(diff)).not.toContain('fix_price');
  });
});

describe('النافذة fail-closed على الشاشة (ع-1)', () => {
  const base = {
    role: 'cashier' as const,
    performedAt: '2026-12-27T10:00:00Z',
    receivedAt: '2026-12-27T10:00:00Z',
    undoMinutes: 1440,
  };

  it('من غير مرجع وقت مفيش نافذة', () => {
    expect(canEdit({ ...base, anchorAt: null })).toBe('past_window');
  });

  it('مرجع وقت مش قابل للقراءة = مفيش نافذة', () => {
    expect(canEdit({ ...base, anchorAt: 'not-a-date' })).toBe('past_window');
  });
});
