/**
 * الشريط السفلي الثابت على الموبايل (بند 6): الملخص بيفتح ورقة فيها الأسطر
 * والملاحظة والإتمام.
 */
import { Button } from '../../ui/Button';
import { MoneyText } from '../../ui/MoneyText';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import { formatMoney } from '../../domain/money';
import type { SaleLineRow } from '../../data/repos/sales';

export interface SaleMobileBarProps {
  count: number;
  total: number;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  lines: SaleLineRow[];
  note: string;
  onNote: (value: string) => void;
  onSaveNote: () => void;
  onPay: () => void;
  /** قفل المراجعة: العملية مستنية قرار المالك، فالفاتورة ما تتقفلش من هنا (ع-6). */
  locked: boolean;
}

export function SaleMobileBar({
  count,
  total,
  open,
  onOpen,
  onClose,
  lines,
  note,
  onNote,
  onSaveNote,
  onPay,
  locked,
}: SaleMobileBarProps) {
  return (
    <>
      <div className="sale__bar">
        <button type="button" className="sale__bar-button" onClick={onOpen}>
          <span>{t('saleSummaryBar', { count, total: formatMoney(total) })}</span>
        </button>
      </div>

      <Sheet open={open} title={t('saleLines')} onClose={onClose}>
        <ul className="sale__lines">
          {lines.map((line) => (
            <li key={line.id} className="sale__line">
              <span className="sale__line-name">{line.name_snapshot}</span>
              <MoneyText piastres={line.line_total} />
            </li>
          ))}
        </ul>
        <label className="sale__note">
          <span>{t('saleNote')}</span>
          <textarea
            disabled={locked}
            value={note}
            maxLength={500}
            onChange={(event) => onNote(event.target.value)}
            onBlur={onSaveNote}
          />
        </label>
        {locked ? (
          <p className="sale__message" role="status">
            {t('saleUnderReview')}
          </p>
        ) : null}
        <Button onClick={onPay} disabled={lines.length === 0 || locked}>
          {t('saleFinish')}
        </Button>
      </Sheet>
    </>
  );
}
