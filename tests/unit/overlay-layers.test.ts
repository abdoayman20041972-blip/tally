import { describe, expect, it } from 'vitest';
import fs from 'node:fs';

/**
 * سلّم الطبقات (29 ديسمبر): عيب شافه عبده في لقطة من الموبايل — قايمة/ورقة
 * «المزيد» على شاشة البيع كانت شريط الفاتورة الثابت («الفاتورة (0) ج.م»)
 * بيتصبغ فوقها، وشريط التنقل بيبان من وراها.
 *
 * السبب: الورقة كانت z-index 40 زي `.sale__bar` بالظبط، وبتترسم جوه العنصر
 * اللي فتحها، فطبقتها كانت محبوسة جوه طبقة الأب (شريط التنقل 30). الحل:
 * الورقة والحوار بيتعرضوا بـportal على body، وطبقتهم 70 فوق كل الشرائط.
 *
 * الاختبار ده بيحرس الرقمين والـportal مع بعض — لو حد رجّع أي واحد فيهم،
 * العيب بيرجع.
 */
const read = (path: string): string => fs.readFileSync(path, 'utf8');

function zIndex(css: string, selector: string): number {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`${escaped}\\s*\\{[^}]*?z-index:\\s*(\\d+)`, 's').exec(css);
  if (!match?.[1]) throw new Error(`مفيش z-index لـ${selector}`);
  return Number(match[1]);
}

const kit = read('src/styles/ui-kit.css');
const states = read('src/styles/ui-kit-states.css');
const base = read('src/styles/base.css');
const saleEntry = read('src/styles/phase3-sale-entry.css');

describe('سلّم الطبقات', () => {
  it('الورقة والحوار فوق شريط التنقل وفوق شريط إجراءات الشاشة', () => {
    const overlay = zIndex(kit, '.overlay');
    expect(overlay).toBeGreaterThan(zIndex(states, '.navbar'));
    expect(overlay).toBeGreaterThan(zIndex(saleEntry, '.sale__bar'));
  });

  it('التنبيهات فوق الورقة، وقايمة الهيدر فوق الشرائط وتحت الورقة', () => {
    const overlay = zIndex(kit, '.overlay');
    expect(zIndex(states, '.toast-host')).toBeGreaterThan(overlay);
    const header = zIndex(base, '.shell__header');
    expect(header).toBeGreaterThan(zIndex(states, '.navbar'));
    expect(header).toBeGreaterThan(zIndex(saleEntry, '.sale__bar'));
    expect(header).toBeLessThan(overlay);
  });

  it('الورقة والحوار بيترسموا portal على body مش جوه العنصر اللي فتحهم', () => {
    for (const path of ['src/ui/Sheet.tsx', 'src/ui/Dialog.tsx']) {
      const source = read(path);
      expect(source).toMatch(/createPortal\(tree, document\.body\)/);
    }
  });

  it('the update and schema notices occupy the content column, not the sidebar auto-placement slot', () => {
    const app = read('src/App.tsx');
    expect(app).toMatch(/<div className="shell__notices">[\s\S]*<UpdatePrompt \/>/);
    // مفيش بانر تحديث بينزل لوحده (طلب المستخدم، 1 يناير 2027): الحالة كلها في
    // صف الإعدادات، والشل بيسجّل الـSW وينشر الحالة بس.
    // 2 يناير 2027: الحالة بقت بتتنشر بحارس أصول قبل أي reload، فالكود اتقسّم
    // على أكتر من سطر — الشرط هو إن `needRefresh` هو اللي بيحدد الإتاحة.
    expect(app).toMatch(/setUpdateState\(\{\s*available: needRefresh/);
    expect(base).toMatch(/grid-template-rows:\s*auto auto minmax\(0, 1fr\)/);
    expect(base).toMatch(/\.shell__notices\s*\{[^}]*grid-column:\s*2;\s*grid-row:\s*2;/);
    expect(base).toMatch(/\.shell__main\s*\{\s*grid-column:\s*2;\s*grid-row:\s*3;/);
  });

  it('the visual harness can render and exercise the update action in the shell', () => {
    const harness = read('src/visual/harness.tsx');
    // الشريط وحقن الحالة اتنقلوا لـ`harness-update.tsx` عشان `harness.tsx`
    // يفضل تحت حد الـ300 سطر (اختبار القواعد).
    const update = read('src/visual/harness-update.tsx');
    expect(harness).toMatch(/params\.get\('update'\) === '1'/);
    expect(harness).toMatch(/<HarnessUpdate available=\{updatePrompt\} \/>/);
    expect(update).toMatch(/setUpdateState\(\{ available, apply: \(\) => setApplied\(true\) \}\)/);
    expect(update).toMatch(/data-testid="update-applied"/);
    expect(harness).toMatch(/<div className="shell__notices">/);
  });

  it('login gets a full-width notice row without an overlaying navbar on desktop', () => {
    const app = read('src/App.tsx');
    const harness = read('src/visual/harness.tsx');
    expect(app).toMatch(/const authScreen = location\.pathname === '\/login'/);
    expect(app).toMatch(/!authScreen && navReady/);
    expect(harness).toMatch(/const authScreen = screen === 'login'/);
    expect(harness).toMatch(/!authScreen \? \(/);
    expect(base).toMatch(/\.shell--auth\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\);/s);
    expect(base).toMatch(
      /\.shell--auth \.shell__notices\s*\{[^}]*grid-column:\s*1;\s*grid-row:\s*2;/,
    );
  });
});

describe('الشريط السفلي: أربع شاشات + «المزيد»', () => {
  it('أربع شاشات أساسية وزرار «المزيد» جوه الشريط', () => {
    const navBar = read('src/ui/NavBar.tsx');
    // «المزيد» عنصر خامس في نفس صف الشريط، ورابط لصفحة كاملة.
    expect(navBar).toMatch(/to="\/more"/);
    expect(navBar).not.toContain('Sheet');
    expect(navBar).not.toContain('navbar__more-panel');
    const navItems = read('src/app/nav-items.ts');
    const primary = /NAV_PRIMARY: NavItemSpec\[\] = \[([\s\S]*?)\];/.exec(navItems)?.[1] ?? '';
    const targets = [...primary.matchAll(/to: '([^']+)'/g)].map((match) => match[1]);
    expect(targets).toEqual(['/', '/sale', '/invoices', '/customers']);
  });

  it('«المزيد» صفحة كاملة بأربع أقسام، وسجل الأخطاء وعن التطبيق جوه الإعدادات بس', () => {
    const app = read('src/App.tsx');
    // مفيش قايمة من الاسم ولا وصف تحت الاسم في الهيدر.
    expect(app).not.toMatch(/MoreMenu/);
    expect(app).not.toMatch(/subtitle=\{t\('tagline'\)\}/);
    // الصفحة موجودة ومربوطة بمسار /more، ومفيش قايمة منسدلة في الشريط.
    expect(read('src/features/more/MorePage.tsx')).toMatch(/more__head/);
    expect(read('src/routes.tsx')).toMatch(/path="\/more"/);
    expect(read('src/ui/NavBar.tsx')).not.toContain('navbar__more-panel');
    // الرابع في الأقسام «الإعدادات».
    expect(read('src/i18n/ar-polish.ts')).toMatch(/navGroupAdmin: 'الإعدادات'/);
    // سجل الأخطاء وعن التطبيق مش في قايمة التنقل — مكانهم جوه الإعدادات.
    const navItems = read('src/app/nav-items.ts');
    expect(navItems).not.toContain("to: '/client-errors'");
    expect(navItems).not.toContain("to: '/about'");
  });
});

describe('المظهر وحجم الخط في الإعدادات', () => {
  it('الكارت في الإعدادات، ومش على الرئيسية', () => {
    expect(read('src/features/settings/NormalSettings.tsx')).toMatch(/<AppearanceCard \/>/);
    const home = read('src/features/home/HomePage.tsx');
    expect(home).not.toMatch(/useUiPrefs/);
    expect(home).not.toMatch(/Chip/);
  });

  it('نفس مصدر التفضيل المحفوظ (ui-prefs) — مفيش تخزين جديد', () => {
    const card = read('src/features/settings/AppearanceCard.tsx');
    expect(card).toMatch(/useUiPrefs/);
    expect(card).toMatch(/setTheme/);
    expect(card).toMatch(/setFontSize/);
  });
});
