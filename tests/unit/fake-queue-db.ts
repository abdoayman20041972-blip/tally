import type { QueueDb, QueueTx } from '../../src/data/repos/pending-ops';
import type { OpTarget, OpTx } from '../../src/data/ops/types';

/**
 * قاعدة جهاز وهمية: جدول لكل اسم، ومُوزّع SQL صغير بيعرف الاستعلامات اللي
 * الطابور والبوابة والمصالحة بيستخدموها بس. الهدف اختبار المنطق مش SQLite.
 */
export interface FakeStore {
  [table: string]: Record<string, unknown>[];
}

const QUEUE = 'pending_ops';

export function fakeDb(store: FakeStore): QueueDb & { store: FakeStore } {
  function rows(table: string): Record<string, unknown>[] {
    store[table] = store[table] ?? [];
    return store[table];
  }

  const tx: QueueTx = {
    async execute(sql: string, params: unknown[]) {
      // أي `INSERT OR REPLACE` على جدول متزامن (شاشة البيع بتكتب `sales`):
      // صف واحد بمفتاح `id`، والاستبدال بيحل محل القديم زي SQLite.
      const replace = sql.match(/INSERT OR REPLACE INTO (\w+) \(([^)]+)\)/i);
      if (replace) {
        const table = replace[1] as string;
        const columns = (replace[2] ?? '').split(',').map((name) => name.trim());
        const row: Record<string, unknown> = {};
        columns.forEach((column, index) => {
          row[column] = params[index];
        });
        const list = rows(table);
        const at = list.findIndex((item) => item.id === row.id);
        if (at >= 0) list[at] = row;
        else list.push(row);
        return { rowsAffected: 1 };
      }
      const insert = sql.match(/INSERT OR IGNORE INTO (\w+)/i);
      if (insert) {
        const table = insert[1] as string;
        const [id, opId, kind, performedAt, payload, before, targets, userId, createdAt] = params;
        if (!rows(table).some((row) => row.op_id === opId)) {
          rows(table).push({
            id,
            op_id: opId,
            kind,
            performed_at: performedAt,
            payload,
            before_json: before,
            targets,
            status: 'queued',
            attempts: 0,
            last_error: null,
            user_id: userId ?? null,
            created_at: createdAt,
          });
        }
        return { rowsAffected: 1 };
      }
      // إدخال عادي على جدول متزامن (القيمة المتفائلة في البوابة).
      const plainInsert = sql.match(/INSERT INTO (\w+) \(([^)]+)\)\s*VALUES/i);
      if (plainInsert) {
        const table = plainInsert[1] as string;
        const columns = (plainInsert[2] as string).split(',').map((column) => column.trim());
        const row: Record<string, unknown> = {};
        columns.forEach((column, index) => {
          row[column] = params[index];
        });
        rows(table).push(row);
        return { rowsAffected: 1 };
      }
      if (/UPDATE pending_ops SET status = \?, last_error = \?/i.test(sql)) {
        const [status, error, opId] = params;
        for (const row of rows(QUEUE)) {
          if (row.op_id === opId) {
            row.status = status;
            row.last_error = error;
          }
        }
        return { rowsAffected: 1 };
      }
      if (/UPDATE pending_ops\s+SET id = \?, op_id = \?, payload = \?/i.test(sql)) {
        const [nextId, nextOpId, payload, oldOpId] = params;
        const row = rows(QUEUE).find((item) => item.op_id === oldOpId);
        if (!row) return { rowsAffected: 0 };
        row.id = nextId;
        row.op_id = nextOpId;
        row.payload = payload;
        row.status = 'queued';
        row.last_error = null;
        row.attempts = 0;
        return { rowsAffected: 1 };
      }
      if (/UPDATE pending_ops SET status = 'queued', last_error = NULL, attempts = 0/i.test(sql)) {
        const [opId] = params;
        for (const row of rows(QUEUE)) {
          if (row.op_id === opId) {
            row.status = 'queued';
            row.last_error = null;
            row.attempts = 0;
          }
        }
        return { rowsAffected: 1 };
      }
      if (/UPDATE pending_ops SET status = 'blocked'/i.test(sql)) {
        const [blockedBy, blockedAt, opId] = params;
        for (const row of rows(QUEUE)) {
          if (row.op_id === opId) {
            row.status = 'blocked';
            row.blocked_by = blockedBy;
            row.blocked_at = blockedAt;
          }
        }
        return { rowsAffected: 1 };
      }
      if (/UPDATE pending_ops SET status = 'queued', blocked_by = NULL/i.test(sql)) {
        const [opId] = params;
        for (const row of rows(QUEUE)) {
          if (row.op_id === opId) {
            row.status = 'queued';
            row.blocked_by = null;
            row.blocked_at = null;
          }
        }
        return { rowsAffected: 1 };
      }
      if (/UPDATE pending_ops SET payload = \?/i.test(sql)) {
        const [payload, opId] = params;
        for (const row of rows(QUEUE)) {
          if (row.op_id === opId) row.payload = payload;
        }
        return { rowsAffected: 1 };
      }
      if (/UPDATE pending_ops SET attempts/i.test(sql)) {
        const [error, opId] = params;
        for (const row of rows(QUEUE)) {
          if (row.op_id === opId) {
            row.attempts = Number(row.attempts ?? 0) + 1;
            row.last_error = error;
          }
        }
        return { rowsAffected: 1 };
      }
      if (/DELETE FROM pending_ops/i.test(sql)) {
        const cutoff = String(params[0] ?? '');
        store[QUEUE] = rows(QUEUE).filter(
          (row) =>
            !['done', 'rejected', 'failed'].includes(String(row.status)) ||
            String(row.created_at) >= cutoff,
        );
        return { rowsAffected: 1 };
      }
      // استبدال أسطر الفاتورة بلقطة السيرفر (رفض lines_diverged).
      const delBy = sql.match(/^DELETE FROM (\w+) WHERE (\w+) = \?\s*$/i);
      if (delBy) {
        const table = delBy[1] as string;
        const column = delBy[2] as string;
        const before = rows(table).length;
        store[table] = rows(table).filter((row) => row[column] !== params[0]);
        return { rowsAffected: before - (store[table] as Record<string, unknown>[]).length };
      }
      const ins = sql.match(/^INSERT INTO (\w+) \(([^)]+)\) VALUES/i);
      if (ins) {
        const table = ins[1] as string;
        const columns = (ins[2] as string).split(',').map((column) => column.trim());
        const row: Record<string, unknown> = {};
        columns.forEach((column, index) => {
          row[column] = params[index];
        });
        rows(table).push(row);
        return { rowsAffected: 1 };
      }
      // مصالحة الأسطر (ع-18): حذف اللي مش في اللقطة، وتحديث صف بسطر بشرطين.
      const delNotIn = sql.match(/^DELETE FROM (\w+) WHERE sale_id = \? AND id NOT IN/i);
      if (delNotIn) {
        const table = delNotIn[1] as string;
        const keep = new Set(params.slice(1).map((value) => String(value)));
        const before = rows(table).length;
        store[table] = rows(table).filter(
          (row) => !(row.sale_id === params[0] && !keep.has(String(row.id))),
        );
        return { rowsAffected: before - (store[table] as Record<string, unknown>[]).length };
      }
      const updSale = sql.match(/^UPDATE (\w+) SET ([\s\S]+?) WHERE id = \? AND sale_id = \?/i);
      if (updSale) {
        const table = updSale[1] as string;
        const columns = [...(updSale[2] as string).matchAll(/(\w+) = \?/g)].map(
          (m) => m[1] as string,
        );
        const id = params[params.length - 2];
        const row = rows(table).find((item) => item.id === id);
        if (!row) return { rowsAffected: 0 };
        columns.forEach((column, index) => {
          row[column] = params[index];
        });
        return { rowsAffected: 1 };
      }
      // UPDATE بسيط بمفتاح id (إرجاع إجمالي لقطة الأسطر بعد `current`).
      const updById = sql.match(/^UPDATE (\w+) SET ([\s\S]+?) WHERE id = \?$/i);
      if (updById) {
        const table = updById[1] as string;
        const columns = [...(updById[2] as string).matchAll(/(\w+) = \?/g)].map(
          (m) => m[1] as string,
        );
        const id = params[params.length - 1];
        const row = rows(table).find((item) => item.id === id);
        if (!row) return { rowsAffected: 0 };
        columns.forEach((column, index) => {
          row[column] = params[index];
        });
        return { rowsAffected: 1 };
      }
      const del = sql.match(/^DELETE FROM (\w+) WHERE id = \?/i);
      if (del) {
        const table = del[1] as string;
        const [id] = params;
        store[table] = rows(table).filter((row) => row.id !== id);
        return { rowsAffected: 1 };
      }
      const update = sql.match(/^UPDATE (\w+) SET (.+) WHERE id = \?/i);
      if (update) {
        const table = update[1] as string;
        const columns = [...(update[2] as string).matchAll(/(\w+) = \?/g)].map(
          (m) => m[1] as string,
        );
        const id = params[params.length - 1];
        const row = rows(table).find((item) => item.id === id);
        if (!row) return { rowsAffected: 0 };
        columns.forEach((column, index) => {
          row[column] = params[index];
        });
        return { rowsAffected: 1 };
      }
      throw new Error(`unhandled execute: ${sql}`);
    },
    async getAll<T>(sql: string, params: unknown[]): Promise<T[]> {
      // عملاء بلا أي حركة (0092): EXISTS على sales وcustomer_ledger — الفيك
      // بيقيّم الشرط من المتجر بدل ما يفسّر SQL.
      if (/FROM customers c/i.test(sql) && /NOT EXISTS/i.test(sql)) {
        const shopId = params[0];
        const busy = new Set([
          ...(store.sales ?? []).map((row) => row.customer_id),
          ...(store.customer_ledger ?? []).map((row) => row.customer_id),
        ]);
        return (store.customers ?? [])
          .filter((row) => row.shop_id === shopId && !busy.has(row.id))
          .map((row) => ({ id: row.id })) as T[];
      }
      // حارس الترتيب وقرارات المراجعة (المرحلة 3): نفس الجدول بحالات مختلفة.
      if (/FROM pending_ops WHERE status IN \('queued', 'review', 'blocked'\)/i.test(sql)) {
        return rows(QUEUE)
          .filter((row) => ['queued', 'review', 'blocked'].includes(String(row.status)))
          .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))) as T[];
      }
      if (/FROM pending_ops WHERE status IN \('queued', 'blocked'\)/i.test(sql)) {
        return rows(QUEUE)
          .filter((row) => ['queued', 'blocked'].includes(String(row.status)))
          .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))) as T[];
      }
      if (/FROM pending_ops WHERE status IN \('review', 'blocked'\)/i.test(sql)) {
        return rows(QUEUE)
          .filter((row) => ['review', 'blocked'].includes(String(row.status)))
          .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))) as T[];
      }
      if (/FROM pending_ops WHERE payload LIKE/i.test(sql)) {
        const needle = String(params[0] ?? '');
        return rows(QUEUE).filter((row) => String(row.payload).includes(needle)) as T[];
      }
      // عزل الطابور: العملية بتترفع بحساب صاحبها بس، والصفوف اللي بلا صاحب
      // (جهاز قديم / من غير جلسة) ما بتترفعش بحساب حد.
      const owned = /user_id = \? OR \(\? IS NULL AND user_id IS NULL\)/i.test(sql);
      if (owned) {
        const userId = params[0] ?? null;
        const wanted = sql.includes("status IN ('queued', 'blocked')")
          ? ['queued', 'blocked']
          : ['queued'];
        return rows(QUEUE)
          .filter((row) => {
            if (!wanted.includes(String(row.status))) return false;
            const owner = row.user_id ?? null;
            return userId === null ? owner === null : owner === userId;
          })
          .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))) as T[];
      }
      if (/FROM pending_ops WHERE status = 'queued'/i.test(sql)) {
        return rows(QUEUE)
          .filter((row) => row.status === 'queued')
          .slice(0, Number(params[0] ?? 50)) as T[];
      }
      if (/SELECT targets FROM pending_ops/i.test(sql)) {
        const needle = String(params[0] ?? '');
        return rows(QUEUE).filter((row) => String(row.targets).includes(needle)) as T[];
      }
      const byColumn = sql.match(/SELECT id FROM (\w+) WHERE (\w+) = \? LIMIT 1/i);
      if (byColumn) {
        const row = rows(byColumn[1] as string).find(
          (item) => item[byColumn[2] as string] === params[0],
        );
        return (row ? [{ id: row.id }] : []) as T[];
      }
      throw new Error(`unhandled getAll: ${sql}`);
    },
    async getOptional<T>(sql: string, params: unknown[]): Promise<T | null> {
      // قرار مراجعة لعملية (المرحلة 3): الجدول مش موجود في الاختبارات القديمة.
      if (/FROM review_decisions WHERE op_id = \?/i.test(sql)) return null;
      if (/SELECT \* FROM pending_ops WHERE op_id = \?/i.test(sql)) {
        const row = rows(QUEUE).find((item) => item.op_id === params[0]);
        return (row ?? null) as T | null;
      }
      if (/SELECT max\(created_at\) AS last FROM pending_ops/i.test(sql)) {
        const stamps = rows(QUEUE)
          .map((row) => String(row.created_at ?? ''))
          .filter(Boolean)
          .sort();
        return { last: stamps.length ? stamps[stamps.length - 1] : null } as T;
      }
      if (
        /count\(\*\) AS n FROM pending_ops WHERE status IN \('queued', 'review', 'failed', 'blocked'\)/i.test(
          sql,
        )
      ) {
        const n = rows(QUEUE).filter((row) =>
          ['queued', 'review', 'failed', 'blocked'].includes(String(row.status)),
        ).length;
        return { n } as T;
      }
      if (/count\(\*\) AS n FROM pending_ops WHERE status IN \('queued', 'blocked'\)/i.test(sql)) {
        const n = rows(QUEUE).filter((row) =>
          ['queued', 'blocked'].includes(String(row.status)),
        ).length;
        return { n } as T;
      }
      if (
        /count\(\*\) AS n FROM pending_ops WHERE status = 'queued'\s+AND \(user_id IS \? OR user_id IS NULL\)/i.test(
          sql,
        )
      ) {
        const userId = params[0] ?? null;
        const n = rows(QUEUE).filter(
          (row) =>
            row.status === 'queued' &&
            (userId === null || row.user_id === null || row.user_id === userId),
        ).length;
        return { n } as T;
      }
      if (/count\(\*\) AS n FROM pending_ops WHERE status = 'queued'/i.test(sql)) {
        const n = rows(QUEUE).filter((row) => row.status === 'queued').length;
        return { n } as T;
      }
      if (/count\(\*\) AS n FROM pending_ops WHERE targets LIKE/i.test(sql)) {
        const needle = String(params[0] ?? '');
        const n = rows(QUEUE).filter((row) => String(row.targets).includes(needle)).length;
        return { n } as T;
      }
      if (/SELECT op_id FROM pending_ops WHERE op_id = \?/i.test(sql)) {
        const row = rows(QUEUE).find((item) => item.op_id === params[0]);
        return (row ? { op_id: row.op_id } : null) as T | null;
      }
      if (/coalesce\(attempts, 0\) AS attempts/i.test(sql)) {
        const row = rows(QUEUE).find((item) => item.op_id === params[0]);
        return { attempts: Number(row?.attempts ?? 0) } as T;
      }
      const byId = sql.match(/^SELECT \* FROM (\w+) WHERE id = \?$/i);
      if (byId) {
        const row = rows(byId[1] as string).find((item) => item.id === params[0]);
        return (row ?? null) as T | null;
      }
      // SELECT بأعمدة محددة بمفتاح id، وبشرط sale_id اختياري (مصالحة الأسطر).
      const byIdCols = sql.match(
        /^SELECT ([\w, ]+) FROM (\w+) WHERE id = \?(?: AND sale_id = \?)?$/i,
      );
      if (byIdCols) {
        const columns = (byIdCols[1] as string).split(',').map((column) => column.trim());
        const row = rows(byIdCols[2] as string).find(
          (item) => item.id === params[0] && (params.length < 2 || item.sale_id === params[1]),
        );
        if (!row) return null;
        const out: Record<string, unknown> = {};
        for (const column of columns) out[column] = row[column] ?? null;
        return out as T;
      }
      throw new Error(`unhandled getOptional: ${sql}`);
    },
  };

  return {
    store,
    ...tx,
    async writeTransaction<T>(work: (inner: QueueTx) => Promise<T>): Promise<T> {
      return work(tx);
    },
  };
}

/** معاملة مصالحة بس (UPDATE/DELETE) — بتتستدعى مباشرة. */
export function fakeTx(store: FakeStore): OpTx & { store: FakeStore } {
  const db = fakeDb(store);
  return {
    store,
    execute: db.execute,
    getAll: db.getAll,
    getOptional: db.getOptional,
  };
}

export const products: Record<string, unknown>[] = [
  { id: 'p1', name: 'فراخ', unit: 'kg', price: 12000, sort: 1, active: 1 },
  { id: 'p2', name: 'بط', unit: 'kg', price: 15000, sort: 2, active: 1 },
];

export function target(table: string, id: string): OpTarget {
  return { table, id };
}
