/**
 * أي مسار تحت `/assets` مش موجود لازم يرجّع 404 حقيقي (2 يناير 2027).
 *
 * Pages كان بيرجّع صفحة التطبيق (`index.html`) بـ200 لأي مسار مش موجود، و`_headers`
 * بتاعة `/assets/*` بتخزّن الاستجابة سنة كاملة `immutable`. النتيجة: طلب ملف
 * ستايل في لحظة تبديل الديبلوي اتخزّن مكانه HTML، والصفحة فضلت من غير تصميم
 * مهما اتعمل reload — و`nosniff` بيمنع المتصفح إنه يطبّق الـHTML كـstylesheet.
 *
 * الحل: الاستجابة اللي نوعها HTML لطلب تحت `/assets` بتبقى 404 و`no-store`،
 * فأي محاولة تانية بترجع للشبكة بدل الكاش المسموم.
 */
interface NextContext {
  next: () => Promise<Response>;
}

export const onRequest = async (context: NextContext): Promise<Response> => {
  const response = await context.next();
  const type = response.headers.get('content-type') ?? '';
  if (!type.includes('text/html')) return response;
  return new Response('Not found', {
    status: 404,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
};
