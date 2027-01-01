/**
 * تفاصيل الفاتورة داخل «الفواتير» (بند 10، 1 يناير 2027): صف عنوان فيه زر
 * الرجوع الموحّد بدل زر النص «← الفواتير» اللي كان بيقعد لوحده فوق الإيصال.
 *
 * الرجوع هنا مش تنقّل بين مسارات — الفاتورة المفتوحة حالة جوه الشاشة نفسها —
 * فالشاشة بتمرّر `onBack` بدل ما تسيب الزر يقرا المسار.
 */
import { PageHead } from '../../ui/PageHead';
import { t } from '../../i18n/ar';
import type { SaleLineRow, SaleRow } from '../../data/repos/sales';
import { ReceiptView } from './ReceiptView';

export interface InvoiceDetailProps {
  sale: SaleRow;
  lines: SaleLineRow[];
  customerName: string | null;
  canTakeOver: boolean;
  onBack: () => void;
  onTakeOver: () => void;
}

export function InvoiceDetail({
  sale,
  lines,
  customerName,
  canTakeOver,
  onBack,
  onTakeOver,
}: InvoiceDetailProps) {
  return (
    <div className="invoices">
      <PageHead title={t('invoicesTitle')} onBack={onBack} />
      <ReceiptView
        sale={sale}
        lines={lines}
        customerName={customerName}
        canTakeOver={canTakeOver}
        onTakeOver={onTakeOver}
      />
    </div>
  );
}
