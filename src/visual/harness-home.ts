/**
 * بيانات لوحة الرئيسية للمعرض البصري (29 ديسمبر): نفس شكل `HomeStats` من غير
 * قاعدة ولا جلسة، عشان البوابة البصرية تصوّر اللوحة مليانة أرقام مش أصفار.
 */
import type { HomeStats } from '../features/home/home-data';

export const demoHomeOwner: HomeStats = {
  date: '2026-12-29',
  salesTotal: 1250750,
  salesCount: 18,
  cashTotal: 812500,
  creditTotal: 438250,
  openInvoices: 3,
  overLimitCustomers: 2,
  pendingReview: 1,
  myOpenInvoices: 1,
  pendingUploads: 0,
};

export const demoHomeCashier: HomeStats = {
  date: '2026-12-29',
  salesTotal: 640500,
  salesCount: 9,
  cashTotal: 420000,
  creditTotal: 220500,
  openInvoices: 2,
  overLimitCustomers: 0,
  pendingReview: 0,
  myOpenInvoices: 2,
  pendingUploads: 2,
};

/** محمّل بديل بيتحقن في `HomePage` جوه المعرض. */
export function demoHomeOwnerStats(): Promise<HomeStats | null> {
  return Promise.resolve(demoHomeOwner);
}

export function demoHomeCashierStats(): Promise<HomeStats | null> {
  return Promise.resolve(demoHomeCashier);
}
