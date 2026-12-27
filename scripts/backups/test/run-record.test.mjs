// استعلام `backup_runs`: القيم كلها مقتبسة، والقص بيحصل قبل الاقتباس.
//
// الحالتين اللي اتقفلوا هنا من المراجعة الموحّدة (ع-5): دمج `status`/`tag` في
// الاستعلام بلا اقتباس، وقطع علامة `'` عند الحد فيسيب نصًا غير مغلق.

import test from 'node:test';
import assert from 'node:assert/strict';
import { ERROR_LIMIT, recordRunSql } from '../lib/run-record.mjs';

const TAG = 'tally-20261227T020000Z-abc1234-0123456789ab';

function thirdArg(sql) {
  // آخر وسيط: إما `null` أو نص مقتبس. بفك المضاعفة عشان أقارن المحتوى.
  const m = /, (null|'(?:[^']|'')*')\)$/.exec(sql);
  assert.ok(m, `unexpected statement shape: ${sql.slice(0, 120)}`);
  return m[1] === 'null' ? null : m[1].slice(1, -1).replace(/''/g, "'");
}

test('الاستعلام بيقتبس status وtag', () => {
  const sql = recordRunSql('failed', TAG, 'boom');
  assert.equal(
    sql,
    `select public.record_backup_run('failed', '${TAG}', 'boom')`,
  );
});

test('قيمة فيها علامة اقتباس بتتضاعف مش بتكسر الاستعلام', () => {
  const sql = recordRunSql("failed'); drop table x; --", TAG, null);
  assert.equal(sql.includes("drop table x"), true);
  assert.match(sql, /record_backup_run\('failed''\); drop table x; --', '/);
  assert.equal(thirdArg(sql), null);
});

test('نص الخطأ بيتقص عند الحد قبل الاقتباس', () => {
  const long = 'x'.repeat(ERROR_LIMIT + 200);
  assert.equal(thirdArg(recordRunSql('failed', TAG, long)).length, ERROR_LIMIT);
});

test('علامة اقتباس عند الحد ما بتسيبش نصًا غير مغلق', () => {
  // الحرف رقم 500 هو `'` — الحالة اللي كانت بتطلع `unterminated quoted string`.
  const text = `${'a'.repeat(ERROR_LIMIT - 1)}'tail`;
  const sql = recordRunSql('failed', TAG, text);
  assert.equal(thirdArg(sql), `${'a'.repeat(ERROR_LIMIT - 1)}'`);
  // عدد علامات الاقتباس في النص المقتبس لازم يبقى زوجي (كل واحدة مضاعفة).
  const literal = sql.slice(sql.indexOf("', '") + 3, sql.length - 1);
  assert.equal((literal.match(/'/g) ?? []).length % 2, 0);
});

test('نص الخطأ الفاضي بيفضل نص مش null', () => {
  assert.equal(thirdArg(recordRunSql('failed', TAG, '')), '');
});
