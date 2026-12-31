/**
 * أقسام سجل العمليات: قسم لكل كاشير باسمه وعملياته تحته (قرار 23 ديسمبر).
 *
 * المكوّن ده عرض بس، مفيش قاعدة ولا شبكة، عشان يتختبر بالرندر المباشر (زي
 * NotesCard)، والحالة الفاضية تبقى متأكدة مش متوقعة.
 *
 * صف `set_prices` بيفتح ورقة تفاصيل من `flags` (خطة المرحلة 3، سطر 204): كل
 * صنف فيها بيودي لأسعار اليوم وهو مميز. التنقّل نفسه بره المكوّن
 * (`onOpenProduct`) عشان الرندر المباشر يشتغل من غير راوتر.
 */
import { useState } from 'react';
import { EmptyState } from '../../ui/EmptyState';
import { MoneyText } from '../../ui/MoneyText';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import { parsePriceBatch, type PriceBatchDetail } from '../../domain/op-log-flags';
import type { OperationRow, OperationSection } from '../../domain/op-log-group';
import { formatOperationTime } from './operation-time';

export interface OperationsSectionsProps {
  sections: OperationSection[];
  /** فتح صنف في أسعار اليوم (بيمشي من الصفحة، مش من هنا). */
  onOpenProduct?: (productId: string) => void;
}

/** اسم الوحدة للعرض (نفس مفاتيح شاشة الأصناف). */
function unitLabel(unit: string): string {
  if (unit === 'kg') return t('unitKgLabel');
  if (unit === 'head') return t('unitHeadLabel');
  return t('unitPieceLabel');
}

function detailOf(row: OperationRow): PriceBatchDetail | null {
  if (row.kind !== 'set_prices') return null;
  return parsePriceBatch(row.flags);
}

export function OperationsSections({ sections, onOpenProduct }: OperationsSectionsProps) {
  const [detail, setDetail] = useState<PriceBatchDetail | null>(null);

  if (sections.length === 0) {
    return <EmptyState title={t('operationsEmpty')} hint={t('operationsEmptyHint')} />;
  }

  return (
    <>
      {sections.map((section) => (
        <section className="card" key={section.memberId ?? 'unknown-member'}>
          <h2 className="card__title">{section.name ?? t('operationsUnknownMember')}</h2>
          <ul className="list">
            {section.rows.map((row) => {
              const batch = detailOf(row);
              const label = row.summary ?? t('operationsNoSummary');
              return (
                <li className="list__row" key={row.id}>
                  {batch ? (
                    <button
                      type="button"
                      className="list__body op-detail__open"
                      onClick={() => setDetail(batch)}
                    >
                      {label}
                      <span className="op-detail__hint">{t('operationsPricesOpen')}</span>
                    </button>
                  ) : (
                    <span className="list__body">{label}</span>
                  )}
                  <bdi className="muted list__time" dir="auto">
                    {formatOperationTime(row.at) ?? row.at}
                  </bdi>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <Sheet
        open={detail !== null}
        title={t('operationsPricesTitle')}
        onClose={() => setDetail(null)}
      >
        {detail ? (
          <>
            <p className="muted op-detail__count">
              {t('operationsPricesCount', { changed: detail.changed, count: detail.count })}
            </p>
            <ul className="op-detail__list">
              {detail.items.map((item) => (
                <li className="op-detail__item" key={item.productId}>
                  <button
                    type="button"
                    className="op-detail__row"
                    onClick={() => {
                      setDetail(null);
                      onOpenProduct?.(item.productId);
                    }}
                    disabled={!onOpenProduct}
                  >
                    <span className="op-detail__name">{item.name}</span>
                    <span className="op-detail__qty">{unitLabel(item.unit)}</span>
                    <span className="op-detail__prices">
                      <MoneyText piastres={item.oldPrice} />
                      <span aria-hidden="true">←</span>
                      <MoneyText piastres={item.newPrice} strong />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </Sheet>
    </>
  );
}
