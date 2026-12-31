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
      <ul className="waste__list">
        {rows.map((row) => (
          <li className="waste-row" key={row.id}>
            <div className="waste-row__main">
              <span className="waste-row__name">{row.productName}</span>
              <span className="waste-row__date">{row.businessDate}</span>
              {row.kind === 'correction' ? (
                <span className="tag tag--muted">{t('wasteCorrect')}</span>
              ) : null}
            </div>
            <div className="waste-row__side">
              <span className="waste-row__label">{t('wasteNet')}</span>
              <span className="waste-row__qty">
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
              <div className="waste-row__actions">
                <Button variant="ghost" onClick={() => onCorrect(row)}>
                  {t('wasteCorrect')}
                </Button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
