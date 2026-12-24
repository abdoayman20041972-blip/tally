// المانيفست: صيغة الهاش، المقارنة، وسجل الترحيلات.
//
// الفيكستشرز هنا بتختبر الحساب الصافي بس (SQL builder والمقارنة)؛ الحساب الفعلي
// على قاعدة حقيقية بيتقاس في الـdrill (scripts/harness/ci-drill.mjs).

import test from 'node:test';
import assert from 'node:assert/strict';
import { SCOPE, compareFacts, compareLedgers, hashSql, ledgerHead, migrationFileFor } from '../lib/manifest.mjs';

test('hashSql بيرتب بالمفتاح الأساسي لما يكون موجود', () => {
  const sql = hashSql({ schema: 'public', table: 'sales', pk: ['id'] });
  assert.match(sql, /order by t\."id"/);
  assert.match(sql, /from "public"\."sales" t/);
  assert.match(sql, /sha256\(convert_to\(string_agg\(row_to_json\(t\)::text/);
});

test('hashSql بيرتب بكل الصف لما مفيش مفتاح أساسي', () => {
  const sql = hashSql({ schema: 'public', table: 'x', pk: [] });
  assert.match(sql, /order by to_jsonb\(t\)::text/);
});

test('hashSql بمفتاح مركّب بيستخدم العمودين', () => {
  const sql = hashSql({ schema: 'public', table: 'x', pk: ['a', 'b'] });
  assert.match(sql, /order by t\."a", t\."b"/);
});

test('المقارنة: صفر فروق لما كل حاجة زي ما هي', () => {
  const expected = [{ schema: 'public', table: 'sales', rows: 2, sha256: 'aa' }];
  assert.deepEqual(compareFacts(expected, expected), []);
});

test('المقارنة: عدد صفوف مختلف بيبان', () => {
  const expected = [{ schema: 'public', table: 'sales', rows: 2, sha256: 'aa' }];
  const actual = [{ schema: 'public', table: 'sales', rows: 3, sha256: 'aa' }];
  const diffs = compareFacts(expected, actual);
  assert.equal(diffs.length, 1);
  assert.equal(diffs[0].kind, 'rows');
});

test('المقارنة: هاش مختلف بصفوف متساوية بيبان', () => {
  const expected = [{ schema: 'public', table: 'sales', rows: 2, sha256: 'aa' }];
  const actual = [{ schema: 'public', table: 'sales', rows: 2, sha256: 'bb' }];
  assert.equal(compareFacts(expected, actual)[0].kind, 'hash');
});

test('المقارنة: جدول ناقص وجدول زايد', () => {
  const expected = [{ schema: 'public', table: 'a', rows: 1, sha256: 'x' }];
  const actual = [{ schema: 'public', table: 'b', rows: 1, sha256: 'y' }];
  const kinds = compareFacts(expected, actual).map((d) => d.kind).sort();
  assert.deepEqual(kinds, ['extra', 'missing']);
});

test('سجل الترحيلات: نفس المدخلات = صفر فروق', () => {
  const ledger = [
    { version: '0001', name: 'schema' },
    { version: '0042', name: 'backup_runs' },
  ];
  assert.deepEqual(compareLedgers(ledger, ledger), []);
});

test('سجل الترحيلات: ترحيل ناقص أو زايد أو بترتيب مختلف', () => {
  const want = [{ version: '0001', name: 'schema' }];
  const got = [{ version: '0002', name: 'extra' }];
  const kinds = compareLedgers(want, got).map((d) => d.kind).sort();
  assert.deepEqual(kinds, ['ledger-extra', 'ledger-missing']);
});

test('migrationFileFor: اسم مباشر، وبادئة واحدة، وتردد بيرمي', () => {
  const files = ['0001_schema.sql', '0042_backup_runs.sql'];
  assert.equal(migrationFileFor({ version: '0042', name: 'backup_runs' }, files), '0042_backup_runs.sql');
  assert.equal(migrationFileFor({ version: '0001', name: 'renamed' }, files), '0001_schema.sql');
  assert.equal(migrationFileFor({ version: '0099', name: 'x' }, files), null);
  assert.throws(
    () => migrationFileFor({ version: '0001', name: 'x' }, ['0001_a.sql', '0001_b.sql']),
    /ambiguous/,
  );
});

test('ledgerHead بياخد آخر صف', () => {
  assert.deepEqual(
    ledgerHead([
      { version: '0001', name: 'schema' },
      { version: '0042', name: 'backup_runs' },
    ]),
    { version: '0042', name: 'backup_runs' },
  );
  assert.equal(ledgerHead([]), null);
});

test('نطاق النسخة: public كامل + حسابات auth بس', () => {
  assert.deepEqual(SCOPE, [
    { schema: 'public' },
    { schema: 'auth', table: 'users' },
    { schema: 'auth', table: 'identities' },
  ]);
});
