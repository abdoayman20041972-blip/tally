/**
 * عمود الفاتورة في شاشة البيع (بند 6): الأسطر، الـUndo، الملاحظة، الإجمالي،
 * والإتمام/الإلغاء. عرض بس — الحالة والكتابة في `SaleScreen`.
 */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import { formatMoney } from '../../domain/money';
import { formatQty } from '../../domain/sale';
import type { SaleLineRow } from '../../data/repos/sales';
import type { CustomerRow } from '../../domain/customers';

export interface SaleInvoiceColumnProps {
  lines: SaleLineRow[];
  customer: CustomerRow | null;
  onPickCustomer: () => void;
  locked: boolean;
  busy: boolean;
  undo: { lineId: string; name: string } | null;
  onRemove: (line: SaleLineRow) => void;
  onUndo: () => void;
  note: string;
  onNote: (value: string) => void;
  onSaveNote: () => void;
  total: number;
  onVoid: () => void;
  onPay: () => void;
}

export function SaleInvoiceColumn({
  lines,
  customer,
  onPickCustomer,
  locked,
  busy,
  undo,
  onRemove,
  onUndo,
  note,
  onNote,
  onSaveNote,
  total,
  onVoid,
  onPay,
}: SaleInvoiceColumnProps) {
  // إلغاء الفاتورة بخطوتين: أول ضغطة بتسلّح، والتانية بتنفّذ (ع-12).
  const [askVoid, setAskVoid] = useState(false);
  // أي تغيير في إجمالي الفاتورة بيلغي التسليح، فما بتبقاش ضغطة واحدة على فاتورة تانية.
  useEffect(() => setAskVoid(false), [total]);

  return (
    <section className="sale__invoice" aria-label={t('saleLines')}>
      {locked ? <p className="sale__locked">{t('saleLockedHint')}</p> : null}
      <button
        type="button"
        className="sale__customer"
        onClick={onPickCustomer}
        disabled={busy || locked}
      >
        <span className="sale__customer-name">
          {customer ? customer.name : t('saleNoCustomer')}
        </span>
        <span className="sale__customer-hint">{t('salePickCustomer')}</span>
      </button>
      {lines.length === 0 ? (
        <p className="sale__lines-empty">{t('saleLinesEmpty')}</p>
      ) : (
        <ul className="sale__lines">
          {lines.map((line) => (
            <li key={line.id} className="sale__line">
              <span className="sale__line-name">{line.name_snapshot}</span>
              <span className="sale__line-qty">
                <bdi dir="ltr">
                  {formatQty(line.unit, line.qty)} × {formatMoney(line.price_snapshot)}
                </bdi>
              </span>
              <MoneyText piastres={line.line_total} />
              <button
                type="button"
                className="sale__line-remove"
                onClick={() => onRemove(line)}
                disabled={busy || locked}
                aria-label={`${t('saleRemove')} ${line.name_snapshot}`}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      {undo ? (
        <div className="sale__undo" role="status">
          <span>{undo.name}</span>
          <Button variant="ghost" onClick={onUndo}>
            {t('saleUndo')}
          </Button>
        </div>
      ) : null}

      <label className="sale__note">
        <span>{t('saleNote')}</span>
        <textarea
          value={note}
          maxLength={500}
          placeholder={t('saleNotePlaceholder')}
          onChange={(event) => onNote(event.target.value)}
          onBlur={onSaveNote}
          disabled={locked}
        />
      </label>

      <div className="sale__total">
        <span>{t('saleTotal')}</span>
        <MoneyText piastres={total} strong />
      </div>

      <div className="sale__actions">
        <Button
          variant="ghost"
          onClick={() => (askVoid ? onVoid() : setAskVoid(true))}
          disabled={busy || locked}
        >
          {askVoid ? t('saleVoidConfirm') : t('saleVoid')}
        </Button>
        <Button size="lg" onClick={onPay} disabled={busy || locked || lines.length === 0}>
          {t('saleFinish')}
        </Button>
      </div>
    </section>
  );
}
