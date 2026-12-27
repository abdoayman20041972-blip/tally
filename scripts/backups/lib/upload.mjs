// رفع النسخة: Release مسودة، تلات أصول، تحقق من الرد، وبعدها نشر.
//
// قبل كده الـRelease كان بيتعمل منشور قبل رفع الأصول (المراجعة الموحّدة، م-2):
// لو الأصل التاني أو التالت فشل، يبقى في `tally-backups` Release منشور وناقص
// بيتحول على طول لحجر بدل ما يتحذف. دلوقتي: draft → رفع → تحقق → نشر، وأي فشل
// في النص بيمسح المسودة.

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { log } from './exec.mjs';
import { sha256Hex } from './naming.mjs';

export async function uploadRelease({ client, name, manifest, files }) {
  const release = await client.createRelease({
    tag: name,
    name,
    draft: true,
    body: [
      `نسخة ${name}`,
      `migration head: ${manifest.schema.migration_head}`,
      `app commit: ${manifest.app.commit}`,
      `tables: ${manifest.tables.length}`,
    ].join('\n'),
  });
  log(`backup: draft release ${release.id} (${name})`);

  try {
    for (const [file, type] of files) {
      const bytes = await readFile(file);
      const asset = await client.uploadAsset({
        releaseId: release.id,
        name: path.basename(file),
        bytes,
        contentType: type,
      });
      // رد الرفع نفسه هو الإثبات: الحجم والبصمة اللي GitHub خزّنهم لازم يطابقوا
      // اللي بعتناه، وإلا النسخة مش اللي في إيدينا.
      const localSha = sha256Hex(bytes);
      if (Number(asset?.size) !== bytes.length) {
        throw new Error(`upload of ${path.basename(file)} reports ${asset?.size} bytes, sent ${bytes.length}`);
      }
      if (asset?.digest && asset.digest !== `sha256:${localSha}`) {
        throw new Error(`upload of ${path.basename(file)} reports digest ${asset.digest}, local ${localSha}`);
      }
      log(`backup: uploaded ${path.basename(file)} (${bytes.length} bytes, sha256 ${localSha.slice(0, 12)})`);
    }
    const published = await client.publishRelease(release.id);
    log(`backup: release ${published?.id ?? release.id} published with ${files.length} asset(s)`);
    return published ?? release;
  } catch (e) {
    try {
      await client.deleteRelease(release.id);
      log(`backup: removed draft release ${release.id} after a failed upload`);
    } catch (cleanupError) {
      log(`backup: could not remove draft release ${release.id} (${cleanupError.message})`);
    }
    throw e;
  }
}
