/**
 * `op_id` ثابت لكل عملية رفع (المرحلة 1، بند 3).
 * PowerSync بيعيد المحاولة على نفس الصف بنفس `clientId`، فالـid لازم يفضل هو هو
 * عشان `applied_ops` تمنع التنفيذ مرتين. بنخزنه في localStorage بمفتاح الجدول+clientId.
 */
const STORAGE_KEY = 'tally.upload_op_id.v1';
const MAX_ENTRIES = 200;

type Store = Record<string, string>;

function read(): Store {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Store) : {};
  } catch {
    return {};
  }
}

function write(store: Store): void {
  try {
    const keys = Object.keys(store);
    if (keys.length > MAX_ENTRIES) {
      for (const key of keys.slice(0, keys.length - MAX_ENTRIES)) delete store[key];
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    /* التخزين ممكن يكون ممنوع — بنكمل بمعرّف جديد كل محاولة */
  }
}

export function opIdFor(table: string, clientId: number): string {
  const key = `${table}:${clientId}`;
  const store = read();
  const existing = store[key];
  if (existing) return existing;
  const created = crypto.randomUUID();
  store[key] = created;
  write(store);
  return created;
}

export function clearOpId(table: string, clientId: number): void {
  const store = read();
  delete store[`${table}:${clientId}`];
  write(store);
}
