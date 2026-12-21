/**
 * كود الجهاز المحلي (خطة 5.2/6.2). في المرحلة 0 كود محلي ثابت على الجهاز،
 * وفي المرحلة 1 بيتولد من صف `devices` بعد أول دخول.
 */
const STORAGE_KEY = 'tally.device_code.v1';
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
