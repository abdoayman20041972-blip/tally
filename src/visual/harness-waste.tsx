/**
 * الهالك في المعرض البصري (المرحلة 5، بند 8): نفس `WasteList` ببيانات ثابتة،
 * وصافي التصحيح محسوب بنفس دالة الدومين.
 */
import { WasteList } from '../features/waste/WasteList';
import { netByOrigin, type WasteRow } from '../data/repos/waste';
import { PageHead } from '../ui/PageHead';
import { t } from '../i18n/ar';

const noop = () => undefined;

const demoWaste: WasteRow[] = [
  {
    id: 'w1',
    productId: 'p1',
    productName: 'فراخ بيضاء',
    qty: 1500,
    unit: 'kg',
    kind: 'waste',
    correctionOf: null,
    businessDate: '2026-12-26',
    note: 'قطع نت',
    rev: 1,
  },
  {
    id: 'w2',
    productId: 'p1',
    productName: 'فراخ بيضاء',
    qty: -500,
    unit: 'kg',
    kind: 'correction',
    correctionOf: 'w1',
    businessDate: '2026-12-27',
    note: 'تصحيح',
    rev: 1,
  },
  {
    id: 'w3',
    productId: 'p2',
    productName: 'بطاطس',
    qty: 3,
    unit: 'piece',
    kind: 'waste',
    correctionOf: null,
    businessDate: '2026-12-25',
    note: null,
    rev: 1,
  },
];

export function WasteDemo() {
  return (
    <div className="page">
      <PageHead title={t('wasteTitle')} />
      <section className="card">
        <p className="muted">الصافي بعد التصحيح، والتصحيح للمالك.</p>
      </section>
      <WasteList rows={demoWaste} nets={netByOrigin(demoWaste)} canManage onCorrect={noop} />
    </div>
  );
}
