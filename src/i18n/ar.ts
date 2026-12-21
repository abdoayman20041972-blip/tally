/**
 * كل نص واجهة عربي من هنا (خطة 1 و15.1). مفيش نص عربي مكتوب جوه مكوّن.
 */
export const ar = {
  appName: 'Tally',
  tagline: 'بيع ومخزون وديون — أوفلاين أولاً',
  phase: 'المرحلة 0 — الأساس',

  navHome: 'الرئيسية',
  navPoc: 'تجربة المزامنة',
  navMore: 'المزيد',
  notFoundTitle: 'الصفحة مش موجودة',
  notFoundHint: 'الرابط ده مش بتاع صفحة في التطبيق. ارجع للرئيسية.',
  notFoundHome: 'الرئيسية',

  theme: 'المظهر',
  themeLight: 'فاتح',
  themeDark: 'داكن',
  themeSystem: 'تلقائي',
  fontSize: 'حجم الخط',
  fontSmall: 'صغير',
  fontMedium: 'متوسط',
  fontLarge: 'كبير',

  updateReady: 'فيه تحديث جديد',
  updateNow: 'حدّث الآن',
  updateLater: 'بعدين',

  syncOnline: 'متصل · متزامن',
  syncInProgress: 'جاري المزامنة',
  syncOffline: 'أوفلاين',
  syncPending: 'أوفلاين · {count} بانتظار المزامنة',
  syncProblem: 'فيه مشكلة · افتح التفاصيل',
  syncNotConfigured: 'المزامنة مش متظبطة',
  syncSignedOut: 'مش داخل',
  syncReview: 'فيه {count} عملية للمراجعة',
  syncDetails: 'تفاصيل المزامنة',

  homeTitle: 'الأساس جاهز',
  homeIntro:
    'دي صفحة المرحلة 0: الباليت والخط والـ PWA والسكافولد. شاشات البيع والدخول بتتبني في المراحل اللي بعدها.',
  paletteTitle: 'الباليت والتباين',
  paletteHint: 'كل لون من theme/palette.ts، والنسب دي مقاسة فعلياً على القيم المستخدمة.',
  contrastPair: 'النص على الخلفية',
  contrastRatio: 'التباين',
  contrastPass: 'مقبول',
  contrastFail: 'ضعيف',
  checklistTitle: 'قايمة قبول المرحلة 0',
  checklistOpenLink: 'افتح الرابط على الموبايل واللابتوب',
  checklistInstall: 'ثبّت التطبيق على أندرويد بأيقونة Tally',
  checklistOffline: 'افتحه بعد قطع النت (بعد أول تحميل)',
  checklistTheme: 'بدّل الفاتح والداكن وغيّر حجم الخط',
  checklistSync: 'اكتب نص على الموبايل يظهر على اللابتوب — أوفلاين وبعد رجوع النت',
  checklistGate: 'بوابة الصلاحيات: الحساب الموقوف والمفتوح',
  checklistCounter: 'عداد الفواتير بيفضل بعد disconnectAndClear',

  envTitle: 'إعداد البيئة',
  envSupabase: 'Supabase',
  envPowerSync: 'PowerSync',
  envConfigured: 'متظبط',
  envMissing: 'ناقص',
  envHint: 'المفاتيح العامة بتيجي من GitHub Secrets وقت البناء، ومفيش أي سر في الريبو.',

  pocTitle: 'تجربة المزامنة الأوفلاين',
  pocIntro:
    'الصفحة دي بتثبت ثلاث حاجات: المزامنة الأوفلاين، بوابة الصلاحيات، وبقاء عداد الفواتير بعد الخروج المحلي.',
  pocNeedConfig: 'المزامنة محتاجة مفاتيح Supabase وPowerSync. الصفحة دي هتشتغل لما المفاتيح تتظبط.',
  pocSignIn: 'دخول حساب التجربة',
  pocEmail: 'الإيميل',
  pocPassword: 'الباسورد',
  pocSignInButton: 'دخول',
  pocSignOutButton: 'خروج محلي',
  pocSignedInAs: 'داخل باسم {name}',
  pocNoteTitle: 'نص بيتزامن',
  pocNotePlaceholder: 'اكتب أي حاجة…',
  pocAddNote: 'أضف',
  pocNotesEmpty: 'مفيش نصوص لسه',
  pocNoteFailed: 'النص ما اتسجلش — جرّب تاني.',
  pocNotesCount: '{count} نص محفوظ',
  pocGateTitle: 'بوابة الصلاحيات',
  pocGateHint: 'بدون حساب: مفيش أي صف. بحساب مالك: صفوفه بس.',
  pocGateAnonymous: 'من غير حساب',
  pocGateMember: 'بحساب',
  pocGateBlocked: 'مرفوض',
  pocGateEmpty: 'مسموح بس صفر صفوف',
  pocGateUnknownTag: 'القياس ما تمّش',
  pocGateAllowed: 'مسموح',
  pocGateRows: '{count} صف',
  pocCounterTitle: 'عداد الفواتير',
  pocCounterHint: 'اكتب رقم، وبعدها اعمل خروج محلي — الرقم لازم يفضل.',
  pocCounterValue: 'آخر رقم',
  pocCounterBump: 'زوّد الرقم',
  pocCounterClear: 'خروج محلي + مسح بيانات الجهاز وإعادة تحميل',
  pocCounterKept: 'العداد محفوظ بعد الخروج المحلي',
  pocLocalCleared: 'اتمسحت بيانات الجهاز المحلية وخرجت — بيعاد التحميل…',
  pocSignOutUnknown:
    'مش قادر أتأكد إن فيه عمليات لسه ما اترفعتش — الخروج متوقف لحد ما المزامنة ترجع.',
  pocSignOutBlocked:
    'مش هينفع تخرج دلوقتي: فيه {count} عملية لسه ما اترفعتش. استنى النت لحد ما المزامنة تخلص.',
  pocSignedOut: 'خرجت، واتمسحت بيانات المزامنة من الجهاز (العداد فضل)',
  pocSignedOutWithFailed:
    'خرجت، واتمسحت بيانات المزامنة من الجهاز (العداد فضل). تنبيه: فيه {count} عملية فشل رفعها ولسه محفوظة على الجهاز.',
  pocNeedSignIn: 'لازم تدخل بحساب المحل الأول — من غير جلسة الكتابة مرفوضة وبتعلّق الرفع',
  pocGateChecking: 'بنفحص…',
  pocGatePass: 'البوابة مقفولة صح: من غير حساب مرفوض، وبالحساب مسموح.',
  pocGateFail: 'النتيجة مش مطابقة: لازم من غير حساب يترفض، وبالحساب يبقى مسموح.',
  pocGateUnknown:
    'القياس ما تمّش: في استعلام رجع خطأ شبكة أو خطأ سيرفر، فمش ممكن نتأكد إن من غير حساب مرفوض.',
  syncIssueTitle: 'آخر مشكلة رفع',
  failedUploadsTitle: '{count} عملية فشل رفعها ولسه محفوظة',
  failedRetry: 'حاول تاني',
  failedIgnore: 'تجاهل',
  syncYes: 'أيوه',
  syncNo: 'لأ',
  syncNotYet: 'لسه',
  pocCounterLost: 'العداد ضاع!',
  pocLog: 'آخر الأحداث',
  pocHasSynced: 'نزلت بيانات من السيرفر',
  pocLastSync: 'آخر مزامنة',

  errorTitle: 'حصلت مشكلة',
  errorRetry: 'إعادة المحاولة',
  errorCopy: 'انسخ تفاصيل الخطأ',
  errorCopied: 'اتنسخ',
  errorOffline: 'الخطوة دي محتاجة نت.',
  loading: 'بنحمّل…',

  devOnly: 'للمطورين',
  logsTitle: 'سجل الأخطاء',
  logsEmpty: 'مفيش أخطاء مسجلة',
  logsClear: 'امسح السجل',
  logsClearConfirm: 'متأكد؟ امسح',
  logsClearCancel: 'إلغاء',
  logsExport: 'صدّر JSON',
} as const;

export type Messages = typeof ar;

/** نص بسيط بمعاملات: t('syncPending', { count: 3 }). */
export function t(key: keyof Messages, params?: Record<string, string | number>): string {
  const raw = ar[key];
  if (!params) return raw;
  return Object.entries(params).reduce(
    (acc, [name, value]) => acc.replaceAll(`{${name}}`, String(value)),
    raw as string,
  );
}
