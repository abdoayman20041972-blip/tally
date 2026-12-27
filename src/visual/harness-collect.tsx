/**
 * ورقة التحصيل في المعرض البصري (المرحلة 3، بند 10): نفس `CollectSheet` بمصدر
 * تحصيلات ثابت، فالمعرض بيشتغل من غير قاعدة ولا جلسة.
 */
import { AdjustSheet } from '../features/customers/AdjustSheet';
import { CollectSheet } from '../features/customers/CollectSheet';
import type { CustomerRow } from '../domain/customers';
import type { LedgerRow } from '../data/repos/customer-ledger';

const demoCustomer: CustomerRow = {
  id: 'c1',
  name: 'أحمد محمود عبد الرحمن الطويل',
  phone: '01012345678',
  note: null,
  creditLimit: 50000,
  active: true,
  balance: 32500,
};

const demoCollections: LedgerRow[] = [
  {
    id: 'l1',
    customer_id: 'c1',
    amount: -15000,
    reason: 'collection',
    ref_id: null,
    reversed_ref_id: null,
    business_date: '2026-12-20',
    at: '2026-12-20T17:10:00Z',
    note: 'دفعة أولى',
  },
  {
    id: 'l2',
    customer_id: 'c1',
    amount: -5000,
    reason: 'collection',
    ref_id: null,
    reversed_ref_id: null,
    business_date: '2026-12-24',
    at: '2026-12-24T19:02:00Z',
    note: null,
  },
];

export function CollectDemo() {
  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">التحصيل</h1>
        <p className="muted">ورقة السداد زي ما الكاشير بيفتحها من شاشة العملاء.</p>
      </section>
      <CollectSheet
        open
        row={demoCustomer}
        canCollect
        canVoid
        onClose={() => undefined}
        onDone={() => undefined}
        fetchCollections={async () => demoCollections}
      />
    </div>
  );
}

/** تصحيح الرصيد الافتتاحي (بند 10، المالك بس) — نفس الورقة الحقيقية. */
export function AdjustDemo() {
  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">تصحيح رصيد</h1>
        <p className="muted">ورقة تصحيح الرصيد الافتتاحي زي ما المالك بيفتحها.</p>
      </section>
      <AdjustSheet
        open
        row={demoCustomer}
        openingAmount={20000}
        onClose={() => undefined}
        onDone={() => undefined}
      />
    </div>
  );
}
