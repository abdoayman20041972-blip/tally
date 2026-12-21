# Tally

تطبيق PWA عربي (RTL) لمحل فرنجة واحد صغير: بيع، مخزون، ديون، مصروفات، وتقارير. أوفلاين أولاً، وبيشتغل على موبايل أندرويد ولابتوب (كروم).

**الحالة: المرحلة 0 — منشورة لايف على https://tally-eg.pages.dev** (tag `phase-0`).

اللي شغال: Vite + React + TS strict، الباليت و`tokens.css` (يتولد من `palette.ts`)، خط Cairo محلي، الأيقونات، `logger`، PWA (أوفلاين + شريط تحديث)، `_headers` بالـCSP، Supabase + PowerSync (`vfs: 'auto'`)، وصفحة PoC على `/poc`.

المزامنة: متحققة فعلياً بين جهازين (كتابة أوفلاين على جهاز، ظهورها على جهاز تاني بعد رجوع النت). الـstream المنشور دلوقتي للتجربة على `poc_notes` بس؛ streams قسم 7.2 الكاملة في المرحلة 1.

## الملفات

- `Tally_plan_v4.md` — خطة التنفيذ الكاملة (النسخة 4)، وهي المرجع الملزم.
- `Tally_prototype_v2.html` — بروتوتايب الواجهة.
- `DECISIONS.md` — قرارات التنفيذ وأي مكتبة جديدة تدخل المشروع.
- باقي المجلدات فاضية عمداً وفيها `.gitkeep`، حسب هيكل الملفات في القسم 4.2 من الخطة.

## الهيكل

```
src/theme/  src/ui/  src/features/  src/app/
src/domain/  src/data/  src/infra/  src/i18n/
public/  supabase/  powersync/  tests/  .github/workflows/
```

## قواعد

- ممنوع أي سر أو مفتاح في المستودع. كل الأسرار في GitHub Secrets.
- مفيش كود تنفيذ قبل ما صاحب المشروع يفتح المرحلة 0.
