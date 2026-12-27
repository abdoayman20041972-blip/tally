/** ربط مفتاح الصلاحية بمفتاح النص في i18n (21 مفتاح: 19 + مفتاحين المرحلة 4). */
import type { Messages } from '../../i18n/ar';

export type TextKey = keyof Messages;
const KEYS: Record<string, string> = {
  sale_open: 'permSaleOpen',
  collect_debt: 'permCollectDebt',
  edit_line_price: 'permEditLinePrice',
  daily_prices: 'permDailyPrices',
  void_sale: 'permVoidSale',
  fix_weight: 'permFixWeight',
  fix_price: 'permFixPrice',
  edit_saved_sale_items: 'permEditSavedSaleItems',
  change_customer_or_payment: 'permChangeCustomerOrPayment',
  void_collection: 'permVoidCollection',
  add_customer: 'permAddCustomer',
  set_credit_limit: 'permSetCreditLimit',
  full_edit_history: 'permFullEditHistory',
  manage_products: 'permManageProducts',
  manage_suppliers_purchases: 'permManageSuppliersPurchases',
  manage_expenses: 'permManageExpenses',
  stock_count: 'permStockCount',
  full_daily_summary: 'permFullDailySummary',
  monthly_report: 'permMonthlyReport',
  // المرحلة 4 (0076).
  change_customer: 'permChangeCustomer',
  refund_customer_credit: 'permRefundCustomerCredit',
};

export function permissionLabelKey(action: string): TextKey {
  return (KEYS[action] ?? 'permUnknown') as TextKey;
}
