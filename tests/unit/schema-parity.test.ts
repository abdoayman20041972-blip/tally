import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * مخطط SQLite المحلي (src/data/schema.ts) لازم يطابق migrations الـPostgres:
 * نفس أسماء الجداول، وكل عمود محلي موجود في القاعدة بنفس النوع التقريبي.
 * لو عمود مش موجود أو نوعه غلط، PowerSync بيفشل في المزامنة وقت التشغيل.
 *
 * القراءة هنا مش معتمدة على تنسيق الملفات: بنقرا الأقواس المتوازنة، وبنرتّب
 * ملفات الـmigrations، فإعادة التنسيق أو إضافة migration جديد مش بتكسر الاختبار.
 */
const schemaSource = ['schema.ts', 'schema-phase3.ts', 'schema-phase5.ts']
  .map((file) => fs.readFileSync(path.resolve('src/data', file), 'utf8'))
  .join('\n');
const migrationsDir = path.resolve('supabase/migrations');
const streamsPath = path.resolve('powersync/sync-streams.yaml');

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

/** تقسيم على الفواصل في المستوى الأعلى بس (مش جوه أقواس زي numeric(10,2)). */
function splitTopLevel(body: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of body) {
    if (ch === '(') depth += 1;
    if (ch === ')') depth -= 1;
    if (ch === ',' && depth === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  parts.push(current);
  return parts;
}

interface ColumnTypes {
  name: string;
  types: Map<string, string>;
  localOnly: boolean;
}

function readLocalTables(): ColumnTypes[] {
  const byVar = new Map<string, { types: Map<string, string>; localOnly: boolean }>();
  for (const match of schemaSource.matchAll(/const (\w+) = new Table\(/g)) {
    const start = (match.index ?? 0) + match[0].length - 1;
    const body = balanced(schemaSource, start);
    const types = new Map<string, string>();
    for (const column of body.matchAll(/(\w+):\s*column\.(\w+)/g)) {
      types.set(column[1] as string, column[2] as string);
    }
    byVar.set(match[1] as string, { types, localOnly: /localOnly:\s*true/.test(body) });
  }

  const schemaStart = schemaSource.indexOf('new Schema(');
  if (schemaStart < 0) throw new Error('AppSchema not found');
  const schemaBody = balanced(schemaSource, schemaStart + 'new Schema'.length)
    .trim()
    .replace(/^\{/, '')
    .replace(/\}$/, '');
  const tables: ColumnTypes[] = [];
  for (const entry of schemaBody.split(',')) {
    const item = entry.trim();
    if (!item) continue;
    const [name, variable] = item.split(':').map((part) => part.trim());
    const target = byVar.get(variable ?? name ?? '');
    if (!name || !target) throw new Error(`unmapped schema entry: ${item}`);
    tables.push({ name, types: target.types, localOnly: target.localOnly });
  }
  return tables;
}

interface SqlTable {
  name: string;
  columns: Map<string, string>;
}

const CONSTRAINT_WORDS = new Set([
  'primary',
  'unique',
  'constraint',
  'check',
  'foreign',
  'references',
]);

/** نوع Postgres → نوع PowerSync (text/integer/real). */
const TYPE_MAP: Record<string, string> = {
  text: 'text',
  varchar: 'text',
  'character varying': 'text',
  date: 'text',
  timestamp: 'text',
  timestamptz: 'text',
  time: 'text',
  uuid: 'text',
  jsonb: 'text',
  json: 'text',
  boolean: 'integer',
  smallint: 'integer',
  integer: 'integer',
  bigint: 'integer',
  serial: 'integer',
  bigserial: 'integer',
  real: 'real',
  numeric: 'real',
  'double precision': 'real',
};

/**
 * `alter table public.x add column [if not exists] name type` — النوع لازم يبقى
 * من قايمة معروفة، وإلا الكابتشر بياكل «not null default ...» ويطلع نوع غلط.
 */
const ALTER_ADD_COLUMN = new RegExp(
  'alter table (?:if exists )?public\\.(\\w+)\\s+add column (?:if not exists )?(\\w+)\\s+(' +
    [
      'character varying',
      'double precision',
      'timestamptz',
      'timestamp',
      'boolean',
      'varchar',
      'text',
      'uuid',
      'jsonb',
      'json',
      'numeric',
      'integer',
      // `int` اختصار Postgres لنفس النوع، ومستخدم في 0078 (`rev_after int`).
      'int',
      'bigint',
      'smallint',
      'serial',
      'bigserial',
      'real',
      'date',
      'time',
    ].join('|') +
    ')',
  'gi',
);

function migrationFiles(): string[] {
  // الترتيب مهم: migrations بتتطبق بالاسم، والقراءة بترتيب عشوائي كانت بتخلي
  // النتيجة غير متوقعة لو نفس الجدول اتعدّل في أكتر من ملف.
  return fs
    .readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => path.join(migrationsDir, name));
}

function readSqlTables(): Map<string, SqlTable> {
  const tables = new Map<string, SqlTable>();
  for (const file of migrationFiles()) {
    // بنشيل تعليقات السطر الأول: تعليق جوه تعريف الجدول كان بيخلي العمود اللي بعده يضيع.
    const sql = fs.readFileSync(file, 'utf8').replace(/--[^\n]*/g, '');
    for (const match of sql.matchAll(/create table if not exists public\.(\w+)\s*\(/gi)) {
      const open = (match.index ?? 0) + match[0].length - 1;
      const columns = new Map<string, string>();
      for (const definition of splitTopLevel(balanced(sql, open))) {
        const words = definition.trim().split(/\s+/).filter(Boolean);
        const name = (words[0] ?? '').toLowerCase();
        if (!name || CONSTRAINT_WORDS.has(name)) continue;
        const type = (words[1] ?? '').toLowerCase().replace(/\(.*$/, '');
        columns.set(name, TYPE_MAP[type] ?? type);
      }
      tables.set(match[1] as string, { name: match[1] as string, columns });
    }
    // الأعمدة اللي بتتضاف بعد إنشاء الجدول (0026 مثلاً) لازم تتحسب برضه،
    // وإلا العمود المحلي يبان «مش موجود على السيرفر» والاختبار يكذب.
    for (const match of sql.matchAll(ALTER_ADD_COLUMN)) {
      const table = tables.get(match[1] as string);
      if (!table) continue;
      const type = (match[3] ?? '').trim().toLowerCase();
      table.columns.set(match[2] as string, TYPE_MAP[type] ?? type);
    }
  }
  return tables;
}

const local = readLocalTables();
const sql = readSqlTables();
const streams = fs.readFileSync(streamsPath, 'utf8');

describe('مطابقة المخطط المحلي للـmigrations', () => {
  it('migrations فيها 25 جدول الخطة + poc_notes + جداول المراحل 3 و5 و6 و7أ', () => {
    expect(sql.size).toBe(32);
    expect(sql.has('poc_notes')).toBe(true);
    // تأكيد إن القارئ شاف الأعمدة فعلاً مش رجّع جداول فاضية.
    // 5 في 0002 + `written_while_inactive` اللي اتضاف في 0026.
    expect(sql.get('poc_notes')?.columns.size).toBe(6);
    expect(sql.get('poc_notes')?.columns.get('written_while_inactive')).toBe('integer');
    expect(sql.get('sales')?.columns.get('receipt_no')).toBe('text');
  });

  it('كل جدول متزامن موجود في migrations بنفس الاسم', () => {
    const missing = local
      .filter((table) => !table.localOnly && !sql.has(table.name))
      .map((table) => table.name);
    expect(missing).toEqual([]);
  });

  it('كل عمود محلي موجود في جدول Postgres بنفس النوع', () => {
    const mismatched: string[] = [];
    for (const table of local) {
      if (table.localOnly) continue;
      const remote = sql.get(table.name);
      for (const [column, type] of table.types) {
        const remoteType = remote?.columns.get(column);
        if (!remoteType) mismatched.push(`${table.name}.${column} (مش موجود)`);
        else if (remoteType !== type) {
          mismatched.push(`${table.name}.${column}: محلي ${type} / سيرفر ${remoteType}`);
        }
      }
    }
    expect(mismatched).toEqual([]);
  });

  it('الجداول المحلية بس (localOnly) مش موجودة على السيرفر', () => {
    const leaked = local
      .filter((table) => table.localOnly && sql.has(table.name))
      .map((table) => table.name);
    expect(leaked).toEqual([]);
  });

  it('كل جدول في sync-streams.yaml موجود في المخطط', () => {
    const streamTables = [...streams.matchAll(/from\s+(\w+)/gi)].map((match) => match[1] as string);
    expect(streams).toContain('edition:');
    expect(streamTables.length).toBeGreaterThan(0);
    expect(streamTables.filter((name) => !sql.has(name))).toEqual([]);
    expect(streamTables).toContain('poc_notes');
  });
});
