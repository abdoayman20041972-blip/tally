/**
 * كود الجهاز المحلي (خطة 5.2/6.2). في المرحلة 0 كود محلي ثابت على الجهاز،
 * وفي المرحلة 1 بيتولد من صف `devices` بعد أول دخول.
 */
const STORAGE_KEY = 'tally.device_code.v1';
/**
 * معرّف التثبيت: UUID عشوائي ثابت للجهاز، ومش بيتغير مع كود العرض ولا مع
 * المسح القسري. ده اللي `op_id` بيشتق منه (مراجعة هليوم، عالي-4): كود العرض
 * عشوائي 4 خانات بس وكان بيتولد من جديد بعد المسح، فأي تصادم كان يخلّي
 * عملية جديدة تتحسب «already_applied» وتضيع بصمت.
 */
const INSTALL_KEY = 'tally.install_id.v1';
const CODE = /^[A-Za-z0-9-]{2,16}$/;
/** شكل بادئة رقم الفاتورة اللي السيرفر بيقبله (0048): حرف + 1–3 أرقام. */
const PREFIX = /^[A-Z][1-9][0-9]{0,2}$/;

/**
 * بادئة رقم الفاتورة لجهاز ما اتسجلش.
 *
 * الهوية بقيت بالإيميل وكلمة السر (قرار المستخدم 30 ديسمبر 2026)، ومفيش
 * تسجيل أجهزة. الفواتير لسه محتاجة بادئة بشكل `A1`، وكانت بتتولد `POC-XXXX`
 * والسيرفر بيرفضها كـ`bad_receipt_no` — يعني جهاز جديد ما كانش يقدر يبيع
 * أصلًا. البادئة دلوقتي بتتشتق من معرّف التثبيت: ثابتة على الجهاز، وبتدخل
 * ضمن الشكل المسموح.
 */
function generate(): string {
  const install = readInstallId().replace(/-/g, '');
  const seed = Number.parseInt(install.slice(-6), 16) || 0;
  const letter = String.fromCharCode(65 + (seed % 26));
  const number = 1 + (Math.floor(seed / 26) % 99);
  return `${letter}${number}`;
}

/** بيمسح كود الجهاز — المسح القسري بس، والكود بيتولّد من جديد بعدها. */
export function clearDeviceCode(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* التخزين ممكن يكون ممنوع */
  }
}

/** بيرجّع كود الجهاز زي ما هو بعد المسح (بيتحقق من الشكل قبل الحفظ). */
export function saveDeviceCode(code: string): void {
  if (!CODE.test(code)) return;
  try {
    localStorage.setItem(STORAGE_KEY, code);
  } catch {
    /* التخزين ممكن يكون ممنوع */
  }
}

/** معرّف التثبيت — بيتولد مرة واحدة وبيفضل. */
export function readInstallId(): string {
  try {
    const stored = localStorage.getItem(INSTALL_KEY);
    if (stored && /^[0-9a-f-]{36}$/i.test(stored)) return stored;
  } catch {
    /* التخزين ممكن يكون ممنوع — بنولّد معرّف للجلسة دي */
  }
  const id = crypto.randomUUID();
  try {
    localStorage.setItem(INSTALL_KEY, id);
  } catch {
    /* ignore */
  }
  return id;
}

/**
 * الكود المؤقت (`POC-`): الكود اللي بيتولّد لوحده لما مفيش كود محفوظ على
 * الجهاز. بقى تتبّع للتشخيص وترقيم الفواتير بس — ما بيمنعش أي عملية (قرار
 * المستخدم 30 ديسمبر 2026: الهوية بالإيميل وكلمة السر).
 */
export function isPlaceholderCode(code: string): boolean {
  return code.startsWith('POC-');
}

/**
 * هل على هذا الجهاز كود محفوظ (مش مؤقت)؟
 *
 * بتستخدمها شاشة إعداد الجهاز بس (تبنّي كود مسجّل بعد موافقة/مزامنة). مفيش
 * مسار بيع أو تحصيل بيسألها، ومفيش عملية بتترفض بسببها.
 */
export function hasSaleDevice(): boolean {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    return false;
  }
  if (!stored || !CODE.test(stored)) return false;
  return !isPlaceholderCode(stored);
}

export function readDeviceCode(): string {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    // كود `POC-` قديم على الجهاز بيتبدّل مرة واحدة ببادئة صالحة: شكله مش
    // مقبول في رقم الفاتورة، وما بقاش له معنى بعد ما اتشال تسجيل الأجهزة.
    if (stored && PREFIX.test(stored)) return stored;
  } catch {
    /* التخزين ممكن يكون ممنوع — بنولّد كود للجلسة دي */
  }
  const code = generate();
  try {
    localStorage.setItem(STORAGE_KEY, code);
  } catch {
    /* ignore */
  }
  return code;
}
