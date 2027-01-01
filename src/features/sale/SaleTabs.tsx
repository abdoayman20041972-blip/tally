/** تبويبات الفواتير المفتوحة (بند 7): رقم اليوم · الجهاز · الإجمالي.
 *
 * التمييز الذهبي للفاتورة الحالية اتشال من هنا (طلب المستخدم، 1 يناير 2027):
 * الشريحة النشطة بقت هادية، والتمييز بقى مؤشر صغير جوه كارت الإدخال.
 * والتاريخ بيظهر على الشريحة لو الفاتورة مش من النهاردة — الترقيم يومي،
 * ففاتورتين من يومين مختلفين بياخدوا نفس التسلسل وبيبانوا نفس الرقم.
 */
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import { businessDate } from '../../domain/day-report';
import type { SaleRow } from '../../data/repos/sales';

export interface SaleTabsProps {
  sales: SaleRow[];
  activeId: string | null;
  onPick: (saleId: string) => void;
}

/** «0002» من رقم الفاتورة الكامل `{جهاز}-{YYMMDD}-{تسلسل}`. */
export function receiptSeq(receiptNo: string): string {
  return receiptNo.split('-').slice(-1)[0] ?? '';
}

/** «31/12» من تاريخ الفتح `YYYY-MM-DD`. */
export function receiptDay(openedDate: string | null): string {
  if (!openedDate) return '';
  const [, month = '', day = ''] = openedDate.split('-');
  return `${day}/${month}`;
}

export function SaleTabs({ sales, activeId, onPick }: SaleTabsProps) {
  const today = businessDate(new Date());

  return (
    <div className="sale__tabs" role="tablist" aria-label={t('saleTitle')}>
      {sales.map((row) => (
        <button
          key={row.id}
          type="button"
          role="tab"
          aria-selected={row.id === activeId}
          className={`sale__tab ${row.id === activeId ? 'sale__tab--active' : ''}`.trim()}
          title={row.receipt_no}
          onClick={() => onPick(row.id)}
        >
          <span className="sale__tab-seq">{receiptSeq(row.receipt_no)}</span>
          <span className="sale__tab-device">{row.owner_device_code}</span>
          {row.opened_date && row.opened_date !== today ? (
            <span className="sale__tab-date">{receiptDay(row.opened_date)}</span>
          ) : null}
          <MoneyText piastres={row.total} />
        </button>
      ))}
    </div>
  );
}
