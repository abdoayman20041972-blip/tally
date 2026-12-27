import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  listCustomers,
  listLockedCustomerIds,
  listPendingCustomerCreates,
} from '../../src/data/repos/customers';
import {
  listBlockedOpeningCancelCustomerIds,
  listCancellableOpeningBalances,
  listOpeningBalanceCustomerIds,
} from '../../src/data/repos/customer-opening';
import { insertOp, listQueued, type QueueDb, type QueueTx } from '../../src/data/repos/pending-ops';

/**
 * شكل الاستعلامات على مخطط الجهاز (24 ديسمبر).
 *
 * جداول PowerSync المحلية بتتعمل `WITHOUT ROWID`، فأي استعلام بيستعمل `rowid`
 * بيرمي «no such column: rowid» وقت التشغيل. ده اللي وقّف شاشة العملاء على الحي:
 * `listQueued` كان بيرتّب بـrowid، فالقايمة ما وصلتش — والطابور نفسه ما كانش
 * بيطلع عشان يترفع، يعني كل كتابة في المرحلة ٢ كانت بتستنى على الفاضي.
 *
 * الاختبار هنا بيبني نفس المخطط المحلي (نفس الجداول والأعمدة، وWITHOUT ROWID
 * زي PowerSync) في SQLite حقيقي، وبيشغّل عليه قراءات الشاشة والطابور. استعلام
 * مش مطابق للمخطط بيفشل هنا في CI مش على جهاز صاحب المحل.
 */

const SHOP = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER_SHOP = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const schemaSource = ['schema.ts', 'schema-phase3.ts', 'schema-phase5.ts']
  .map((file) => fs.readFileSync(path.resolve('src/data', file), 'utf8'))
  .join('\n');

/** جسم الأقواس المتوازية اللي بيبدأ عند `openIndex`. */
function balanced(source: string, openIndex: number): string {
  let depth = 0;
  for (let i = openIndex; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return source.slice(openIndex + 1, i);
    }
  }
  throw new Error('unbalanced parentheses');
}

interface LocalTable {
  name: string;
  columns: Map<string, string>;
}

/** الجداول وأعمدتها زي ما هي مكتوبة في `src/data/schema.ts`. */
function readLocalTables(): LocalTable[] {
  const byVar = new Map<string, Map<string, string>>();
  for (const match of schemaSource.matchAll(/const (\w+) = new Table\(/g)) {
    const body = balanced(schemaSource, (match.index ?? 0) + match[0].length - 1);
    const columns = new Map<string, string>();
    for (const column of body.matchAll(/(\w+):\s*column\.(\w+)/g)) {
      columns.set(column[1] as string, column[2] as string);
    }
    byVar.set(match[1] as string, columns);
  }

  const schemaStart = schemaSource.indexOf('new Schema(');
  if (schemaStart < 0) throw new Error('AppSchema not found');
  const schemaBody = balanced(schemaSource, schemaStart + 'new Schema'.length)
    .trim()
    .replace(/^\{/, '')
    .replace(/\}$/, '');

  const tables: LocalTable[] = [];
  for (const entry of schemaBody.split(',')) {
    const item = entry.trim();
    if (!item) continue;
    const [name, variable] = item.split(':').map((part) => part.trim());
    const columns = byVar.get(variable ?? name ?? '');
    if (!name || !columns) throw new Error(`unmapped schema entry: ${item}`);
    tables.push({ name, columns });
  }
  return tables;
}

const SQL_TYPES: Record<string, string> = { text: 'TEXT', integer: 'INTEGER', real: 'REAL' };

/** نفس اللي PowerSync بتعمله: جدول لكل اسم، `id` مفتاح أساسي، ومن غير rowid. */
function buildSchema(db: DatabaseSync): void {
  for (const table of readLocalTables()) {
    const columns = [...table.columns].map(
      ([name, type]) => `"${name}" ${SQL_TYPES[type] ?? 'TEXT'}`,
    );
    const body = [`id TEXT NOT NULL PRIMARY KEY`, ...columns].join(', ');
    db.exec(`CREATE TABLE "${table.name}" (${body}) WITHOUT ROWID`);
  }
}

type SqlParams = (string | number | null)[];

function asParams(params: unknown[]): SqlParams {
  return params.map((value) =>
    value === undefined || value === null ? null : (value as string | number),
  );
}

/** واجهة القاعدة اللي الشاشة بتستعملها، على SQLite حقيقي. */
function localDb(db: DatabaseSync): QueueDb {
  const tx: QueueTx = {
    async execute(sql, params) {
      db.prepare(sql).run(...asParams(params));
    },
    async getAll<T>(sql: string, params: unknown[]) {
      return db.prepare(sql).all(...asParams(params)) as T[];
    },
    async getOptional<T>(sql: string, params: unknown[]) {
      const row = db.prepare(sql).get(...asParams(params));
      return row === undefined ? null : (row as T);
    },
  };
  return {
    ...tx,
    async writeTransaction<T>(work: (inner: QueueTx) => Promise<T>) {
      return work(tx);
    },
  };
}

function emptyDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  buildSchema(db);
  return db;
}

function seedCustomers(db: DatabaseSync): void {
  const customer = db.prepare(
    `INSERT INTO customers (id, shop_id, name, phone, note, credit_limit, active, created_at, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  customer.run('c1', SHOP, 'Ali', '0100', null, null, 1, '2026-12-20T09:00:00Z', 'u1');
  customer.run('c2', SHOP, 'Basem', null, 'جملة', 5000, 1, '2026-12-20T09:01:00Z', 'u1');
  customer.run('c3', OTHER_SHOP, 'Other shop', null, null, null, 1, '2026-12-20T09:02:00Z', 'u9');

  const ledger = db.prepare(
    `INSERT INTO customer_ledger
       (id, shop_id, customer_id, amount, reason, ref_id, reversed_ref_id, business_date, at,
        note, created_at, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  ledger.run(
    'l1',
    SHOP,
    'c1',
    2500,
    'opening_balance',
    null,
    null,
    '2026-12-20',
    '2026-12-20T09:10:00Z',
    null,
    '2026-12-20T09:10:00Z',
    'u1',
  );
  ledger.run(
    'l2',
    SHOP,
    'c1',
    1000,
    'credit_sale',
    null,
    null,
    '2026-12-21',
    '2026-12-21T09:10:00Z',
    null,
    '2026-12-21T09:10:00Z',
    'u1',
  );
  ledger.run(
    'l3',
    SHOP,
    'c2',
    -400,
    'payment',
    null,
    null,
    '2026-12-21',
    '2026-12-21T10:10:00Z',
    null,
    '2026-12-21T10:10:00Z',
    'u1',
  );
  ledger.run(
    'l4',
    OTHER_SHOP,
    'c3',
    999,
    'opening_balance',
    null,
    null,
    '2026-12-21',
    '2026-12-21T11:10:00Z',
    null,
    '2026-12-21T11:10:00Z',
    'u9',
  );
}

describe('قراءات شاشة العملاء على المخطط المحلي', () => {
  it('قايمة العملاء: الفلتر بالمحل والرصيد مجموع الدفتر', async () => {
    const db = emptyDb();
    seedCustomers(db);

    const rows = await listCustomers(SHOP, localDb(db));

    expect(rows.map((row) => row.id)).toEqual(['c1', 'c2']);
    expect(rows.find((row) => row.id === 'c1')?.balance).toBe(3500);
    expect(rows.find((row) => row.id === 'c2')?.balance).toBe(-400);
    expect(rows.find((row) => row.id === 'c2')?.creditLimit).toBe(5000);
    expect(rows.find((row) => row.id === 'c1')?.creditLimit).toBeNull();
  });

  it('القيود الافتتاحية: عميل واحد بس اتسجل له', async () => {
    const db = emptyDb();
    seedCustomers(db);

    await expect(listOpeningBalanceCustomerIds(SHOP, localDb(db))).resolves.toEqual(['c1']);
  });

  it('إلغاء الرصيد الافتتاحي: القيد الافتتاحي لوحده وبس، وفي نفس المحل', async () => {
    const db = emptyDb();
    seedCustomers(db);
    // c1 عليه قيد افتتاحي + قيد بيع ⇒ ممنوع، وc2 عليه قيد دفع واحد ⇒ ممنوع،
    // وc3 في محل تاني ⇒ بره النتيجة.
    await expect(listCancellableOpeningBalances(SHOP, localDb(db))).resolves.toEqual([]);

    db.prepare(
      `INSERT INTO customers (id, shop_id, name, phone, note, credit_limit, active, created_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run('c4', SHOP, 'Nour', null, null, null, 1, '2026-12-22T09:00:00Z', 'u1');
    db.prepare(
      `INSERT INTO customer_ledger
         (id, shop_id, customer_id, amount, reason, ref_id, reversed_ref_id, business_date, at,
          note, created_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      'l5',
      SHOP,
      'c4',
      -700,
      'opening_balance',
      null,
      null,
      '2026-12-22',
      '2026-12-22T09:10:00Z',
      null,
      '2026-12-22T09:10:00Z',
      'u1',
    );

    await expect(listCancellableOpeningBalances(SHOP, localDb(db))).resolves.toEqual([
      { customerId: 'c4', ledgerId: 'l5' },
    ]);
  });

  it('الزر ما بيرجعش يظهر بعد إلغاء ناجح قبل ما الحذف ينزل بالمزامنة', async () => {
    const db = emptyDb();
    seedCustomers(db);
    const queue = localDb(db);

    await insertOp(queue, {
      opId: 'op-cancel',
      kind: 'cancel_opening_balance',
      performedAt: '2026-12-24T09:00:00Z',
      payload: { customer_id: 'c1', ledger_id: 'l1' },
      before: {},
      targets: [],
    });

    // في الطابور: ممنوع.
    await expect(listBlockedOpeningCancelCustomerIds(queue)).resolves.toEqual(['c1']);

    // السيرفر نفّذ (done) بس القيد لسه على الجهاز: ممنوع برضه.
    db.prepare("UPDATE pending_ops SET status = 'done' WHERE op_id = 'op-cancel'").run();
    await expect(listBlockedOpeningCancelCustomerIds(queue)).resolves.toEqual(['c1']);

    // الحذف نزل بالمزامنة: القيد مش موجود، فمفيش داعي نمنع.
    db.prepare("DELETE FROM customer_ledger WHERE id = 'l1'").run();
    await expect(listBlockedOpeningCancelCustomerIds(queue)).resolves.toEqual([]);

    // عملية اترفضت: السيرفر ما نفّذش، فمش منع (وإلا الزرار يختفي أسبوع).
    db.prepare("UPDATE pending_ops SET status = 'rejected' WHERE op_id = 'op-cancel'").run();
    await expect(listBlockedOpeningCancelCustomerIds(queue)).resolves.toEqual([]);
  });

  it('العميل المستني الرفع والحقل المقفول بيقروا من الطابور', async () => {
    const db = emptyDb();
    const queue = localDb(db);

    await insertOp(queue, {
      opId: 'op-a',
      kind: 'create_customer',
      performedAt: '2026-12-24T08:00:00Z',
      payload: { name: 'عميل جديد', phone: '0101' },
      before: {},
      targets: [],
    });
    await insertOp(queue, {
      opId: 'op-b',
      kind: 'set_credit_limit',
      performedAt: '2026-12-24T08:05:00Z',
      payload: { customer_id: 'c1', credit_limit: 9000 },
      before: {},
      targets: [{ table: 'customers', id: 'c1' }],
    });
    db.prepare(`UPDATE pending_ops SET status = 'review' WHERE op_id = ?`).run('op-b');

    await expect(listPendingCustomerCreates(queue)).resolves.toEqual([
      {
        opId: 'op-a',
        name: 'عميل جديد',
        phone: '0101',
        note: null,
        performedAt: '2026-12-24T08:00:00Z',
      },
    ]);
    await expect(listLockedCustomerIds(queue)).resolves.toEqual(['c1']);
  });

  it('الطابور بيطلع بترتيب الكتابة من غير rowid', async () => {
    const db = emptyDb();
    const queue = localDb(db);

    // الاتنين بنفس `created_at`، والترتيب لازم ييجي من `op_id` (ULID) مش من
    // ترتيب الإدخال ولا من rowid اللي مش موجود أصلاً.
    await insertOp(queue, {
      opId: 'op-2',
      kind: 'create_customer',
      performedAt: '2026-12-24T08:00:00Z',
      payload: { name: 'تاني' },
      before: {},
      targets: [],
    });
    await insertOp(queue, {
      opId: 'op-1',
      kind: 'create_customer',
      performedAt: '2026-12-24T08:00:00Z',
      payload: { name: 'أول' },
      before: {},
      targets: [],
    });
    db.prepare(`UPDATE pending_ops SET created_at = '2026-12-24T00:00:00Z'`).run();

    const queued = await listQueued(queue);

    expect(queued.map((op) => op.opId)).toEqual(['op-1', 'op-2']);
    expect(queued.map((op) => op.payload.name)).toEqual(['أول', 'تاني']);
  });
});

describe('حرس المخطط المحلي', () => {
  it('مفيش استعلام في src بيستعمل rowid', () => {
    const files: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.tsx?$/.test(entry.name)) files.push(full);
      }
    };
    walk(path.resolve('src'));

    const sqlLine = /(select|from|order by|where)\b/i;
    const offenders = files.filter((file) =>
      fs
        .readFileSync(file, 'utf8')
        .split('\n')
        .some((line) => sqlLine.test(line) && /\browid\b/i.test(line)),
    );

    expect(offenders).toEqual([]);
  });
});
