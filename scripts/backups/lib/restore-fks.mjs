// مفاتيح public الخارجية أثناء المسار الاحتياطي للاستعادة: بتتسقط قبل التحميل
// (ترتيب الأرشيف مش مضمون أب قبل الابن، وتريجرز RI مش قابلة للتعطيل بغير سوبر
// يوزر) وبترجع بعده. كل خطوة بتصلّح نفسها لو سقطت في النص، عشان الهدف ما يفضلش
// بلا مفاتيح (مراجعة ميوز، ع-1).

import { log } from './exec.mjs';
import { query, quoteIdent } from './pg.mjs';

const NO_SETTINGS = { PGOPTIONS: '' };

export async function publicForeignKeys(targetUrl) {
  const rows = await query(
    targetUrl,
    `select c.conrelid::regclass::text, c.conname, pg_get_constraintdef(c.oid), c.convalidated
       from pg_constraint c join pg_namespace n on n.oid = c.connamespace
      where c.contype = 'f' and n.nspname = 'public'
      order by 1, 2`,
    NO_SETTINGS,
  );
  return rows.map(([table, name, def, validated]) => ({ table, name, def, validated: validated === 't' }));
}

export async function dropForeignKeys(targetUrl, fks) {
  const dropped = [];
  try {
    for (const fk of fks) {
      await query(targetUrl, `alter table ${fk.table} drop constraint ${quoteIdent(fk.name)}`, NO_SETTINGS);
      dropped.push(fk);
    }
  } catch (e) {
    // سقوط في النص بيسيب الهدف بلا جزء من مفاتيحه، والتحميل ما اشتغلش أصلاً:
    // بنرجّع اللي اتسقط قبل ما نفشل. الرسالة بتقول الحقيقة: نجحت الإصلاح ولا لأ
    // (مراجعة ميوز، ع-1) — ما تدّعيش نجاح إصلاح فشل.
    let repair = 'nothing had been dropped yet';
    if (dropped.length) {
      try {
        await addForeignKeys(targetUrl, dropped);
        repair = `the ${dropped.length} dropped key(s) were restored`;
      } catch (err) {
        repair = `restoring the ${dropped.length} dropped key(s) ALSO FAILED (${err.message})`;
      }
    }
    throw new Error(`could not drop foreign keys before the load (${e.message}); ${repair}`);
  }
  if (fks.length) log(`drill: dropped ${fks.length} foreign key(s) before the load`);
}

export async function addForeignKeys(targetUrl, fks) {
  const failures = [];
  for (const fk of fks) {
    try {
      await query(
        targetUrl,
        `alter table ${fk.table} add constraint ${quoteIdent(fk.name)} ${fk.def}`,
        NO_SETTINGS,
      );
    } catch (e) {
      // إعادة الإضافة بتفشل على صفوف يتيمة. بنضيف القيد `not valid` (بيفضل في
      // السكيما) وبنحاول نتحقق: فشل التحقق هو الرسالة المفيدة — البيانات فيها
      // يتامى، مش إن القيد مش قادر يتضاف (مراجعة ميوز، ع-1).
      try {
        await query(
          targetUrl,
          `alter table ${fk.table} add constraint ${quoteIdent(fk.name)} ${fk.def} not valid`,
          NO_SETTINGS,
        );
      } catch (e2) {
        failures.push(`${fk.table}.${fk.name}: ${e.message} / ${e2.message}`);
        continue;
      }
      try {
        await query(targetUrl, `alter table ${fk.table} validate constraint ${quoteIdent(fk.name)}`, NO_SETTINGS);
      } catch (e3) {
        // القيد اللي كان `not valid` في المصدر: الصفوف اليتيمة قانونية، فالقيد
        // بيرجع `not valid` زي ما كان وبنقولها — مش فشل استعادة (مراجعة ميوز).
        if (!fk.validated) {
          log(`drill: ${fk.table}.${fk.name} re-added NOT VALID as in the source (orphan rows are legal there)`);
          continue;
        }
        failures.push(
          `${fk.table}.${fk.name}: re-added NOT VALID, validation failed — the data violates it (${e3.message})`,
        );
      }
    }
  }
  if (failures.length) throw new Error(`could not re-add foreign keys: ${failures.join('; ')}`);
  if (fks.length) log(`drill: re-added ${fks.length} foreign key(s) after the load`);
}
