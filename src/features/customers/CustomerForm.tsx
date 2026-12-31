/** إضافة/تعديل عميل (بند 8): الاسم والتليفون والملاحظة، كله من `ui/`. */
import { useEffect, useState } from 'react';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Sheet } from '../../ui/Sheet';
import { t } from '../../i18n/ar';
import type { CustomerRow } from '../../domain/customers';

export interface CustomerFormValues {
  name: string;
  phone: string | null;
  note: string | null;
}

export interface CustomerFormProps {
  open: boolean;
  row: CustomerRow | null;
  busy: boolean;
  onClose: () => void;
  onSave: (values: CustomerFormValues) => void;
}

const PHONE_SHAPE = /^[0-9+][0-9 +()-]*$/;

export function CustomerForm({ open, row, busy, onClose, onSave }: CustomerFormProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  // كل ما الورقة تتفتح على عميل تاني، الحقول تبدأ من قيمه.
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
      setProblem(t('customerNameRequired'));
      return;
    }
    const trimmedPhone = phone.trim();
    if (trimmedPhone && !PHONE_SHAPE.test(trimmedPhone)) {
      setProblem(t('customerPhoneBad'));
      return;
    }
    if (note.trim().length > 500) {
      setProblem(t('customerNoteLong'));
      return;
    }
    setProblem(null);
    onSave({
      name: trimmedName,
      // null = امسح القيمة على السيرفر (المفتاح الغايب معناه «سيبها»).
      phone: trimmedPhone === '' ? null : trimmedPhone,
      note: note.trim() === '' ? null : note.trim(),
    });
  }

  return (
    <Sheet
      open={open}
      title={row ? t('customerFormEditTitle') : t('customerFormAddTitle')}
      onClose={onClose}
      footer={
        <div className="row">
          <Button loading={busy} onClick={submit}>
            {t('customerSave')}
          </Button>
          <Button variant="ghost" onClick={onClose}>
            {t('customerCancel')}
          </Button>
        </div>
      }
    >
      <Field label={t('customerName')} value={name} onChange={setName} maxLength={80} />
      <Field
        label={t('customerPhoneLabel')}
        value={phone}
        onChange={setPhone}
        numeric
        maxLength={32}
      />
      <Field label={t('customerNote')} value={note} onChange={setNote} maxLength={500} />
      {problem ? (
        <p className="tag tag--warning" role="alert">
          {problem}
        </p>
      ) : null}
    </Sheet>
  );
}
