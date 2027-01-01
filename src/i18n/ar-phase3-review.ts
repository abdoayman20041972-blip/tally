/**
 * نصوص شاشة المراجعة (المرحلة 3) — جزء من `ar-phase3` ومفصول عشان الملف
 * يفضل تحت حد الـ300 سطر.
 */
export const arPhase3Review = {
  reviewFieldPerformedAt: 'وقت التنفيذ',
  reviewFieldReason: 'السبب',
  reviewFieldCustomerName: 'العميل',
  reviewReasonBusinessDateSkew:
    'تاريخ العمل مختلف عن تاريخ التنفيذ بأكثر من يوم — راجع التاريخين قبل الموافقة.',
  reviewReasonPriceDrift: 'السعر المستخدم بعيد عن سعر الخادم — راجع السعرين قبل الموافقة.',
  reviewReasonVoidWindowExpired: 'انتهت نافذة الإلغاء (30 يومًا) — الموافقة تلغي التحصيل رغم ذلك.',
  reviewReasonTakeOverRequest:
    'طلب كاشير استلام فاتورة عضو آخر — الموافقة تنقل الفاتورة إلى جهازه، والرفض يتركها كما هي.',
  reviewReasonRowChangedReviewAgain:
    'تغيّرت الفاتورة بعد عرضها (الاستلام الذي وافقت عليه) — راجع الأرقام الجديدة ووافق مرة أخرى.',
} as const;
