/**
 * قايمة الموردين كمكوّن عرض (المرحلة 5، بند 6): الرصيد وصافي المدفوع، والتعديل
 * والإيقاف للمالك. الشاشة (`SuppliersPage`) بتقرا وبتكتب؛ المكوّن ده بيرسم بس،
 * فالمعرض البصري بيرسمه ببيانات ثابتة (بند 7 من المرحلة 7).
 */
import { Link } from 'react-router-dom';
import { Button } from '../../ui/Button';
import { Confirm } from '../../ui/Confirm';
import { MoneyText } from '../../ui/MoneyText';
import { t, type Messages } from '../../i18n/ar';
import { balanceState, type SupplierRow } from '../../domain/suppliers';

/** مفتاح نص حالة الرصيد — الشاشة بتعرض «علينا» أو «لينا عنده» أو «مسدد». */
export function balanceLabelKey(state: 'due' | 'credit' | 'settled'): keyof Messages {
  if (state === 'due') return 'suppliersBalanceDue';
  if (state === 'credit') return 'suppliersBalanceCredit';
  return 'suppliersBalanceSettled';
}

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
            <li className="list__row list__row--wrap" key={row.id}>
              <div className="list__body">
                <Link className="link" to={`/suppliers/${row.id}`}>
                  {row.name}
                </Link>
                {row.active ? null : <span className="chip">{t('suppliersInactive')}</span>}
                <div className="customers__tags">
                  <MoneyText piastres={row.balance} suffix={t(balanceLabelKey(state))} />
                  <span className="muted">
                    {t('suppliersPaidNet')}: <MoneyText piastres={row.paidNet} />
                  </span>
                </div>
              </div>
              <div className="row">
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
