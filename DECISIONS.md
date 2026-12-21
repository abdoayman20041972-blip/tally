# قرارات التنفيذ (DECISIONS)

كل قرار تنفيذي أو مكتبة جديدة تتسجل هنا قبل الاستخدام، ومعاها السبب (الحجم، الترخيص، الصيانة) والقسم اللي في الخطة اللي بيخصه.

الصيغة: `التاريخ — القرار — السبب — المرجع (قسم في الخطة)`

---

## المرحلة 0 — الأساس

- **2026-12-21 — Vite 7 + React 19 + TypeScript strict.** من قسم 3 في الخطة، مع `noUncheckedIndexedAccess` و`exactOptionalPropertyTypes` لمنع أخطاء الأنواع قبل التشغيل.
- **2026-12-21 — `theme/palette.ts` هو المصدر الوحيد للألوان، و`tokens.css` بيتولد منه وقت البناء** (plugin صغير في `vite.config.ts`). ممنوع لون خارج الباليت (10.1)، والتوليد بيمنع الانحراف، واختبار `rules.test.ts` بيفشل لو ظهر hex خارج `palette.ts`.
- **2026-12-21 — خط Cairo: ملفين variable woff2** (`Cairo-arabic.woff2` و`Cairo-latin.woff2` بـ`font-weight: 400 800`) بدل 6 ملفات لكل وزن؛ جوجل بيقدم نفس الملف المتغيّر للثلاث أوزان. محلي في `public/fonts` وداخل الـprecache.
- **2026-12-21 — الأيقونة: SVG مصدر + `scripts/gen-icons.mjs` بـ`sharp`** يولّد 192/512/maskable (آمن 80%)/favicon/أحادية اللون. `sharp` أداة بناء فقط ومش بتوصل للمتصفح.
- **2026-12-21 — Supabase بالمفاتيح الجديدة (`sb_publishable_...`) مش legacy anon.** المشروع الجديد مفيهوش legacy anon، والمفتاح العام الجديد بيمشي على نفس RLS role `anon` قبل الدخول. `fetchCredentials` (7.9) بتبعت access token بتاع المستخدم زي ما هي.
- **2026-12-21 — جدول `poc_notes` للتجربة بس.** الـPoC محتاج كتابة أوفلاين تظهر على جهاز تاني، وRLS بيمنع الكتابة المباشرة على جداول العمليات (7.3). استثناء موثّق، بيتمسح في المرحلة 1 لما `apply_operation` تدخل، والرفع فيه عن طريق PostgREST من `uploadData`.
- **2026-12-21 — `@types/node` في devDependencies** عشان `vite.config.ts` واختبارات القواعد بتقرأ الملفات من الـfilesystem.
- **2026-12-21 — Playwright محلياً لقطات الشاشة بس** (390px و1280px في الثيمين) للتحقق البصري المطلوب في 10.4؛ مش جزء من الـbundle.
- **2026-12-21 — النشر عبر `wrangler pages deploy` (Direct Upload)** مش ربط Git؛ الـworkflow بيستخدم `CLOUDFLARE_API_TOKEN` بصلاحية Pages: Edit بس.
