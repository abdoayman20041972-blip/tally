/** نصوص المرحلة 2 — بند 5 (مكتبة الواجهة والتنقل). مقسومة عشان قاعدة الـ300 سطر. */
export const arPhase2 = {
  navProducts: 'الأصناف',
  navPrices: 'الأسعار',
  navMainLabel: 'التنقل الرئيسي',

  unitCurrency: 'ج',

  // شاشة العملاء: حوار التفعيل مش الإيقاف (مراجعة جيمناي هليوم، متوسط-11).
  customerResumeTitle: 'تفعيل العميل؟',
  customerResumeBody: 'سيعود العميل للظهور في البيع والديون. والرصيد الذي عليه كما هو.',
  customerResumeConfirm: 'نعم، فعّله',
  openingPendingHint: 'سُجِّل الرصيد الافتتاحي وبانتظار الرفع — انتظر حتى يُرفع.',
  unitKg: 'كجم',

  selectPlaceholder: 'اختر',
  toastClose: 'إغلاق',
  sheetClose: 'إغلاق',
  dialogClose: 'إغلاق',

  permissionsFailed: 'لم تصل الصلاحيات. تبقى الشاشات الممنوعة مقفلة حتى تصل.',
  permissionsRetry: 'إعادة المحاولة',
  permissionsErrorHint:
    'لم تصل صلاحياتك من الخادم. تبقى الشاشات الممنوعة مقفلة حتى تصل — حاول مرة أخرى أو انتظر المزامنة.',

  uiGalleryTitle: 'مكتبة الواجهة',
  uiGalleryIntro: 'كل عنصر من ui/ بحالاته. يُقاس الشكل على 390px و1280px في الثيمين.',
  galleryMoney: 'المبالغ',
  galleryWeight: 'الأوزان',
  galleryTiles: 'البلاطات',
  gallerySelect: 'الاختيار',
  galleryOverlays: 'الورقة والحوار',
  galleryToast: 'التنبيهات',
  galleryStates: 'التحميل والخطأ',
  galleryButtons: 'الأزرار',
  galleryShowToast: 'تنبيه عادي',
  galleryShowToastAction: 'تنبيه بـ«إرجاع»',
  galleryShowSheet: 'فتح الورقة',
  galleryShowDialog: 'فتح الحوار',
  gallerySampleLine: 'نص تجريبي للشكل فقط، لا توجد بيانات حقيقية هنا.',
  galleryConfirm: 'نعم',
  galleryCancel: 'إلغاء',
  gallerySheetBody:
    'تظهر الورقة السفلية من الأسفل على الهاتف، وتتحول إلى بطاقة في وسط الشاشة على الحاسوب.',
  galleryDialogBody: 'هذا الحوار بديل عن confirm الأصلي: السؤال نفسه، وأزرار من ui/.',
  galleryErrorTitle: 'انقطع الاتصال ولم تصل البيانات',
  galleryErrorHint: 'حاول مرة أخرى، وإن استمرت المشكلة فانسخ التفاصيل وأرسلها للمالك.',
  galleryToastText: 'تم الحفظ',
  galleryUndo: 'إرجاع',
  gallerySelectLabel: 'الوحدة',
  gallerySelectKg: 'كيلو',
  gallerySelectHead: 'رأس',
  gallerySelectPiece: 'قطعة',
  galleryTileKg: 'كيلو',
  galleryTileHead: 'رأس',
  galleryTilePiece: 'قطعة',
} as const;
