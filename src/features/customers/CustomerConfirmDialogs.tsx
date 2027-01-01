/**
 * حوارات التأكيد على شاشة العملاء، مقسومة من `CustomersPage` عشان الملف يفضل
 * تحت حد الـ300 سطر (قاعدة 15.1) — نفس الحوارين بالحرف، مفيش تغيير في النص
 * ولا في الشرط.
 */
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { t } from '../../i18n/ar';
import { formatMoney } from '../../domain/money';
import { balanceSide, type CustomerRow } from '../../domain/customers';
import { balanceSideText } from './customer-text';

export interface StopCustomerDialogProps {
  row: CustomerRow | null;
  onClose: () => void;
  onConfirm: (row: CustomerRow) => void;
}

/** إيقاف العميل أو تفعيله: «الإيقاف ليس حذفًا» — يبقى العميل ودفتره. */
export function StopCustomerDialog({ row, onClose, onConfirm }: StopCustomerDialogProps) {
  const resuming = row?.active === false;
  return (
    <Dialog
      open={row !== null}
      title={resuming ? t('customerResumeTitle') : t('customerStopTitle')}
      onClose={onClose}
      actions={
        <div className="row">
          <Button
            variant={resuming ? 'primary' : 'danger'}
            onClick={() => {
              if (!row) return;
              onClose();
              onConfirm(row);
            }}
          >
            {resuming ? t('customerResumeConfirm') : t('customerStopConfirm')}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {t('customerCancel')}
          </Button>
        </div>
      }
    >
      <p className="muted">{resuming ? t('customerResumeBody') : t('customerStopBody')}</p>
    </Dialog>
  );
}

export interface CancelOpeningDialogProps {
  row: CustomerRow | null;
  onClose: () => void;
  onConfirm: (row: CustomerRow) => void;
}

/**
 * إلغاء الرصيد الافتتاحي: مسح للقيد عشان يتكتب من جديد صح. التأكيد بيقول
 * الحقيقة — مسح مش قيد تصحيح — والشرط (مفيش قيود تانية) مكتوب.
 */
export function CancelOpeningDialog({ row, onClose, onConfirm }: CancelOpeningDialogProps) {
  return (
    <Dialog
      open={row !== null}
      title={t('openingCancelTitle')}
      onClose={onClose}
      actions={
        <div className="row">
          <Button
            variant="danger"
            onClick={() => {
              if (!row) return;
              onClose();
              onConfirm(row);
            }}
          >
            {t('openingCancelConfirm')}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {t('customerCancel')}
          </Button>
        </div>
      }
    >
      <p className="muted">
        {t('openingCancelBody', {
          name: row?.name ?? '',
          amount: formatMoney(Math.abs(row?.balance ?? 0)),
          side: balanceSideText(balanceSide(row?.balance ?? 0)),
        })}
      </p>
    </Dialog>
  );
}
