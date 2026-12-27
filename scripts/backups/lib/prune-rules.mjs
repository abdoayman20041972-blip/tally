import { MIN_MANIFEST_BYTES, TAG_RE } from './naming.mjs';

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

export const DEFAULTS = { keepDaily: 60, keepMonthly: true };

// المانيفست الحقيقي مش أصل فاضي: المانيفست بيوصف كل جدول، فحجمه الفعلي
// بالكيلوبايتات. أصل صغير باسم المانيفست مش دليل تحقق.
export function hasManifest(release) {
  return (release.assets ?? []).some(
    (a) => a.name === `${release.tag}.manifest.json` && a.size >= MIN_MANIFEST_BYTES,
  );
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

// «متحققة» = تاج بالنمط + أصل النسخة + أصل المانيفست (المانيفست بيتكتب بعد
// التحقق فقط)، و`verified` مش false. أي نقص = مش متحققة: إما حجر (بلا
// مانيفست) أو مرشحة للحذف (مانيفست موجود والـverify فشل).
export function isVerified(release) {
  // `release.verified !== false` كان شرطًا ميتًا (المراجعة الموحّدة، ل-6): GitHub
  // Releases API مافيهاش الحقل ده، وgh.mjs ما بيعملش له mapping، فالشرط دايمًا
  // صح. «التحقق فشل» بيتقرا من الأصول الناقصة، مش من حقل مش موجود.
  return TAG_RE.test(release.tag ?? '') && hasDump(release) && hasManifest(release) && hasChecksums(release);
}

// وقت النسخة من التاج نفسه (UTC) مش من published_at: إعادة نشر أو تدوير مفتاح
// age بيغيّر published_at وبيخلط الترتيب (نفس قاعدة deadman.mjs).
export function releaseStamp(release) {
  const m = /^tally-(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z/.exec(release.tag ?? '');
  if (!m) return new Date(release.createdAt ?? 0).getTime();
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
}

export function monthKey(iso) {
  const d = new Date(iso);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function byCreatedAsc(a, b) {
  return releaseStamp(a) - releaseStamp(b);
}

function byCreatedDesc(a, b) {
  return releaseStamp(b) - releaseStamp(a);
}

export function planPrune(releases, options = {}) {
  const opts = { ...DEFAULTS, ...options };
  const live = releases.filter((r) => !r.draft);
  const sorted = [...live].sort(byCreatedDesc);

  // الحجر: مفيش مانيفست خالص. مش بيتحذف تلقائيًا، وما بياخدش خانة شهر.
  const quarantine = sorted.filter((r) => !hasManifest(r)).map((r) => r.tag);
  const candidates = sorted.filter(isVerified);

  // نافذة الـ60 اليومية بتحمي أحدث النسخ أصلاً، ف`protectNewest` كان شرطًا
  // زايدًا منطقيًا (المراجعة الموحّدة، ل-10) واتشال.
  const keep = new Set();
  const window = candidates.slice(0, opts.keepDaily);
  for (const r of window) keep.add(r.tag);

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
  // بوابة صريحة على التاج: أي تاج مش بالنمط بيتساب في حاله، حتى لو عنده أصول
  // بأسماء شبه أسماء نسخنا. الحذف ما بيمسش حاجة مش من إنتاجنا (مراجعة ميوز).
  const remove = sorted
    .filter((r) => TAG_RE.test(r.tag ?? ''))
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
    .filter((r) => !r.draft && !hasManifest(r))
    .filter((r) => new Date(r.createdAt).getTime() < cutoff)
    .map((r) => ({ tag: r.tag, createdAt: r.createdAt, reason: 'quarantined > 90 days' }));
}

// تقرير الحجر: بيتكتب على فرع `reports` في ريبو النسخ كل تشغيل تقليم. المحجور
// حديثًا ليه سطر بتاريخ استحقاق الحذف، والمنتهية مهلتهم بيتكتبوا كمان (بند 4).
export function quarantineReport({ plan, due, releases, deleted = plan.counts.removed, now = new Date() }) {
  const byTag = new Map((releases ?? []).map((r) => [r.tag, r]));
  const dueTags = new Set((due ?? []).map((d) => d.tag));
  const lines = [
    `# تقرير الحجر — ${new Date(now).toISOString()}`,
    '',
    `- إجمالي النسخ الحية: ${plan.counts.total}`,
    `- محجورة (بلا مانيفست): ${plan.counts.quarantined}`,
    `- مستحقة للحذف اليدوي: ${dueTags.size}`,
    `- محذوفة في هذا التشغيل: ${deleted}`,
    '',
    '| النسخة | تاريخها | الحالة | استحقاق الحذف |',
    '| --- | --- | --- | --- |',
  ];
  for (const tag of plan.quarantine) {
    const createdAt = byTag.get(tag)?.createdAt ?? '';
    const stamp = releaseStamp({ tag, createdAt });
    const deadline = new Date(stamp + 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    lines.push(
      `| ${tag} | ${createdAt} | ${dueTags.has(tag) ? 'مستحقة للحذف اليدوي' : 'محجورة'} | ${deadline} |`,
    );
  }
  if (!plan.quarantine.length) lines.push('| — | — | مفيش نسخة محجورة | — |');
  return `${lines.join('\n')}\n`;
}
