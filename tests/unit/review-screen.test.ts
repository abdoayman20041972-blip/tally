import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ReviewList } from '../../src/features/review/ReviewList';
import { SAMPLE_REVIEW_ITEMS } from '../../src/features/review/review-sample';
import { NAV_MORE, visibleNav } from '../../src/app/nav-items';
import { ar } from '../../src/i18n/ar';
import { formatOperationTime } from '../../src/features/operations/operation-time';

/**
 * شاشة المراجعة (بند 9): بطاقة فيها مين عملها وامتى والسبب وقبل/بعد،
 * والحالة الفاضية نصّها بيقول مفيش حاجة مستنية القرار.
 */

const html = (element: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(element);

describe('بطاقة المراجعة', () => {
  it('بتعرض النوع واللي عملها والسبب والقيمتين', () => {
    const markup = html(
      createElement(ReviewList, {
        items: [SAMPLE_REVIEW_ITEMS[0]!],
        onApprove: () => undefined,
        onReject: () => undefined,
      }),
    );

    expect(markup).toContain(ar.reviewKindSetPrices);
    expect(markup).toContain(ar.rejectPriceConflict);
    expect(markup).toContain('محمود');
    expect(markup).toContain(formatOperationTime(SAMPLE_REVIEW_ITEMS[0]!.performedAt));
    // المقارنة: القيمة الحقيقية 125 ج والجديدة 130 ج، والاسم من القيمة الحقيقية.
    expect(markup).toContain('لحمة بقري');
    expect(markup).toContain('125');
    expect(markup).toContain('130');
    expect(markup).toContain(ar.reviewBefore);
    expect(markup).toContain(ar.reviewAfter);
    expect(markup).toContain(ar.reviewApprove);
    expect(markup).toContain(ar.reviewReject);
  });

  it('حد الدين «بلا حد» بتظهر كلام مش صفر', () => {
    const markup = html(
      createElement(ReviewList, {
        items: [SAMPLE_REVIEW_ITEMS[1]!],
        onApprove: () => undefined,
        onReject: () => undefined,
      }),
    );
    expect(markup).toContain(ar.reviewNoLimit);
    expect(markup).toContain('أم خالد');
    expect(markup).toContain('500');
  });

  it('القايمة الفاضية بتقول مفيش حاجة مستنية القرار', () => {
    const markup = html(
      createElement(ReviewList, {
        items: [],
        onApprove: () => undefined,
        onReject: () => undefined,
      }),
    );
    expect(markup).toContain(ar.reviewEmptyTitle);
    // 30 ديسمبر: الحالة الفاضية عنوان وإجراء بس.
    expect(markup).not.toContain(ar.reviewEmptyHint);
    expect(markup).not.toContain(ar.reviewApprove);
  });
});

describe('مدخل المراجعة في التنقل', () => {
  const input = (role: 'owner' | 'cashier' | null) => ({
    signedIn: true,
    role,
    permissions: {},
  });

  it('بيظهر للمالك بس', () => {
    const owner = visibleNav(NAV_MORE, input('owner')).map((item) => item.to);
    expect(owner).toContain('/review');
    const cashier = visibleNav(NAV_MORE, input('cashier')).map((item) => item.to);
    expect(cashier).not.toContain('/review');
  });

  it('مش داخل = مفيش مداخل خالص', () => {
    expect(visibleNav(NAV_MORE, { ...input('owner'), signedIn: false })).toEqual([]);
  });
});
