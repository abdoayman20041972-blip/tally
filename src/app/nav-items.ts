/**
 * مداخل التنقل ومين بيشوفها (خطة 9.1، بند 5 من المرحلة 2).
 *
 * «الأصناف» للمالك بس، و«الأسعار» حسب `daily_prices` — ده كمان البند المؤجل 13
 * (المالك يقفل الصلاحية → المدخل يختفي من جهاز الكاشير بعد المزامنة).
 * القاعدة كلها في دالة نقية عشان تتختبر من غير شاشة.
 */
import type { Messages } from '../i18n/ar';
import { t } from '../i18n/ar';
import { canDo, type PermissionKey, type PermissionMap, type Role } from '../domain/permissions';

export type NavVisibility =
  { kind: 'session' } | { kind: 'owner' } | { kind: 'permission'; permission: PermissionKey };

export interface NavItemSpec {
  to: string;
  labelKey: keyof Messages;
  visibility: NavVisibility;
}

export interface NavLinkItem {
  to: string;
  label: string;
}

/** المداخل اللي بتظهر في الشريط السفلي على الموبايل. */
export const NAV_PRIMARY: NavItemSpec[] = [
  { to: '/', labelKey: 'navHome', visibility: { kind: 'session' } },
  // المرحلة 3: البيع أول مدخل بعد الرئيسية لكل من عنده sale_open.
  { to: '/sale', labelKey: 'navSale', visibility: { kind: 'permission', permission: 'sale_open' } },
  // ملخص اليوم: كل دور محتاجه — الكاشير بيقفل ورديته بإجماليه.
  { to: '/day', labelKey: 'navDay', visibility: { kind: 'session' } },
  { to: '/invoices', labelKey: 'navInvoices', visibility: { kind: 'session' } },
  { to: '/products', labelKey: 'navProducts', visibility: { kind: 'owner' } },
  { to: '/customers', labelKey: 'navCustomers', visibility: { kind: 'session' } },
  {
    to: '/prices',
    labelKey: 'navPrices',
    visibility: { kind: 'permission', permission: 'daily_prices' },
  },
  { to: '/settings', labelKey: 'settingsTitle', visibility: { kind: 'session' } },
];

/** الباقي: «المزيد» على الموبايل، والشريط الجانبي كامل على اللابتوب. */
export const NAV_MORE: NavItemSpec[] = [
  // المرحلة 5: الموردين والمصروفات في «المزيد» على الموبايل — الشريط السفلي
  // على 390px بيسع 5 مداخل + «المزيد» بس (قاعدة العرض في ui-kit-states)، وزيادة
  // مدخلين كانت بتقصّ الشريط. على 1280 بيظهروا مفرودين في الشريط الجانبي.
  {
    to: '/suppliers',
    labelKey: 'navSuppliers',
    visibility: { kind: 'permission', permission: 'manage_suppliers_purchases' },
  },
  {
    to: '/expenses',
    labelKey: 'navExpenses',
    visibility: { kind: 'permission', permission: 'manage_expenses' },
  },
  { to: '/operations', labelKey: 'settingsOperations', visibility: { kind: 'session' } },
  // مراجعة العمليات (بند 9): قرار المالك بس — الكاشير بيشوف سبب الرفض في
  // «فشل رفعه» على جهازه، مش طابور المراجعة.
  { to: '/review', labelKey: 'reviewTitle', visibility: { kind: 'owner' } },
  // «تجربة المزامنة» للمالك بس (24 ديسمبر): سطح اختبار فيه المسح القسري
  // وإعادة تحميل الجهاز والدخول بحساب تاني — مش شاشة محل للكاشير.
  { to: '/poc', labelKey: 'navPoc', visibility: { kind: 'owner' } },
  {
    to: '/waste',
    labelKey: 'navWaste',
    visibility: { kind: 'permission', permission: 'manage_products' },
  },
  // «ملغية ومعدلة» (المرحلة 4، بند 8): كل دور بيشوف اللي مسموح له على السيرفر،
  // والكاشير بيفتحه للفواتير اللي عنده صلاحية تاريخها.
  { to: '/audit', labelKey: 'navAudit', visibility: { kind: 'session' } },
  { to: '/logs', labelKey: 'logsTitle', visibility: { kind: 'session' } },
  // أخطاء الأجهزة (المرحلة ٧ب): المالك بس، زي شاشة المراجعة.
  { to: '/client-errors', labelKey: 'navClientErrors', visibility: { kind: 'owner' } },
  // إعداد الجهاز: متاح لكل دور — الكود بيدخل رقم الفاتورة، والمالك بيسجّل
  // أجهزة المحل من هنا.
  { to: '/device', labelKey: 'deviceTitle', visibility: { kind: 'session' } },
  // المرحلة 6: التقارير والجرد. الشهرية واليومية والجرد للمالك بس (بند 2 و5)،
  // وكشف الحساب لأي عضو نشط (بند 6).
  { to: '/reports/month', labelKey: 'monthlyTitle', visibility: { kind: 'owner' } },
  { to: '/reports/day', labelKey: 'dailyTitle', visibility: { kind: 'owner' } },
  { to: '/reports/count', labelKey: 'countTitle', visibility: { kind: 'owner' } },
  { to: '/reports/statement', labelKey: 'stmtTitle', visibility: { kind: 'session' } },
];

export interface NavInput {
  signedIn: boolean;
  role: Role | null;
  permissions: PermissionMap;
}

export function isVisible(spec: NavItemSpec, input: NavInput): boolean {
  if (!input.signedIn) return false;
  if (spec.visibility.kind === 'session') return true;
  if (spec.visibility.kind === 'owner') return input.role === 'owner';
  return canDo(input.role, input.permissions, spec.visibility.permission);
}

export function visibleNav(specs: NavItemSpec[], input: NavInput): NavLinkItem[] {
  return specs
    .filter((spec) => isVisible(spec, input))
    .map((spec) => ({ to: spec.to, label: t(spec.labelKey) }));
}
