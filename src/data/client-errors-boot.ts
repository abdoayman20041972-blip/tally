/**
 * تشغيل رفع أخطاء الكلاينت (خطة المرحلة 7، بند 6).
 *
 * من غير الملف ده الكاتب والطابور كود ميت: `logError` بيسجل محليًا وبس، فولا
 * خطأ بيوصل للسيرفر والشاشة بتقول «مفيش أخطاء» وهي كذابة. هنا بنربط التلاتة:
 * الـlogger → الطابور → الرفع، وبنشغّل الرفع عند عودة النت وكل دقيقة.
 *
 * حارس التكرار: لو الرفع نفسه فشل وسجّل خطأ، الخطأ ده بيتسجل محليًا وما بيرجعش
 * للطابور، وإلا كان كل فشل شبكة بيولّد صف جديد للأبد.
 */
import { logError, setErrorSink } from '../infra/logger';
import { flushAllClientErrors, queueFromLog, type Submitter } from './client-errors';

/** أقل من كده مش محتاج: الرفع بيحصل كمان عند عودة النت. */
const FLUSH_INTERVAL_MS = 60_000;
/** منطقة الخطأ اللي بيجي من الرفع نفسه — ما ترجعش للطابور. */
const UPLOAD_AREA = 'client-errors-upload';

let flushing = false;

async function flushNow(submit?: Submitter): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    await flushAllClientErrors(submit);
  } catch (error) {
    // بيتسجل محليًا بس (مفيش sink وقتها) — شوف حارس التكرار فوق.
    logError(UPLOAD_AREA, error);
  } finally {
    flushing = false;
  }
}

/** بيرجّع مقبض الإيقاف والرفع اليدوي — الاختبارات والتطوير بس. */
export function startClientErrorUpload(submit?: Submitter): {
  stop: () => void;
  flush: () => Promise<void>;
} {
  setErrorSink((row) => {
    // الحارس على منطقة الرفع بس، مش على `flushing`: الرفع بيفضل شغال ثواني،
    // ولو الحارس اتعلق بالعلم ده كل خطأ بيحصل في الوقت ده كان بيضيع.
    if (row.area === UPLOAD_AREA) return;
    queueFromLog(row);
  });

  const flush = () => flushNow(submit);
  const onOnline = () => {
    void flush();
  };
  window.addEventListener('online', onOnline);
  const timer = window.setInterval(() => {
    void flush();
  }, FLUSH_INTERVAL_MS);
  // أول رفعة بعد المهمة الحالية مش جوّاها: الرفع الفوري كان بيقفل `flushing`
  // والخطأ اللي بيتسجل في نفس اللحظة بيستنى الدقيقة الجاية.
  const kickoff = window.setTimeout(() => {
    void flush();
  }, 0);

  return {
    flush,
    stop: () => {
      window.removeEventListener('online', onOnline);
      window.clearInterval(timer);
      window.clearTimeout(kickoff);
      setErrorSink(null);
    },
  };
}
