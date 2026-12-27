#!/usr/bin/env node
// المقارنة: اللي في القاعدة المستعادة ضد المانيفست.
//
// بتقارن خمس حاجات: عدد صفوف كل جدول، هاش كل جدول، سجل الترحيلات، جرد السكيما،
// وقيم السيكونسات. أي فرق بيرجع بكود خروج غير صفر — يعني «صفر فروق» شرط
// للنجاح، مش تقرير للقراءة.

import { readFile } from 'node:fs/promises';
import { log } from './lib/exec.mjs';
import { openSession } from './lib/pg.mjs';
import { HASH_FORMAT, isKnownFormat } from './lib/hash.mjs';
import {
  appliedMigrations,
  compareFacts,
  compareInventory,
  compareLedgers,
  compareSequences,
  inventory,
  listScope,
  sequenceFacts,
  tableFacts,
} from './lib/manifest.mjs';

export async function compareTarget({ manifest, targetUrl, env = {} }) {
  // صيغة الهاش بتتقرا من المانيفست نفسه: أرشيف قديم (v1) بيتقارن بصيغته.
  const declared = manifest.restore?.hash_format;
  const format = isKnownFormat(declared) ? declared : HASH_FORMAT;
  const session = openSession(targetUrl, { env });
  try {
    await session.query("SET TimeZone = 'UTC'");
    await session.query('SET extra_float_digits = 0');

    const specs = await listScope(session);
    const facts = [];
    for (const spec of specs) facts.push(await tableFacts(session, spec, format));
    const ledger = await appliedMigrations(session);
    const sequences = await sequenceFacts(session);
    const inv = await inventory(session);

    const diffs = [
      ...compareFacts(manifest.tables, facts),
      ...compareLedgers(manifest.schema.applied_migrations, ledger),
      ...compareInventory(manifest.schema.inventory, inv),
      ...compareSequences(manifest.schema.sequences, sequences),
    ];

    return { facts, ledger, sequences, inventory: inv, diffs };
  } finally {
    await session.close();
  }
}

export function printComparison({ manifest, facts, ledger, sequences, inventory: inv, diffs }) {
  log(`compare: manifest ${manifest.backup.tag}`);
  log(`compare: tables expected ${manifest.tables.length}, found ${facts.length}`);
  log(`compare: ledger expected ${manifest.schema.applied_migrations.length}, found ${ledger.length}`);
  log(`compare: sequences expected ${(manifest.schema.sequences ?? []).length}, found ${(sequences ?? []).length}`);
  log(
    `compare: inventory expected ${JSON.stringify(manifest.schema.inventory)}, found ${JSON.stringify(inv ?? {})}`,
  );
  for (const t of manifest.tables) {
    const got = facts.find((f) => f.schema === t.schema && f.table === t.table);
    const ok = got && Number(got.rows) === Number(t.rows) && got.sha256 === t.sha256;
    log(`  ${ok ? 'ok  ' : 'DIFF'} ${t.schema}.${t.table}: rows ${t.rows}${ok ? '' : ` -> ${got ? got.rows : 'missing'}`}`);
  }
  if (diffs.length === 0) {
    log('compare: zero diffs');
  } else {
    log(`compare: ${diffs.length} diff(s)`);
    for (const d of diffs) log(`  ${JSON.stringify(d)}`);
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const get = (flag, fallback = null) => {
    const i = argv.indexOf(flag);
    return i === -1 ? fallback : argv[i + 1];
  };
  const manifestPath = get('--manifest');
  const targetUrl = get('--target-url') ?? process.env.TARGET_DB_URL;
  if (!manifestPath || !targetUrl) {
    log('usage: compare.mjs --manifest <file> --target-url <url>');
    process.exitCode = 2;
    return;
  }
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const result = await compareTarget({ manifest, targetUrl });
  printComparison({ manifest, ...result });
  if (result.diffs.length) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    log(`compare: FAILED ${error?.message ?? error}`);
    process.exitCode = 1;
  });
}
