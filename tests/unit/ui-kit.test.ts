import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { act, createElement, type ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoot } from 'react-dom/client';
import { Dialog } from '../../src/ui/Dialog';
import { ErrorState } from '../../src/ui/ErrorState';
import { Loading } from '../../src/ui/Loading';
import { MoneyText } from '../../src/ui/MoneyText';
import { NavBar } from '../../src/ui/NavBar';
import { Sheet } from '../../src/ui/Sheet';
import { Tile } from '../../src/ui/Tile';
import { ToastHost } from '../../src/ui/Toast';
import { WeightText } from '../../src/ui/WeightText';
import { createToastStore } from '../../src/ui/toast-store';
import { isSelectKey, nextActiveIndex } from '../../src/ui/select-state';

const html = (element: ReactElement) => renderToStaticMarkup(element);

describe('الأرقام في الواجهة', () => {
  it('المبلغ جوه bdi والوحدة «ج» بعده', () => {
    const markup = html(createElement(MoneyText, { piastres: 125000 }));
    expect(markup).toContain('dir="ltr"');
    expect(markup).toContain('1,250');
    expect(markup).toContain('ج');
  });

  it('الوزن بتلات كسور والوحدة «كجم»', () => {
    const markup = html(createElement(WeightText, { grams: 1250 }));
    expect(markup).toContain('1.250');
    expect(markup).toContain('كجم');
  });
});

describe('حالات الشاشة', () => {
  it('التحميل هيكل معلن مش شاشة فاضية', () => {
    const markup = html(createElement(Loading, { rows: 2 }));
    expect(markup).toContain('aria-busy="true"');
    expect(markup.match(/skeleton__card/g)).toHaveLength(2);
  });

  it('الخطأ بيعلن نفسه وفيه طريق عملي', () => {
    const markup = html(createElement(ErrorState, { title: 'مشكلة', onRetry: () => {} }));
    expect(markup).toContain('role="alert"');
    expect(markup).toContain('btn');
  });
});

describe('البلاطة والطبقات', () => {
  it('البلاطة بتعلن الاختيار', () => {
    const markup = html(createElement(Tile, { label: 'كيلو', selected: true, onSelect: () => {} }));
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain('tile--active');
  });

  it('الورقة والحوار ما بيرسموش حاجة وهم مقفولين', () => {
    expect(
      html(createElement(Sheet, { open: false, title: 'س', onClose: () => {}, children: null })),
    ).toBe('');
    expect(
      html(createElement(Dialog, { open: false, title: 'س', onClose: () => {}, children: null })),
    ).toBe('');
  });

  it('المفتوح بيبقى dialog معلن بعنوانه', () => {
    // الطبقة بترسم بـportal على `document.body` (29 ديسمبر)، والـSSR مش بيدعم
    // البوابات، فبنرندر في DOM حقيقي ونقرا اللي وصل للصفحة.
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => {
      root.render(
        createElement(Dialog, { open: true, title: 'متأكد؟', onClose: () => {}, children: null }),
      );
    });
    const markup = document.body.innerHTML;
    expect(markup).toContain('role="dialog"');
    expect(markup).toContain('aria-modal="true"');
    expect(markup).toContain('aria-labelledby');
    act(() => root.unmount());
    host.remove();
  });
});

describe('التنقل والتنبيهات', () => {
  it('الشريط السفلي أربع شاشات + «المزيد»، والقايمة ما بتترسمش قبل الضغط', () => {
    const markup = html(
      createElement(
        MemoryRouter,
        null,
        createElement(NavBar, {
          primary: [
            { to: '/', label: 'الرئيسية' },
            { to: '/sale', label: 'البيع' },
            { to: '/invoices', label: 'الفواتير' },
            { to: '/customers', label: 'العملاء' },
          ],
          groups: [{ title: 'إدارة', items: [{ to: '/logs', label: 'سجل الأخطاء' }] }],
          label: 'التنقل',
          moreLabel: 'المزيد',
        }),
      ),
    );
    // خمس عناصر في الشريط: أربع روابط + «المزيد».
    expect(markup.match(/class="navbar__item/g) ?? []).toHaveLength(5);
    expect(markup).toContain('navbar__more-btn');
    expect(markup).toContain('المزيد');
    // الزرار بيقول إنه بيفتح قايمة، والقايمة نفسها ما بتترسمش قبل الضغط.
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).not.toContain('navbar__more-panel');
    // الشريط الجانبي على اللابتوب بيعرض نفس المداخل مفرودة.
    expect(markup).toContain('navbar__side');
  });

  it('مفيش تنبيهات = مفيش طبقة', () => {
    expect(html(createElement(ToastHost))).toBe('');
  });

  it('المخزن بيمسك آخر 3 وبيرجع نفس المرجع لو مفيش تغيير', () => {
    const store = createToastStore(3);
    const first = store.getItems();
    expect(store.getItems()).toBe(first);
    store.push('أ');
    store.push('ب');
    store.push('ج');
    store.push('د');
    expect(store.getItems().map((item) => item.text)).toEqual(['ب', 'ج', 'د']);
    const id = store.getItems()[0]?.id;
    if (id !== undefined) store.dismiss(id);
    expect(store.getItems()).toHaveLength(2);
  });
});

describe('حركة الاختيار', () => {
  it('الأسهم بتبدأ من الأول/الآخر وبالحدود', () => {
    expect(nextActiveIndex(-1, 3, 'ArrowDown')).toBe(0);
    expect(nextActiveIndex(-1, 3, 'ArrowUp')).toBe(2);
    expect(nextActiveIndex(2, 3, 'ArrowDown')).toBe(2);
    expect(nextActiveIndex(0, 3, 'ArrowUp')).toBe(0);
    expect(nextActiveIndex(1, 3, 'Home')).toBe(0);
    expect(nextActiveIndex(1, 3, 'End')).toBe(2);
    expect(nextActiveIndex(0, 0, 'ArrowDown')).toBe(-1);
  });

  it('المفاتيح التانية مش اختيار', () => {
    expect(isSelectKey('ArrowDown')).toBe(true);
    expect(isSelectKey('Tab')).toBe(false);
  });
});

describe('ممنوع عناصر النظام', () => {
  const root = join(process.cwd(), 'src');
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.(ts|tsx)$/.test(name))
    .map((name) => join(root, name));

  it('مفيش alert ولا confirm ولا prompt ولا select أصلي', () => {
    const offenders = files.filter((file) =>
      /\bwindow\.(alert|confirm|prompt)\s*\(|<select\b/.test(readFileSync(file, 'utf8')),
    );
    expect(offenders).toEqual([]);
  });

  it('مفيش toFixed في الكود (خطة 4.3)', () => {
    const offenders = files.filter((file) => /\.toFixed\s*\(/.test(readFileSync(file, 'utf8')));
    expect(offenders).toEqual([]);
  });
});
