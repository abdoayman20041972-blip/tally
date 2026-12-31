// المانيفست: تعريف واحد، مستخدم في حساب النسخة وفي المقارنة بعد الاستعادة.
//
// المانيفست مافيهوش صفوف ولا قيم: أعداد + هاش لكل جدول + جرد سكيما + سجل
// الترحيلات + كوميت التطبيق. فبيتخزن نص عادي جنب النسخة المشفّرة (خطة بند ١).
//
// صيغة الهاش واحدة في الاتنين: `sha256(string_agg(row_to_json(t)::text, '|'
// order by <pk>))` مع `TimeZone=UTC` و`extra_float_digits=0` في نفس الجلسة.
// أي اختلاف في الصيغة بين الحساب والمقارنة بيطلع فروق وهمية أو بيخفي فروق
// حقيقية، فالصيغة هنا في مكان واحد بس.

import { quoteIdent, quoteLiteral } from './pg.mjs';
import { HASH_FORMAT, HASH_FORMAT_V1, HASH_FORMAT_V2, hashSql } from './hash.mjs';

// الصيغة بتتقرا من المانيفست وقت المقارنة، فبنعيد التصدير عشان الاختبارات
// والمقارنة يستخدموا نفس التعريف الواحد.
export { HASH_FORMAT, HASH_FORMAT_V1, HASH_FORMAT_V2, hashSql };

export const SESSION_SETTINGS = "TimeZone='UTC', extra_float_digits=0";
export const MANIFEST_FORMAT = 1;

// نطاق النسخة: public كامل، وauth.users + auth.identities بس (قرار 7أ).
export const SCOPE = [
  { schema: 'public' },
  { schema: 'auth', table: 'users' },
  { schema: 'auth', table: 'identities' },
];

export async function listScope(session) {
  const out = [];
  for (const spec of SCOPE) {
    const tables = await listTables(session, spec.schema, spec.table);
    out.push(...tables);
  }
  return out;
}

export async function listTables(session, schema = 'public', only = null) {
  const rows = await session.query(
    `select c.relname
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = ${quoteLiteral(schema)} and c.relkind in ('r', 'p')
        ${only ? `and c.relname = ${quoteLiteral(only)}` : ''}
      order by c.relname`,
  );
  const tables = [];
  for (const [name] of rows) {
    const pkRows = await session.query(
      `select a.attname
         from pg_index i
         join pg_class c on c.oid = i.indrelid
         join pg_namespace n on n.oid = c.relnamespace
         join unnest(i.indkey) with ordinality as k(attnum, ord) on true
         join pg_attribute a on a.attrelid = c.oid and a.attnum = k.attnum
        where n.nspname = ${quoteLiteral(schema)}
          and c.relname = ${quoteLiteral(name)}
          and i.indisprimary
        order by k.ord`,
    );
    tables.push({ schema, table: name, pk: pkRows.map((r) => r[0]) });
  }
  return tables;
}

export async function tableFacts(session, spec, format = HASH_FORMAT) {
  const rows = await session.query(hashSql(spec, format));
  const [count, hash] = rows[0] ?? ['0', ''];
  return { schema: spec.schema, table: spec.table, rows: Number(count), sha256: hash };
}

// matview مش داخل النطاق: بياناته مش بتتستعاد بأمر --data-only (بيتعمل refresh)،
// فوجوده كان هيخلّي «صفر فروق» يا إما يكذب يا إما يعدّي من غير ما يشوفه. بنفشل
// بصوت عالي بدل ما نتجاهله بصمت.
export async function assertNoMatviews(session, schema = 'public') {
  const rows = await session.query(
    `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = ${quoteLiteral(schema)} and c.relkind = 'm' order by 1`,
  );
  if (rows.length) {
    throw new Error(`materialized views are outside the backup scope: ${rows.map((r) => r[0]).join(', ')}`);
  }
}

// السيكونسات: قيمها بتتستعاد مع بيانات public (setval في الأرشيف)، فمقارنتها
// جزء من «صفر فروق» مش زيادة.
export async function sequenceFacts(session, schema = 'public') {
  const rows = await session.query(
    `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = ${quoteLiteral(schema)} and c.relkind = 'S' order by 1`,
  );
  const out = [];
  for (const [name] of rows) {
    const row =
      (await session.query(`select last_value, is_called from ${quoteIdent(schema)}.${quoteIdent(name)}`))[0] ??
      [];
    out.push({ schema, name, last_value: String(row[0] ?? ''), is_called: row[1] === 't' });
  }
  return out;
}

export function compareSequences(expected, actual) {
  const diffs = [];
  const got = new Map(actual.map((s) => [`${s.schema}.${s.name}`, s]));
  for (const want of expected ?? []) {
    const key = `${want.schema}.${want.name}`;
    const mine = got.get(key);
    // قيم السيكونسات مش MVCC: القيمة بتتقرا من المانيفست **قبل** الـdump،
    // والأرشيف بياخد قيمة وقت الـdump، فأي nextval متزامن بيخلي اللي في الأرشيف
    // أعلى — وده مش فرق. الفرق الحقيقي هو قيمة أقل في الهدف (استعادة ناقصة)،
    // أو سيكونس كان مستخدم ورجع غير مستخدم.
    if (!mine) diffs.push({ sequence: key, kind: 'missing', expected: want.last_value });
    else if (BigInt(mine.last_value || '0') < BigInt(want.last_value || '0')) {
      diffs.push({ sequence: key, kind: 'value', expected: want.last_value, actual: mine.last_value });
    } else if (want.is_called === true && mine.is_called === false) {
      diffs.push({ sequence: key, kind: 'is_called', expected: true, actual: false });
    }
    got.delete(key);
  }
  for (const [key, value] of got) diffs.push({ sequence: key, kind: 'extra', actual: value.last_value });
  return diffs;
}

export function compareInventory(expected, actual) {
  const diffs = [];
  for (const [key, value] of Object.entries(expected ?? {})) {
    if (Number(actual?.[key]) !== Number(value)) {
      diffs.push({ inventory: key, expected: Number(value), actual: Number(actual?.[key]) });
    }
  }
  return diffs;
}

export async function inventory(session, schema = 'public') {
  const one = async (sql) => Number((await session.query(sql))[0]?.[0] ?? 0);
  const s = quoteLiteral(schema);
  return {
    tables: await one(
      `select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where n.nspname=${s} and c.relkind in ('r', 'p')`,
    ),
    columns: await one(
      `select count(*) from information_schema.columns where table_schema=${s}`,
    ),
    indexes: await one(
      `select count(*) from pg_indexes where schemaname=${s}`,
    ),
    constraints: await one(
      `select count(*) from pg_constraint k join pg_namespace n on n.oid=k.connamespace where n.nspname=${s}`,
    ),
    functions: await one(
      `select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname=${s}`,
    ),
    sequences: await one(
      `select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
        where n.nspname=${s} and c.relkind='S'`,
    ),
  };
}

export async function appliedMigrations(session) {
  const rows = await session.query(
    'select version, name from supabase_migrations.schema_migrations order by version',
  );
  return rows.map(([version, name]) => ({ version, name }));
}

export function ledgerHead(ledger) {
  if (!ledger.length) return null;
  return ledger[ledger.length - 1];
}

// الـCLI بيسجل `version` = رقم الملف و`name` = باقي الاسم. الملف على القرص هو
// `<version>_<name>.sql`، ولو مش موجود بنطابق بالبادئة (رقم واحد بس مسموح).
export function migrationFileFor(ledgerRow, files) {
  if (!ledgerRow) return null;
  const direct = `${ledgerRow.version}_${ledgerRow.name}.sql`;
  if (files.includes(direct)) return direct;
  const prefix = `${ledgerRow.version}_`;
  const matches = files.filter((f) => f.startsWith(prefix));
  if (matches.length === 1) return matches[0];
  if (matches.length === 0) return null;
  throw new Error(`ambiguous migration files for ${ledgerRow.version}: ${matches.join(', ')}`);
}

export function compareFacts(expected, actual) {
  const diffs = [];
  const byKey = new Map(actual.map((t) => [`${t.schema}.${t.table}`, t]));
  for (const want of expected) {
    const got = byKey.get(`${want.schema}.${want.table}`);
    if (!got) {
      diffs.push({ table: `${want.schema}.${want.table}`, kind: 'missing', expected: want.rows });
      continue;
    }
    byKey.delete(`${want.schema}.${want.table}`);
    if (Number(got.rows) !== Number(want.rows)) {
      diffs.push({
        table: `${want.schema}.${want.table}`,
        kind: 'rows',
        expected: Number(want.rows),
        actual: Number(got.rows),
      });
    }
    if (got.sha256 !== want.sha256) {
      diffs.push({
        table: `${want.schema}.${want.table}`,
        kind: 'hash',
        expected: want.sha256,
        actual: got.sha256,
      });
    }
  }
  for (const extra of byKey.values()) {
    diffs.push({ table: `${extra.schema}.${extra.table}`, kind: 'extra', actual: extra.rows });
  }
  return diffs;
}

export function compareLedgers(expected, actual) {
  const key = (r) => `${r.version}:${r.name}`;
  const want = new Set(expected.map(key));
  const got = new Set(actual.map(key));
  const diffs = [];
  for (const k of want) if (!got.has(k)) diffs.push({ kind: 'ledger-missing', entry: k });
  for (const k of got) if (!want.has(k)) diffs.push({ kind: 'ledger-extra', entry: k });
  if (want.size === got.size && diffs.length === 0) {
    const a = expected.map(key).join(',');
    const b = actual.map(key).join(',');
    if (a !== b) diffs.push({ kind: 'ledger-order', expected: a, actual: b });
  }
  return diffs;
}
