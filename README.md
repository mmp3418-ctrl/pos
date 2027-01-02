# منظومة المتجر

هيكل فارغ لإعادة بناء التطبيق. لا توجد جداول أو دوال أو مزامنة.

## الإعداد

1. انسخ `.env.example` إلى `.env.local`.
2. ضع `NEXT_PUBLIC_SUPABASE_URL` و `NEXT_PUBLIC_SUPABASE_ANON_KEY` فقط.
3. شغّل:

```
npm install
npm run dev
npm run build
npm test
```

عميل Supabase يُنشأ من هذين المتغيرين دون أي استعلام أو استدعاء RPC.
