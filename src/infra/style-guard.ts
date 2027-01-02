/**
 * حارس ورقة الستايل (2 يناير 2027): الصفحة اللي تطلع من غير CSS تتصلّح لوحدها.
 *
 * اللي حصل فعلًا: المستخدم فتح التطبيق في نفس لحظة تبديل الديبلوي، فالـHTML
 * الجديد طلب ملف ستايل لسه ما وصلش لحافة الشبكة. النتيجة صفحة نص عريض ولينكات
 * زرقا — ومفيش حاجة في التطبيق كانت هتلمّها.
 *
 * العلاج مرة واحدة بس: نفكّ تسجيل الـservice worker، نمسح الكاش، ونعمل reload.
 * علامة في `sessionStorage` تمنع أي loop لو السبب مش الستايل.
 */

const FLAG = 'tally.style-recovery.v1';

/** ورقة الستايل اللي البناء بيحطها في الـHTML محمّلة فعلًا؟ */
function styleSheetMissing(): boolean {
  const own = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].filter(
    (link) => link.href.includes('/assets/'),
  );
  // مفيش ورقة في الـHTML (سيرفر التطوير): مفيش حاجة نحميها.
  if (own.length === 0) return false;
  return own.every((link) => link.sheet === null);
}

async function dropServiceWorkerAndCaches(): Promise<void> {
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((registration) => registration.unregister()));
  } catch {
    // المتصفح منع الوصول للـSW: نكمّل بمسح الكاش لوحده.
  }
  try {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
  } catch {
    // مفيش Cache API: الـreload هو اللي فاضل.
  }
}

export function installStyleGuard(): void {
  const run = (): void => {
    if (!styleSheetMissing()) {
      try {
        sessionStorage.removeItem(FLAG);
      } catch {
        // التخزين ممنوع: مفيش علامة، ومفيش loop.
      }
      return;
    }
    let recovered = false;
    try {
      recovered = sessionStorage.getItem(FLAG) === '1';
      if (!recovered) sessionStorage.setItem(FLAG, '1');
    } catch {
      // مش قادرين نضمن منع الـloop، فما نعملش reload.
      return;
    }
    if (recovered) return;
    void dropServiceWorkerAndCaches().then(() => window.location.reload());
  };

  if (document.readyState === 'complete') run();
  else window.addEventListener('load', run, { once: true });
}
