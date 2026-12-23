import { Context, InlineKeyboard, Keyboard, type Api } from "grammy";
import type { Store } from "./store";

/** toast: tugma bosilganda chiqadigan qisqa xabar (hamma callback'ga cafe.ts javob beradi). */
export type Ctx = Context & { toast?: string };
export const HTML = { parse_mode: "HTML", link_preview_options: { is_disabled: true } } as const;

export const B = {
  menu: "🍽 Menyu", cart: "🛒 Savat", book: "📅 Joy bron qilish", mine: "📦 Buyurtmalarim", contact: "☎️ Aloqa",
  admin: "🛠 Admin", cancel: "❌ Bekor qilish", skip: "⏭ O'tkazib yuborish", confirm: "✅ Tasdiqlash",
  delivery: "🛵 Yetkazib berish", pickup: "🏃 Olib ketish", cash: "💵 Naqd", card: "💳 Karta",
  sharePhone: "📱 Raqamimni yuborish", shareLocation: "📍 Joylashuvni yuborish",
} as const;

export function mainKeyboard(store: Store, user: number) {
  const k = new Keyboard().text(B.menu).text(B.cart).row().text(B.book).row().text(B.mine).text(B.contact);
  if (store.isAdmin(user)) k.row().text(B.admin);
  return k.resized().persistent();
}

/** Xabarni joyida yangilaydi, iloji bo'lmasa (masalan, rasmli xabar) yangisini yuboradi. */
export async function show(ctx: Ctx, text: string, kb: InlineKeyboard) {
  if (ctx.callbackQuery?.message && "text" in ctx.callbackQuery.message) {
    try {
      await ctx.editMessageText(text, { ...HTML, reply_markup: kb });
      return;
    } catch (e) {
      if (String(e).includes("not modified")) return;
    }
  }
  await ctx.reply(text, { ...HTML, reply_markup: kb });
}

/** Bloklagan foydalanuvchi butun amalni buzmasligi uchun xatoni yutadi. */
export async function notify(api: Api, to: number, text: string, kb?: InlineKeyboard): Promise<boolean> {
  try {
    await api.sendMessage(to, text, { ...HTML, reply_markup: kb });
    return true;
  } catch (e) {
    console.error("notify failed", to, String(e));
    return false;
  }
}

export const notifyAdmins = (api: Api, store: Store, text: string, kb?: InlineKeyboard) =>
  Promise.all(store.admins().map((a) => notify(api, a.id, text, kb)));
