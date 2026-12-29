/**
 * أرقام لوحة الرئيسية (29 ديسمبر): قراءة واحدة من القاعدة المحلية.
 *
 * الملف منفصل عن الشاشة عشان قاعدة fast-refresh، وعشان المعرض البصري يحقن
 * محمّل بديل من غير قاعدة. كل الأرقام من الاستعلامات الموجودة أصلًا — مفيش
 * حساب جديد ولا منطق عمل هنا: اليوم من `loadDayData`، والمفتوحة من `listInvoices`،
 * وحد الدين من `overLimit`، والمراجعة من `countPendingReviewItems`.
 */
import { currentShopId } from '../../data/repos/op-log';
import { currentUserId } from '../../data/repos/identity';
import { listCustomers } from '../../data/repos/customers';
import { listInvoices, listOpenSales } from '../../data/repos/sales';
import { countPendingReviewItems } from '../../data/repos/review-queue';
import { overLimit } from '../../domain/customers';
import { loadDayData } from '../sale/day-data';

export interface HomeStats {
  date: string;
  /** مبيعات اليوم التجاري (بتوقيت القاهرة) — من ملخص اليوم نفسه. */
  salesTotal: number;
  salesCount: number;
  cashTotal: number;
  creditTotal: number;
  /** فواتير لسه مفتوحة في المحل كله. */
  openInvoices: number;
  /** عملاء نشطين رصيدهم عدّى حد الدين. */
  overLimitCustomers: number;
  /** عمليات مستنية قرار المالك على الجهاز. */
  pendingReview: number;
  /** الفواتير المفتوحة على حساب المستخدم الحالي (الكاشير). */
  myOpenInvoices: number;
  /** عمليات لسه ما اترفعتش — الأرقام تبقى مؤقتة. */
  pendingUploads: number;
}

async function countOpenInvoices(shopId: string): Promise<number> {
  const rows = await listInvoices(shopId, { status: 'open', limit: 500 });
  return rows.length;
}

async function countReview(): Promise<number> {
  try {
    return await countPendingReviewItems();
  } catch {
    // قراءة فاشلة مش صفر، بس اللوحة مش حارس: الشارة هي اللي بتنذر.
    return 0;
  }
}

/** المحمّل الافتراضي: القاعدة المحلية. المعرض بيحقن محمّل بديل. */
export async function loadHomeStats(): Promise<HomeStats | null> {
  const shopId = await currentShopId();
  if (!shopId) return null;
  const [day, openInvoices, customers, pendingReview, userId] = await Promise.all([
    loadDayData(),
    countOpenInvoices(shopId),
    listCustomers(shopId),
    countReview(),
    currentUserId(),
  ]);
  const mine = userId ? await listOpenSales(shopId, userId) : [];
  return {
    date: day?.date ?? '',
    salesTotal: day?.summary.salesTotal ?? 0,
    salesCount: day?.summary.salesCount ?? 0,
    cashTotal: day?.summary.cashTotal ?? 0,
    creditTotal: day?.summary.creditTotal ?? 0,
    openInvoices,
    overLimitCustomers: customers.filter((row) => row.active && overLimit(row)).length,
    pendingReview,
    myOpenInvoices: mine.length,
    pendingUploads: day?.pending ?? 0,
  };
}
