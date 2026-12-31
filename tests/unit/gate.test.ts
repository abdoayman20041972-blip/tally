import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { probeTable, runPermissionGate, type GateResult } from '../../src/features/poc/gate';
import { verdictText } from '../../src/features/poc/gate-text';
import { t } from '../../src/i18n/ar';

interface Reply {
  count: number | null;
  status: number;
  error: { code?: string; message: string } | null;
}

/** عميل وهمي بيرد بنتيجة ثابتة، ويسجل اسمه في اللوج عشان نتأكد إن كل استعلام راح لعميل مختلف. */
function fakeClient(reply: Reply, label: string, log: string[]): SupabaseClient {
  return {
    from(table: string) {
      log.push(`${label}:${table}`);
      return { select: () => Promise.resolve(reply) };
    },
  } as unknown as SupabaseClient;
}

const BLOCKED: Reply = {
  count: null,
  status: 401,
  error: { code: '42501', message: 'permission denied' },
};
const BLOCKED_NO_CODE: Reply = { count: null, status: 401, error: { message: '' } };
const ALLOWED: Reply = { count: 3, status: 200, error: null };

describe('بوابة الصلاحيات', () => {
  it('عميل anon مرفوض وعميل الجلسة مسموح = البوابة ناجحة، والنتيجتين مختلفتين', async () => {
    const log: string[] = [];
    const result = await runPermissionGate(
      fakeClient(BLOCKED, 'anon', log),
      fakeClient(ALLOWED, 'member', log),
    );
    expect(result.anon.allowed).toBe(false);
    expect(result.anon.code).toBe('42501');
    expect(result.anon.status).toBe(401);
    expect(result.member.status).toBe(200);
    expect(result.member.allowed).toBe(true);
    expect(result.member.rows).toBe(3);
    expect(result.anon.allowed).not.toBe(result.member.allowed);
    expect(result.passed).toBe(true);
  });

  it('الاستعلامين بيروحوا لعميلين مختلفين مش نفس العميل', async () => {
    const log: string[] = [];
    await runPermissionGate(fakeClient(BLOCKED, 'anon', log), fakeClient(ALLOWED, 'member', log));
    expect(log).toHaveLength(2);
    expect(new Set(log).size).toBe(2);
    expect(log.some((entry) => entry.startsWith('anon:'))).toBe(true);
    expect(log.some((entry) => entry.startsWith('member:'))).toBe(true);
  });

  it('لو الاتنين مسموحين، البوابة فاشلة (anon كان المفروض يترفض)', async () => {
    const result = await runPermissionGate(
      fakeClient(ALLOWED, 'anon', []),
      fakeClient(ALLOWED, 'member', []),
    );
    expect(result.passed).toBe(false);
  });

  it('لو الاتنين مرفوضين (مفيش جلسة)، البوابة فاشلة', async () => {
    const result = await runPermissionGate(
      fakeClient(BLOCKED, 'anon', []),
      fakeClient(BLOCKED, 'member', []),
    );
    expect(result.passed).toBe(false);
  });

  it('probeTable بيرجّع عدد الصفوف وكود الخطأ من غير أي تحويل', async () => {
    expect(await probeTable(fakeClient(ALLOWED, 'x', []))).toEqual({
      allowed: true,
      rows: 3,
      status: 200,
      code: null,
      outcome: 'allowed',
    });
    expect(await probeTable(fakeClient(BLOCKED, 'x', []))).toEqual({
      allowed: false,
      rows: null,
      status: 401,
      code: '42501',
      outcome: 'denied',
    });
  });

  it('لما الخطأ يجي من غير code (401 من البوابة)، بنعرض الحالة نفسها', async () => {
    expect(await probeTable(fakeClient(BLOCKED_NO_CODE, 'x', []))).toEqual({
      allowed: false,
      rows: null,
      status: 401,
      code: '401',
      outcome: 'denied',
    });
  });

  it('خطأ شبكة أو 500 في ناحية anon مش دليل رفض: البوابة ما تنجحش', async () => {
    const networkError: Reply = { count: null, status: 0, error: { message: 'fetch failed' } };
    const serverError: Reply = { count: null, status: 500, error: { message: 'boom' } };
    for (const anonReply of [networkError, serverError]) {
      const result = await runPermissionGate(
        fakeClient(anonReply, 'anon', []),
        fakeClient(ALLOWED, 'member', []),
      );
      expect(result.anon.allowed).toBe(false);
      expect(result.anon.outcome).toBe('unknown');
      expect(result.passed).toBe(false);
      expect(result.verdict).toBe('unknown');
    }
  });

  it('لو حساب الجلسة رجع 500، البوابة ما تنجحش', async () => {
    const result = await runPermissionGate(
      fakeClient(BLOCKED, 'anon', []),
      fakeClient({ count: null, status: 500, error: { message: 'boom' } }, 'member', []),
    );
    expect(result.member.outcome).toBe('unknown');
    expect(result.passed).toBe(false);
  });

  it('العضو المسموح بصفر صفوف مش نجاح (ممكن السياسة بتخفي كل حاجة)', async () => {
    const result = await runPermissionGate(
      fakeClient(BLOCKED, 'anon', []),
      fakeClient({ count: 0, status: 200, error: null }, 'member', []),
    );
    expect(result.member.outcome).toBe('empty');
    expect(result.member.allowed).toBe(false);
    expect(result.passed).toBe(false);
    // fail-closed: عضو مسموح بصفر صفوف = فشل البوابة، مش «مش معروف».
    expect(result.verdict).toBe('fail');
  });

  it('الـanon المسموح بصفر صفوف مش «مرفوض»', async () => {
    const result = await runPermissionGate(
      fakeClient({ count: 0, status: 200, error: null }, 'anon', []),
      fakeClient(ALLOWED, 'member', []),
    );
    expect(result.anon.outcome).toBe('empty');
    expect(result.passed).toBe(false);
  });

  it('anon مسموح + العضو «مش معروف» = فشل، مش «مش معروف» (كسر عزل مؤكد)', async () => {
    const result = await runPermissionGate(
      fakeClient(ALLOWED, 'anon', []),
      fakeClient({ count: null, status: 500, error: { message: 'boom' } }, 'member', []),
    );
    expect(result.anon.outcome).toBe('allowed');
    expect(result.member.outcome).toBe('unknown');
    expect(result.passed).toBe(false);
    expect(result.verdict).toBe('fail');
  });

  it('أولوية نص الحكم: الفشل العام قبل نص «صفر صفوف»', () => {
    const base = { rows: 3, status: 200, code: null } as const;
    const anonAllowed = { ...base, allowed: true, outcome: 'allowed' as const };
    const denied = {
      allowed: false,
      rows: null,
      status: 401,
      code: '42501',
      outcome: 'denied' as const,
    };
    const emptyMember = {
      allowed: false,
      rows: 0,
      status: 200,
      code: null,
      outcome: 'empty' as const,
    };
    const unknown = {
      allowed: false,
      rows: null,
      status: 500,
      code: '500',
      outcome: 'unknown' as const,
    };
    const cases: Array<[GateResult, Parameters<typeof t>[0]]> = [
      [
        {
          anon: denied,
          member: { ...base, allowed: true, outcome: 'allowed' },
          passed: true,
          verdict: 'pass',
        },
        'pocGatePass',
      ],
      [{ anon: denied, member: unknown, passed: false, verdict: 'unknown' }, 'pocGateUnknown'],
      [{ anon: anonAllowed, member: emptyMember, passed: false, verdict: 'fail' }, 'pocGateFail'],
      [
        { anon: denied, member: emptyMember, passed: false, verdict: 'fail' },
        'pocGateEmptyVerdict',
      ],
    ];
    for (const [result, expected] of cases) {
      expect(verdictText(result)).toBe(t(expected));
    }
  });

  it('من غير جلسة: ناحية «بحساب» بتبقى «محتاج تسجيل دخول» والنتيجة «مش قابلة للاختبار»', async () => {
    // ده اللي عبده شافه بعد الخروج المحلي: الاستعلام بيرجع 401 لأن مفيش حساب،
    // مش لأن الصلاحيات غلط — فما ينفعش يتحول «النتيجة مش مطابقة».
    const log: string[] = [];
    const result = await runPermissionGate(
      fakeClient(BLOCKED, 'anon', log),
      fakeClient(BLOCKED, 'member', log),
      {
        hasSession: false,
      },
    );
    expect(result.anon.outcome).toBe('denied');
    expect(result.member.outcome).toBe('signed-out');
    expect(result.passed).toBe(false);
    expect(result.verdict).toBe('signed-out');
    expect(verdictText(result)).toBe(t('pocGateNotTestable'));
    // ناحية «بحساب» ما بتتنداش أصلاً من غير جلسة.
    expect(log).toEqual(['anon:poc_notes']);
  });

  it('فيه جلسة: السلوك زي ما هو (anon مرفوض + عضو مسموح = pass)', async () => {
    const result = await runPermissionGate(
      fakeClient(BLOCKED, 'anon', []),
      fakeClient(ALLOWED, 'member', []),
      { hasSession: true },
    );
    expect(result.member.outcome).toBe('allowed');
    expect(result.verdict).toBe('pass');
  });

  it('الحالة الناجحة بتطلع verdict = pass', async () => {
    const result = await runPermissionGate(
      fakeClient(BLOCKED, 'anon', []),
      fakeClient(ALLOWED, 'member', []),
    );
    expect(result.verdict).toBe('pass');
  });
});
