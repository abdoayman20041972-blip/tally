/**
 * قايمة الشاشات الـ٢٧ اللي بند ٧ بيطلبها (خطة المرحلة ٧، بند ٧)، وحالة كل واحدة
 * في المعرض البصري (`visual.html`).
 *
 * `harness` = اسم الشاشة في المعرض لو مربوطة، أو `null` لو لسه محتاجة ربط.
 * السكربتات (`a11y-all.mjs` و`screenshot-all.mjs`) بتلف على المربوطة بس،
 * وبتطبع التغطية، فالناقص بيبان في كل تشغيل — مش بيتخبى.
 */
export const SCREENS = [
  { name: 'تسجيل الدخول', harness: 'login' },
  { name: 'الرئيسية', harness: 'home' },
  // قايمة اسم المحل مفتوحة (29 ديسمبر): «المزيد» بقت قايمة من الهيدر.
  { name: 'قايمة اسم المحل', harness: 'home', query: 'menu=1' },
  { name: 'قايمة اسم المحل فوق شريط البيع', harness: 'sale', query: 'menu=1' },
  { name: 'الرئيسية (كاشير)', harness: 'home-cashier' },
  { name: 'عن النسخة', harness: 'about' },
  { name: 'البيع', harness: 'sale' },
  // «اختيار الصنف» و«السلة والدفع» حالات جوه شاشة البيع نفسها (نص الخطة:
  // «بطاقة الإدخال» و«إتمام البيع» مش شاشات) — بيتصوّروا من نفس المعرض.
  { name: 'اختيار الصنف', harness: 'sale', stateOf: 'sale' },
  { name: 'السلة والدفع', harness: 'sale', stateOf: 'sale' },
  { name: 'قايمة الفواتير', harness: 'invoices' },
  { name: 'تفاصيل فاتورة', harness: 'receipt' },
  { name: 'العملاء', harness: 'customers' },
  // ورقة كل الأفعال (تبسيط 1 يناير 2027): ليها لقطة لوحدها عشان تتفحص بـaxe كمان.
  { name: 'العملاء — كل الأفعال', harness: 'customers', query: 'actions=1' },
  { name: 'كشف حساب', harness: 'statement' },
  { name: 'التحصيل', harness: 'collection' },
  { name: 'تصحيح رصيد', harness: 'adjust' },
  // «المشتريات» قايمة جوه شاشة كشف المورد (نفس المكوّن `SupplierStatementLists`).
  { name: 'المشتريات', harness: 'suppliers', stateOf: 'suppliers' },
  { name: 'الموردين', harness: 'suppliers-list' },
  { name: 'كشف مورد', harness: 'suppliers' },
  { name: 'دفعة مورد', harness: 'supplier-payment' },
  { name: 'المصروفات', harness: 'expenses' },
  { name: 'فئات المصروفات', harness: 'categories' },
  { name: 'الهالك', harness: 'waste' },
  { name: 'الجرد', harness: 'stock-count' },
  { name: 'ملخص اليوم', harness: 'day' },
  { name: 'التقرير الشهري', harness: 'monthly' },
  { name: 'المراجعة', harness: 'review' },
  { name: 'سجل الأخطاء', harness: 'client-errors' },
  // سجل الجهاز المحلي: صفوفه فيها التاريخ والإصدار (1 يناير 2027).
  { name: 'سجل الأخطاء المحلي', harness: 'logs' },
  // الإعدادات قسمين: العادي لكل من دخل، والمالك للمالك فقط (1 يناير 2027).
  { name: 'الإعدادات — عادي', harness: 'settings', query: 'as=cashier' },
  { name: 'الإعدادات — المالك', harness: 'settings', query: 'as=owner' },
  { name: 'المظهر وحجم الخط', harness: 'appearance' },
  { name: 'المستخدمين والصلاحيات', harness: 'permissions' },
  { name: 'الأجهزة', harness: 'devices' },
  { name: 'النسخ الاحتياطي', harness: 'backup-card' },
];

export const HARNESS_SCREENS = SCREENS.filter((screen) => screen.harness);

export function coverage() {
  return { covered: HARNESS_SCREENS.length, total: SCREENS.length };
}
