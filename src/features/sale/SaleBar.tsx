/**
 * الشريط السفلي الثابت في شاشة البيع (الاتجاه 1): الإجمالي على جهة البداية،
 * وزر الإتمام على جهة النهاية — على الموبايل واللابتوب.
 *
 * الإتمام بيفتح ورقة الدفع زي الأول (`SalePayment`): الدفع والعميل والآجل
 * كلهم هناك، فالشاشة دي ما بتغيّرش منطق الإتمام.
 */
import { Button } from '../../ui/Button';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';

export interface SaleBarProps {
  total: number;
  count: number;
  busy: boolean;
  onPay: () => void;
  /** قفل المراجعة: العملية مستنية قرار المالك، فالفاتورة ما تتقفلش من هنا (ع-6). */
  locked: boolean;
  /** الشريط مختفي لأن المستخدم بينزل بالسكرول (2 يناير 2027). */
  hidden?: boolean;
}

export function SaleBar({ total, count, busy, onPay, locked, hidden = false }: SaleBarProps) {
  return (
    <div className={hidden ? 'sale__bar sale__bar--hidden' : 'sale__bar'}>
      <div className="sale__bar-inner">
        <div className="sale__bar-total">
          <span className="sale__bar-label">{t('saleTotal')}</span>
          <span className="sale__bar-value">
            <MoneyText piastres={total} strong />
          </span>
        </div>
        <Button
          className="sale__bar-button"
          size="lg"
          onClick={onPay}
          disabled={busy || locked || count === 0}
        >
          {t('saleFinish')}
        </Button>
      </div>
    </div>
  );
}
