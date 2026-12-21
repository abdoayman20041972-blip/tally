# Tally

تطبيق PWA عربي (RTL) لمحل فراخ واحد صغير: بيع، مخزون، ديون، مصروفات، وتقارير. أوفلاين أولاً، وبيشتغل على موبايل أندرويد ولابتوب (كروم).

**الحالة: المرحلة 0 — منشورة لايف على https://tally-eg.pages.dev** (tag `phase-0`).

اللي شغال: Vite + React + TS strict، الباليت و`tokens.css` (يتولد من `palette.ts`)، خط Cairo محلي، الأيقونات، `logger`، PWA (أوفلاين + شريط تحديث)، `_headers` بالـCSP، Supabase + PowerSync (`vfs: 'auto'`)، وصفحة PoC على `/poc`.

المزامنة: متحققة فعلياً بين جهازين (كتابة أوفلاين على جهاز، ظهورها على جهاز تاني بعد رجوع النت). الـstream المنشور دلوقتي للتجربة على `poc_notes` بس؛ streams قسم 7.2 الكاملة في المرحلة 1.

## الملفات

- `Tally_plan_v4.md` — خطة التنفيذ الكاملة (النسخة 4)، وهي المرجع الملزم.
- `Tally_prototype_v2.html` — بروتوتايب الواجهة.
- `DECISIONS.md` — قرارات التنفيذ وأي مكتبة جديدة تدخل المشروع.
- `src/data/repos/` — قراءة وكتابة قاعدة الجهاز (الـSQL كله هنا، الواجهة ما بتكلمش القاعدة).
- `src/features/poc/` — صفحة تجربة المزامنة، بوابة الصلاحيات، وتفاصيل المزامنة.
- `supabase/migrations/` — 0001 (المخطط) و0002 (جدول التجربة) وإصلاحات الجولة 0 (0003–0009).
- `tests/unit/` — اختبارات الوحدة وقواعد الكود. مجلدات `tests/property` و`integration` و`e2e` لسه فاضية.

## الهيكل

```
src/theme/  src/ui/  src/features/  src/app/
src/domain/  src/data/  src/infra/  src/i18n/
public/  supabase/  powersync/  tests/  .github/workflows/
```

## قواعد

- ممنوع أي سر أو مفتاح في المستودع. كل الأسرار في GitHub Secrets.
- مفيش كود تنفيذ قبل ما صاحب المشروع يفتح المرحلة 0.
