// صيغة هاش الجدول: تعريف واحد مستخدم في حساب النسخة وفي المقارنة بعد الاستعادة.
//
// v1 (القديمة): `sha256(string_agg(row_to_json(t)::text, '|' order by <pk>))` —
// بتبني نص الجدول كله مرتين في ذاكرة Postgres (string_agg + convert_to)، وبتصطدم
// بحد varlena (1GB) أو بذاكرة خطة Supabase مع نمو op_log وentity_revisions
// (المراجعة الموحّدة، م-6).
//
// v2 (الحالية): نفس الترتيب ونفس المدخل، لكن كل صف بيتعمله هاش لوحده الأول،
// فالنص المتراكم بيبقى 64 بايت للصف بدل الصف كامل. أرشيف قديم لسه بيتقارن
// بصيغته: الصيغة مسجلة في المانيفست (`restore.hash_format`).

import { quoteIdent } from './pg.mjs';

export const HASH_FORMAT_V1 = "sha256(string_agg(row_to_json(t)::text, '|' order by <pk>))";
export const HASH_FORMAT_V2 =
  "sha256(string_agg(encode(sha256(convert_to(row_to_json(t)::text, 'UTF8')), 'hex'), '|' order by <pk>))";
export const HASH_FORMAT = HASH_FORMAT_V2;

const PER_ROW = "encode(sha256(convert_to(row_to_json(t)::text, 'UTF8')), 'hex')";

export function isKnownFormat(format) {
  return format === HASH_FORMAT_V1 || format === HASH_FORMAT_V2;
}

export function hashSql({ schema, table, pk = [] }, format = HASH_FORMAT) {
  const order = pk.length ? pk.map((c) => `t.${quoteIdent(c)}`).join(', ') : 'to_jsonb(t)::text';
  const rows = format === HASH_FORMAT_V1 ? 'row_to_json(t)::text' : PER_ROW;
  return `select count(*)::bigint,
       coalesce(encode(sha256(convert_to(string_agg(${rows}, '|' order by ${order}), 'UTF8')), 'hex'), '')
  from ${quoteIdent(schema)}.${quoteIdent(table)} t`;
}
