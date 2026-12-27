/**
 * ورقة الدفع في شاشة البيع: بتفتح على إجمالي الورقة، والتأكيد بيروح لصاحب
 * الشاشة (اللي بيعرف يتعامل مع أخطاء البوابة).
 */
import { PaymentSheet, type PaymentResult } from './PaymentSheet';
import type { CustomerRow } from '../../domain/customers';
import type { SaleRow } from '../../data/repos/sales';

export interface SalePaymentProps {
  open: boolean;
  sale: SaleRow;
  total: number;
  customers: CustomerRow[];
  onClose: () => void;
  onConfirm: (result: PaymentResult) => Promise<void>;
}

export function SalePayment({
  open,
  sale,
  total,
  customers,
  onClose,
  onConfirm,
}: SalePaymentProps) {
  return (
    <PaymentSheet
      open={open}
      total={total}
      sale={sale}
      customers={customers}
      onClose={onClose}
      onConfirm={onConfirm}
    />
  );
}
