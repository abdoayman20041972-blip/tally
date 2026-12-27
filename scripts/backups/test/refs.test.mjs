// ref المشروع من رابط الاتصال: الحالتين اللي اتصلحوا في المراجعة الموحّدة (ل-10).

import test from 'node:test';
import assert from 'node:assert/strict';
import { projectRefFromUrl } from '../lib/refs.mjs';

const REF = 'abcdefghijklmnop';

test('pooler: الدور.<ref> في اسم المستخدم', () => {
  assert.equal(projectRefFromUrl(`postgres://postgres.${REF}:pw@aws-0-eu.pooler.supabase.com:5432/postgres`), REF);
});

test('الهوست الكبير والصغير بيتقروا زي بعض', () => {
  assert.equal(projectRefFromUrl(`postgres://postgres:pw@db.${REF}.supabase.co:5432/postgres`), REF);
  assert.equal(projectRefFromUrl(`postgres://postgres:pw@DB.${REF}.SUPABASE.CO:5432/postgres`), REF);
});

test('دور فيه نقطة: الـref بيتقرا من آخر نقطة', () => {
  assert.equal(projectRefFromUrl(`postgres://my.role.${REF}:pw@db.${REF}.supabase.co/postgres`), REF);
});

test('رابط مش Supabase بيرجع null مش تخمين', () => {
  assert.equal(projectRefFromUrl('postgres://postgres:pw@127.0.0.1:5432/postgres'), null);
  assert.equal(projectRefFromUrl('not a url'), null);
  assert.equal(projectRefFromUrl(''), null);
});
