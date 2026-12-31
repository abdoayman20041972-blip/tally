import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  MIN_PASSWORD_LENGTH,
  passwordPayload,
  validateTypedPassword,
} from '../../src/domain/password';
import { MIN_PASSWORD, parsePassword } from '../../supabase/functions/manage-accounts/logic';
import { t } from '../../src/i18n/ar';

/**
 * باسورد الكاشير بقت اختيارين: مولّد (زي الأول) أو المالك يكتبه.
 * الاختبارات دي بتقفل تلات حاجات: القاعدة اللي المستخدم شايفها، جسم الطلب
 * في كل وضع، وتطابق القاعدة بين الواجهة والسيرفر.
 */

describe('قاعدة الباسورد المكتوب', () => {
  it('أقل من الحد بيترفض', () => {
    expect(validateTypedPassword('Abc1234', 'Abc1234')).toBe('too_short');
    expect(validateTypedPassword('', '')).toBe('too_short');
  });

  it('بالظبط الحد بيمشي', () => {
    const exact = 'A'.repeat(MIN_PASSWORD_LENGTH);
    expect(validateTypedPassword(exact, exact)).toBeNull();
  });

  it('التأكيد الغلط بيترفض بعد ما الطول يعدي', () => {
    expect(validateTypedPassword('Abc12345', 'Abc1234')).toBe('mismatch');
  });

  it('القاعدة مكتوبة للمستخدم بالرقم الصح', () => {
    expect(t('passwordRule', { count: MIN_PASSWORD_LENGTH })).toContain(
      String(MIN_PASSWORD_LENGTH),
    );
    expect(t('passwordTooShort', { count: MIN_PASSWORD_LENGTH })).toContain(
      String(MIN_PASSWORD_LENGTH),
    );
  });
});

describe('جسم الطلب في كل وضع', () => {
  it('«مولّد» ما بيبعتش باسورد خالص', () => {
    const payload = passwordPayload('generated', '');
    expect(payload).toEqual({});
    expect('password' in payload).toBe(false);
  });

  it('«أكتبه بنفسي» بيبعت الباسورد المكتوب بس', () => {
    expect(passwordPayload('typed', 'Abc12345')).toEqual({ password: 'Abc12345' });
  });

  it('الشاشتين بيستخدموا نفس الدالة (مفيش جسم طلب مكتوب بالإيد)', () => {
    const page = readFileSync(join(process.cwd(), 'src/features/owner/CashiersPage.tsx'), 'utf8');
    const list = readFileSync(join(process.cwd(), 'src/features/owner/CashiersList.tsx'), 'utf8');
    expect(page).toContain('passwordPayload(draft.mode');
    expect(list).toContain('passwordPayload(draft.mode');
  });
});

describe('نفس القاعدة على السيرفر', () => {
  it('الحد الأدنى متطابق بين الواجهة والدالة', () => {
    expect(MIN_PASSWORD).toBe(MIN_PASSWORD_LENGTH);
  });

  it('غياب الباسورد معناه «ولّد واحد»، مش خطأ', () => {
    expect(parsePassword({})).toEqual({ ok: true, password: null });
    expect(parsePassword({ password: null })).toEqual({ ok: true, password: null });
  });

  it('الباسورد القصير أو اللي مش نص بيترفض', () => {
    expect(parsePassword({ password: 'short' })).toEqual({ ok: false, reason: 'bad_password' });
    expect(parsePassword({ password: 12345678 })).toEqual({
      ok: false,
      reason: 'bad_password',
    });
  });

  it('الباسورد السليم بيمشي زي ما هو', () => {
    expect(parsePassword({ password: 'Abc12345' })).toEqual({ ok: true, password: 'Abc12345' });
  });
});
