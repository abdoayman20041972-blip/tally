// قواعد التقليم: دوال صافية (بلا شبكة وبلا قرص) عشان تتختبر بفيكستشرز،
// والسكربت هو اللي بينفذها على GitHub.
//
// القواعد (خطة المرحلة ٧، بند ٤):
//  1. آخر ٦٠ نسخة يومية ناجحة (بالعدد مش بالأيام).
//  2. أول نسخة متحققة في كل شهر **خارج نافذة الـ٦٠** — الشهريات بلا حد أقصى.
//  3. أحدث ٣ ناجحة محمية دايمًا.
//  4. نسخة بلا مانيفست (أو verify فشل) بتتحول «حجر»: مش بتتحذف، وما بتاخدش
//     خانة شهر، وبتظهر في تقرير أسبوعي.
//
// ليه «خارج النافذة»: لو الشهر جوه الـ٦٠، أول الشهر محمي أصلاً؛ حمايته تاني
// بتخلي العدد ٦١ مكان ٦٠ (وده اللي كان بيطلّع ٧٢ مكان ٧٠ في فيكستشر السنة —
// الملحق، بند ٦).

export const DEFAULTS = { keepDaily: 60, protectNewest: 3, keepMonthly: true };

// المانيفست الحقيقي مش أصل فاضي: المانيفست بيوصف كل جدول، فحجمه الفعلي
// بالكيلوبايتات. أصل صغير باسم المانيفست مش دليل تحقق.
export function hasManifest(release) {
  return (release.assets ?? []).some((a) => a.name === `${release.tag}.manifest.json` && a.size > 200);
}

// أصل البصمات: النسخة بتطلع من backup.mjs بثلاث أصول (dump + manifest +
// sha256). الاتنين مش كفاية: release يدوي بأصلين صغيرين كان بياخد خانة شهرية
// ويصفّر عدّاد الـdeadman.
export function hasChecksums(release) {
  return (release.assets ?? []).some((a) => a.name === `${release.tag}.sha256` && a.size > 0);
}

export function hasDump(release) {
  return (release.assets ?? []).some((a) => a.name === `${release.tag}.dump.age` && a.size > 0);
}

export const TAG_RE = /^tally-\d{8}T\d{6}Z-[0-9a-f]{7}-[0-9a-f]{12}$/;

// «متحققة» = تاج بالنمط + أصل النسخة + أصل المانيفست (المانيفست بيتكتب بعد
// التحقق فقط)، و`verified` مش false. أي نقص = مش متحققة: إما حجر (بلا
// مانيفست) أو مرشحة للحذف (مانيفست موجود والـverify فشل).
export function isVerified(release) {
  return (
    TAG_RE.test(release.tag ?? '') &&
    hasDump(release) &&
    hasManifest(release) &&
    hasChecksums(release) &&
    release.verified !== false
  );
}

export function monthKey(iso) {
  const d = new Date(iso);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function byCreatedAsc(a, b) {
  return new Date(a.createdAt) - new Date(b.createdAt);
}

function byCreatedDesc(a, b) {
  return new Date(b.createdAt) - new Date(a.createdAt);
}

export function planPrune(releases, options = {}) {
  const opts = { ...DEFAULTS, ...options };
  const live = releases.filter((r) => !r.draft);
  const sorted = [...live].sort(byCreatedDesc);

  // الحجر: مفيش مانيفست خالص. مش بيتحذف تلقائيًا، وما بياخدش خانة شهر.
  const quarantine = sorted.filter((r) => !hasManifest(r)).map((r) => r.tag);
  const candidates = sorted.filter(isVerified);

  const keep = new Set();
  const window = candidates.slice(0, opts.keepDaily);
  for (const r of window) keep.add(r.tag);
  for (const r of candidates.slice(0, opts.protectNewest)) keep.add(r.tag);

  if (opts.keepMonthly) {
    const windowMonths = new Set(window.map((r) => monthKey(r.createdAt)));
    const firstOfMonth = new Map();
    for (const r of [...candidates].sort(byCreatedAsc)) {
      const m = monthKey(r.createdAt);
      if (!firstOfMonth.has(m)) firstOfMonth.set(m, r.tag);
    }
    for (const [m, tag] of firstOfMonth) {
      if (!windowMonths.has(m)) keep.add(tag);
    }
  }

  // المحذوف: أي نسخة عندها مانيفست ومش محمية ومش في الحجر (ومعاها الحالة
  // اللي الـverify فشل فيها: مانيفست موجود بس `verified: false`).
  const quarantined = new Set(quarantine);
  const remove = sorted
    .filter((r) => !keep.has(r.tag) && !quarantined.has(r.tag))
    .map((r) => r.tag);

  return {
    keep: [...keep].sort(),
    quarantine: quarantine.sort(),
    remove: remove.sort(),
    counts: {
      total: sorted.length,
      candidates: candidates.length,
      kept: keep.size,
      quarantined: quarantine.length,
      removed: remove.length,
    },
  };
}

// نسخة بلا مانيفست بعد ٩٠ يوم في الحجر: بتتحذف بأمر يدوي واحد بس (مش تلقائي).
export function quarantineDue(releases, { now = new Date(), days = 90 } = {}) {
  const cutoff = new Date(now).getTime() - days * 24 * 60 * 60 * 1000;
  return releases
    .filter((r) => !r.draft && !isVerified(r))
    .filter((r) => new Date(r.createdAt).getTime() < cutoff)
    .map((r) => ({ tag: r.tag, createdAt: r.createdAt, reason: 'quarantined > 90 days' }));
}
