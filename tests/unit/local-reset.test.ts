import { describe, expect, it } from 'vitest';
import { decideLocalReset, localResetWarning, resetCardState } from '../../src/domain/local-reset';

describe('قرار تصفير البيانات المحلية (بند 2)', () => {
  it('بيسمح لما الطابور فاضي', () => {
    expect(decideLocalReset(0)).toEqual({ allowed: true });
  });

  it('بيرفض لما فيه عمليات معلّقة وبيقول العدد', () => {
    const decision = decideLocalReset(3);
    expect(decision.allowed).toBe(false);
    expect(localResetWarning(3)).toContain('3');
    expect(localResetWarning(3)).toContain('ما اترفعتش');
  });

  it('بيرفض لما العدد مش معروف (فشل بأمان)', () => {
    const decision = decideLocalReset('unknown');
    expect(decision).toEqual({ allowed: false, reason: 'unknown', pending: 'unknown' });
    expect(localResetWarning('unknown')).toContain('مش قادرين نتأكد');
  });

  it('العداد الضايع بيقفل التصفير', () => {
    const decision = decideLocalReset(0, true);
    expect(decision).toMatchObject({ allowed: false, reason: 'counter_lost' });
    expect(resetCardState(0, true).canReset).toBe(false);
    expect(localResetWarning(0, true)).toContain('كلّم المالك');
  });

  it('التحذير بيقول اللي هيفضل لما كل حاجة اترفعت', () => {
    expect(localResetWarning(0)).toContain('عداد الفواتير');
  });

  it('كارت التصفير: مسموح لما الطابور فاضي', () => {
    const state = resetCardState(0);
    expect(state.canReset).toBe(true);
    expect(state.tone).toBe('success');
  });

  it('كارت التصفير: معلّق بعدد — الزرار مقفول والسبب ظاهر', () => {
    const state = resetCardState(2);
    expect(state.canReset).toBe(false);
    expect(state.tone).toBe('warning');
    expect(state.message).toContain('2');
  });

  it('كارت التصفير: العدد مش معروف — مقفول كمان', () => {
    const state = resetCardState('unknown');
    expect(state.canReset).toBe(false);
    expect(state.message).toContain('مش قادرين نتأكد');
  });
});
