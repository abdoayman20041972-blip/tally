// اسم النسخة: وقت UTC حقيقي + بصمة محتوى، وبالنمط اللي دالة
// `record_backup_run` في التطبيق بتقبله (0042). الاتنين لازم يتطابقوا.

import test from 'node:test';
import assert from 'node:assert/strict';
import { TAG_RE, assetName, utcStamp, shortSha, sha256Hex } from '../lib/naming.mjs';

const COMMIT = '386812f3a1b2c3d4e5f60718293a4b5c6d7e8f90';
const DUMP_SHA = 'a'.repeat(64);

test('utcStamp بيدي YYYYMMDDTHHMMSSZ بالـUTC', () => {
  assert.equal(utcStamp('2026-12-25T02:03:04Z'), '20261225T020304Z');
  // ٢٣:٣٠ القاهرة = ٢١:٣٠ UTC — الاسم بيقول الوقت اللي حصلت فيه فعلاً.
  assert.equal(utcStamp('2026-12-25T23:30:00+02:00'), '20261225T213000Z');
});

test('assetName بالنمط اللي الدالة في القاعدة بتقبله', () => {
  const name = assetName({ at: '2026-12-25T02:00:00Z', commit: COMMIT, dumpSha256: DUMP_SHA });
  assert.equal(name, 'tally-20261225T020000Z-386812f-aaaaaaaaaaaa');
  assert.match(name, TAG_RE);
});

test('assetName بيرفض كوميت مش كامل', () => {
  assert.throws(() => assetName({ at: new Date(), commit: '386812f', dumpSha256: DUMP_SHA }), /not a full sha/);
});

test('اسم فيه بصمة مختلفة = اسم مختلف', () => {
  const a = assetName({ at: '2026-12-25T02:00:00Z', commit: COMMIT, dumpSha256: 'b'.repeat(64) });
  const b = assetName({ at: '2026-12-25T02:00:00Z', commit: COMMIT, dumpSha256: 'c'.repeat(64) });
  assert.notEqual(a, b);
});

test('shortSha بياخد 7 حروف', () => {
  assert.equal(shortSha(COMMIT), '386812f');
});

test('sha256Hex على نص معروف', () => {
  assert.equal(
    sha256Hex(Buffer.from('tally', 'utf8')),
    'b01e26d3f5a5130b9d8d821c5a9d61e7c7d86df735f28bdcd6620fc58ac1006e',
  );
});
