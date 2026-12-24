# Sezon cafe bot

Restoran uchun Telegram bot: menyu, savat, yetkazib berish yoki olib ketish, joy bron qilish. Hammasi botning o'zidagi admin bo'limidan boshqariladi.

## Imkoniyatlar

**Mijoz:** menyu va savat, buyurtma (yetkazish / olib ketish, naqd / karta), joy bron qilish, buyurtma holati haqida xabar, bekor qilish.

**Admin** (`/admin` yoki «🛠 Admin» tugmasi): buyurtma va bronlarni qabul qilish, bo'lim va taomlar (narx, tavsif, rasm, stop-list), stollar, sozlamalar (ish vaqti, yetkazish narxi, eng kam buyurtma, karta), hisobot, qabulni yoqish/o'chirish, boshqa adminlarni taklif qilish. Bot egasi yangi adminni Telegram username'i bilan qo'shadi: botga kirgan odam darhol, kirmagani botni ochishi bilan admin bo'ladi (7 kun ichida).

**Mini App** (`/app/`): yuqoridagilarning hammasi ilova ko'rinishida, qo'shimcha: qidiruv, bo'limlar qatori (faol bo'lim belgisi va hamma bo'limlar ro'yxati), sevimlilar, promokod, belgilangan vaqtga buyurtma, buyurtmani takrorlash, bosqichlarni kuzatish, baho va fikr. Admin uchun: buyurtmalar tarixi, promokodlar, baholar, kunlik tushum, ommaviy xabar (faqat egasi). Buyurtmadan keyin chek (ilovada va chatda). Taomga porsiya va qo'shimchalar, bir nechta taomdan kombo. Har stolga QR kod: mehmon skanerlab, stoldan buyurtma beradi. Postlar: admin rasm, matn va taom bilan post yozadi, mijozlar layk bosadi va izoh qoldiradi, post 30 kundan keyin o'zi o'chadi. Chat: mijoz kafega ilovadan yoki bot chatiga yozadi, admin istalgan mijozga yozadi, ikkala tomonga botdan xabar boradi. 5 ta buyurtmasi yetkazilgan mijoz ismi yonida tasdiqlangan belgisi chiqadi, admin uni «Mijozlar» bo'limida yoki chatda qo'lda ham o'zgartiradi. Istoriyalar: admin menyuga, logo ostiga rasm qo'yadi, mijoz uni to'liq ekranda ko'radi, 24 soatdan keyin o'zi o'chadi, admin nechta mijoz ko'rganini biladi. Tugagan taom menyuda «Vaqtincha tugagan» bo'lib turadi, taomlarga Best, Hot, Zo'r, Yangilik belgilari qo'yiladi. Profil: ism va telefonni tahrirlash, xaritada saqlangan manzillar, promokodlar, butun buyurtmalar tarixi. Admin xaritasi: buyurtmachilar joylashuvi (MapLibre va OpenFreeMap, kalitsiz; bitta xarita hamma ekranda qayta ishlatiladi, internet uzilsa bo'laklar o'zi qayta so'raladi). Bron eslatmasi 2 soat oldin o'zi boradi.

## Ishga tushirish (Cloudflare Workers)

1. [@BotFather](https://t.me/BotFather) da bot oching va tokenni oling.
2. `npm install`, keyin `npm run deploy`.
3. `npx wrangler secret put BOT_TOKEN` va `npx wrangler secret put SETUP_CODE` (o'zingiz o'ylab topgan uzun kod: faqat harf va raqam, 60 belgigacha).
4. `wrangler.jsonc` dagi `APP_URL` ni o'z manzilingizga almashtiring. Brauzerda `https://<worker manzili>/setup` ni oching: bot Telegram'ga ulanadi.
5. `https://t.me/<bot>?start=own_<SETUP_CODE>` havolasini oching: siz bot egasi bo'lasiz. Kod faqat birinchi marta ishlaydi. Yoki havola o'rniga Telegram ID'ingizni `OWNER_ID` nomli maxfiy qiymat qilib kiriting.

Token va kodni repozitoriyga yozmang, u ochiq.

## Kod

- `src/store.ts`: ma'lumotlar bazasi (Durable Object SQLite) va biznes qoidalari. Telegram'ga bog'liq emas, keyingi xodimlar sahifasi ham shundan foydalanadi (`staff` roli bazada tayyor).
- `src/chat.ts`: mijoz va kafe suhbatidagi bot xabarlari.
- `src/customer.ts`, `src/admin.ts`: bot ekranlari.
- `public/app/`: Mini App (oddiy JavaScript, yig'ish bosqichisiz). `src/api.ts`: uning serveri, har so'rovda Telegram imzosini tekshiradi.
- `src/cafe.ts`, `src/index.ts`: botni yig'ish, webhook va `/setup`.

Tekshirish: `npm test` va `npm run typecheck`.
