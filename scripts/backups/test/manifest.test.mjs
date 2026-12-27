// المانيفست: صيغة الهاش، المقارنة، وسجل الترحيلات.
//
// الفيكستشرز هنا بتختبر الحساب الصافي بس (SQL builder والمقارنة)؛ الحساب الفعلي
// على قاعدة حقيقية بيتقاس في الـdrill (scripts/harness/ci-drill.mjs).

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HASH_FORMAT_V1,
  HASH_FORMAT_V2,
  SCOPE,
  compareFacts,
  compareLedgers,
  compareSequences,
  hashSql,
  ledgerHead,
  migrationFileFor,
} from '../lib/manifest.mjs';

test('hashSql بيرتب بالمفتاح الأساسي لما يكون موجود', () => {
  const sql = hashSql({ schema: 'public', table: 'sales', pk: ['id'] });
  assert.match(sql, /order by t\."id"/);
  assert.match(sql, /from "public"\."sales" t/);
  assert.match(sql, /sha256\(convert_to\(string_agg\(/);
});

test('hashSql بيرتب بكل الصف لما مفيش مفتاح أساسي', () => {
  const sql = hashSql({ schema: 'public', table: 'x', pk: [] });
  assert.match(sql, /order by to_jsonb\(t\)::text/);
});

test('hashSql v2 بيهش كل صف لوحده (ذاكرة محدودة) وv1 بالنص الكامل', () => {
  const spec = { schema: 'public', table: 'sales', pk: ['id'] };
  const v2 = hashSql(spec, HASH_FORMAT_V2);
  assert.match(v2, /string_agg\(encode\(sha256\(convert_to\(row_to_json\(t\)::text, 'UTF8'\)\), 'hex'\)/);
  const v1 = hashSql(spec, HASH_FORMAT_V1);
  assert.match(v1, /string_agg\(row_to_json\(t\)::text/);
  assert.notEqual(v1, v2);
});

test('مقارنة السيكونسات: قيمة أقل فرق حقيقي، والأعلى مش فرق', () => {
  const want = [{ schema: 'public', name: 's1', last_value: '10', is_called: true }];
  assert.deepEqual(compareSequences(want, [{ ...want[0], last_value: '12' }]), []);
  assert.equal(compareSequences(want, [{ ...want[0], last_value: '9' }])[0].kind, 'value');
  assert.equal(compareSequences(want, [])[0].kind, 'missing');
  assert.equal(compareSequences(want, [{ ...want[0], is_called: false }])[0].kind, 'is_called');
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
    { version: '0082', name: 'backup_runs' },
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
  const files = ['0001_schema.sql', '0082_backup_runs.sql'];
  assert.equal(migrationFileFor({ version: '0082', name: 'backup_runs' }, files), '0082_backup_runs.sql');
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
      { version: '0082', name: 'backup_runs' },
    ]),
    { version: '0082', name: 'backup_runs' },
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
