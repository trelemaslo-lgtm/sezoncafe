# Sezon cafe bot

Restoran uchun Telegram bot: menyu, savat, yetkazib berish yoki olib ketish, joy bron qilish. Hammasi botning o'zidagi admin bo'limidan boshqariladi.

## Imkoniyatlar

**Mijoz:** menyu va savat, buyurtma (yetkazish / olib ketish, naqd / karta), joy bron qilish, buyurtma holati haqida xabar, bekor qilish.

**Admin** (`/admin` yoki «🛠 Admin» tugmasi): buyurtma va bronlarni qabul qilish, bo'lim va taomlar (narx, tavsif, rasm, stop-list), stollar, sozlamalar (ish vaqti, yetkazish narxi, eng kam buyurtma, karta), hisobot, qabulni yoqish/o'chirish, boshqa adminlarni taklif qilish.

## Ishga tushirish (Cloudflare Workers)

1. [@BotFather](https://t.me/BotFather) da bot oching va tokenni oling.
2. `npm install`, keyin `npm run deploy`.
3. `npx wrangler secret put BOT_TOKEN` va `npx wrangler secret put SETUP_CODE` (o'zingiz o'ylab topgan uzun kod: faqat harf va raqam, 60 belgigacha).
4. Brauzerda `https://<worker manzili>/setup` ni oching: bot Telegram'ga ulanadi.
5. `https://t.me/<bot>?start=own_<SETUP_CODE>` havolasini oching: siz bot egasi bo'lasiz. Kod faqat birinchi marta ishlaydi.

Token va kodni repozitoriyga yozmang, u ochiq.

## Kod

- `src/store.ts`: ma'lumotlar bazasi (Durable Object SQLite) va biznes qoidalari. Telegram'ga bog'liq emas, keyingi xodimlar sahifasi ham shundan foydalanadi (`staff` roli bazada tayyor).
- `src/customer.ts`, `src/admin.ts`: bot ekranlari.
- `src/cafe.ts`, `src/index.ts`: botni yig'ish, webhook va `/setup`.

Tekshirish: `npm test` va `npm run typecheck`.
