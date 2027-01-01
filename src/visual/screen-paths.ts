/**
 * مسار كل شاشة في المعرض البصري.
 *
 * زر الرجوع بيقرا المسار (`backTargetFor`)، فالمعرض لازم يرسم الشاشة على نفس
 * مسار التطبيق — وإلا الصور بتورّي زر غلط أو من غير زر خالص.
 */
export const SCREEN_PATH: Record<string, string> = {
  products: '/products',
  prices: '/prices',
  sale: '/sale',
  day: '/day',
  suppliers: '/suppliers',
  expenses: '/expenses',
  'client-errors': '/client-errors',
  'backup-card': '/settings',
  customers: '/customers',
  review: '/review',
  receipt: '/invoices',
  'invoice-detail': '/invoices',
  monthly: '/reports/month',
  'stock-count': '/reports/count',
  statement: '/reports/statement',
  invoices: '/invoices',
  operations: '/operations',
  collection: '/customers',
  adjust: '/prices',
  'suppliers-list': '/suppliers',
  categories: '/products',
  'supplier-payment': '/suppliers',
  login: '/login',
  home: '/',
  'home-cashier': '/',
  about: '/about',
  appearance: '/settings',
  waste: '/waste',
  permissions: '/permissions',
  devices: '/settings',
  settings: '/settings',
  more: '/more',
};
