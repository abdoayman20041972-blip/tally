/** إضافة/تعديل مورد (بند 6): الاسم والتليفون والملاحظة، كله من `ui/`. */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import type { SupplierRow } from '../../domain/suppliers';

export interface SupplierFormValues {
  name: string;
  phone: string | null;
  note: string | null;
}

export interface SupplierFormProps {
  open: boolean;
  row: SupplierRow | null;
  busy: boolean;
  onClose: () => void;
  onSave: (values: SupplierFormValues) => void;
}

const PHONE_SHAPE = /^[0-9+][0-9 +()-]*$/;

export function SupplierForm({ open, row, busy, onClose, onSave }: SupplierFormProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(row?.name ?? '');
    setPhone(row?.phone ?? '');
    setNote(row?.note ?? '');
    setProblem(null);
  }, [open, row]);

  function submit() {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setProblem(t('suppliersNameRequired'));
      return;
    }
    const trimmedPhone = phone.trim();
    if (trimmedPhone && !PHONE_SHAPE.test(trimmedPhone)) {
      setProblem(t('suppliersPhoneBad'));
      return;
    }
    if (note.trim().length > 500) {
      setProblem(t('suppliersNoteLong'));
      return;
    }
    setProblem(null);
    // `null` في العقد معناها «سيب القيمة زي ما هي»، فمسح التليفون أو الملاحظة
    // بيتبعت كنص فاضي (`''`) والسيرفر بيحوّله `null` (جولة الفحص الخارجي، متوسط-5).
    onSave({
      name: trimmedName,
      phone: trimmedPhone,
      note: note.trim(),
    });
  }

  return (
    <Sheet
      open={open}
      title={row ? t('supplierFormEditTitle') : t('supplierFormAddTitle')}
      onClose={onClose}
      footer={
        <div className="row">
          <Button loading={busy} onClick={submit}>
            {t('suppliersSave')}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {t('suppliersCancel')}
          </Button>
        </div>
      }
    >
      <Field label={t('supplierName')} value={name} onChange={setName} maxLength={80} />
      <Field label={t('supplierPhone')} value={phone} onChange={setPhone} numeric maxLength={32} />
      <Field label={t('supplierNote')} value={note} onChange={setNote} maxLength={500} />
      {problem ? (
        <p className="tag tag--warning" role="alert">
          {problem}
        </p>
      ) : null}
    </Sheet>
  );
}
