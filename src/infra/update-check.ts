/**
 * فحص التحديث الحقيقي (طلب المستخدم، 1 يناير 2027): «تحديث الآن» لازم يجيب
 * البندل الجديد فعلًا، مش يعمل reload للقديم.
 *
 * المقارنة على اسم بندل الـJS: اللي محمّل دلوقتي في الصفحة مقابل اللي في
 * `index.html` على السيرفر (بلا كاش). الاسم بيتغيّر مع كل بناء، فالمقارنة
 * دليل قاطع إن فيه نسخة جديدة، ومش معتمدة على حالة الـservice worker.
 */

export interface UpdateCheck {
  /** فيه بندل أحدث على السيرفر من اللي شغال دلوقتي. */
  available: boolean;
  current: string | null;
  latest: string | null;
}

/** اسم بندل الـJS المحمّل في الصفحة دي. */
export function currentBundle(): string | null {
  const script = document.querySelector<HTMLScriptElement>('script[type="module"][src]');
  if (!script) return null;
  const match = script.src.match(/assets\/index-[A-Za-z0-9_-]+\.js/);
  return match ? match[0] : null;
}

/** بيقارن البندل المحمّل بالبندل اللي على السيرفر. */
export async function checkForUpdate(): Promise<UpdateCheck> {
  const current = currentBundle();
  try {
    const response = await fetch(`/index.html?ts=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) return { available: false, current, latest: null };
    const html = await response.text();
    const match = html.match(/assets\/index-[A-Za-z0-9_-]+\.js/);
    const latest = match ? match[0] : null;
    return { available: Boolean(latest && current && latest !== current), current, latest };
  } catch {
    return { available: false, current, latest: null };
  }
}

/**
 * التحديث الفعلي: يطلب من الـservice worker نسخة جديدة، يخلّي الـworker المستني
 * ياخد مكان القديم، وبعدين `location.reload()` **على نفس العنوان**.
 *
 * 1 يناير 2027 (عطل حقيقي): النسخة الأولى كانت بتمسح كل الـcaches وتعمل
 * `location.replace` بعنوان فيه `?v=<timestamp>`. مسح الـprecache بتاع
 * الـservice worker ساب التنقّل من غير أي أصل، فالصفحة طلعت `ERR_FAILED`.
 * مفيش مسح كاش ولا تغيير عنوان بقى: الـSW هو اللي بيجيب الجديد.
 */
export async function applyUpdate(): Promise<void> {
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations.map(async (registration) => {
          try {
            await registration.update();
          } catch {
            // فشل الطلب مش بيمنع الـreload — الـSW بيرجع للمخزّن لو النت وقع.
          }
          registration.waiting?.postMessage({ type: 'SKIP_WAITING' });
        }),
      );
    }
  } catch {
    // تجاهل: الـreload لسه بيجيب آخر HTML من الشبكة.
  }

  window.location.reload();
}
