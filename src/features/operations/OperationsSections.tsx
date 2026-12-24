/**
 * أقسام سجل العمليات: قسم لكل كاشير باسمه وعملياته تحته (قرار 23 ديسمبر).
 *
 * المكوّن ده عرض بس — مفيش قاعدة ولا شبكة — عشان يتختبر بالرندر المباشر
 * (زي NotesCard)، والحالة الفاضية تبقى متأكدة مش متوقعة.
 */
import { EmptyState } from '../../ui/EmptyState';
import { t } from '../../i18n/ar';
import type { OperationSection } from '../../domain/op-log-group';
import { formatOperationTime } from './operation-time';

export interface OperationsSectionsProps {
  sections: OperationSection[];
}

export function OperationsSections({ sections }: OperationsSectionsProps) {
  if (sections.length === 0) {
    return <EmptyState title={t('operationsEmpty')} hint={t('operationsEmptyHint')} />;
  }

  return (
    <>
      {sections.map((section) => (
        <section className="card" key={section.memberId ?? 'unknown-member'}>
          <h2 className="card__title">{section.name ?? t('operationsUnknownMember')}</h2>
          <ul className="list">
            {section.rows.map((row) => (
              <li className="list__row" key={row.id}>
                <span className="list__body">{row.summary ?? t('operationsNoSummary')}</span>
                <bdi className="muted list__time" dir="auto">
                  {formatOperationTime(row.at) ?? row.at}
                </bdi>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
