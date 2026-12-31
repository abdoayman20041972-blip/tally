// اسم النسخة وتاقها: tally-YYYYMMDDTHHMMSSZ-<git-sha7>-<sha256_12>
//
// الاسم بيدّعي وقت UTC حقيقي وبصمة محتوى، فمفيش اسم بيقول تاريخ مش تاريخه
// (خطة المرحلة ٧، بند ١). نفس النمط متكرر في دالة `record_backup_run` في
// التطبيق (0082) — الاتنين بيتحققوا من نفس الشكل.

import { createHash } from 'node:crypto';

export const TAG_RE = /^tally-\d{8}T\d{6}Z-[0-9a-f]{7}-[0-9a-f]{12}$/;

// أقل حجم لمانيفست حقيقي. المانيفست بيوصف كل جدول فحجمه بالكيلوبايتات؛ أصل
// صغير بنفس الاسم مش دليل تحقق. الرقم واحد في التقليم والـdeadman (كان > في
// واحد و>= في التاني).
export const MIN_MANIFEST_BYTES = 200;

export function utcStamp(date) {
  const d = new Date(date);
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return (
    `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}` +
    `T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`
  );
}

export function shortSha(commit) {
  if (!/^[0-9a-f]{40}$/.test(String(commit))) throw new Error(`not a full sha: ${commit}`);
  return commit.slice(0, 7);
}

export function sha256Hex(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

export function assetName({ at, commit, dumpSha256 }) {
  const name = `tally-${utcStamp(at)}-${shortSha(commit)}-${dumpSha256.slice(0, 12)}`;
  if (!TAG_RE.test(name)) throw new Error(`generated name does not match the pattern: ${name}`);
  return name;
}

export function assertTag(tag) {
  if (!TAG_RE.test(String(tag))) throw new Error(`invalid release tag: ${tag}`);
  return tag;
}
