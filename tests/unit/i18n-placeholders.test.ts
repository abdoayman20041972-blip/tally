import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ar, t } from '../../src/i18n/ar';

/**
 * عيب شافه عبده على شاشة الحسابات: زرار «اطلب PIN جديد لـ{name}» طلع للنص
 * حرفي {name}، لأن النداء كان t('cashiersResetPin') من غير المعامل.
 *
 * الاختبار بيمشي على كل نداء `t('مفتاح'…)` في src ويقارن الـplaceholders
 * اللي في النص بالمعاملات اللي النداء بيبعتها: أي placeholder بيفضل في النص
 * بيوصل للشاشة زي ما هو.
 */
const PLACEHOLDER = /\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g;

function placeholders(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].flatMap((match) => (match[1] ? [match[1]] : []));
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    if (!/\.(ts|tsx)$/.test(entry.name)) return [];
    // ملفات النصوص نفسها مش نداءات عرض.
    if (path.includes(`${join('src', 'i18n')}`)) return [];
    return [path];
  });
}

interface Call {
  file: string;
  key: string;
  /** أسماء المعاملات اللي النداء بيبعتها، أو null لو مش قادرين نتحقق (spread). */
  provided: string[] | null;
}

function callsIn(file: string): Call[] {
  const source = readFileSync(file, 'utf8');
  const call = /\bt\(\s*'([A-Za-z0-9_]+)'\s*(?:,\s*\{([^}]*)\})?\s*\)/g;
  const found: Call[] = [];
  for (const match of source.matchAll(call)) {
    const key = match[1];
    if (!key) continue;
    const params = match[2];
    found.push({ file, key, provided: params === undefined ? [] : namesIn(params) });
  }
  return found;
}

/** `{ name }` و`{ name: member.display_name }` الاتنين اسمهم name. */
function namesIn(params: string): string[] | null {
  const parts = params
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  const names: string[] = [];
  for (const part of parts) {
    const name = /^([A-Za-z_][A-Za-z0-9_]*)/.exec(part);
    if (!name) return null; // `...rest` أو حاجة مش مفهومة: منقدرش نتحقق.
    names.push(name[1] as string);
  }
  return names;
}

const files = sourceFiles(join(process.cwd(), 'src'));
const calls = files.flatMap(callsIn);

describe('placeholders النصوص: ما يوصلش للشاشة {…} حرفي', () => {
  it('كل نداء t() بيبعت المعاملات اللي النص محتاجها', () => {
    const missing: string[] = [];
    for (const call of calls) {
      const message = (ar as Record<string, string>)[call.key];
      if (message === undefined || call.provided === null) continue;
      const needed = placeholders(message);
      if (needed.length === 0) continue;
      const absent = needed.filter((name) => !call.provided?.includes(name));
      if (absent.length > 0) {
        missing.push(`${call.file}: t('${call.key}') ناقص ${absent.join(', ')} — «${message}»`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('t() بيملأ الـplaceholder فعلاً لما ياخد القيمة', () => {
    const rendered = t('cashiersResetPin', { name: 'Abdo nawar' });
    expect(rendered).toContain('Abdo nawar');
    expect(rendered).not.toMatch(PLACEHOLDER);
  });

  it('الفحص بيمشي على نداءات فعلية، مش قايمة فاضية', () => {
    expect(calls.length).toBeGreaterThan(100);
  });
});
