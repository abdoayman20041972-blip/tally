/** تبويبات الفواتير المفتوحة (بند 7): رقم اليوم · الجهاز · الإجمالي. */
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import type { SaleRow } from '../../data/repos/sales';

export interface SaleTabsProps {
  sales: SaleRow[];
  activeId: string | null;
  onPick: (saleId: string) => void;
}

export function SaleTabs({ sales, activeId, onPick }: SaleTabsProps) {
  return (
    <div className="sale__tabs" role="tablist" aria-label={t('saleTitle')}>
      {sales.map((row) => (
        <button
          key={row.id}
          type="button"
          role="tab"
          aria-selected={row.id === activeId}
          className={`sale__tab ${row.id === activeId ? 'sale__tab--active' : ''}`.trim()}
          onClick={() => onPick(row.id)}
        >
          <span className="sale__tab-seq">{row.receipt_no.split('-').slice(-1)[0]}</span>
          <span className="sale__tab-device">{row.owner_device_code}</span>
          <MoneyText piastres={row.total} />
        </button>
      ))}
    </div>
  );
}
