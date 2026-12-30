# منظومة المتجر

تطبيق ويب أحادي المستأجر لنقاط البيع وإدارة المتجر، بواجهة عربية واتجاه RTL ولوحة مبيعات ببطاقات ومخططات محايدة.

المرحلة الحالية تشمل تأسيس المشروع ومخطط قاعدة البيانات وشاشة الدخول وهيكل لوحة التحكم ونقطة البيع وإدارة المنتجات والمخزون وسجل المبيعات والمرتجعات والعملاء والديون والمصروفات والمشتريات والتقارير والإعدادات، مع مزامنة فورية بين الصفحات.

## التقنيات

- Next.js App Router
- TypeScript
- Tailwind CSS
- Supabase (PostgreSQL + Auth)
- Lucide React

## هيكل المجلدات

```text
src/app/(auth)/login                 صفحة تسجيل الدخول
src/app/(dashboard)                  هيكل الإدارة والصفحات التشغيلية
src/components/ui                    مكونات واجهة عامة
src/app/(dashboard)/pos              شاشة نقطة البيع
src/app/(dashboard)/products         شاشة المنتجات والمخزون
src/app/(dashboard)/sales            سجل المبيعات والمرتجعات
src/app/(dashboard)/customers        العملاء والأرصدة والتحصيل
src/app/(dashboard)/expenses         المصروفات وإغلاق الوردية
src/app/(dashboard)/purchases        المشتريات والموردون
src/app/(dashboard)/reports          التقارير التشغيلية
src/app/(dashboard)/settings         إعدادات المتجر
src/app/(dashboard)/hardware         اقتران الأجهزة والطابعات
src/lib/data                         طبقة القراءة والكتابة المركزية
src/lib/format.ts                    تنسيق العملة والتاريخ وتسميات الدفع
src/providers/AppSyncProvider.tsx    الحالة الحية وناقل المزامنة
src/components/pos                   مكونات البيع والوردية والإيصال
src/components/products              مكونات الأصناف والتسوية والملصقات
src/components/sales                 تفاصيل الفاتورة والمرتجع
src/components/customers             نموذج العميل وكشف الحساب
src/components/layout                هيكل التنقل
src/lib/pos                          تحميل الكتالوج وحساب السلة والسلال المعلّقة
src/lib/money.ts                     تحويل المبالغ بوحدات صغرى صحيحة
src/lib/math.ts                      تقريب وجمع مالي صحيح والتحقق قبل الإرسال
src/lib/hardware                     الطابعات والدرج وقارئ الباركود
src/lib/supabase                     عملاء المتصفح والخادم
src/lib/utils.ts                     تنسيق العملة والتاريخ وتطبيع الباركود
src/types/database.ts                أنواع الجداول ودوال البيع والمرتجع والتحصيل
src/middleware.ts                    حماية المسارات وتحديث جلسة Supabase
supabase/migrations/001_initial_schema.sql  المخطط وRLS ودالة البيع
supabase/migrations/002_store_logo_url.sql  إضافة شعار المتجر
supabase/migrations/003_payment_method_mixed.sql  إضافة طريقة الدفع المختلط
supabase/migrations/004_adjust_stock.sql     دالة تسوية المخزون الذرية
supabase/migrations/005_categories_is_active.sql  محاذاة أعمدة التصنيف والباركود والعملاء
supabase/migrations/006_refund_sale.sql           جداول المرتجع ودالة refund_sale
supabase/migrations/007_align_live_sales_schema.sql  محاذاة أعمدة المبيعات القديمة
supabase/migrations/008_record_customer_payment.sql  تحصيل دين العميل ودالة record_customer_payment
supabase/migrations/009_ops_sync.sql                 دوال الشراء وسداد المورد وإغلاق الوردية ونشر Realtime
supabase/migrations/010_hardware_settings.sql        تفضيلات الأجهزة الاختيارية في إعدادات المتجر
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
supabase/migrations/002_store_logo_url.sql
supabase/migrations/003_payment_method_mixed.sql
supabase/migrations/004_adjust_stock.sql
supabase/migrations/005_categories_is_active.sql
supabase/migrations/006_refund_sale.sql
supabase/migrations/007_align_live_sales_schema.sql
supabase/migrations/008_record_customer_payment.sql
supabase/migrations/009_ops_sync.sql
supabase/migrations/010_hardware_settings.sql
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
| `npm test` | اختبار حسابات العملة والدقة المالية والسلة والكميات والمرتجعات والتحصيل والباركود |

## قاعدة البيانات

الجداول: `store_settings`, `profiles`, `categories`, `products`, `stock_movements`, `customers`, `suppliers`, `shifts`, `sales`, `sale_items`, `sale_refunds`, `sale_refund_items`, `purchases`, `purchase_items`, `expenses`, `payments`.

- المبالغ والكميات مخزّنة كـ `NUMERIC(14, 3)` لأن الدينار الليبي يستخدم ثلاث خانات عشرية.
- المخزون لا ينزل تحت الصفر على مستوى القاعدة.
- أرقام فواتير البيع متسلسلة عبر `sale_invoice_seq` وبالشكل `INV-000001`.
- `complete_sale` تنفّذ البيع في معاملة واحدة: التحقق من الوردية والمخزون، تثبيت تكلفة الصنف، خصم الكمية، تسجيل الحركة، وتحديث رصيد العميل عند البيع الآجل أو الجزئي.
- `refund_sale` تنفّذ المرتجع في معاملة واحدة: التحقق من الكمية المتبقية، تسجيل مستند المرتجع، إعادة المخزون، وتسوية الدين ثم النقد. مبالغ الفاتورة الأصلية تبقى كما هي.
- `record_customer_payment` تسجّل تحصيل دين العميل، تخفض الرصيد، وتوزّع المبلغ على الفواتير المتبقية بالأقدم أولًا.
- `complete_purchase` و`record_supplier_payment` و`close_shift` تنفّذ المشتريات والسداد وإغلاق الصندوق في معاملات واحدة بعد ترحيل 009.
- القراءات والكتابات المشتركة تتم عبر `src/lib/data/`، وأي نجاح يصدر حدث مزامنة ثم يعيد تحقق مسارات لوحة التحكم.

## الصلاحيات

- المدير: وصول كامل.
- الكاشير: قراءة الأصناف/التصنيفات/العملاء/الإعدادات النشطة، فتح وقراءة ورديته، إنشاء المبيعات ومصروفاته، وقراءة مبيعاته، وإنشاء/تعديل بيانات العملاء دون تعديل الرصيد يدويًا.
- الكاشير لا يعدّل إعدادات المتجر، ولا يحذف المبيعات، ولا يقرأ المشتريات أو بنودها أو الموردين.
- دور الحساب يُؤخذ من `app_metadata` فقط عند إنشاء المستخدم، والقيمة الافتراضية `cashier`.

## المصادقة والمسارات

- المستخدم غير المسجّل يُحوَّل إلى `/login`.
- إذا كُتب اسم مستخدم بلا `@` مثل `admin` يُحوَّل إلى `admin@store.local`.
- بعد الدخول يُوجَّه الكاشير إلى `/pos` والمدير إلى `/`.
- الحساب غير النشط يُمنع من الدخول.
- مسارات `/purchases` و`/reports` و`/settings` للمدير فقط.
- مسار `/hardware` متاح للكاشير والمدير لاقتران الطابعات والدرج والقارئ.
- بيانات التطوير الافتراضية: `admin` / `123456`، على أن يكون الحساب موجودًا فعليًا في Supabase Auth.

## العملة والتاريخ

- إعداد المتجر الافتراضي: `LYD` و`ar-LY` والمنطقة `Africa/Tripoli`.
- نقطة البيع تحسب الخصم والمدفوع والباقي والدين بوحدات صغرى صحيحة حسب عملة المتجر، وتتحقق من تطابق الإجمالي قبل إرسال `complete_sale`.
- الدينار الليبي يستخدم ثلاث خانات عشرية، لذلك التقريب يتم إلى أصغر وحدة صحيحة وليس إلى منزلتين.
- `complete_sale` ترفض مبلغًا مدفوعًا أكبر من إجمالي الفاتورة، لذلك الباقي للعميل يُحسب في الواجهة ويُرسل للقاعدة المبلغ المحتسب فقط.
- `normalizeBarcodeInput` يوحّد إدخال الماسح قبل البحث.

## الطباعة والأجهزة

- الإيصال الحراري يستخدم ملف تعريف `thermal_80mm` وعرض 80مم.
- فواتير وتقارير A4 تستخدم `@page { size: A4 portrait; margin: 12mm; }` عبر ملف التعريف `large_a4`.
- ملصقات الباركود تستخدم ملف التعريف `label_printer`.
- إن لم يتوفر WebUSB أو WebBluetooth أو WebSerial تُستخدم طباعة المتصفح، ويُسجَّل فتح الدرج اليدوي إذا تعذرت النبضة.
- أخفِ عناصر الواجهة بـ `no-print`. ضع الإيصال داخل `.thermal-receipt` والفاتورة الكبيرة داخل `.large-invoice`.
- نفّذ `010_hardware_settings.sql` إذا أردت حفظ تفضيلات الأجهزة في `store_settings.hardware_config`. بدون العمود تبقى التفضيلات في `localStorage`.

## نقطة البيع

- المسار `/pos` يتطلب تسجيل الدخول ووردية مفتوحة للكاشير الحالي.
- السلال المعلّقة تُحفظ محليًا في المتصفح ولا تُرسل إلى الخادم.
- البيع الآجل أو الجزئي يتطلب اختيار عميل.
- بعد نجاح البيع تظهر معاينة الإيصال مع الطباعة الحرارية أو طباعة A4 وبدء بيع جديد.
- على الهاتف تظهر السلة كشريط سفلي وورقة كاملة، وعلى الجهاز اللوحي تُطوى السلة في درج، وعلى سطح المكتب تظهر بجانب الكتالوج.
- يمكن مسح الباركود بلوحة المفاتيح أو المنفذ التسلسلي أو الكاميرا.

## المنتجات والمخزون

- المسار `/products` يعرض الأصناف للكاشير والمدير.
- إنشاء الأصناف والتصنيفات وتسوية المخزون متاحة للمدير فقط، وتُفرض الصلاحية أيضًا في RLS ودالة `adjust_stock`.
- تسوية المخزون والمرتجع تمنع الرصيد السالب، لأن قيد القاعدة يرفض `stock_qty < 0`.
- نفّذ `004_adjust_stock.sql` في Supabase قبل استخدام تسوية المخزون على قاعدة قائمة.
- إذا كانت قاعدة قائمة ناقصة `categories.is_active` أو `products.sku` أو `customers.is_active` فنفّذ `005_categories_is_active.sql`.
- ملصقات الباركود تُطبع بعرض 80مم مع اسم المتجر والصنف والسعر ورمز الباركود.

## المبيعات والمرتجعات

- المسار `/sales` يعرض كل الفواتير للمدير وفواتير الكاشير نفسه فقط، وفق RLS.
- التصفية تتم حسب التاريخ وطريقة الدفع والحالة ورقم الفاتورة، مع ملخص للإجمالي والعدد والمرتجعات.
- يمكن إعادة طباعة إيصال 80مم من تفاصيل الفاتورة.
- المرتجع الكامل أو الجزئي يتم عبر `refund_sale` بعد تنفيذ `006_refund_sale.sql`.
- إذا كانت قاعدة قائمة تستخدم `sales.created_by` أو `sale_items.total` فنفّذ `007_align_live_sales_schema.sql` ثم أعد تنفيذ `001_initial_schema.sql` لتحديث `complete_sale`، وبعدها `006_refund_sale.sql`.
- الفاتورة الأصلية لا تُحذف ولا تُعدَّل مبالغها؛ المرتجع يُسجَّل كمستند مستقل ويعيد المخزون.

## العملاء والديون

- المسار `/customers` يعرض العملاء مع إجمالي العدد والمدينين وإجمالي الذمم.
- يمكن البحث بالاسم أو الهاتف وتصفية المدينين فقط.
- كشف الحساب يعرض فواتير العميل ومدفوعاته، ويظل الرصيد غير المسدد ظاهرًا بوضوح.
- التحصيل يتم عبر `record_customer_payment` بعد تنفيذ `008_record_customer_payment.sql`، والمبلغ يجب أن يكون أكبر من صفر ولا يتجاوز الرصيد الحالي.
- إذا كانت المدفوعات بلا `customer_id` يعرض كشف الحساب تنبيهًا بدل سجل غير مربوط، إلى حين تنفيذ الترحيل.

## المزامنة بين الصفحات

- `AppSyncProvider` يحمّل إعدادات المتجر والملف الشخصي والوردية المفتوحة، ويحدّثها بعد أي تغيير محلي أو حدث Realtime.
- أي طفرة ناجحة تصدر نطاقات المجال المتأثرة، فتعيد الصفحات المفتوحة تحميل بياناتها دون الاعتماد على لقطة قديمة.
- لإكمال المشتريات وسداد الموردين وإغلاق الوردية ونشر الجداول إلى Realtime نفّذ `009_ops_sync.sql`.

## حدود المرحلة الحالية

- إذا لم يُنفَّذ ترحيل 009 تعرض شاشات المشتريات وإغلاق الوردية رسالة تطلب تشغيل الترحيل.
- مؤشرات لوحة التحكم والتقارير تشغيلية مجمّعة وليست قائمة دخل محاسبية كاملة.
- عدّاد نقد الوردية يعتمد على `sales.shift_id`؛ إذا غاب هذا العمود في قاعدة قديمة يبقى النقد المتوقع مساويًا لرصيد الافتتاح حتى محاذاة المخطط.
