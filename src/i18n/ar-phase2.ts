/** نصوص المرحلة 2 — بند 5 (مكتبة الواجهة والتنقل). مقسومة عشان قاعدة الـ300 سطر. */
export const arPhase2 = {
  navProducts: 'الأصناف',
  navPrices: 'الأسعار',
  navMainLabel: 'التنقل الرئيسي',

  unitCurrency: 'ج',

  // شاشة العملاء: حوار التفعيل مش الإيقاف (مراجعة جيمناي هليوم، متوسط-11).
  customerResumeTitle: 'تفعيل العميل؟',
  customerResumeBody: 'العميل هيرجع يظهر في البيع والديون. الرصيد اللي عليه زي ما هو.',
  customerResumeConfirm: 'أيوه، فعّله',
  openingPendingHint: 'الرصيد الافتتاحي متسجل ومستني الرفع — استنى لحد ما يترفع.',
  unitKg: 'كجم',

  selectPlaceholder: 'اختار',
  toastClose: 'إغلاق',
  sheetClose: 'إغلاق',
  dialogClose: 'إغلاق',

  permissionsFailed: 'الصلاحيات ما وصلتش. الشاشات الممنوعة بتفضل مقفولة لحد ما توصل.',
  permissionsRetry: 'حاول تاني',
  permissionsErrorHint:
    'صلاحياتك ما وصلتش من السيرفر. الشاشات الممنوعة بتفضل مقفولة لحد ما توصل — جرّب تاني أو استنى المزامنة.',

  uiGalleryTitle: 'مكتبة الواجهة',
  uiGalleryIntro: 'كل عنصر من ui/ بحالاته. الشكل بيتقاس على 390px و1280px في الثيمين.',
  galleryMoney: 'المبالغ',
  galleryWeight: 'الأوزان',
  galleryTiles: 'البلاطات',
  gallerySelect: 'الاختيار',
  galleryOverlays: 'الورقة والحوار',
  galleryToast: 'التنبيهات',
  galleryStates: 'التحميل والخطأ',
  galleryButtons: 'الأزرار',
  galleryShowToast: 'تنبيه عادي',
  galleryShowToastAction: 'تنبيه بـ«رجّع»',
  galleryShowSheet: 'افتح الورقة',
  galleryShowDialog: 'افتح الحوار',
  gallerySampleLine: 'نص تجريبي للشكل بس، مفيش بيانات حقيقية هنا.',
  galleryConfirm: 'أيوه',
  galleryCancel: 'إلغاء',
  gallerySheetBody:
    'الورقة السفلية بتطلع من تحت على الموبايل، وبتتحول لكارت في نص الشاشة على اللابتوب.',
  galleryDialogBody: 'الحوار ده بديل confirm الأصلي: نفس السؤال، وأزرار من ui/.',
  galleryErrorTitle: 'الشبكة قطعت والبيانات ما وصلتش',
  galleryErrorHint: 'جرّب تاني، ولو المشكلة كملت انسخ التفاصيل وابعتهم للمالك.',
  galleryToastText: 'اتحفظ',
  galleryUndo: 'رجّع',
  gallerySelectLabel: 'الوحدة',
  gallerySelectKg: 'كيلو',
  gallerySelectHead: 'راس',
  gallerySelectPiece: 'قطعة',
  galleryTileKg: 'كيلو',
  galleryTileHead: 'راس',
  galleryTilePiece: 'قطعة',
} as const;
