/**
 * مداخل التنقل ومين بيشوفها (خطة 9.1، بند 5 من المرحلة 2).
 *
 * «الأصناف» للمالك بس، و«الأسعار» حسب `daily_prices` — ده كمان البند المؤجل 13
 * (المالك يقفل الصلاحية → المدخل يختفي من جهاز الكاشير بعد المزامنة).
 * القاعدة كلها في دالة نقية عشان تتختبر من غير شاشة.
 *
 * التقسيم (29 ديسمبر): الشريط السفلي 4 مداخل + «المزيد» بس — كل شاشة كانت
 * بتحشر نفسها في الشريط لحد ما بقى 9 أزرار مقصوصة على 390px. الباقي بقى
 * جوه «المزيد» في أقسام مفهومة بدل قايمة مسطّحة، و«تجربة المزامنة» و«سجل
 * الأخطاء» خرجوا من التنقل خالص (الأول مسار تطوير، والتاني اتضم لأخطاء الأجهزة).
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

/** قسم جوه «المزيد»: عنوان + مداخله. */
export interface NavGroupSpec {
  titleKey: keyof Messages;
  items: NavItemSpec[];
}

export interface NavGroupLink {
  title: string;
  items: NavLinkItem[];
}

/** المداخل اللي بتظهر في الشريط السفلي على الموبايل (4 + «المزيد»). */
export const NAV_PRIMARY: NavItemSpec[] = [
  { to: '/', labelKey: 'navHome', visibility: { kind: 'session' } },
  // المرحلة 3: البيع أول مدخل بعد الرئيسية لكل من عنده sale_open.
  { to: '/sale', labelKey: 'navSale', visibility: { kind: 'permission', permission: 'sale_open' } },
  { to: '/invoices', labelKey: 'navInvoices', visibility: { kind: 'session' } },
  { to: '/customers', labelKey: 'navCustomers', visibility: { kind: 'session' } },
];

/** الباقي: أقسام «المزيد» على الموبايل، والشريط الجانبي كامل على اللابتوب. */
export const NAV_GROUPS: NavGroupSpec[] = [
  {
    titleKey: 'navGroupSales',
    items: [
      // «ملخص اليوم» هو اللي الكاشير بيقفل ورديته بيه، وتقرير المالك التفصيلي
      // في قسم «تقارير» باسم مختلف — كانوا الاتنين اسمهم «ملخص اليوم».
      { to: '/day', labelKey: 'dayTitle', visibility: { kind: 'session' } },
      { to: '/operations', labelKey: 'settingsOperations', visibility: { kind: 'session' } },
      // «ملغية ومعدلة» (المرحلة 4، بند 8): كل دور بيشوف اللي مسموح له على السيرفر.
      { to: '/audit', labelKey: 'navAudit', visibility: { kind: 'session' } },
      // مراجعة العمليات (بند 9): قرار المالك بس — الكاشير بيشوف سبب الرفض في
      // «فشل رفعه» على جهازه، مش طابور المراجعة.
      { to: '/review', labelKey: 'reviewTitle', visibility: { kind: 'owner' } },
    ],
  },
  {
    titleKey: 'navGroupStock',
    items: [
      { to: '/products', labelKey: 'navProducts', visibility: { kind: 'owner' } },
      {
        to: '/prices',
        labelKey: 'navPrices',
        visibility: { kind: 'permission', permission: 'daily_prices' },
      },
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
      {
        to: '/waste',
        labelKey: 'navWaste',
        visibility: { kind: 'permission', permission: 'manage_products' },
      },
    ],
  },
  {
    titleKey: 'navGroupReports',
    items: [
      // المرحلة 6: التقارير والجرد. الشهرية واليومية والجرد للمالك بس (بند 2 و5)،
      // وكشف الحساب لأي عضو نشط (بند 6).
      { to: '/reports/month', labelKey: 'monthlyTitle', visibility: { kind: 'owner' } },
      { to: '/reports/day', labelKey: 'navDailyReport', visibility: { kind: 'owner' } },
      { to: '/reports/count', labelKey: 'countTitle', visibility: { kind: 'owner' } },
      { to: '/reports/statement', labelKey: 'stmtTitle', visibility: { kind: 'session' } },
    ],
  },
  {
    titleKey: 'navGroupAdmin',
    items: [
      // مدخلان بدل واحد (طلب المستخدم، 1 يناير 2027): العادي لكل من دخل،
      // والملكي للمالك بس. التبويبات جوه الشاشة زي ما هي.
      {
        to: '/settings',
        labelKey: 'settingsSectionNormal',
        visibility: { kind: 'session' },
      },
      {
        to: '/settings?tab=owner',
        labelKey: 'settingsSectionOwner',
        visibility: { kind: 'owner' },
      },
      // إعداد الجهاز اتشال من القايمة (قرار المستخدم 30 ديسمبر 2026): الهوية
      // بالإيميل وكلمة السر، ومفيش تجهيز جهاز ولا كود بيمنع البيع.
      // «سجل الأخطاء» و«عن التطبيق» مكانهم جوه صفحة الإعدادات بس (قرار
      // المستخدم، 30 ديسمبر 2026): مش متكررين في «المزيد» ولا في أي مكان تاني.
    ],
  },
];

/** قايمة مسطّحة لكل مداخل «المزيد» — للشريط الجانبي والاختبارات. */
export const NAV_MORE: NavItemSpec[] = NAV_GROUPS.flatMap((group) => group.items);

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

/** أقسام «المزيد» بعد الفلترة، والأقسام اللي فضلت فاضية بتتشال. */
export function visibleNavGroups(groups: NavGroupSpec[], input: NavInput): NavGroupLink[] {
  return groups
    .map((group) => ({ title: t(group.titleKey), items: visibleNav(group.items, input) }))
    .filter((group) => group.items.length > 0);
}
