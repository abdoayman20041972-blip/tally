/**
 * نصوص قسمَي الإعدادات وسجل الأخطاء وصفحة «عن التطبيق» (1 يناير 2027).
 * فصحى عملية زي باقي ملفات النصوص، ومفيش عامية.
 */
export const arSettings = {
  updateReload: 'ريلود',
  settingsSignOutNew: 'تسجيل الخروج',
  settingsSignOutConfirm: 'هل تريد تسجيل الخروج من هذا الجهاز؟',
  settingsErrorsCount: '{count} أخطاء',
  settingsMinutesValue: '{count} دقيقة',
  settingsHoursValue: '{count} ساعة',
  settingsDangerZone: 'أفعال خطيرة',
  settingsSectionsLabel: 'أقسام الإعدادات',
  settingsSectionNormal: 'الإعدادات العادية',
  settingsSectionNormalHint: 'المظهر وقفل الجهاز والحساب — إعدادات هذا الجهاز.',
  settingsSectionOwner: 'إعدادات المالك',
  settingsSectionOwnerHint: 'الصلاحيات والحسابات والنسخ الاحتياطي — تظهر للمالك فقط.',
  settingsNormalIntro: 'إعدادات التشغيل اليومي على هذا الجهاز.',
  settingsOwnerIntro: 'أدوات الإدارة: من يستطيع ماذا، والحسابات، والنسخ الاحتياطي.',
  settingsVersionChip: 'الإصدار {version}',
  settingsRefreshTitle: 'تحديث التطبيق',
  settingsRefreshHint: 'يُعيد تحميل النسخة الأحدث. لا يفقد أي عملية محفوظة.',

  settingsAccounts: 'الحسابات والكاشيرون',
  settingsAccountsHint: 'إضافة حساب كاشير وتغيير كلمة مروره وإيقافه.',
  settingsOwnerArea: 'المالك فقط',

  errorLogTitle: 'سجل الأخطاء',
  errorLogHint: 'كل خطأ مسجّل بتاريخه ووقته، ومعه إصدار التطبيق الذي حدث فيه.',
  errorLogDownload: 'تنزيل ملف الأخطاء',
  errorLogDownloaded: 'نُزِّل الملف: {name}',
  errorLogDeviceCount: 'عدد الأخطاء على هذا الجهاز',
  errorLogPendingLabel: 'في انتظار الرفع',
  errorLogLastLabel: 'آخر خطأ',
  errorLogEmpty: 'لا توجد أخطاء مسجّلة على هذا الجهاز',
  errorLogLast: 'آخر خطأ: {at}',
  errorLogOpen: 'عرض سجل هذا الجهاز',
  errorLogAllDevices: 'أخطاء كل الأجهزة',

  aboutTitle: 'عن التطبيق',
  aboutIntro: 'تطبيق بيع ومخزون وديون لمحل صغير، يعمل دون اتصال ويزامن عند عودته.',
  aboutVersionLabel: 'الإصدار',
  aboutBuildLabel: 'تاريخ البناء',
  aboutLinksTitle: 'روابط',
  aboutOpenWeb: 'فتح التطبيق في المتصفح',
  aboutThanksTitle: 'شكر',
  aboutThanks:
    'شكرًا لكل من جرّب التطبيق في المحل وأبلغ عن خطأ أو اقترح تعديلًا. ملاحظاتكم هي التي جعلته أهدأ في الاستخدام اليومي.',
  aboutTechnicalTitle: 'تفاصيل تقنية',
  aboutTechnicalHint: 'حالة إعداد الاتصال وجدول التباين — للمالك والمطوّر.',

  logsVersion: 'الإصدار {version}',
  logsUntracked: 'قبل تتبّع الإصدار',
  logsCount: 'عدد الأخطاء المسجّلة: {count}',
  logsDownload: 'تنزيل ملف الأخطاء',
  /* سجل الأخطاء المحلي (اتنقل من ar.ts عشان الملف يفضل تحت 300 سطر). */
  logsTitle: 'سجل الأخطاء',
  logsEmpty: 'لا توجد أخطاء مسجّلة',
  logsClear: 'حذف السجل',
  logsClearConfirm: 'تأكيد الحذف',
  logsClearCancel: 'إلغاء',
  logsExport: 'تنزيل ملف الأخطاء',
} as const;
