/**
 * قايمة الموردين كمكوّن عرض (المرحلة 5، بند 6): الرصيد وصافي المدفوع، والتعديل
 * والإيقاف للمالك. الشاشة (`SuppliersPage`) بتقرا وبتكتب؛ المكوّن ده بيرسم بس،
 * فالمعرض البصري بيرسمه ببيانات ثابتة (بند 7 من المرحلة 7).
 */
import { Link } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { Confirm } from '../../ui/Confirm';
import { MoneyText } from '../../ui/MoneyText';
import { t } from '../../i18n/ar';
import { balanceState, type SupplierRow } from '../../domain/suppliers';
import { balanceLabelKey } from './supplier-balance-text';

export interface SuppliersListProps {
  rows: SupplierRow[];
  canManage: boolean;
  busy: boolean;
  confirmingId: string | null;
  onEdit: (row: SupplierRow) => void;
  onConfirm: (row: SupplierRow) => void;
  onCancel: () => void;
  onToggle: (row: SupplierRow) => void;
}

export function SuppliersList({
  rows,
  canManage,
  busy,
  confirmingId,
  onEdit,
  onConfirm,
  onCancel,
  onToggle,
}: SuppliersListProps) {
  return (
    <section className="card">
      <ul className="list">
        {rows.map((row) => {
          const state = balanceState(row.balance);
          return (
            <li className="supplier-row" key={row.id}>
              <div className="supplier-row__head">
                <Link className="supplier-row__name" to={`/suppliers/${row.id}`}>
                  {row.name}
                </Link>
                {row.active ? null : (
                  <span className="tag tag--muted">{t('suppliersInactive')}</span>
                )}
              </div>
              <div className="supplier-row__balance">
                <span className="stat__label">{t(balanceLabelKey(state))}</span>
                <MoneyText piastres={row.balance} strong />
              </div>
              <span className="supplier-row__paid">
                {t('suppliersPaidNet')}: <MoneyText piastres={row.paidNet} />
              </span>
              <div className="supplier-row__actions">
                <Link className="link" to={`/suppliers/${row.id}`}>
                  {t('suppliersStatement')}
                </Link>
                {canManage ? (
                  <>
                    <Button variant="ghost" onClick={() => onEdit(row)}>
                      {t('suppliersEdit')}
                    </Button>
                    <Button variant="ghost" onClick={() => onConfirm(row)}>
                      {row.active ? t('suppliersDeactivate') : t('suppliersActivate')}
                    </Button>
                  </>
                ) : null}
              </div>
              {confirmingId === row.id ? (
                <Confirm
                  confirmLabel={
                    row.active ? t('supplierDeactivateConfirm') : t('suppliersActivate')
                  }
                  cancelLabel={t('suppliersCancel')}
                  busy={busy}
                  onConfirm={() => onToggle(row)}
                  onCancel={onCancel}
                >
                  {row.active ? t('supplierDeactivateBody') : t('supplierResumeBody')}
                </Confirm>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
