/**
 * الخط الزمني للفاتورة (بند 8): rev 1 ثم كل تعديل، ومين عمله وإمتى.
 * الكاشير الممنوح `full_edit_history` بيشوف تاريخ فواتيره هو (الحسم على السيرفر).
 */
import { useEffect, useState } from 'react';
import { EmptyState } from '../../ui/EmptyState';
import { Loading } from '../../ui/Loading';
import { t } from '../../i18n/ar';
import { formatOperationTime } from '../operations/operation-time';
import { saleRevisions, type SaleRevision } from '../../data/repos/sales';

export function SaleHistory({ saleId }: { saleId: string }) {
  const [rows, setRows] = useState<SaleRevision[] | null>(null);

  useEffect(() => {
    let alive = true;
    void saleRevisions(saleId).then((list) => {
      if (alive) setRows(list);
    });
    return () => {
      alive = false;
    };
  }, [saleId]);

  if (rows === null) return <Loading rows={2} />;
  if (rows.length === 0) return <EmptyState title={t('saleHistoryEmpty')} />;

  return (
    <ol className="history">
      {rows.map((row) => (
        <li key={row.id} className="history__row">
          <span className="history__rev">
            {t('saleHistoryRev')} {row.rev}
          </span>
          <span className="history__action">{row.action ?? ''}</span>
          <span className="history__time">{formatOperationTime(row.at) ?? row.at}</span>
        </li>
      ))}
    </ol>
  );
}
