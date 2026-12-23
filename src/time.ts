// Toshkent vaqti: UTC+5, yozgi vaqt yo'q. Bazada vaqtlar UTC millisekundda saqlanadi.
const OFFSET = 5 * 3600_000;
export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;

const two = (n: number) => String(n).padStart(2, "0");

/** Berilgan vaqtdagi Toshkent kunining boshlanishi. */
export const dayStart = (ts: number) => Math.floor((ts + OFFSET) / DAY) * DAY - OFFSET;

export const minuteOfDay = (ts: number) => Math.floor((ts - dayStart(ts)) / MINUTE);

export const fmtTime = (ts: number) => {
  const m = minuteOfDay(ts);
  return `${two(Math.floor(m / 60))}:${two(m % 60)}`;
};

export const fmtDate = (ts: number) => {
  const d = new Date(ts + OFFSET);
  return `${two(d.getUTCDate())}.${two(d.getUTCMonth() + 1)}`;
};

/** Post va izoh vaqti: "5 daqiqa oldin", bir haftadan keyin sana. */
export function ago(ts: number, now: number): string {
  const m = Math.floor((now - ts) / MINUTE);
  return m < 1 ? "hozirgina" : m < 60 ? `${m} daqiqa oldin` : m < 24 * 60 ? `${Math.floor(m / 60)} soat oldin` : m < 7 * 24 * 60 ? `${Math.floor(m / 1440)} kun oldin` : fmtDate(ts);
}

export const fmtDateTime = (ts: number) => `${fmtDate(ts)} ${fmtTime(ts)}`;

const WEEKDAYS = ["yakshanba", "dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba"];

export function dayLabel(day: number, now: number): string {
  const diff = Math.round((day - dayStart(now)) / DAY);
  if (diff === 0) return `Bugun, ${fmtDate(day)}`;
  if (diff === 1) return `Ertaga, ${fmtDate(day)}`;
  return `${fmtDate(day)}, ${WEEKDAYS[new Date(day + OFFSET).getUTCDay()]}`;
}

/** "9:30" yoki "09:30" -> "09:30"; noto'g'ri bo'lsa null. */
export function parseHHMM(s: string): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${two(Number(m[1]))}:${m[2]}`;
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h! * 60 + m!;
};

/** Yopilish ochilishdan oldin bo'lsa, ish vaqti yarim tundan o'tadi. Teng bo'lsa 24 soat. */
export function isOpenAt(ts: number, open: string, close: string): boolean {
  const m = minuteOfDay(ts), o = toMinutes(open), c = toMinutes(close);
  if (o === c) return true;
  return o < c ? m >= o && m < c : m >= o || m < c;
}

/** Bir ish kuni uchun bron vaqtlari: har 30 daqiqada, yopilishga 1 soat qolguncha. */
export function bookingSlots(day: number, now: number, open: string, close: string): number[] {
  const o = toMinutes(open);
  let c = toMinutes(close);
  if (c <= o) c += 24 * 60;
  const out: number[] = [];
  for (let m = o; m <= c - 60; m += 30) {
    const ts = day + m * MINUTE;
    if (ts >= now + 30 * MINUTE) out.push(ts);
  }
  return out;
}
