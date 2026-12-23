import { describe, expect, it } from 'vitest';
import { canViewAllLogs } from '../../src/domain/log-access';

/**
 * قرار عبده (23 ديسمبر): الكاشير بيشوف عملياته هو بس، والمالك بيحدد كاشير
 * معيّن يشوف سجلات الباقي. الحسم على السيرفر (0028)، والدالة دي بتعرض نفس
 * القاعدة في الواجهة — والاختبارات بتقفل التلات حالات اللي في الطلب:
 * الافتراضي ممنوع، المنح بيفتح، والمالك دايمًا شايف الكل.
 */
const cashier = { role: 'cashier', active: true, removed_at: null, can_view_all_logs: 0 };
const granted = { ...cashier, can_view_all_logs: 1 };
const owner = { role: 'owner', active: true, removed_at: null, can_view_all_logs: 0 };

describe('صلاحية رؤية سجلات باقي الكاشيرين', () => {
  it('الافتراضي ممنوع: كاشير نشط من غير منح', () => {
    expect(canViewAllLogs(cashier)).toBe(false);
  });

  it('المنح بيفتح: كاشير عنده الصلاحية', () => {
    expect(canViewAllLogs(granted)).toBe(true);
  });

  it('المالك دايمًا شايف الكل، حتى لو العمود false', () => {
    expect(canViewAllLogs(owner)).toBe(true);
  });

  it('القيمة boolean من رد PostgREST بتشتغل زي 1/0', () => {
    expect(canViewAllLogs({ ...cashier, can_view_all_logs: true })).toBe(true);
    expect(canViewAllLogs({ ...cashier, can_view_all_logs: false })).toBe(false);
  });

  it('الموقوف والمشال ممنوعين حتى لو ممنوحين', () => {
    expect(canViewAllLogs({ ...granted, active: false })).toBe(false);
    expect(canViewAllLogs({ ...granted, removed_at: '2026-12-23T20:00:00Z' })).toBe(false);
    expect(canViewAllLogs({ ...owner, active: false })).toBe(false);
  });

  it('مفيش عضوية = ممنوع', () => {
    expect(canViewAllLogs(null)).toBe(false);
  });
});
