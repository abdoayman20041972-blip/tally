// فيكستشرز التقليم الستة اللي في الخطة (بند ٤) + الحجر + إعادة التشغيل.

import test from 'node:test';
import assert from 'node:assert/strict';
import { planPrune, quarantineDue, monthKey, quarantineReport } from '../lib/prune-rules.mjs';

function release(tag, createdAt, { manifest = true, dump = true, checksums = true } = {}) {
  const assets = [];
  if (dump) assets.push({ name: `${tag}.dump.age`, size: 1024 });
  if (manifest) assets.push({ name: `${tag}.manifest.json`, size: 512 });
  // النسخة الإنتاجية بتطلع بثلاث أصول؛ الأصل الناقص = مش متحققة.
  if (checksums) assets.push({ name: `${tag}.sha256`, size: 128 });
  return { tag, createdAt, draft: false, assets };
}

// تاق بشكل الإنتاج: tally-YYYYMMDDTHHMMSSZ-<sha7>-<sha12>
function tagAt(date) {
  const d = new Date(date);
  const p = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
  return `tally-${stamp}-abc1234-0123456789ab`;
}

function daily(startIso, count) {
  const start = new Date(startIso).getTime();
  return Array.from({ length: count }, (_, i) => {
    const at = new Date(start + i * 86_400_000);
    return release(tagAt(at), at.toISOString());
  });
}

test('1. شهر كامل: 30 نسخة يومية كلهم بيفضلوا', () => {
  const releases = daily('2026-11-01T02:00:00Z', 30);
  const plan = planPrune(releases);
  assert.equal(plan.remove.length, 0);
  assert.equal(plan.keep.length, 30);
});

test('2. نسختان في نفس اليوم + 59 قبلهن: العدد 60 والأقدم بيتحذف', () => {
  const base = daily('2026-11-01T02:00:00Z', 59);
  const last = new Date('2026-12-30T02:00:00Z');
  const sameDay = [
    release(tagAt(last), last.toISOString()),
    release(tagAt(new Date(last.getTime() + 3600_000)), new Date(last.getTime() + 3600_000).toISOString()),
  ];
  const plan = planPrune([...base, ...sameDay]);
  assert.equal(plan.keep.length, 60);
  assert.equal(plan.remove.length, 1);
  assert.equal(plan.remove[0], tagAt(new Date('2026-11-01T02:00:00Z')));
});

test('3. شهري ناقص أصل البصمات: خانة الشهر تروح للتانية والناقصة بتتمسح', () => {
  // 60 يومية حديثة (شهرين) + نسختان في شهر قديم: الأولى ناقصة أصل `.sha256`
  // (يعني التحقق ما اتمش)، التانية سليمة. `verified` حقل ميت في GitHub Releases
  // API، فالنقص في الأصول هو الإشارة الحقيقية.
  const recent = daily('2026-11-01T02:00:00Z', 60);
  const corrupt = release(tagAt('2026-09-01T02:00:00Z'), '2026-09-01T02:00:00Z', { checksums: false });
  const good = release(tagAt('2026-09-02T02:00:00Z'), '2026-09-02T02:00:00Z');
  const plan = planPrune([...recent, corrupt, good]);
  assert.ok(plan.keep.includes(good.tag), 'التانية السليمة بقت خانة الشهر');
  assert.ok(!plan.keep.includes(corrupt.tag), 'التالفة مش محمية');
  assert.ok(plan.remove.includes(corrupt.tag), 'التالفة بتتمسح بعد خروجها من الحماية');
  assert.ok(!plan.quarantine.includes(corrupt.tag), 'التالفة مش حجر: عندها مانيفست');
});

test('4. مانيفست مفقود: بتتحول حجر، بتفضل، وما بتاخدش خانة شهر', () => {
  const recent = daily('2026-11-01T02:00:00Z', 60);
  const lost = release(tagAt('2026-09-01T02:00:00Z'), '2026-09-01T02:00:00Z', { manifest: false });
  const good = release(tagAt('2026-09-02T02:00:00Z'), '2026-09-02T02:00:00Z');
  const plan = planPrune([...recent, lost, good]);
  assert.deepEqual(plan.quarantine, [lost.tag]);
  assert.ok(!plan.remove.includes(lost.tag), 'الحجر مش بيتحذف تلقائيًا');
  assert.ok(plan.keep.includes(good.tag), 'خانة الشهر راحت للسليمة');
});

test('5. حد السنة: 365 يومية، 12 شهر → 70 مش 72', () => {
  const releases = daily('2026-01-01T02:00:00Z', 365);
  const plan = planPrune(releases);
  // آخر 60 + أول نسخة في كل شهر خارج النافذة (10 شهور). الشهرين الأخيرين
  // أولهم محمي أصلاً جوه الـ60. الخطة قالت 72؛ الملحق (بند ٦) صححها لـ70.
  assert.equal(plan.keep.length, 70);
  assert.equal(plan.remove.length, 295);
});

test('6. إعادة تشغيل: نفس المدخل مرتين بنفس الناتج', () => {
  const releases = daily('2026-01-01T02:00:00Z', 90);
  const first = planPrune(releases);
  const kept = releases.filter((r) => first.keep.includes(r.tag));
  const second = planPrune(kept);
  assert.equal(second.remove.length, 0);
  assert.equal(second.keep.length, first.keep.length);
});

test('الحجر بعد 90 يوم بيتحدد للحذف اليدوي بس', () => {
  const old = release(tagAt('2026-06-01T02:00:00Z'), '2026-06-01T02:00:00Z', { manifest: false });
  const fresh = release(tagAt('2026-12-01T02:00:00Z'), '2026-12-01T02:00:00Z', { manifest: false });
  const due = quarantineDue([old, fresh], { now: new Date('2026-12-25T00:00:00Z') });
  assert.deepEqual(due.map((d) => d.tag), [old.tag]);
});

test('9. الترتيب على وقت التاج UTC مش على published_at', () => {
  // النسخة الأحدث تاجًا لكن published_at قديم (إعادة نشر/تدوير مفتاح age):
  // لازم تتقرا كأحدث، وإلا النسخة القديمة تاخد الحماية.
  const newer = release(tagAt('2026-12-20T02:00:00Z'), '2026-01-01T00:00:00Z');
  const older = release(tagAt('2026-12-19T02:00:00Z'), '2026-12-25T00:00:00Z');
  const plan = planPrune([older, newer]);
  assert.ok(plan.keep.includes(newer.tag));
  assert.equal(plan.remove.length, 0);
});

test('10. حد المانيفست 200 بايت بالظبط بيتقبل (نفس الرقم في التقليم والـdeadman)', () => {
  const tag = tagAt('2026-09-02T02:00:00Z');
  const exact = release(tag, '2026-09-02T02:00:00Z');
  exact.assets = exact.assets.map((a) => (a.name.endsWith('.manifest.json') ? { ...a, size: 200 } : a));
  const plan = planPrune([exact]);
  assert.ok(!plan.quarantine.includes(tag), 'مانيفست 200 بايت = مانيفست حقيقي');
});

test('monthKey بيحسب UTC', () => {
  assert.equal(monthKey('2026-12-31T23:59:59Z'), '2026-12');
  assert.equal(monthKey('2026-01-01T00:00:00Z'), '2026-01');
});

test('7. أصل البصمات الناقص = مش متحققة (مش بس الحجم > 0)', () => {
  const recent = daily('2026-11-01T02:00:00Z', 60);
  const noChecksums = release(tagAt('2026-09-02T02:00:00Z'), '2026-09-02T02:00:00Z', { checksums: false });
  const plan = planPrune([...recent, noChecksums]);
  assert.ok(!plan.keep.includes(noChecksums.tag), 'نسخة بلا أصل بصمات ما بتاخدش حماية');
  assert.ok(plan.remove.includes(noChecksums.tag), 'وبتتمسح لأن عندها مانيفست');
});

test('8. مانيفست أصغر من 200 بايت مش دليل تحقق', () => {
  const tag = tagAt('2026-09-02T02:00:00Z');
  const tiny = {
    tag,
    createdAt: '2026-09-02T02:00:00Z',
    draft: false,
    assets: [
      { name: `${tag}.dump.age`, size: 1024 },
      { name: `${tag}.manifest.json`, size: 12 },
      { name: `${tag}.sha256`, size: 128 },
    ],
  };
  const plan = planPrune([...daily('2026-11-01T02:00:00Z', 60), tiny]);
  // مفيش مانيفست حقيقي = حجر (مش بيتحذف تلقائيًا)، ومش بياخد خانة شهرية.
  assert.ok(plan.quarantine.includes(tag));
  assert.ok(!plan.keep.includes(tag));
});

test('تقرير الحجر بيذكر المحجور حديثًا واستحقاق حذفه', () => {
  const old = release(tagAt('2026-06-01T02:00:00Z'), '2026-06-01T02:00:00Z', { manifest: false });
  const fresh = release(tagAt('2026-12-01T02:00:00Z'), '2026-12-01T02:00:00Z', { manifest: false });
  const plan = planPrune([old, fresh]);
  const due = quarantineDue([old, fresh], { now: new Date('2026-12-25T00:00:00Z') });
  const report = quarantineReport({ plan, due, releases: [old, fresh], now: new Date('2026-12-25T00:00:00Z') });
  assert.match(report, /محجورة \(بلا مانيفست\): 2/);
  assert.match(report, /مستحقة للحذف اليدوي: 1/);
  assert.ok(report.includes(fresh.tag), 'المحجور الحديث لازم يظهر');
  assert.ok(report.includes('2026-08-30'), 'استحقاق الحذف بعد 90 يوم');
});
