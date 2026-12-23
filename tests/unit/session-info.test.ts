import { describe, expect, it } from 'vitest';
import { EMPTY_SESSION, readSessionInfo } from '../../src/features/poc/session-info';

/** توكن مزوّر بالclaims اللي الهوك بيكتبها (app_metadata.shop_id). */
function tokenWith(meta: Record<string, unknown>): string {
  const b64 = (o: unknown) =>
    Buffer.from(JSON.stringify(o))
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'u-1', app_metadata: meta })}.sig`;
}

describe('قراءة المحل من الجلسة', () => {
  it('من غير جلسة: كل حاجة فاضية', () => {
    expect(readSessionInfo(null)).toEqual(EMPTY_SESSION);
  });

  it('المحل بيتقرا من claims التوكن حتى لو user.app_metadata فاضي (حساب Admin API)', () => {
    const info = readSessionInfo({
      access_token: tokenWith({ shop_id: 'shop-1', member_active: true }),
      user: { id: 'u-1', email: 'owner@example.com', app_metadata: { provider: 'email' } },
    });
    expect(info.shopId).toBe('shop-1');
    expect(info.memberActive).toBe(true);
    expect(info.userId).toBe('u-1');
    expect(info.email).toBe('owner@example.com');
  });

  it('عضو موقوف: المحل موجود بس العضوية مش نشطة', () => {
    const info = readSessionInfo({
      access_token: tokenWith({ shop_id: 'shop-1', member_active: false }),
      user: { id: 'u-1' },
    });
    expect(info.shopId).toBe('shop-1');
    expect(info.memberActive).toBe(false);
  });

  it('مفيش عضوية: مفيش محل', () => {
    const info = readSessionInfo({
      access_token: tokenWith({ member_active: false }),
      user: { id: 'u-1' },
    });
    expect(info.shopId).toBe('');
    expect(info.memberActive).toBe(false);
  });

  it('توكن بايظ ما بيكسرش الصفحة', () => {
    const info = readSessionInfo({ access_token: 'not-a-jwt', user: { id: 'u-1' } });
    expect(info.shopId).toBe('');
    expect(info.memberActive).toBe(false);
  });
});
