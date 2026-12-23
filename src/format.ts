import type { Booking, CartLine, Order, OrderStatus, BookingStatus } from "./store";
import { fmtDateTime } from "./time";

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export const money = (n: number) => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ")} so'm`;

/** Narx: "25 000", "25000 so'm", "25.000". Manfiy yoki raqamsiz bo'lsa null. */
export function parseMoney(s: string): number | null {
  const t = s.replace(/so['’‘`ʻ]?m/i, "").replace(/[\s.,_]/g, "");
  if (!/^\d{1,9}$/.test(t)) return null;
  return Number(t);
}

export function parsePhone(s: string): string | null {
  if (!/^[+\d\s()-]+$/.test(s)) return null;
  const d = s.replace(/\D/g, "");
  if (d.length === 9) return `+998${d}`;
  return d.length >= 10 && d.length <= 15 ? `+${d}` : null;
}

export const ORDER_STATUS: Record<OrderStatus, string> = {
  new: "🆕 Yangi", accepted: "✅ Qabul qilindi", cooking: "👨‍🍳 Tayyorlanmoqda", delivering: "🛵 Yo'lda",
  ready: "🛍 Olib ketishga tayyor", done: "🏁 Yakunlandi", rejected: "❌ Rad etildi", cancelled: "🚫 Bekor qilindi",
};
export const BOOKING_STATUS: Record<BookingStatus, string> = {
  new: "🆕 Tasdiq kutilmoqda", confirmed: "✅ Tasdiqlandi", done: "🏁 Mehmon keldi", no_show: "👻 Mehmon kelmadi",
  rejected: "❌ Rad etildi", cancelled: "🚫 Bekor qilindi",
};
export const PAY = { cash: "💵 Naqd", card: "💳 Karta" } as const;

/** Stolga buyurtmada "olib ketishga tayyor" degan holat mos kelmaydi. */
export const orderStatus = (o: Pick<Order, "status" | "type">) => (o.type === "table" && o.status === "ready" ? "🍽 Tayyor, stolga olib kelinmoqda" : ORDER_STATUS[o.status]);
/** Buyurtma qayerga: manzil, stol yoki olib ketish. */
export const orderPlace = (o: Pick<Order, "type" | "address" | "table_name">) =>
  o.type === "delivery" ? `🛵 Manzil: ${esc(o.address)}` : o.type === "table" ? `🍽 <b>${esc(o.table_name ?? "Stol")}</b> (stolga)` : "🏃 Olib ketish";

export const linesText = (lines: CartLine[]) =>
  lines.map((l) => `• ${esc(l.name)}${l.with ? ` (${esc(l.with)})` : ""} × ${l.qty} = ${money(l.price * l.qty)}`).join("\n");

/** Mijozga buyurtmadan keyin boradigan chek. */
export function receiptText(o: Order, cafe: string): string {
  const parts = [`🧾 <b>${esc(cafe)}</b>`, `Chek №${o.id}, ${fmtDateTime(o.created_at)}`, "", linesText(o.lines)];
  if (o.type === "delivery") parts.push(`Yetkazish: ${o.delivery_fee ? money(o.delivery_fee) : "bepul"}`);
  if (o.discount) parts.push(`Chegirma: −${money(o.discount)}`);
  parts.push(`<b>Jami: ${money(o.total)}</b>`, `To'lov: ${PAY[o.pay]}`, ...(o.type === "table" ? [orderPlace(o)] : []), "", "💚 <b>Xaridingiz uchun rahmat!</b> Yoqimli ishtaha!", `Buyurtma №${o.id} qabul qilinganda xabar beramiz.`);
  return parts.join("\n");
}

export function orderText(o: Order, forAdmin: boolean): string {
  const parts = [`<b>Buyurtma №${o.id}</b> (${fmtDateTime(o.created_at)})`, orderStatus(o), "", linesText(o.lines)];
  if (o.type === "delivery") parts.push(`Yetkazish: ${o.delivery_fee ? money(o.delivery_fee) : "bepul"}`);
  if (o.discount) parts.push(`Chegirma (${esc(o.promo ?? "")}): −${money(o.discount)}`);
  parts.push(`<b>Jami: ${money(o.total)}</b>`, "", ...(o.due_at ? [`⏰ <b>${fmtDateTime(o.due_at)}</b> ga`] : []), `To'lov: ${PAY[o.pay]}`);
  parts.push(orderPlace(o));
  if (o.lat != null && forAdmin) parts.push(`📍 <a href="https://maps.google.com/?q=${o.lat},${o.lon}">Xaritada ochish</a>`);
  if (o.comment) parts.push(`💬 ${esc(o.comment)}`);
  if (forAdmin) parts.push(`👤 <a href="tg://user?id=${o.user_id}">${esc(o.user_name)}</a>${o.phone ? `, ${esc(o.phone)}` : ""}`);
  return parts.join("\n");
}

export function bookingText(b: Booking, forAdmin: boolean): string {
  const parts = [`<b>Bron №${b.id}</b>`, BOOKING_STATUS[b.status], "", `📅 ${fmtDateTime(b.starts_at)}`, `👥 ${b.guests} kishi`];
  if (b.table_name) parts.push(`🪑 ${esc(b.table_name)}`);
  if (b.comment) parts.push(`💬 ${esc(b.comment)}`);
  if (forAdmin) parts.push(`👤 <a href="tg://user?id=${b.user_id}">${esc(b.user_name)}</a>, ${esc(b.phone)}`);
  return parts.join("\n");
}
