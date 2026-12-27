/**
 * قايمة الموردين في المعرض البصري (المرحلة 5، بند 6): نفس `SuppliersList`
 * ببيانات ثابتة، فالشاشة بتتصوّر وتتفحص من غير قاعدة ولا جلسة.
 */
import { SuppliersList } from '../features/suppliers/SuppliersList';
import type { SupplierRow } from '../domain/suppliers';

const noop = () => undefined;

const demoSuppliers: SupplierRow[] = [
  {
    id: 's1',
    name: 'مزارع الدلتا للدواجن',
    phone: '01098765432',
    note: null,
    active: true,
    rev: 3,
    balance: 214000,
    paidNet: 1850000,
    lastActivity: '2026-12-26',
  },
  {
    id: 's2',
    name: 'علف وأدوية — الحاج سيد',
    phone: null,
    note: 'بيوصل الفجر',
    active: true,
    rev: 1,
    balance: -35000,
    paidNet: 420000,
    lastActivity: '2026-12-24',
  },
  {
    id: 's3',
    name: 'مورد قديم (موقوف)',
    phone: null,
    note: null,
    active: false,
    rev: 7,
    balance: 0,
    paidNet: 90000,
    lastActivity: '2026-09-01',
  },
];

export function SuppliersListDemo() {
  return (
    <div className="page">
      <section className="card">
        <h1 className="card__title">الموردين</h1>
        <p className="muted">القايمة بالمستحق وصافي المدفوع.</p>
      </section>
      <SuppliersList
        rows={demoSuppliers}
        canManage
        busy={false}
        confirmingId="s1"
        onEdit={noop}
        onConfirm={noop}
        onCancel={noop}
        onToggle={noop}
      />
    </div>
  );
}
