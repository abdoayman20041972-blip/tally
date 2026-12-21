import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * مخطط SQLite المحلي (src/data/schema.ts) لازم يطابق migrations الـPostgres:
 * نفس أسماء الجداول المتزامنة، وكل عمود محلي موجود في القاعدة. لو العمود مش موجود
 * على السيرفر، PowerSync بيفشل في المزامنة وقت التشغيل — وده اللي الاختبار بيمنعه.
 */

const schemaSource = fs.readFileSync(path.resolve('src/data/schema.ts'), 'utf8');
const migrationsDir = path.resolve('supabase/migrations');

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
  columns: string[];
  localOnly: boolean;
}

function readLocalTables(): LocalTable[] {
  const byVar = new Map<string, { columns: string[]; localOnly: boolean }>();
  const tableCall = /const (\w+) = new Table\(/g;
  for (const match of schemaSource.matchAll(tableCall)) {
    const start = (match.index ?? 0) + match[0].length - 1;
    const body = balanced(schemaSource, start);
    const columns = [...body.matchAll(/(\w+):\s*column\./g)].map((col) => col[1] as string);
    byVar.set(match[1] as string, { columns, localOnly: /localOnly:\s*true/.test(body) });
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
    const target = byVar.get(variable ?? name ?? '');
    if (!name || !target) throw new Error(`unmapped schema entry: ${item}`);
    tables.push({ name, columns: target.columns, localOnly: target.localOnly });
  }
  return tables;
}

interface SqlTable {
  name: string;
  columns: string[];
}

const CONSTRAINT_WORDS = new Set(['primary', 'unique', 'constraint', 'check', 'foreign']);

function readSqlTables(): Map<string, SqlTable> {
  const tables = new Map<string, SqlTable>();
  for (const file of fs.readdirSync(migrationsDir).filter((name) => name.endsWith('.sql'))) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    for (const match of sql.matchAll(
      /create table if not exists public\.(\w+)\s*\(([\s\S]*?)\n\);/g,
    )) {
      const columns = (match[2] ?? '')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => line.split(/\s+/)[0] ?? '')
        .filter((word) => word && !CONSTRAINT_WORDS.has(word));
      tables.set(match[1] as string, { name: match[1] as string, columns });
    }
  }
  return tables;
}

const local = readLocalTables();
const sql = readSqlTables();

describe('مطابقة المخطط المحلي للـmigrations', () => {
  it('migrations فيها 25 جدول الخطة + poc_notes', () => {
    expect(sql.size).toBe(26);
    expect(sql.has('poc_notes')).toBe(true);
  });

  it('كل جدول متزامن موجود في migrations بنفس الاسم', () => {
    const missing = local
      .filter((table) => !table.localOnly && !sql.has(table.name))
      .map((table) => table.name);
    expect(missing).toEqual([]);
  });

  it('كل عمود محلي موجود في جدول Postgres المقابل', () => {
    const mismatched: string[] = [];
    for (const table of local) {
      if (table.localOnly) continue;
      const remote = sql.get(table.name);
      for (const column of table.columns) {
        if (!remote?.columns.includes(column)) mismatched.push(`${table.name}.${column}`);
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
});
