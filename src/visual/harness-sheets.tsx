/**
 * أوراق المعرض البصري (بند 7 من المرحلة 7): فئات المصروفات ودفعة المورد.
 * المكوّنات دي بتاخد بياناتها كخواص، فبتترسم زي ما هي من غير قاعدة ولا جلسة.
 */
import { CategoriesSheet } from '../features/expenses/CategoriesSheet';
import { PaymentSheet } from '../features/suppliers/SupplierSheets';
import type { ExpenseCategoryRow } from '../data/repos/expenses';

const noop = () => undefined;

const demoCategories: ExpenseCategoryRow[] = [
  { id: 'c1', name: 'كهربا ومياه', active: true, rev: 1 },
  { id: 'c2', name: 'إيجار', active: true, rev: 1 },
  { id: 'c3', name: 'صيانة', active: false, rev: 2 },
];

export function CategoriesDemo() {
  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">فئات المصروفات</h1>
        <p className="muted">إضافة فئة وإيقاف/تفعيل.</p>
      </section>
      <CategoriesSheet
        open
        busy={false}
        categories={demoCategories}
        onClose={noop}
        onAdd={noop}
        onToggle={noop}
      />
    </div>
  );
}

export function PaymentDemo() {
  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">دفعة مورد</h1>
        <p className="muted">المبلغ والتاريخ والملاحظة.</p>
      </section>
      <PaymentSheet
        open
        busy={false}
        supplierId="s1"
        today="2026-12-27"
        onClose={noop}
        onSave={noop}
      />
    </div>
  );
}
