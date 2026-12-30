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

function generate(): string {
  const random = crypto.randomUUID().replace(/-/g, '').slice(0, 4).toUpperCase();
  return `POC-${random}`;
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
 * الكود المؤقت (`POC-`): كود مرحلة 0/1 اللي بيتولّد لوحده لما مفيش كود مسجّل
 * على الجهاز. مش كود بيع — شاشة البيع والسيرفر بيرفضوه (`device_not_sale`)،
 * والقاعدة هنا في مكان واحد عشان الطرفين ما يفترقوش.
 */
export function isPlaceholderCode(code: string): boolean {
  return code.startsWith('POC-');
}

/**
 * هل على هذا الجهاز كود بيع مسجّل فعلًا؟
 *
 * `readDeviceCode` بتولّد كود `POC-` من نفسها لو مفيش كود محفوظ، وشاشة البيع
 * والسيرفر بيرفضوا `POC-`، فجهاز المالك اللي ما كمّلش «إعداد الجهاز» كان
 * بياخد «الجهاز ليس جهاز بيع» من غير طريق للإصلاح. الشاشة بتسأل الدالة دي
 * الأول وتودّيه لإعداد الجهاز بدل الرسالة الميتة.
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
    if (stored && CODE.test(stored)) return stored;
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
