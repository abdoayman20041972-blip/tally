/**
 * تحذير حذف العميل (0092): ورقة تأكيد بعد زرار «حذف».
 *
 * النص بيسمّي العميل بالاسم وبقول صريح إن الحذف نهائي ومش هينفع يترجع، وبيشرح
 * إن «إيقاف» هو البديل لعميل عنده تاريخ. الزرار الأحمر مكتوب «حذف نهائي» مش
 * «موافق» — الكلمة نفسها جزء من التحذير.
 */
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { t } from '../../i18n/ar';

export interface DeleteCustomerDialogProps {
  /** العميل اللي بيتحذف، أو null والورقة مقفولة. */
  name: string | null;
  busy: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function DeleteCustomerDialog({
  name,
  busy,
  onClose,
  onConfirm,
}: DeleteCustomerDialogProps) {
  return (
    <Dialog
      open={name !== null}
      title={t('customerDeleteTitle')}
      onClose={onClose}
      actions={
        <div className="row">
          <Button variant="danger" loading={busy} onClick={onConfirm}>
            {t('customerDeleteConfirm')}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {t('customerCancel')}
          </Button>
        </div>
      }
    >
      <p className="muted">{t('customerDeleteBody', { name: name ?? '' })}</p>
    </Dialog>
  );
}
