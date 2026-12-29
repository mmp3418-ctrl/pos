# منظومة المتجر

تطبيق ويب أحادي المستأجر لنقاط البيع وإدارة المتجر، بواجهة عربية واتجاه RTL.

المرحلة الحالية تشمل تأسيس المشروع ومخطط قاعدة البيانات. واجهات البيع والمخزون والتقارير لم تُبنَ بعد.

## التقنيات

- Next.js App Router
- TypeScript
- Tailwind CSS
- Supabase (PostgreSQL + Auth)
- Lucide React

## هيكل المجلدات

```text
src/app/(auth)/login                 صفحة تسجيل الدخول
src/app/(dashboard)                  هيكل الإدارة وصفحاته المؤقتة
src/components/ui                    مكونات واجهة عامة
src/components/pos                   مكونات نقطة البيع (لاحقًا)
src/components/layout                هيكل التنقل
src/lib/supabase                     عملاء المتصفح والخادم
src/lib/utils.ts                     تنسيق العملة والتاريخ وتطبيع الباركود
src/types/database.ts                أنواع الجداول ودالة complete_sale
src/middleware.ts                    حماية المسارات وتحديث جلسة Supabase
supabase/migrations/001_initial_schema.sql  المخطط وRLS ودالة البيع
```

## الإعداد

1. انسخ ملف البيئة أو استخدم `.env.local` إن كان موجودًا:

```bash
copy .env.example .env.local
```

2. ضع قيم مشروع Supabase في `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
```

لا تضع مفتاح `service_role` في أي متغير `NEXT_PUBLIC_*`. ملف `.env.local` مستبعد من Git.

3. في Supabase SQL Editor الصق محتوى:

```text
supabase/migrations/001_initial_schema.sql
```

ثم نفّذ الاستعلام. الملف قابل لإعادة التشغيل.

4. أنشئ مستخدمًا من Authentication. الصف في `profiles` يُنشأ تلقائيًا بدور `cashier`. عيّن أول مدير بهذا الاستعلام بعد استبدال المعرّف:

```sql
UPDATE public.profiles
SET role = 'admin'
WHERE id = 'USER_UUID';
```

5. ثبّت الحزم وشغّل بيئة التطوير:

```bash
npm install
npm run dev
```

6. افتح [http://localhost:3000/login](http://localhost:3000/login).

## الأوامر

| الأمر | الوظيفة |
| --- | --- |
| `npm run dev` | تشغيل خادم التطوير |
| `npm run build` | بناء نسخة الإنتاج |
| `npm run start` | تشغيل نسخة الإنتاج |
| `npm run lint` | فحص ESLint |

## قاعدة البيانات

الجداول: `store_settings`, `profiles`, `categories`, `products`, `stock_movements`, `customers`, `suppliers`, `shifts`, `sales`, `sale_items`, `purchases`, `purchase_items`, `expenses`, `payments`.

- المبالغ والكميات مخزّنة كـ `NUMERIC(14, 3)` لأن الدينار الليبي يستخدم ثلاث خانات عشرية.
- المخزون لا ينزل تحت الصفر على مستوى القاعدة.
- أرقام فواتير البيع متسلسلة عبر `sale_invoice_seq` وبالشكل `INV-000001`.
- `complete_sale` تنفّذ البيع في معاملة واحدة: التحقق من الوردية والمخزون، تثبيت تكلفة الصنف، خصم الكمية، تسجيل الحركة، وتحديث رصيد العميل عند البيع الآجل أو الجزئي.

## الصلاحيات

- المدير: وصول كامل.
- الكاشير: قراءة الأصناف/التصنيفات/العملاء/الإعدادات النشطة، فتح وقراءة ورديته، إنشاء المبيعات ومصروفاته، وقراءة مبيعاته.
- الكاشير لا يعدّل إعدادات المتجر، ولا يحذف المبيعات، ولا يقرأ المشتريات أو بنودها أو الموردين.
- دور الحساب يُؤخذ من `app_metadata` فقط عند إنشاء المستخدم، والقيمة الافتراضية `cashier`.

## المصادقة والمسارات

- المستخدم غير المسجّل يُحوَّل إلى `/login`.
- المستخدم المسجّل يُحوَّل من `/login` إلى لوحة التحكم.

## العملة والتاريخ

- إعداد المتجر الافتراضي: `LYD` و`ar-LY` والمنطقة `Africa/Tripoli`.
- `formatCurrency` ما زال يستخدم وحدات صغرى صحيحة إلى أن تُربط واجهات البيع بالإعدادات.
- `normalizeBarcodeInput` يوحّد إدخال الماسح قبل البحث.

## الطباعة

`src/app/globals.css` يتضمن قواعد `@media print` لإيصالات حرارية بعرض 80مم. أخفِ عناصر الواجهة بـ `no-print` وضع محتوى الإيصال داخل `.thermal-receipt`.

## حدود المرحلة الحالية

- الصفحات الداخلية مؤقتة.
- لا توجد شاشات CRUD أو نقطة بيع بعد.
- دالة `complete_sale` جاهزة للاستدعاء من التطبيق لاحقًا.
