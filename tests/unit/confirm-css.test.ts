import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * عيب شافه عبده على التليفون (23 ديسمبر): تأكيد «إزالة الحساب» كان `<Banner>`
 * جوه `.list__row` (صف flex بلا wrap)، فاتزنق عمود بعرض كلمة، وغطّى أزرار
 * الصف، وطلع الصف نفسه بره الشاشة على 390px — و«إزالة» ظهرت مرتين.
 *
 * الاختبارات دي بتقفل التلاتة: الصندوق بياخد سطر كامل، الصف بيلف، والصندوق
 * مفيهوش عنوان مكرر مع نص السؤال.
 */
const components = readFileSync(join(process.cwd(), 'src/styles/components.css'), 'utf8');
const panels = readFileSync(join(process.cwd(), 'src/styles/panels.css'), 'utf8');
const confirm = readFileSync(join(process.cwd(), 'src/ui/Confirm.tsx'), 'utf8');
const list = readFileSync(join(process.cwd(), 'src/features/owner/CashiersList.tsx'), 'utf8');

function block(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, `${selector} مش موجود`).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf('}', start));
}

describe('تأكيد جوه سطر القايمة', () => {
  it('الصندوق بياخد عرض السطر كله', () => {
    const rule = block(components, '.inline-panel');
    expect(rule).toContain('flex-basis: 100%');
    expect(rule).toContain('min-inline-size: 0');
  });

  it('الصف اللي فيه صندوق بيلف بدل ما يزق بره الشاشة', () => {
    expect(block(panels, '.list__row--wrap')).toContain('flex-wrap: wrap');
  });

  it('أزرار الصندوق بيلفّوا بدل ما يتزنقوا جنب النص', () => {
    expect(block(components, '.inline-panel__actions')).toContain('flex-wrap: wrap');
  });

  it('نص الحساب ما بيوسّعش الصف (الإيميل الطويل)', () => {
    const rule = block(panels, '.list__member');
    expect(rule).toContain('min-inline-size: 0');
    expect(rule).toContain('overflow-wrap: anywhere');
  });

  it('التأكيد مفيهوش عنوان مكرر مع نص السؤال', () => {
    // العنوان القديم كان بيطبع «إزالة» فوق سؤال بيبدأ بـ«إزالة {name}؟».
    expect(confirm).not.toContain('banner__title');
    expect(confirm).not.toContain('title=');
  });

  it('القايمة بتستخدم Confirm مش Banner جوه الصف', () => {
    expect(list).toContain('<Confirm');
    expect(list).not.toContain('Banner');
  });
});
