/**
 * قايمة الهالك كمكوّن عرض (المرحلة 5، بند 8): الصفوف بصافي التصحيح، وزر
 * التصحيح للمالك. الشاشة (`WastePage`) بتقرا وبتكتب؛ المكوّن ده بيرسم بس.
 */
import { Button } from '../../ui/Button';
import { WeightText } from '../../ui/WeightText';
import { t } from '../../i18n/ar';
import type { WasteRow } from '../../data/repos/waste';
import { unitLabel } from './waste-units';

export interface WasteListProps {
  rows: WasteRow[];
  nets: Map<string, number>;
  canManage: boolean;
  onCorrect: (row: WasteRow) => void;
}

export function WasteList({ rows, nets, canManage, onCorrect }: WasteListProps) {
  return (
    <section className="card">
      <ul className="list">
        {rows.map((row) => (
          <li className="list__row list__row--wrap" key={row.id}>
            <div className="list__body">
              <span>{row.productName}</span>
              <span className="muted">{row.businessDate}</span>
              {row.kind === 'correction' ? <span className="chip">{t('wasteCorrect')}</span> : null}
              <span className="muted">
                {t('wasteNet')}:{' '}
                {row.unit === 'kg' ? (
                  <WeightText
                    grams={row.kind === 'waste' ? (nets.get(row.id) ?? row.qty) : row.qty}
                  />
                ) : (
                  <>
                    {row.kind === 'waste' ? (nets.get(row.id) ?? row.qty) : row.qty}{' '}
                    {unitLabel(row.unit)}
                  </>
                )}
              </span>
            </div>
            {canManage && row.kind === 'waste' ? (
              <Button variant="ghost" onClick={() => onCorrect(row)}>
                {t('wasteCorrect')}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
