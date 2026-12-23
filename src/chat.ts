import { type Api, InlineKeyboard } from "grammy";
import { esc } from "./format";
import type { Store } from "./store";
import { notify, notifyAdmins } from "./ui";

/** Ilovani kerakli sahifada ochadigan tugma; go qiymatini app.js o'qiydi. */
const openAt = (appUrl: string, label: string, go: string) => new InlineKeyboard().webApp(label, `${appUrl}?go=${go}`);

/** Mijozdan kafega. false: juda ko'p yozilgan. Suhbat shu payt ochiq turgan bo'lsa, botdan ortiqcha xabar bormaydi. */
export async function customerSays(api: Api, store: Store, appUrl: string, user: number, text: string, key: string | null): Promise<boolean> {
  const r = store.addMessage(user, null, text, key);
  if (r === false) return false;
  if (r === "added" && !store.watching(`a:${user}`)) {
    const u = store.customer(user)!;
    await notifyAdmins(api, store, `💬 <b>${esc(u.name)}</b>${u.verified ? " ✅" : ""}:\n${esc(text)}`, openAt(appUrl, "Javob yozish", `admin/chats/${user}`));
  }
  return true;
}

/** Kafedan mijozga. false: xabar chatda turadi, lekin mijoz botni to'xtatgani uchun Telegram'da ko'rmaydi. */
export async function cafeSays(api: Api, store: Store, appUrl: string, admin: number, user: number, text: string, key: string | null): Promise<boolean> {
  if (store.addMessage(user, admin, text, key) !== "added" || store.watching(`u:${user}`)) return true;
  return notify(api, user, `💬 <b>${esc(store.settings().name)}</b>:\n${esc(text)}`, openAt(appUrl, "Javob yozish", "chat"));
}
