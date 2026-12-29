import { act, createElement, useState, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Sheet } from '../../src/ui/Sheet';
import { Dialog } from '../../src/ui/Dialog';

/**
 * فوكس الطبقات (DEBT منخفض-10، مقفول في ٧ب): الفوكس بيدخل الورقة، والـTab
 * بيلف جواها، وبيرجع للزرار اللي فتحها بعد الإغلاق.
 *
 * الاختبار بيرندر `Sheet` و`Dialog` الحقيقيين (مش نسخة مكتوبة هنا)، عشان لو
 * حد شال `ref` من العنصر يرجع أحمر.
 *
 * 29 ديسمبر: الطبقة بقت تترسم بـportal على `document.body` (عشان تفضل فوق
 * شريط التنقل وشريط إجراءات الشاشة)، فبنقراها من `document` مش من حاوية
 * الاختبار — الزرار اللي بيفتحها لسه جوه الحاوية.
 */
function mount(node: ReactElement) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  act(() => root.render(node));
  return {
    container,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

function App({ kind }: { kind: 'sheet' | 'dialog' }) {
  const [open, setOpen] = useState(false);
  const body = [
    createElement('button', { key: 'a', id: 'inside-a', type: 'button' }, 'أ'),
    createElement('button', { key: 'b', id: 'inside-b', type: 'button' }, 'ب'),
  ];
  return createElement(
    'div',
    null,
    createElement('button', { id: 'opener', type: 'button', onClick: () => setOpen(true) }, 'افتح'),
    kind === 'sheet'
      ? createElement(Sheet, {
          open,
          title: 'عنوان',
          onClose: () => setOpen(false),
          children: body,
        })
      : createElement(Dialog, {
          open,
          title: 'عنوان',
          onClose: () => setOpen(false),
          children: body,
          actions: createElement('button', { id: 'inside-ok', type: 'button' }, 'تمام'),
        }),
  );
}

function tab(shift = false) {
  act(() => {
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey: shift, bubbles: true }),
    );
  });
}

function escape() {
  act(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
}

describe('فوكس الورقة والحوار', () => {
  beforeEach(() => {
    // @ts-expect-error خاصية الاختبار في React
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  for (const kind of ['sheet', 'dialog'] as const) {
    it(`${kind}: الفوكس بيدخل جوه الطبقة أول ما تفتح`, () => {
      const { container, unmount } = mount(createElement(App, { kind }));
      const opener = container.querySelector<HTMLElement>('#opener');
      act(() => opener?.focus());
      act(() => opener?.click());

      const layer = document.querySelector<HTMLElement>('[role="dialog"]');
      expect(layer).not.toBeNull();
      expect(layer?.contains(document.activeElement)).toBe(true);
      // أول عنصر قابل للتركيز جوه الطبقة = زرار الإغلاق.
      expect(document.activeElement?.getAttribute('aria-label')).toBeTruthy();
      unmount();
    });

    it(`${kind}: الـTab بيلف جوه الطبقة ومش بيخرج للحجاب`, () => {
      const { container, unmount } = mount(createElement(App, { kind }));
      act(() => container.querySelector<HTMLElement>('#opener')?.click());
      const layer = document.querySelector<HTMLElement>('[role="dialog"]');
      const inside = [...(layer?.querySelectorAll<HTMLElement>('button') ?? [])];

      // من آخر عنصر جوه الطبقة، Tab بيرجع لأول واحد.
      act(() => inside[inside.length - 1]?.focus());
      tab();
      expect(document.activeElement).toBe(inside[0]);

      // ومن أول واحد، Shift+Tab بيروح لآخر واحد.
      tab(true);
      expect(document.activeElement).toBe(inside[inside.length - 1]);
      expect(layer?.contains(document.activeElement)).toBe(true);
      unmount();
    });

    it(`${kind}: Escape بيقفل والفوكس بيرجع للزرار اللي فتح`, () => {
      const { container, unmount } = mount(createElement(App, { kind }));
      const opener = container.querySelector<HTMLElement>('#opener');
      act(() => opener?.focus());
      act(() => opener?.click());
      expect(document.querySelector('[role="dialog"]')).not.toBeNull();

      escape();
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      expect(document.activeElement).toBe(opener);
      unmount();
    });
  }
});
