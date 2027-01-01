/**
 * عمود الفاتورة في شاشة البيع — الاتجاه 1 (1 يناير 2027).
 *
 * رأس فيه «الفاتورة» وعدد الأصناف، وصف العميل، والأسطر (صف واحد على الموبايل
 * وجدول بخمسة أعمدة على اللابتوب زي الموك-أب)، والملاحظة، وإلغاء الفاتورة.
 * الإجمالي وأزرار الحفظ اتنقلوا للشريط السفلي الثابت (`SaleBar`).
 *
 * عرض بس — الحالة والكتابة في `SaleScreen`.
 */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import { formatMoney } from '../../domain/money';
import { formatQty } from '../../domain/sale';
import type { SaleLineRow } from '../../data/repos/sales';
import { unitLabel } from './unit-label';

export interface SaleInvoiceColumnProps {
  lines: SaleLineRow[];
  /** رقم الفاتورة في اليوم «1» وتاريخ فتحها مقروء «الجمعة 1 يناير 2027». */
  invoiceNo: string | null;
  invoiceDate: string;
  /** الرقم المرجعي الكامل `P56-270101-0001` — بيتعرض صغير تحت العنوان. */
  invoiceRef: string;
  locked: boolean;
  busy: boolean;
  undo: { lineId: string; name: string } | null;
  onRemove: (line: SaleLineRow) => void;
  onUndo: () => void;
  note: string;
  onNote: (value: string) => void;
  onSaveNote: () => void;
  onVoid: () => void;
}

/** عدد الأصناف بصيغة عربية سليمة (1 صنف، صنفان، 3 أصناف، 11 صنفًا). */
function itemsLabel(count: number): string {
  if (count === 1) return t('saleItemsOne');
  if (count === 2) return t('saleItemsTwo');
  if (count >= 3 && count <= 10) return t('saleItemsFew', { count });
  return t('saleItemsMany', { count });
}

export function SaleInvoiceColumn({
  lines,
  invoiceNo,
  invoiceDate,
  invoiceRef,
  locked,
  busy,
  undo,
  onRemove,
  onUndo,
  note,
  onNote,
  onSaveNote,
  onVoid,
}: SaleInvoiceColumnProps) {
  // إلغاء الفاتورة بخطوتين: أول ضغطة بتسلّح، والتانية بتنفّذ (ع-12).
  const [askVoid, setAskVoid] = useState(false);
  // أي تغيير في عدد الأسطر بيلغي التسليح، فما بتبقاش ضغطة واحدة على فاتورة تانية.
  useEffect(() => setAskVoid(false), [lines.length]);

  return (
    <section className="sale__invoice" aria-label={t('saleInvoice')}>
      <header className="sale__invoice-head">
        <h2 className="sale__invoice-title">
          {invoiceNo ? t('saleInvoiceNo', { no: invoiceNo }) : t('saleInvoice')}
        </h2>
        <span className="sale__invoice-count">{itemsLabel(lines.length)}</span>
      </header>

      {/* اليوم/الشهر/السنة ورقم اليوم مقروئين، والرقم المخزّن صغير تحتهم. */}
      {invoiceDate ? <p className="sale__invoice-date">{invoiceDate}</p> : null}
      {invoiceRef ? (
        <p className="sale__invoice-ref">
          <bdi dir="ltr">{invoiceRef}</bdi>
        </p>
      ) : null}

      {locked ? <p className="sale__locked">{t('saleLockedHint')}</p> : null}

      {lines.length === 0 ? (
        <p className="sale__lines-empty">{t('saleLinesEmpty')}</p>
      ) : (
        <>
          <div className="sale__lines-head" aria-hidden="true">
            <span>{t('saleProduct')}</span>
            <span>{t('saleLineQty')}</span>
            <span>{t('saleLineUnit')}</span>
            <span>{t('saleLinePrice')}</span>
            <span>{t('saleLineTotal')}</span>
          </div>
          <ul className="sale__lines">
            {lines.map((line) => (
              <li key={line.id} className="sale__line">
                <span className="sale__line-name">{line.name_snapshot}</span>
                <span className="sale__line-qty">
                  <bdi dir="ltr">{formatQty(line.unit, line.qty)}</bdi>
                </span>
                <span className="sale__line-unit">{unitLabel(line.unit)}</span>
                <span className="sale__line-price">
                  <bdi dir="ltr">{formatMoney(line.price_snapshot)}</bdi>
                </span>
                <MoneyText piastres={line.line_total} className="sale__line-total" />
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
        </>
      )}

      {undo ? (
        <div className="sale__undo" role="status">
          <span>{undo.name}</span>
          <Button variant="ghost" onClick={onUndo}>
            {t('saleUndo')}
          </Button>
        </div>
      ) : null}

      <input
        className="sale__note-input"
        value={note}
        maxLength={500}
        placeholder={t('saleNotePlaceholder')}
        aria-label={t('saleNote')}
        onChange={(event) => onNote(event.target.value)}
        onBlur={onSaveNote}
        disabled={locked}
      />

      <div className="sale__invoice-foot">
        <Button
          variant="ghost"
          onClick={() => (askVoid ? onVoid() : setAskVoid(true))}
          disabled={busy || locked}
        >
          {askVoid ? t('saleVoidConfirm') : t('saleVoid')}
        </Button>
      </div>
    </section>
  );
}
