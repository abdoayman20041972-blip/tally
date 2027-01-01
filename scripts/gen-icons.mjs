/**
 * توليد أيقونات PNG من الشعار المعتمد (جولة «دفتر الذهب»، 31 ديسمبر).
 *
 * المصدر: public/icons/tally-logo-1024.png — الشعار المعتمد من Abdo
 * (فرخة بيضا حية في كفة دهب على صنوبري). السكربت القديم كان بيرسم ضربات
 * tally (4 خطوط + قطري) من icon.svg — وهي من الممنوعات — فاتكتب من جديد:
 * resize بس من الـPNG المعتمد، بلا أي رسم.
 *
 * 1 يناير 2027: العناصر (الميزان والكتاب) اتحركت لتحت 65px في المصدر عشان
 * تبقى متوسّطة رأسيًا في الدايرة (كان فوقها 51px وتحتها 181px، بقت 116/117).
 *
 * المخرجات: 180 (آيفون)، 192، 512، maskable 512 (نفس المربع full-bleed —
 * الخلفية صنوبري الشعار نفسه فمافيش اختلاف درجة)، favicon 32، وأحادية اللون
 * من icon.svg (مربع صنوبري بقاعدة ذهبية، مرسوم بالأسود).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const outDir = path.resolve('public/icons');
const source = path.join(outDir, 'tally-logo-1024.png');

async function write(name, pipeline) {
  await pipeline.png().toFile(path.join(outDir, name));
}

await fs.mkdir(outDir, { recursive: true });

await write('icon-180.png', sharp(source).resize(180, 180));
await write('icon-192.png', sharp(source).resize(192, 192));
await write('icon-512.png', sharp(source).resize(512, 512));
await write('favicon-32.png', sharp(source).resize(32, 32));

/* maskable: الشعار مربع صنوبري كامل (full-bleed) بنفس صنوبري الشعار، فالدرجة
   متطابقة مع باقي الأيقونات، والعلامة جوّه دايرة الأمان (80%) فمفيش قص. */
await write('icon-512-maskable.png', sharp(source).resize(512, 512));

/* أحادية اللون: icon.svg (مربع صنوبري بقاعدة ذهبية) مرسوم بالأسود. */
const monoSvg = (await fs.readFile(path.join(outDir, 'icon.svg'), 'utf8'))
  .replaceAll('#17565A', '#000000')
  .replaceAll('#C9A227', '#000000');
await write('icon-mono-512.png', sharp(Buffer.from(monoSvg)).resize(512, 512));

console.log('icons generated from approved logo');
