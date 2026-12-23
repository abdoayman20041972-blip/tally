import { describe, expect, it } from 'vitest';
import { noteComposerState } from '../../src/features/poc/note-composer';
import { t } from '../../src/i18n/ar';

describe('خانة النص وانت مش داخل', () => {
  it('من غير جلسة: الخانة والزرار معطّلين مع سبب واضح', () => {
    const state = noteComposerState({ userId: null, shopId: '', memberActive: false });
    expect(state.disabled).toBe(true);
    expect(state.hint).toBe(t('pocNoteNeedsSignIn'));
  });

  it('جلسة من غير shop_id: معطّلين كمان (الصف هيترفض في RLS)', () => {
    expect(noteComposerState({ userId: 'u-1', shopId: '', memberActive: true }).disabled).toBe(
      true,
    );
  });

  it('عضو موقوف (member_active=false): معطّلين برسالة الوقف', () => {
    const state = noteComposerState({ userId: 'u-1', shopId: 'shop-1', memberActive: false });
    expect(state.disabled).toBe(true);
    expect(state.hint).toBe(t('authDisabled'));
  });

  it('داخل بحساب كامل: شغالين من غير نص إضافي', () => {
    const state = noteComposerState({ userId: 'u-1', shopId: 'shop-1', memberActive: true });
    expect(state.disabled).toBe(false);
    expect(state.hint).toBeNull();
  });
});
