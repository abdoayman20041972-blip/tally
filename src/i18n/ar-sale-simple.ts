/** نصوص شاشة البيع — الاتجاه 1 (1 يناير 2027): حقل صنف بقايمة، كمية بـ−/+،
 * وحدة جوه خانة السعر، وإضافة للفاتورة. مقسومة من `ar-phase3.ts` عشان كل ملف
 * يفضل تحت حد الـ300 سطر (اختبار rules.test.ts). */
export const arSaleSimple = {
  // الاتجاه 1 لشاشة البيع (1 يناير 2027): حقل صنف بقايمة، وكمية بـ−/+،
  // ووحدة صغيرة جوه خانة السعر، وإضافة جوه الكارت.
  saleProduct: 'الصنف',
  salePickProduct: 'اختر الصنف',
  saleInvoice: 'الفاتورة',
  saleAddToInvoice: 'إضافة للفاتورة',
  saleUnitKg: 'كجم',
  saleUnitPiece: 'عدد',
  saleUnitHead: 'رأس',
  saleQtyMore: 'زيادة الكمية',
  saleQtyLess: 'تقليل الكمية',
  saleEntryMode: 'طريقة الإدخال',
  saleCurrentInvoice: 'فاتورة',
  saleInvoiceNo: 'فاتورة {no}',
  saleErrNoPrice: 'سعر «{name}» صفر. اضغط «إضافة السعر» لتحديده من هنا، ثم أضف السطر.',
  saleAddPrice: 'إضافة السعر',
  salePriceSaved: 'حُفظ سعر الصنف في الكتالوج',
  saleItemsOne: 'صنف واحد',
  saleItemsTwo: 'صنفان',
  saleItemsFew: '{count} أصناف',
  saleItemsMany: '{count} صنفًا',
};
