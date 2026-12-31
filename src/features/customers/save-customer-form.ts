/**
 * حفظ نموذج العميل (إضافة أو تعديل) — مقسومة من `CustomersPage` عشان الملف
 * يفضل تحت حد الـ300 سطر.
 */
import { t } from '../../i18n/ar';
import { createCustomer, updateCustomer } from '../../data/repos/customers';
import type { CustomerFormValues } from './CustomerForm';
import type { CustomerRow } from '../../domain/customers';

export function saveCustomerForm(
  row: CustomerRow | null,
  values: CustomerFormValues,
  run: (key: string, work: () => Promise<unknown>, done: string) => void,
): void {
  if (row) {
    void run(
      'form',
      () => updateCustomer(row.id, { name: values.name, phone: values.phone, note: values.note }),
      t('customerUpdated'),
    );
    return;
  }
  void run(
    'form',
    () =>
      createCustomer({
        name: values.name,
        ...(values.phone === null ? {} : { phone: values.phone }),
        ...(values.note === null ? {} : { note: values.note }),
      }),
    t('customerAdded'),
  );
}
