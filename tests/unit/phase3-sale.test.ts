/**
 * المرحلة 3 — دومين البيع (بند 4) ومتجهات البصمة (بند 2).
 *
 * الأرقام هنا من خطة المرحلة 3 نفسها (خريطة القبول، القسم 5)، فاختبار أحمر
 * معناه انحراف عن الخطة مش عن رأي.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  formatQty,
  gramsForAmount,
  lineTotal,
  linesCount,
  linesDigest,
  parseQtyInput,
  qtyOk,
  saleTotals,
  sha256Hex,
  digestPayload,
} from '../../src/domain/sale';
import { nextSeq, parseReceiptNo, receiptNo, RECEIPT_SHAPE } from '../../src/domain/receipt';
import { change, nextCashShortcut, overLimit, paymentSplit } from '../../src/domain/payment';
import {
  businessDate,
  businessDateSkew,
  daySummary,
  isSameBusinessDay,
} from '../../src/domain/day-report';
import { EMPTY_NUMPAD, press } from '../../src/ui/numpad-state';
import {
  clearDeviceCode,
  isPlaceholderCode,
  readDeviceCode,
  saveDeviceCode,
} from '../../src/data/repos/device';
import { SaleError, assertSaleDevice } from '../../src/app/sale-ops';
import { errorCodeKey } from '../../src/features/sale/sale-errors';
import { t } from '../../src/i18n/ar';

describe('حساب السطر (خطة 6.1)', () => {
  it('١.٢٥٠ كجم × ١٠٠ ج = ١٢٥ ج', () => {
    expect(lineTotal('kg', 1250, 10000)).toBe(12500);
  });

  it('١.٣٣٣ كجم × ٩٥.٥٠ ج = ١٢٧ ج', () => {
    expect(lineTotal('kg', 1333, 9550)).toBe(12700);
  });

  it('التقريب على السطر مش على الفاتورة: ٣ سطور × ١٠٠.٤', () => {
    // الصيغة المكتوبة (بند 4 و6.1) بتقرّب لأقرب جنيه: 100.4 → 100، فالمجموع 300.
    // الخطة كاتبها 303 في المثال — التعارض مسجل في تقرير القبول.
    const one = lineTotal('piece', 1, 10040);
    expect(one).toBe(10000);
    expect(one * 3).toBe(30000);
  });

  it('صنف بالعدد: ٣ × ٣٥.٥٠ = ١٠٧ ج (تقريب السطر)', () => {
    expect(lineTotal('piece', 3, 3550)).toBe(10700);
  });

  it('مجموع الفاتورة بيتجاهل المشال', () => {
    const lines = [
      { lineId: 'a', unit: 'kg' as const, qty: 1000, price: 12000 },
      { lineId: 'b', unit: 'kg' as const, qty: 500, price: 9000, removed: true },
      { lineId: 'c', unit: 'piece' as const, qty: 2, price: 2500 },
    ];
    expect(saleTotals(lines)).toBe(12000 + 5000);
    expect(linesCount(lines)).toBe(2);
  });

  it('إعادة ترتيب السطور ما بتغيّرش الإجمالي', () => {
    const lines = [
      { lineId: 'a', unit: 'kg' as const, qty: 333, price: 9550 },
      { lineId: 'b', unit: 'head' as const, qty: 1, price: 50000 },
    ];
    expect(saleTotals(lines)).toBe(saleTotals([...lines].reverse()));
  });
});

describe('البيع بالمبلغ', () => {
  it('«١٠٠ ج كبدة» بسعر ٦٠ ج/كجم = ١.٦٦٦ كجم', () => {
    expect(gramsForAmount(10000, 6000)).toBe(1666);
  });

  it('سعر صفر مرفوض', () => {
    expect(gramsForAmount(10000, 0)).toBeNull();
  });
});

describe('قراءة الكمية', () => {
  it('كيلو بكسور: 1.25 = 1250 جرام', () => {
    expect(parseQtyInput('1.25', 'kg')).toEqual({ ok: true, qty: 1250 });
  });

  it('أرقام عربية والفاصلة العشرية العربية بتتحول', () => {
    expect(parseQtyInput('١٫٢٥', 'kg')).toEqual({ ok: true, qty: 1250 });
  });

  it('القطعة عدد صحيح بس', () => {
    expect(parseQtyInput('3', 'piece')).toEqual({ ok: true, qty: 3 });
    expect(parseQtyInput('3.5', 'piece').ok).toBe(false);
  });

  it('الفاصلة الغامضة مرفوضة', () => {
    expect(parseQtyInput('12,5', 'kg').ok).toBe(false);
  });

  it('حدود الكمية', () => {
    expect(qtyOk('kg', 100000)).toBe(true);
    expect(qtyOk('kg', 100001)).toBe(false);
    expect(qtyOk('piece', 0)).toBe(false);
  });

  it('عرض الكمية بثلاث كسور للكيلو', () => {
    expect(formatQty('kg', 1250)).toBe('1.250');
    expect(formatQty('piece', 3)).toBe('3');
  });
});

describe('بصمة الأسطر (بند 2)', () => {
  it('SHA-256 للسلسلة الفاضية', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });

  it('سطر واحد: L1|1000|1250|0', () => {
    expect(digestPayload([{ lineId: 'L1', unit: 'kg', qty: 1000, price: 1250 }])).toBe(
      'L1|1000|1250|0',
    );
    expect(linesDigest([{ lineId: 'L1', unit: 'kg', qty: 1000, price: 1250 }]).slice(0, 16)).toBe(
      '334782e4eef591d5',
    );
  });

  it('سطرين مرتبين تصاعديًا', () => {
    const lines = [
      { lineId: 'L2', unit: 'kg' as const, qty: 500, price: 3000 },
      { lineId: 'L1', unit: 'kg' as const, qty: 1000, price: 1250 },
    ];
    expect(digestPayload(lines)).toBe('L1|1000|1250|0\nL2|500|3000|0');
    expect(linesDigest(lines).slice(0, 16)).toBe('caa9a69a66bf4d0b');
  });

  it('السطر المشال بيدخل بـ1', () => {
    expect(
      linesDigest([{ lineId: 'L1', unit: 'kg', qty: 1000, price: 1250, removed: true }]).slice(
        0,
        16,
      ),
    ).toBe('4c5d1d7e6b0c308f');
  });
});

describe('أرقام الفواتير (بند 7)', () => {
  it('الشكل: كود-YYMMDD-تسلسل', () => {
    expect(receiptNo('A1', '2026-12-25', 7)).toBe('A1-261225-0007');
    expect(RECEIPT_SHAPE.test(receiptNo('B12', '2026-01-02', 1))).toBe(true);
  });

  it('التسلسل التالي', () => {
    expect(nextSeq(null)).toBe(1);
    expect(nextSeq(41)).toBe(42);
  });

  it('تفكيك الرقم', () => {
    expect(parseReceiptNo('A1-261225-0007')).toEqual({
      code: 'A1',
      openedDate: '2026-12-25',
      seq: 7,
    });
    expect(parseReceiptNo('غلط')).toBeNull();
  });
});

describe('الدفع وحد الدين (بند 8)', () => {
  it('نقدي كامل', () => {
    expect(paymentSplit(12500, 12500)).toEqual({ paid: 12500, onCredit: 0 });
  });

  it('آجل كامل: دفع صفر مسموح', () => {
    expect(paymentSplit(12500, 0)).toEqual({ paid: 0, onCredit: 12500 });
  });

  it('جزئي', () => {
    expect(paymentSplit(12500, 5000)).toEqual({ paid: 5000, onCredit: 7500 });
  });

  it('المدفوع أكبر من الإجمالي مرفوض', () => {
    expect(paymentSplit(12500, 13000)).toBeNull();
  });

  it('الفكة للعرض بس', () => {
    expect(change(20000, 12500)).toBe(7500);
    expect(nextCashShortcut(12500)).toBe(20000);
  });

  it('حد الدين بصيغة الملزمة: الرصيد الصافي + الآجل', () => {
    expect(overLimit(5000, 6000, 10000)).toBe(true);
    expect(overLimit(-2000, 6000, 10000)).toBe(false);
    expect(overLimit(5000, 6000, null)).toBe(false);
  });
});

describe('التاريخ التجاري (قرار 2)', () => {
  it('فاتورة ٢٣:٥٩ اتقفلت ٠٠:٠١ بتتحسب اليوم الجديد', () => {
    const late = new Date('2026-12-24T21:59:00Z'); // 23:59 القاهرة
    const afterMidnight = new Date('2026-12-24T22:01:00Z'); // 00:01 القاهرة
    expect(businessDate(late)).toBe('2026-12-24');
    expect(businessDate(afterMidnight)).toBe('2026-12-25');
    expect(isSameBusinessDay(late, afterMidnight)).toBe(false);
  });

  it('انحراف التاريخ: يوم واحد مسموح، يومين مراجعة', () => {
    const performed = new Date('2026-12-25T10:00:00Z');
    expect(businessDateSkew('2026-12-26', performed)).toBe(1);
    expect(businessDateSkew('2026-12-27', performed)).toBe(2);
  });
});

describe('ملخص اليوم (بند 11)', () => {
  const date = '2026-12-25';
  it('المبيعات والنقدي والآجل والتحصيلات', () => {
    const summary = daySummary({
      date,
      sales: [
        { id: 's1', status: 'final', businessDate: date, total: 10000, onCredit: 3000 },
        { id: 's2', status: 'final', businessDate: date, total: 5000, onCredit: 0 },
        { id: 's3', status: 'open', businessDate: null, total: 0, onCredit: 0 },
        { id: 's4', status: 'void', businessDate: null, total: 0, onCredit: 0 },
      ],
      payments: [
        { amount: 7000, businessDate: date },
        { amount: 5000, businessDate: date },
        { amount: -2000, businessDate: date },
        { amount: 9000, businessDate: '2026-12-24' },
      ],
      ledger: [
        { amount: -4000, reason: 'collection', businessDate: date },
        { amount: 1000, reason: 'collection_void', businessDate: date },
        { amount: 3000, reason: 'sale_credit', businessDate: date },
      ],
    });
    expect(summary.salesTotal).toBe(15000);
    expect(summary.salesCount).toBe(2);
    expect(summary.cashTotal).toBe(12000);
    expect(summary.creditTotal).toBe(3000);
    expect(summary.cashReturns).toBe(-2000);
    expect(summary.collections).toBe(3000);
    expect(summary.openCount).toBe(1);
    expect(summary.voidCount).toBe(1);
  });

  it('فاتورة امبارح اتقفلت النهاردة بتتحسب النهاردة', () => {
    const summary = daySummary({
      date,
      sales: [{ id: 's1', status: 'final', businessDate: date, total: 8000, onCredit: 0 }],
      payments: [{ amount: 8000, businessDate: date }],
      ledger: [],
    });
    expect(summary.salesTotal).toBe(8000);
  });
});

describe('لوحة الأرقام (بند 6)', () => {
  it('الضغط والمسح', () => {
    let state = EMPTY_NUMPAD;
    for (const key of ['1', '.', '2', '5'] as const) state = press(state, key);
    expect(state.text).toBe('1.25');
    state = press(state, 'back');
    expect(state.text).toBe('1.2');
    state = press(state, 'clear');
    expect(state.text).toBe('');
  });

  it('فاصلة واحدة وصفر بادئ واحد', () => {
    let state = press(EMPTY_NUMPAD, '.');
    expect(state.text).toBe('0.');
    state = press(state, '.');
    expect(state.text).toBe('0.');
    expect(press({ text: '0' }, '5').text).toBe('5');
  });
});

/**
 * «الجهاز ليس للبيع» على جهاز المالك (30 ديسمبر 2026).
 *
 * `readDeviceCode` بتولّد كود مؤقت `POC-XXXX` لو مفيش كود محفوظ، وشاشة البيع
 * والسيرفر بيرفضوا الكود المؤقت. الاختبار بيثبت الحالتين اللي بوابة الجهاز في
 * `SalePage` بتفرّق بينهم: جهاز لسه ما اتسجّلش (رفض + طريق إعداد الجهاز)،
 * وجهاز مسجّل بكود بيع (البيع بيعدي).
 */
describe('بوابة الجهاز قبل البيع', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('جهاز جديد: الكود مؤقت، والبيع بيترفض برسالة «مش جهاز بيع»', () => {
    const code = readDeviceCode();
    expect(isPlaceholderCode(code)).toBe(true);
    expect(() => assertSaleDevice(code)).toThrow(SaleError);
    try {
      assertSaleDevice(code);
    } catch (error) {
      expect((error as SaleError).code).toBe('device_not_sale');
      // نفس الكود اللي شاشة البيع بتحوّله لنص — الرسالة اللي شافها المالك.
      expect(errorCodeKey(error)).toBe('saleErrDevice');
    }
    expect(t('saleErrDevice')).not.toBe('');
  });

  it('بعد تسجيل كود بيع: الكود مش مؤقت والبيع بيعدي', () => {
    saveDeviceCode('A1');
    const code = readDeviceCode();
    expect(code).toBe('A1');
    expect(isPlaceholderCode(code)).toBe(false);
    expect(() => assertSaleDevice(code)).not.toThrow();
  });

  it('أكواد البيع المسموحة كلها بتعدي (حرف + 1–3 أرقام)', () => {
    for (const code of ['A1', 'B12', 'Z99']) {
      expect(isPlaceholderCode(code)).toBe(false);
      expect(() => assertSaleDevice(code)).not.toThrow();
    }
  });

  it('المسح القسري بيرجّع الكود المؤقت، والرفض بيرجع معاه', () => {
    saveDeviceCode('B12');
    clearDeviceCode();
    const code = readDeviceCode();
    expect(isPlaceholderCode(code)).toBe(true);
    expect(() => assertSaleDevice(code)).toThrow(SaleError);
  });

  it('الكاشير على جهاز غير مسجل بياخد نفس الرفض، والبوابة بتقول طريق الإعداد', () => {
    // الفحص مش مربوط بدور: نفس الجهاز غير المسجّل = نفس الرفض للمالك والكاشير.
    const code = readDeviceCode();
    expect(() => assertSaleDevice(code)).toThrow(SaleError);
    // نص البوابة هو الطريق: تسجيل الجهاز (وللكاشير بيتبعت لموافقة المالك).
    expect(t('deviceGateTitle')).not.toBe('');
    expect(t('deviceGateHint')).toContain('سجّله');
    expect(t('devicePending')).not.toBe('');
  });
});
