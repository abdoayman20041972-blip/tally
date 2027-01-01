/**
 * الصفحة السابقة لكل مسار (بند 10، 1 يناير 2027).
 *
 * زر الرجوع واحد في كل الشاشات، ومحتاج يعرف يودّي فين لو مفيش صفحة قبلها في
 * تاريخ التنقّل — المستخدم فتح الشاشة من رابط مباشر أو من اختصار على الشاشة.
 * الخريطة دي هي المصدر الوحيد: أي مسار مش مذكور هنا بيرجع `null`، والزر ما
 * بيظهرش خالص (الرئيسية والبيع والفواتير والعملاء تابات في الشريط السفلي).
 *
 * كل المسارات اللي تحت `/reports` بترجع لـ«المزيد» لأنها مداخل جواه، وكذلك
 * شاشات المخزون والمالية — الرجوع لتاب «المزيد» أقرب من الرجوع للرئيسية.
 */
const PARENTS: Record<string, string> = {
  '/more': '/',
  '/settings': '/more',
  '/operations': '/more',
  '/day': '/more',
  '/audit': '/more',
  '/review': '/more',
  '/products': '/more',
  '/prices': '/more',
  '/suppliers': '/more',
  '/expenses': '/more',
  '/waste': '/more',
  '/reports/day': '/more',
  '/reports/month': '/more',
  '/reports/count': '/more',
  '/reports/statement': '/more',
  '/cashiers': '/settings',
  '/permissions': '/settings',
  '/client-errors': '/settings',
  '/logs': '/settings',
  '/about': '/settings',
};

/** مسارات التفاصيل: الشكل ثابت والقيمة اللي بتتغيّر هي المعرّف. */
const DETAIL_PARENTS: Array<{ pattern: RegExp; parent: string }> = [
  { pattern: /^\/suppliers\/[^/]+$/, parent: '/suppliers' },
  { pattern: /^\/invoices\/[^/]+\/edit$/, parent: '/invoices' },
];

export function backTargetFor(pathname: string): string | null {
  // الشرطة اللي في آخر العنوان (`/settings/`) مش مسار تاني.
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const fixed = PARENTS[path];
  if (fixed) return fixed;
  for (const detail of DETAIL_PARENTS) {
    if (detail.pattern.test(path)) return detail.parent;
  }
  return null;
}
