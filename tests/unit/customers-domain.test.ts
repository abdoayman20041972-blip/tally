import { describe, expect, it } from 'vitest';
import {
  balanceSide,
  creditLimitState,
  customerTag,
  filterCustomers,
  matchesQuery,
  normalizeForSearch,
  openingCancelState,
  overLimit,
  sortCustomers,
  type CustomerRow,
} from '../../src/domain/customers';

function row(over: Partial<CustomerRow> = {}): CustomerRow {
  return {
    id: 'c1',
    name: 'عم صابر',
    phone: null,
    note: null,
    creditLimit: null,
    active: true,
    balance: 0,
    ...over,
  };
}

describe('رصيد العميل', () => {
  it('موجب = عليه، سالب = له، صفر = مسدد', () => {
    expect(balanceSide(12500)).toBe('owes');
    expect(balanceSide(-12500)).toBe('credit');
    expect(balanceSide(0)).toBe('settled');
  });
});

describe('حد الدين بتلات حالات', () => {
  it('null و0 ورقم موجب تلات حالات مختلفة مش تلات أرقام', () => {
    expect(creditLimitState(null)).toEqual({ kind: 'none' });
    expect(creditLimitState(0)).toEqual({ kind: 'zero' });
    expect(creditLimitState(50000)).toEqual({ kind: 'amount', piastres: 50000 });
  });

  it('«بلا حد» ما بتتعداش، و«من أول جنيه» أي دين بيعديها', () => {
    expect(overLimit(row({ creditLimit: null, balance: 999999 }))).toBe(false);
    expect(overLimit(row({ creditLimit: 0, balance: 1 }))).toBe(true);
    expect(overLimit(row({ creditLimit: 50000, balance: 50000 }))).toBe(false);
    expect(overLimit(row({ creditLimit: 50000, balance: 50001 }))).toBe(true);
  });
});

describe('البحث', () => {
  it('الألف والياء والتاء المربوطة والتشكيل ما بيفرقوش', () => {
    expect(normalizeForSearch('أحمد')).toBe(normalizeForSearch('احمد'));
    expect(normalizeForSearch('مصطفى')).toBe(normalizeForSearch('مصطفي'));
    expect(normalizeForSearch('فاطمة')).toBe(normalizeForSearch('فاطمه'));
    expect(normalizeForSearch('مُحَمَّد')).toBe(normalizeForSearch('محمد'));
  });

  it('الأرقام العربية بتتطابق مع الإنجليزية', () => {
    expect(normalizeForSearch('٠١٠٠١٢٣')).toBe('0100123');
    expect(matchesQuery(row({ phone: '01001234567' }), '٠١٠٠')).toBe(true);
  });

  it('البحث في الاسم والتليفون والملاحظة', () => {
    const customer = row({ name: 'حسن', phone: '0100', note: 'بقالة الشارع' });
    expect(matchesQuery(customer, 'حسن')).toBe(true);
    expect(matchesQuery(customer, '0100')).toBe(true);
    expect(matchesQuery(customer, 'الشارع')).toBe(true);
    expect(matchesQuery(customer, 'محمود')).toBe(false);
    expect(matchesQuery(customer, '   ')).toBe(true);
  });
});

describe('الترتيب', () => {
  const rows = [
    row({ id: 'a', name: 'ب', balance: 100 }),
    row({ id: 'b', name: 'أ', balance: 900 }),
    row({ id: 'c', name: 'ج', balance: 100 }),
  ];

  it('الأكثر ديناً افتراضي، والتعادل بالاسم', () => {
    expect(sortCustomers(rows).map((item) => item.id)).toEqual(['b', 'a', 'c']);
  });

  it('الترتيب بالاسم عند الطلب', () => {
    expect(sortCustomers(rows, 'name').map((item) => item.name)).toEqual(['أ', 'ب', 'ج']);
  });

  it('البحث والترتيب مع بعض', () => {
    const found = filterCustomers(rows, 'أ');
    expect(found.map((item) => item.id)).toEqual(['b']);
  });
});

describe('وسم الصف الواحد (تبسيط 1 يناير 2027)', () => {
  it('عميل عادي مسدَّد أو ليه ⇒ بلا وسم', () => {
    expect(customerTag(row({ creditLimit: 50000, balance: 0 }), false)).toBeNull();
    expect(customerTag(row({ creditLimit: 50000, balance: -5000 }), false)).toBeNull();
  });

  it('محاولة بانتظار موافقة المالك بتغلب أي وسم تاني', () => {
    const over = row({ creditLimit: 1000, balance: 5000, active: false });
    expect(customerTag(over, true)).toBe('locked');
  });

  it('تجاوز الحد قبل «متوقف»', () => {
    const both = row({ creditLimit: 1000, balance: 5000, active: false });
    expect(customerTag(both, false)).toBe('over');
  });

  it('المتوقف وسمه «متوقف»', () => {
    expect(customerTag(row({ creditLimit: 1000, balance: 500, active: false }), false)).toBe(
      'stopped',
    );
  });

  it('عليه دين بلا حد ⇒ «مدين بلا حد»، واللي ليه بلا حد ⇒ بلا وسم', () => {
    expect(customerTag(row({ creditLimit: null, balance: 700 }), false)).toBe('noLimit');
    expect(customerTag(row({ creditLimit: null, balance: -700 }), false)).toBeNull();
  });
});

describe('زر إلغاء الرصيد الافتتاحي', () => {
  it('مفيش قيد افتتاحي ⇒ مفيش زر إلغاء (زر التسجيل هو اللي بيظهر)', () => {
    expect(openingCancelState({ done: false, pending: false, cancellable: false })).toBe('none');
  });

  it('قيد افتتاحي لوحده ⇒ الزر ظاهر', () => {
    expect(openingCancelState({ done: true, pending: false, cancellable: true })).toBe('ready');
  });

  it('فيه إلغاء في الطابور ⇒ الزر بيتخفي ونص الانتظار يظهر', () => {
    expect(openingCancelState({ done: true, pending: true, cancellable: true })).toBe('pending');
  });

  it('على العميل قيود تانية ⇒ الزر بيتخفي والسبب يظهر بدل ما يدوس ويرجعله رفض', () => {
    expect(openingCancelState({ done: true, pending: false, cancellable: false })).toBe('locked');
  });
});
