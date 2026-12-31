import assert from 'node:assert/strict';
import test from 'node:test';
import { copyRowCounts, diffCounts } from '../harness/rls-route.mjs';
import { dumpArgs } from '../lib/dump.mjs';

const archive = [
  '--',
  'COPY public.products (id, name) FROM stdin;',
  'a\tb',
  'c\td',
  '\\.',
  'COPY auth.users (id) FROM stdin;',
  'x',
  '\\.',
  'COPY public.empty (id) FROM stdin;',
  '\\.',
].join('\n');

test('copyRowCounts counts rows per table and keeps empty tables', () => {
  const counts = copyRowCounts(archive);
  assert.equal(counts.get('public.products'), 2);
  assert.equal(counts.get('auth.users'), 1);
  assert.equal(counts.get('public.empty'), 0);
});

test('diffCounts reports a table whose rows disappeared', () => {
  const a = copyRowCounts(archive);
  const b = copyRowCounts(archive.replace('a\tb\n', ''));
  assert.deepEqual(diffCounts(a, b), ['public.products: 2 vs 1']);
  assert.deepEqual(diffCounts(a, a), []);
});

test('dumpArgs enables row security so a role without BYPASSRLS can dump', () => {
  const args = dumpArgs({ dbUrl: 'postgres://x', dumpPath: '/tmp/x.dump', snapshotId: 'snap', exclusions: [] });
  assert.ok(args.includes('--enable-row-security'));
});
