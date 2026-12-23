import { bookingSlots, DAY, dayStart, isOpenAt, MINUTE } from "./time";

const BOOK_DAYS = 14;
const MAX_PLACES = 10;
/** Post e'lon qilinganidan bir oy keyin layk va izohlari bilan birga o'chadi. */
export const POST_LIFE = 30 * DAY;
/** Menyu tepasidagi istoriya, Instagram'dagidek bir kun turadi. */
export const STORY_LIFE = DAY;
const COMMENTS_PER_WINDOW = 10;
/** Shuncha buyurtmasi yetkazilgan mijoz tasdiqlangan bo'ladi. */
export const VERIFY_ORDERS = 5;
const DONE_ORDERS = "(SELECT count(*) FROM orders d WHERE d.user_id = u.id AND d.status = 'done')";
/** So'rovdagi u (users) mijozi tasdiqlanganmi. */
const VERIFIED = `coalesce(u.verified, ${DONE_ORDERS} >= ${VERIFY_ORDERS})`;
const MESSAGES_PER_WINDOW = 20;
/** Username boshqa odamga o'tib ketishi mumkin, shuning uchun kutilayotgan adminlik muddatli. */
const GRANT_LIFE = 7 * DAY;
const REMIND_BEFORE = 2 * 60 * MINUTE;

export type Role = "owner" | "admin" | "staff";
export type OrderStatus = "new" | "accepted" | "cooking" | "delivering" | "ready" | "done" | "rejected" | "cancelled";
export type BookingStatus = "new" | "confirmed" | "done" | "no_show" | "rejected" | "cancelled";
export type OrderType = "delivery" | "pickup" | "table";
export type Pay = "cash" | "card";

export interface User { id: number; name: string; phone: string | null }
export interface Category { id: number; name: string; visible: number }
export interface Item {
  id: number; category_id: number; name: string; price: number; description: string; photo: string | null; available: number;
  badges: string; // vergul bilan: BADGES
  options: string; // JSON: ItemOption[]
  parts: string; // JSON: Part[]; bo'sh bo'lmasa bu kombo
}
/** size: porsiya, bittasi tanlanadi; extra: qo'shimcha, istalgancha. price taom narxiga qo'shiladi. */
export interface ItemOption { id: number; kind: "size" | "extra"; name: string; price: number }
export interface Part { item: number; qty: number }
/** price: tanlangan qo'shimchalar bilan bitta dona narxi. opts: tanlangan ItemOption id'lari ("1.4"). with: ularning nomi yoki kombo tarkibi. */
export interface CartLine { item_id: number; name: string; price: number; qty: number; opts?: string; with?: string }
export interface Order {
  id: number; user_id: number; user_name: string; phone: string; type: OrderType; address: string; lat: number | null;
  lon: number | null; comment: string; pay: Pay; lines: CartLine[]; delivery_fee: number; total: number;
  status: OrderStatus; created_at: number; discount: number; promo: string | null; due_at: number | null; stars: number | null;
  table_name: string | null; verified: number;
}
export interface Promo { code: string; percent: number; min_order: number }
export interface Geo { lat: number; lon: number }
export interface Place extends Geo { id: number; label: string; address: string }
export interface Review { order_id: number; stars: number; text: string; created_at: number; user_name: string }
export interface Table { id: number; name: string; seats: number; token: string }
export interface Booking {
  id: number; user_id: number; user_name: string; phone: string; starts_at: number; ends_at: number; guests: number;
  comment: string; table_id: number | null; table_name: string | null; status: BookingStatus; created_at: number; verified: number;
}

export interface Post { id: number; text: string; photo: string | null; item_id: number | null; created_at: number; likes: number; comments: number; liked: number }
/** official: izohni kafe admini yozgan. */
export interface Story { id: number; photo: string; text: string; item_id: number | null; created_at: number; seen: number; views: number }
export interface Comment { id: number; post_id: number; user_id: number; user_name: string; text: string; created_at: number; official: number; verified: number }
export interface Message { id: number; user_id: number; admin_id: number | null; admin_name: string | null; text: string; created_at: number; read: number }
export interface Customer { id: number; name: string; phone: string | null; username: string | null; verified: number; done: number; spent?: number }
export interface Thread { id: number; name: string; phone: string | null; verified: number; text: string | null; admin_id: number | null; created_at: number | null; unread: number }

export interface OrderState {
  k: "order"; step: "type" | "phone" | "address" | "comment" | "pay" | "confirm";
  type?: OrderType; phone?: string; address?: string; lat?: number; lon?: number; comment?: string; pay?: Pay; total?: number; promo?: string; due?: number; table?: string;
}
export interface BookState {
  k: "book"; step: "date" | "time" | "guests" | "phone" | "comment" | "confirm";
  day?: number; at?: number; guests?: number; phone?: string; comment?: string;
}
export interface AdminState { k: "adm"; field: string; id?: number; name?: string }
export type State = OrderState | BookState | AdminState;

export const DEFAULTS = {
  name: "Sezon cafe",
  phone: "",
  address: "",
  open_time: "10:00",
  close_time: "23:00",
  delivery_fee: "15000",
  free_from: "0",
  min_order: "0",
  booking_minutes: "120",
  card: "",
  orders_open: "1",
  bookings_open: "1",
  geo: "", // kafe joylashuvi: "lat,lon"
};
/** Taomdagi belgilar. Matni va rangi Mini App'da (lib.js). */
export const BADGES = ["best", "hot", "zor", "new"] as const;
export type SettingKey = keyof typeof DEFAULTS;

// Har bir element bir marta, tartib bilan bajariladi. Eskisini o'zgartirmang, oxiriga yangisini qo'shing.
const MIGRATIONS = [
  `CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT, state TEXT, created_at INTEGER NOT NULL);
   CREATE TABLE staff (user_id INTEGER PRIMARY KEY REFERENCES users(id), role TEXT NOT NULL CHECK (role IN ('owner','admin','staff')));
   CREATE TABLE invites (token TEXT PRIMARY KEY, role TEXT NOT NULL, expires_at INTEGER NOT NULL);
   CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
   CREATE TABLE categories (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, visible INTEGER NOT NULL DEFAULT 1);
   CREATE TABLE items (id INTEGER PRIMARY KEY AUTOINCREMENT, category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
     name TEXT NOT NULL, price INTEGER NOT NULL, description TEXT NOT NULL DEFAULT '', photo TEXT, available INTEGER NOT NULL DEFAULT 1);
   CREATE INDEX items_category ON items(category_id);
   CREATE TABLE cart (user_id INTEGER NOT NULL, item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
     qty INTEGER NOT NULL, PRIMARY KEY (user_id, item_id));
   CREATE TABLE orders (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), phone TEXT NOT NULL,
     type TEXT NOT NULL, address TEXT NOT NULL, lat REAL, lon REAL, comment TEXT NOT NULL, pay TEXT NOT NULL,
     lines TEXT NOT NULL, delivery_fee INTEGER NOT NULL, total INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'new', created_at INTEGER NOT NULL);
   CREATE INDEX orders_user ON orders(user_id);
   CREATE INDEX orders_created ON orders(created_at);
   CREATE INDEX orders_status ON orders(status);
   CREATE TABLE tables (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, seats INTEGER NOT NULL);
   CREATE TABLE bookings (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), phone TEXT NOT NULL,
     starts_at INTEGER NOT NULL, ends_at INTEGER NOT NULL, guests INTEGER NOT NULL, comment TEXT NOT NULL,
     table_id INTEGER REFERENCES tables(id) ON DELETE SET NULL, status TEXT NOT NULL DEFAULT 'new', created_at INTEGER NOT NULL);
   CREATE INDEX bookings_user ON bookings(user_id);
   CREATE INDEX bookings_starts ON bookings(starts_at);`,
  // Mini App bitta so'rovni ikki marta yuborsa ham bitta buyurtma/bron yaratiladi.
  `ALTER TABLE orders ADD COLUMN client_key TEXT;
   ALTER TABLE bookings ADD COLUMN client_key TEXT;
   CREATE UNIQUE INDEX orders_key ON orders(user_id, client_key);
   CREATE UNIQUE INDEX bookings_key ON bookings(user_id, client_key);`,
  `ALTER TABLE orders ADD COLUMN discount INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE orders ADD COLUMN promo TEXT;
   ALTER TABLE orders ADD COLUMN due_at INTEGER;
   ALTER TABLE bookings ADD COLUMN reminded INTEGER NOT NULL DEFAULT 0;
   CREATE TABLE favorites (user_id INTEGER NOT NULL, item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE, PRIMARY KEY (user_id, item_id));
   CREATE TABLE promos (code TEXT PRIMARY KEY, percent INTEGER NOT NULL, min_order INTEGER NOT NULL, created_at INTEGER NOT NULL);
   CREATE TABLE reviews (order_id INTEGER PRIMARY KEY REFERENCES orders(id), user_id INTEGER NOT NULL, stars INTEGER NOT NULL, text TEXT NOT NULL, created_at INTEGER NOT NULL);
   CREATE TABLE broadcasts (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, cursor INTEGER NOT NULL DEFAULT 0,
     sent INTEGER NOT NULL DEFAULT 0, done INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);`,
  // named: ismni mijoz o'zi yozgan, Telegram'dagi ism uni almashtirmaydi. visible: kod mijozlar profilida ko'rinadi;
  // avval yaratilgan kodlar yopiq qoladi, ularni admin o'zi ochadi.
  `ALTER TABLE users ADD COLUMN named INTEGER NOT NULL DEFAULT 0;
   ALTER TABLE promos ADD COLUMN visible INTEGER NOT NULL DEFAULT 0;
   CREATE TABLE places (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), label TEXT NOT NULL,
     address TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL);
   CREATE INDEX places_user ON places(user_id);`,
  "ALTER TABLE items ADD COLUMN badges TEXT NOT NULL DEFAULT '';",
  // Savatda bitta taom turli qo'shimchalar bilan alohida qator bo'ladi. token: stol QR kodidagi maxfiy qism.
  `ALTER TABLE items ADD COLUMN options TEXT NOT NULL DEFAULT '[]';
   ALTER TABLE items ADD COLUMN parts TEXT NOT NULL DEFAULT '[]';
   ALTER TABLE orders ADD COLUMN table_name TEXT;
   ALTER TABLE tables ADD COLUMN token TEXT NOT NULL DEFAULT '';
   UPDATE tables SET token = lower(hex(randomblob(8)));
   CREATE TABLE cart_lines (user_id INTEGER NOT NULL, item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
     opts TEXT NOT NULL DEFAULT '', qty INTEGER NOT NULL, PRIMARY KEY (user_id, item_id, opts));
   INSERT INTO cart_lines (user_id, item_id, qty) SELECT user_id, item_id, qty FROM cart;
   DROP TABLE cart;`,
  // seen_post: mijoz ko'rgan eng yangi post, yangilari soni pastki panelda chiqadi.
  `CREATE TABLE posts (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, photo TEXT,
     item_id INTEGER REFERENCES items(id) ON DELETE SET NULL, created_at INTEGER NOT NULL);
   CREATE INDEX posts_created ON posts(created_at);
   CREATE TABLE post_likes (post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE, user_id INTEGER NOT NULL, PRIMARY KEY (post_id, user_id));
   CREATE TABLE comments (id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
     user_id INTEGER NOT NULL REFERENCES users(id), text TEXT NOT NULL, created_at INTEGER NOT NULL);
   CREATE INDEX comments_post ON comments(post_id);
   CREATE INDEX comments_user ON comments(user_id, created_at);
   ALTER TABLE users ADD COLUMN seen_post INTEGER NOT NULL DEFAULT 0;`,
  // username kichik harfda, @ belgisiz. grants: botga hali kirmagan odamga berilgan adminlik.
  `ALTER TABLE users ADD COLUMN username TEXT;
   CREATE UNIQUE INDEX users_username ON users(username);
   CREATE TABLE grants (username TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);`,
  // Har mijoz bilan bitta suhbat (user_id). admin_id: kafe nomidan kim yozgan, mijozning xabarida NULL.
  // verified: NULL bo'lsa buyurtmalar soniga qarab, 1 yoki 0 bo'lsa admin qo'lda belgilagan.
  `CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id), admin_id INTEGER,
     text TEXT NOT NULL, created_at INTEGER NOT NULL, read INTEGER NOT NULL DEFAULT 0, client_key TEXT);
   CREATE INDEX messages_user ON messages(user_id, id);
   CREATE INDEX messages_unread ON messages(read) WHERE read = 0;
   CREATE UNIQUE INDEX messages_key ON messages(user_id, client_key);
   ALTER TABLE users ADD COLUMN verified INTEGER;`,
  `CREATE TABLE stories (id INTEGER PRIMARY KEY AUTOINCREMENT, photo TEXT NOT NULL, text TEXT NOT NULL,
     item_id INTEGER REFERENCES items(id) ON DELETE SET NULL, created_at INTEGER NOT NULL);
   CREATE TABLE story_views (story_id INTEGER NOT NULL REFERENCES stories(id) ON DELETE CASCADE, user_id INTEGER NOT NULL, PRIMARY KEY (story_id, user_id));`,
];

/** Buyurtma holatlari qaysi holatga o'tishi mumkin. */
export function nextOrderStatuses(o: Pick<Order, "status" | "type">): OrderStatus[] {
  switch (o.status) {
    case "new": return ["accepted", "rejected"];
    case "accepted": return ["cooking", "cancelled"];
    case "cooking": return [o.type === "delivery" ? "delivering" : "ready", "cancelled"];
    case "delivering": case "ready": return ["done", "cancelled"];
    default: return [];
  }
}
export function nextBookingStatuses(s: BookingStatus): BookingStatus[] {
  if (s === "new") return ["confirmed", "rejected"];
  if (s === "confirmed") return ["done", "no_show", "cancelled"];
  return [];
}

/**
 * Barcha ma'lumot va biznes qoidalari shu yerda, Telegram'ga bog'liq emas:
 * keyin xodimlar sahifasi ham xuddi shu metodlarni chaqiradi.
 * Metodlar sinxron, shuning uchun har biri atomar bajariladi.
 */
export class Store {
  private sql: SqlStorage;
  constructor(private storage: DurableObjectStorage, private now: () => number = Date.now) {
    this.sql = storage.sql;
    this.migrate();
  }

  clock = () => this.now();

  private migrate() {
    this.sql.exec("CREATE TABLE IF NOT EXISTS _migrations (id INTEGER PRIMARY KEY)");
    const done = this.one<{ n: number }>("SELECT count(*) n FROM _migrations")!.n;
    MIGRATIONS.slice(done).forEach((m, i) =>
      this.storage.transactionSync(() => {
        this.sql.exec(m);
        this.sql.exec("INSERT INTO _migrations VALUES (?)", done + i + 1);
      }),
    );
  }

  private all<T>(q: string, ...p: unknown[]): T[] {
    return this.sql.exec(q, ...p).toArray() as T[];
  }
  private one<T>(q: string, ...p: unknown[]): T | undefined {
    return this.all<T>(q, ...p)[0];
  }

  // --- Foydalanuvchi va holat ---
  /** username: undefined bo'lsa noma'lum (eskisi qoladi), null bo'lsa odamda username yo'q. */
  touchUser(id: number, name: string, username?: string | null) {
    this.sql.exec(
      "INSERT INTO users (id, name, created_at) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET name = excluded.name WHERE named = 0 AND name <> excluded.name",
      id, name, this.now());
    if (username !== undefined) this.setUsername(id, username);
  }
  private setUsername(id: number, username: string | null) {
    const u = username?.toLowerCase() ?? null;
    if (this.one<{ username: string | null }>("SELECT username FROM users WHERE id = ?", id)?.username === u) return;
    this.sql.exec("UPDATE users SET username = NULL WHERE username = ?", u); // username oldin boshqa odamniki bo'lgan
    this.sql.exec("UPDATE users SET username = ? WHERE id = ?", u, id);
  }
  userByUsername = (username: string) => this.one<User>("SELECT id, name, phone FROM users WHERE username = ?", username);
  user = (id: number) => this.one<User>("SELECT id, name, phone FROM users WHERE id = ?", id);
  setPhone(id: number, phone: string) { this.sql.exec("UPDATE users SET phone = ? WHERE id = ?", phone, id); }
  setProfile(id: number, name: string, phone: string) {
    this.sql.exec("UPDATE users SET named = CASE WHEN name = ? THEN named ELSE 1 END, name = ?, phone = ? WHERE id = ?", name, name, phone, id);
  }
  state(id: number): State | null {
    const s = this.one<{ state: string | null }>("SELECT state FROM users WHERE id = ?", id)?.state;
    return s ? JSON.parse(s) : null;
  }
  setState(id: number, s: State | null) {
    this.sql.exec("UPDATE users SET state = ? WHERE id = ?", s && JSON.stringify(s), id);
  }

  // --- Sozlamalar ---
  settings(): Record<SettingKey, string> {
    const rows = this.all<{ key: string; value: string }>("SELECT key, value FROM settings");
    return { ...DEFAULTS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
  }
  setSetting(key: SettingKey, value: string) {
    this.sql.exec("INSERT INTO settings VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", key, value);
  }

  cafeGeo(): Geo | null {
    const [lat, lon] = this.settings().geo.split(",").map(Number);
    return lat !== undefined && lon !== undefined ? { lat, lon } : null;
  }

  // --- Mijozning saqlangan manzillari ---
  places = (user: number) => this.all<Place>("SELECT id, label, address, lat, lon FROM places WHERE user_id = ? ORDER BY id", user);
  /** Yangi manzil yoki o'zgarish; joy to'lgan yoki manzil begona bo'lsa false. */
  savePlace(user: number, p: Omit<Place, "id"> & { id: number | null }): boolean {
    if (p.id === null) {
      if (this.places(user).length >= MAX_PLACES) return false;
      this.sql.exec("INSERT INTO places (user_id, label, address, lat, lon) VALUES (?,?,?,?,?)", user, p.label, p.address, p.lat, p.lon);
      return true;
    }
    return !!this.one("UPDATE places SET label = ?, address = ?, lat = ?, lon = ? WHERE id = ? AND user_id = ? RETURNING id", p.label, p.address, p.lat, p.lon, p.id, user);
  }
  deletePlace(user: number, id: number) { this.sql.exec("DELETE FROM places WHERE id = ? AND user_id = ?", id, user); }

  // --- Xodimlar ---
  role = (id: number) => this.one<{ role: Role }>("SELECT role FROM staff WHERE user_id = ?", id)?.role;
  isAdmin(id: number) { const r = this.role(id); return r === "owner" || r === "admin"; }
  hasOwner = () => !!this.one("SELECT 1 FROM staff WHERE role = 'owner'");
  admins = () => this.all<{ id: number; name: string; username: string | null; role: Role }>(
    "SELECT u.id, u.name, u.username, s.role FROM staff s JOIN users u ON u.id = s.user_id WHERE s.role IN ('owner','admin') ORDER BY s.role DESC, u.name");
  claimOwner(id: number): boolean {
    if (this.hasOwner()) return false;
    this.sql.exec("INSERT INTO staff VALUES (?, 'owner') ON CONFLICT(user_id) DO UPDATE SET role = 'owner'", id);
    return true;
  }
  makeAdmin(id: number) { this.sql.exec("INSERT INTO staff VALUES (?, 'admin') ON CONFLICT(user_id) DO UPDATE SET role = 'admin' WHERE role <> 'owner'", id); }
  addGrant(username: string) {
    this.sql.exec("INSERT INTO grants VALUES (?,?) ON CONFLICT DO UPDATE SET expires_at = excluded.expires_at", username, this.now() + GRANT_LIFE);
  }
  dropGrant(username: string) { this.sql.exec("DELETE FROM grants WHERE username = ?", username); }
  grants = () => this.all<{ username: string; expires_at: number }>("SELECT * FROM grants WHERE expires_at > ? ORDER BY username", this.now());
  /** Shu odamning username'iga adminlik berib qo'yilgan bo'lsa, uni admin qiladi. */
  useGrant(id: number): boolean {
    const g = this.one<{ username: string; expires_at: number }>("SELECT g.* FROM grants g JOIN users u ON u.username = g.username WHERE u.id = ?", id);
    if (!g) return false;
    this.dropGrant(g.username);
    if (g.expires_at <= this.now() || this.isAdmin(id)) return false;
    this.makeAdmin(id);
    return true;
  }
  createInvite(role: "admin" | "staff"): string {
    const token = crypto.randomUUID().replaceAll("-", "");
    this.sql.exec("INSERT INTO invites VALUES (?,?,?)", token, role, this.now() + 24 * 60 * MINUTE);
    return token;
  }
  useInvite(id: number, token: string): Role | null {
    const inv = this.one<{ role: Role }>("SELECT role FROM invites WHERE token = ? AND expires_at > ?", token, this.now());
    if (!inv || this.isAdmin(id)) return null;
    this.sql.exec("DELETE FROM invites WHERE token = ? OR expires_at <= ?", token, this.now());
    this.sql.exec("INSERT INTO staff VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET role = excluded.role", id, inv.role);
    return inv.role;
  }
  removeStaff(id: number) { this.sql.exec("DELETE FROM staff WHERE user_id = ? AND role <> 'owner'", id); }

  // --- Menyu ---
  categories = (onlyVisible: boolean) => this.all<Category>(
    onlyVisible
      ? "SELECT * FROM categories c WHERE visible = 1 AND EXISTS (SELECT 1 FROM items WHERE category_id = c.id AND available = 1) ORDER BY id"
      : "SELECT * FROM categories ORDER BY id");
  /** Mini App menyusi: tugagan taomlar ham ko'rinadi, faqat ro'yxat oxirida va buyurtma qilib bo'lmaydi. */
  menu = () => this.categories(false).filter((c) => c.visible)
    .map((c) => ({ ...c, items: this.items(c.id, false).map((i) => ({ ...i, available: this.inStock(i) ? 1 : 0 })).sort((a, b) => b.available - a.available || a.id - b.id) }))
    .filter((c) => c.items.length)
    // Faqat kombolardan iborat bo'lim menyu boshida turadi.
    .sort((a, b) => Number(b.items.every((i) => i.parts !== "[]")) - Number(a.items.every((i) => i.parts !== "[]")));
  category = (id: number) => this.one<Category>("SELECT * FROM categories WHERE id = ?", id);
  addCategory = (name: string) => this.one<Category>("INSERT INTO categories (name) VALUES (?) RETURNING *", name)!;
  renameCategory(id: number, name: string) { this.sql.exec("UPDATE categories SET name = ? WHERE id = ?", name, id); }
  toggleCategory(id: number) { this.sql.exec("UPDATE categories SET visible = 1 - visible WHERE id = ?", id); }
  deleteCategory(id: number) { this.sql.exec("DELETE FROM categories WHERE id = ?", id); }
  /** onlyAvailable: tarkibida tugagan taom bor kombolar ham chiqmaydi. */
  items = (cat: number, onlyAvailable: boolean) =>
    this.all<Item>("SELECT * FROM items WHERE category_id = ? ORDER BY id", cat).filter((i) => !onlyAvailable || this.inStock(i));
  options = (i: Pick<Item, "options">): ItemOption[] => JSON.parse(i.options);
  parts = (i: Pick<Item, "parts">): Part[] => JSON.parse(i.parts);
  /** Taom sotuvda, kombo bo'lsa tarkibidagi hamma taom ham. */
  inStock = (i: Pick<Item, "available" | "parts">): boolean => !!i.available && this.parts(i).every((p) => this.item(p.item)?.available);
  partsText = (i: Pick<Item, "parts">) => this.parts(i).map((p) => `${this.item(p.item)?.name ?? "?"}${p.qty > 1 ? ` × ${p.qty}` : ""}`).join(", ");
  /** Tanlangan qo'shimchalar; ro'yxat noto'g'ri yoki eskirgan bo'lsa null. */
  private choose(i: Pick<Item, "options">, opts: string): ItemOption[] | null {
    if (!opts) return [];
    const all = this.options(i), ids = opts.split(".").map(Number);
    const picked = all.filter((o) => ids.includes(o.id));
    return picked.length === ids.length && picked.filter((o) => o.kind === "size").length <= 1 ? picked : null;
  }
  item = (id: number) => this.one<Item>("SELECT * FROM items WHERE id = ?", id);
  /** Mijoz hozir buyurtma qila oladigan taom. */
  orderable = (id: number) => this.all<Item>(
    "SELECT i.* FROM items i JOIN categories c ON c.id = i.category_id WHERE i.id = ? AND i.available = 1 AND c.visible = 1", id).find(this.inStock);
  /** Kombolar bo'limi; hali bo'lmasa ochiladi. */
  comboCategory = () => this.one<Category>("SELECT * FROM categories WHERE name = 'Kombolar'") ?? this.addCategory("Kombolar");
  addItem = (cat: number, name: string, price: number) =>
    this.one<Item>("INSERT INTO items (category_id, name, price) VALUES (?,?,?) RETURNING *", cat, name, price)!;
  updateItem(id: number, f: "name" | "price" | "description" | "photo" | "badges" | "options" | "parts", v: string | number | null) {
    this.sql.exec(`UPDATE items SET ${f} = ? WHERE id = ?`, v, id);
  }
  toggleItem(id: number) { this.sql.exec("UPDATE items SET available = 1 - available WHERE id = ?", id); }
  deleteItem(id: number) { this.sql.exec("DELETE FROM items WHERE id = ?", id); }

  // --- Savat: (taom, qo'shimchalar) juftligi bitta qator ---
  cart = (user: number): CartLine[] => this.all<Item & { qty: number; opts: string }>(
    `SELECT i.*, c.qty, c.opts FROM cart_lines c JOIN items i ON i.id = c.item_id JOIN categories k ON k.id = i.category_id
     WHERE c.user_id = ? AND i.available = 1 AND k.visible = 1 ORDER BY i.category_id, i.id, c.opts`, user).flatMap((i) => {
    const picked = this.choose(i, i.opts);
    if (!picked || !this.inStock(i)) return [];
    const note = picked.map((o) => o.name).join(", ") || this.partsText(i);
    return [{ item_id: i.id, name: i.name, price: picked.reduce((a, o) => a + o.price, i.price), qty: i.qty, opts: i.opts, ...(note ? { with: note } : {}) }];
  });
  changeCart(user: number, item: number, delta: number, opts = ""): number {
    const cur = this.one<{ qty: number }>("SELECT qty FROM cart_lines WHERE user_id = ? AND item_id = ? AND opts = ?", user, item, opts)?.qty ?? 0;
    return this.setCart(user, item, cur + delta, opts);
  }
  /** Yangi sonni qaytaradi; sotuvda yo'q taomning sonini oshirib bo'lmaydi. */
  setCart(user: number, item: number, want: number, opts = ""): number {
    const cur = this.one<{ qty: number }>("SELECT qty FROM cart_lines WHERE user_id = ? AND item_id = ? AND opts = ?", user, item, opts)?.qty ?? 0;
    if (want > cur && !this.orderable(item)) return cur;
    const qty = Math.min(50, Math.max(0, want));
    if (qty) this.sql.exec("INSERT INTO cart_lines VALUES (?,?,?,?) ON CONFLICT DO UPDATE SET qty = excluded.qty", user, item, opts, qty);
    else this.sql.exec("DELETE FROM cart_lines WHERE user_id = ? AND item_id = ? AND opts = ?", user, item, opts);
    return qty;
  }
  clearCart(user: number) { this.sql.exec("DELETE FROM cart_lines WHERE user_id = ?", user); }

  totals(lines: CartLine[], type: OrderType, promo: Promo | null = null) {
    const s = this.settings();
    const sum = lines.reduce((a, l) => a + l.price * l.qty, 0);
    const freeFrom = Number(s.free_from);
    const fee = type === "delivery" && !(freeFrom > 0 && sum >= freeFrom) ? Number(s.delivery_fee) : 0;
    const discount = promo ? Math.floor((sum * promo.percent) / 100) : 0;
    return { sum, fee, discount, total: sum + fee - discount };
  }
  /** Buyurtma berishga to'sqinlik; null bo'lsa mumkin. */
  orderBlock(): "off" | "closed" | null {
    const s = this.settings();
    if (s.orders_open !== "1") return "off";
    return isOpenAt(this.now(), s.open_time, s.close_time) ? null : "closed";
  }

  // --- Buyurtmalar ---
  orderByKey(user: number, key: string): Order | undefined {
    const r = this.one<{ id: number }>("SELECT id FROM orders WHERE user_id = ? AND client_key = ?", user, key);
    return r && this.order(r.id);
  }
  private toOrder = (r: any): Order => ({ ...r, lines: JSON.parse(r.lines) });
  private static ORDER = `SELECT o.*, u.name user_name, ${VERIFIED} verified, r.stars FROM orders o JOIN users u ON u.id = o.user_id LEFT JOIN reviews r ON r.order_id = o.id`;
  createOrder(user: number, s: Required<Pick<OrderState, "type" | "phone" | "pay">> & OrderState, key: string | null = null): Order {
    return this.storage.transactionSync(() => {
      const lines = this.cart(user);
      if (!lines.length) throw new Error("empty cart");
      const promo = s.promo ? this.promoFor(user, s.promo) : null;
      const { fee, discount, total } = this.totals(lines, s.type, promo);
      const { id } = this.one<{ id: number }>(
        `INSERT INTO orders (user_id, phone, type, address, lat, lon, comment, pay, lines, delivery_fee, total, created_at, client_key, discount, promo, due_at, table_name)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id`,
        user, s.phone, s.type, s.address ?? "", s.lat ?? null, s.lon ?? null, s.comment ?? "", s.pay,
        JSON.stringify(lines), fee, total, this.now(), key,
        discount, promo?.code ?? null, s.due ?? null, s.table ?? null)!;
      this.clearCart(user);
      return this.order(id)!;
    });
  }
  order(id: number): Order | undefined {
    const r = this.one(`${Store.ORDER} WHERE o.id = ?`, id);
    return r ? this.toOrder(r) : undefined;
  }
  activeOrders = () => this.all(
    `${Store.ORDER} WHERE o.status NOT IN ('done','rejected','cancelled') ORDER BY o.id LIMIT 50`).map(this.toOrder);
  userOrders = (user: number) => this.all(`${Store.ORDER} WHERE o.user_id = ? ORDER BY o.id DESC LIMIT 10`, user).map(this.toOrder);
  /** Mijozning butun tarixi, yangisidan eskisiga; before: shu raqamdan oldingilari. */
  orderPage = (user: number, before: number, limit: number) =>
    this.all(`${Store.ORDER} WHERE o.user_id = ? AND o.id < ? ORDER BY o.id DESC LIMIT ?`, user, before, limit).map(this.toOrder);
  orderCount = (user: number) => this.one<{ n: number }>("SELECT count(*) n FROM orders WHERE user_id = ?", user)!.n;
  /** Xarita uchun yetkazish buyurtmalari: from null bo'lsa faollari, aks holda shu vaqtdan beri tushganlari. */
  deliveries = (from: number | null) => this.all(
    `${Store.ORDER} WHERE o.type = 'delivery' AND ${from === null ? "o.status NOT IN ('done','rejected','cancelled')" : "o.status NOT IN ('rejected','cancelled') AND o.created_at >= ?"}
     ORDER BY o.id DESC LIMIT 300`, ...(from === null ? [] : [from])).map(this.toOrder);
  /** Yopilgan buyurtmalar; q: raqam, telefon yoki ism bo'yicha qidiruv. */
  history(q: string): Order[] {
    const digits = q.replace(/\D/g, "");
    return this.all(`${Store.ORDER} WHERE o.status IN ('done','rejected','cancelled') AND (? = '' OR o.id = ? OR (? <> '' AND instr(o.phone, ?)) OR instr(lower(u.name), lower(?)))
      ORDER BY o.id DESC LIMIT 30`, q, Number(digits) || 0, digits, digits, q).map(this.toOrder);
  }
  /** Holatni o'zgartiradi; o'tish mumkin bo'lmasa (masalan, boshqa admin ulgurgan) null. */
  moveOrder(id: number, to: OrderStatus): Order | null {
    const o = this.order(id);
    if (!o || !nextOrderStatuses(o).includes(to)) return null;
    this.sql.exec("UPDATE orders SET status = ? WHERE id = ?", to, id);
    return { ...o, status: to };
  }
  /** Mijoz faqat hali qabul qilinmagan buyurtmasini bekor qila oladi. */
  cancelOwnOrder(id: number, user: number): Order | null {
    const o = this.order(id);
    if (!o || o.user_id !== user || o.status !== "new") return null;
    this.sql.exec("UPDATE orders SET status = 'cancelled' WHERE id = ?", id);
    return { ...o, status: "cancelled" };
  }

  // --- Stollar va bronlar ---
  tables = () => this.all<Table>("SELECT * FROM tables ORDER BY id");
  table = (id: number) => this.one<Table>("SELECT * FROM tables WHERE id = ?", id);
  tableByToken = (token: string) => (token ? this.one<Table>("SELECT * FROM tables WHERE token = ?", token) : undefined);
  addTable(name: string, seats: number) { this.sql.exec("INSERT INTO tables (name, seats, token) VALUES (?,?,lower(hex(randomblob(8))))", name, seats); }
  tableUpcoming = (id: number) => this.one<{ n: number }>(
    "SELECT count(*) n FROM bookings WHERE table_id = ? AND status = 'confirmed' AND ends_at > ?", id, this.now())!.n;
  deleteTable(id: number): boolean {
    if (this.tableUpcoming(id)) return false;
    this.sql.exec("DELETE FROM tables WHERE id = ?", id);
    return true;
  }
  slots(day: number): number[] {
    const s = this.settings();
    return bookingSlots(day, this.now(), s.open_time, s.close_time);
  }
  /** Bron qilish mumkin bo'lgan ish kunlari va vaqtlari. */
  bookDays(): { day: number; slots: number[] }[] {
    const today = dayStart(this.now());
    return Array.from({ length: BOOK_DAYS }, (_, i) => ({ day: today + i * DAY, slots: this.slots(today + i * DAY) })).filter((d) => d.slots.length);
  }
  bookingByKey(user: number, key: string): Booking | undefined {
    const r = this.one<{ id: number }>("SELECT id FROM bookings WHERE user_id = ? AND client_key = ?", user, key);
    return r && this.booking(r.id);
  }
  private static BOOKING =
    `SELECT b.*, u.name user_name, ${VERIFIED} verified, t.name table_name FROM bookings b JOIN users u ON u.id = b.user_id LEFT JOIN tables t ON t.id = b.table_id`;
  createBooking(user: number, b: { at: number; guests: number; phone: string; comment: string }, key: string | null = null): Booking {
    const { id } = this.one<{ id: number }>(
      "INSERT INTO bookings (user_id, phone, starts_at, ends_at, guests, comment, created_at, client_key) VALUES (?,?,?,?,?,?,?,?) RETURNING id",
      user, b.phone, b.at, b.at + Number(this.settings().booking_minutes) * MINUTE, b.guests, b.comment, this.now(), key)!;
    return this.booking(id)!;
  }
  booking = (id: number) => this.one<Booking>(`${Store.BOOKING} WHERE b.id = ?`, id);
  activeBookings = () => this.all<Booking>(`${Store.BOOKING} WHERE b.status IN ('new','confirmed') ORDER BY b.starts_at LIMIT 50`);
  userBookings = (user: number) => this.all<Booking>(`${Store.BOOKING} WHERE b.user_id = ? ORDER BY b.id DESC LIMIT 5`, user);
  /** Shu vaqtda bo'sh va mehmonlar sig'adigan stollar. */
  freeTables = (b: Pick<Booking, "id" | "starts_at" | "ends_at" | "guests">) => this.all<Table>(
    `SELECT * FROM tables t WHERE t.seats >= ? AND NOT EXISTS (SELECT 1 FROM bookings x WHERE x.table_id = t.id AND x.id <> ?
     AND x.status = 'confirmed' AND x.starts_at < ? AND x.ends_at > ?) ORDER BY t.seats, t.id`,
    b.guests, b.id, b.ends_at, b.starts_at);
  confirmBooking(id: number, tableId: number | null): Booking | "taken" | null {
    const b = this.booking(id);
    if (!b || b.status !== "new") return null;
    if (tableId !== null && !this.freeTables(b).some((t) => t.id === tableId)) return "taken";
    // Ikki soatdan kam qolgan bo'lsa, tasdiq xabarining o'zi yetarli, alohida eslatma kerak emas.
    const late = b.starts_at - this.now() < REMIND_BEFORE + 15 * MINUTE ? 1 : 0;
    this.sql.exec("UPDATE bookings SET status = 'confirmed', table_id = ?, reminded = ? WHERE id = ?", tableId, late, id);
    return this.booking(id)!;
  }
  moveBooking(id: number, to: Exclude<BookingStatus, "confirmed">): Booking | null {
    const b = this.booking(id);
    if (!b || !nextBookingStatuses(b.status).includes(to)) return null;
    this.sql.exec("UPDATE bookings SET status = ? WHERE id = ?", to, id);
    return { ...b, status: to };
  }
  cancelOwnBooking(id: number, user: number): Booking | null {
    const b = this.booking(id);
    if (!b || b.user_id !== user || !["new", "confirmed"].includes(b.status) || b.starts_at <= this.now()) return null;
    this.sql.exec("UPDATE bookings SET status = 'cancelled' WHERE id = ?", id);
    return { ...b, status: "cancelled" };
  }

  // --- Sevimlilar, mashhur taomlar, manzillar ---
  favorites = (user: number) => this.all<{ item_id: number }>("SELECT item_id FROM favorites WHERE user_id = ?", user).map((r) => r.item_id);
  setFavorite(user: number, item: number, on: boolean) {
    if (!on) this.sql.exec("DELETE FROM favorites WHERE user_id = ? AND item_id = ?", user, item);
    else if (this.item(item)) this.sql.exec("INSERT OR IGNORE INTO favorites VALUES (?,?)", user, item);
  }
  /** So'nggi 30 kunda ko'p buyurtma qilingan, hozir sotuvdagi taomlar. */
  popular = () => this.all<{ id: number }>(
    `SELECT i.id FROM orders o, json_each(o.lines) l JOIN items i ON i.id = l.value->>'item_id' JOIN categories c ON c.id = i.category_id
     WHERE o.status NOT IN ('rejected','cancelled') AND o.created_at >= ? AND i.available = 1 AND c.visible = 1
     GROUP BY i.id ORDER BY sum(l.value->>'qty') DESC, i.id LIMIT 6`, this.now() - 30 * DAY).map((r) => r.id);
  addresses = (user: number) => this.all<{ address: string }>(
    "SELECT address FROM orders WHERE user_id = ? AND type = 'delivery' AND lat IS NULL GROUP BY address ORDER BY max(id) DESC LIMIT 3", user).map((r) => r.address);

  /** Buyurtmani belgilangan vaqtga so'rash uchun hozirgi ish kunidagi vaqtlar. */
  dueSlots(): number[] {
    const { open_time, close_time } = this.settings();
    if (!isOpenAt(this.now(), open_time, close_time)) return [];
    const today = dayStart(this.now());
    // Yarim tundan keyin ham kechagi ish kuni davom etadi.
    const past = this.slots(today - DAY);
    return (past.length ? past : this.slots(today)).filter((t) => t >= this.now() + 45 * MINUTE);
  }

  // --- Promokodlar ---
  promos = () => this.all<Promo & { used: number; visible: number }>(
    `SELECT code, percent, min_order, visible, (SELECT count(*) FROM orders o WHERE o.promo = p.code AND o.status NOT IN ('rejected','cancelled')) used
     FROM promos p ORDER BY created_at DESC`);
  addPromo(code: string, percent: number, minOrder: number, visible: boolean): boolean {
    if (this.one("SELECT 1 FROM promos WHERE code = ?", code)) return false;
    this.sql.exec("INSERT INTO promos (code, percent, min_order, created_at, visible) VALUES (?,?,?,?,?)", code, percent, minOrder, this.now(), visible ? 1 : 0);
    return true;
  }
  togglePromo(code: string) { this.sql.exec("UPDATE promos SET visible = 1 - visible WHERE code = ?", code); }
  /** Mijoz profilida: hammaga ochiq kodlar va o'zi ishlatganlari. */
  userPromos = (user: number) => this.all<Promo & { used: number }>(
    `SELECT code, percent, min_order, used FROM (SELECT p.*, EXISTS (SELECT 1 FROM orders o WHERE o.user_id = ? AND o.promo = p.code AND o.status NOT IN ('rejected','cancelled')) used FROM promos p)
     WHERE visible = 1 OR used ORDER BY used, created_at DESC`, user);
  deletePromo(code: string) { this.sql.exec("DELETE FROM promos WHERE code = ?", code); }
  /** Kod bor va mijoz uni hali ishlatmagan bo'lsa qaytaradi. */
  promoFor(user: number, code: string): Promo | null {
    const p = this.one<Promo>("SELECT code, percent, min_order FROM promos WHERE code = ?", code);
    if (!p || this.one("SELECT 1 FROM orders WHERE user_id = ? AND promo = ? AND status NOT IN ('rejected','cancelled')", user, code)) return null;
    return p;
  }

  // --- Baholar ---
  addReview(orderId: number, user: number, stars: number, text: string): boolean {
    const o = this.order(orderId);
    if (!o || o.user_id !== user || o.status !== "done" || o.stars) return false;
    this.sql.exec("INSERT INTO reviews VALUES (?,?,?,?,?)", orderId, user, stars, text, this.now());
    return true;
  }
  reviews() {
    const sum = this.one<{ n: number; avg: number | null }>("SELECT count(*) n, avg(stars) avg FROM reviews")!;
    const list = this.all<Review>(
      "SELECT r.order_id, r.stars, r.text, r.created_at, u.name user_name FROM reviews r JOIN users u ON u.id = r.user_id ORDER BY r.created_at DESC LIMIT 50");
    return { ...sum, list };
  }

  // --- Chat ---
  /** Hozir ochiq turgan suhbatlar: "u:<mijoz>" mijoz tomoni, "a:<mijoz>" admin tomoni. Faqat xotirada. */
  private live = new Map<string, number>();
  watching = (key: string) => this.now() - (this.live.get(key) ?? 0) < 12_000;
  customer = (id: number) => this.one<Customer>(
    `SELECT u.id, u.name, u.phone, u.username, ${VERIFIED} verified, ${DONE_ORDERS} done,
     (SELECT coalesce(sum(total), 0) FROM orders o WHERE o.user_id = u.id AND o.status = 'done') spent FROM users u WHERE u.id = ?`, id);
  /** Belgi buyurtmalar soni bergan holatga teng bo'lsa, qo'lda belgilangani o'chadi va yana avtomatik ishlaydi. */
  setVerified(id: number, on: boolean) {
    this.sql.exec(`UPDATE users AS u SET verified = CASE WHEN (${DONE_ORDERS} >= ${VERIFY_ORDERS}) = ? THEN NULL ELSE ? END WHERE u.id = ?`, on ? 1 : 0, on ? 1 : 0, id);
  }
  /** admin: null bo'lsa mijoz yozgan. "same": shu xabar allaqachon saqlangan, false: mijoz juda ko'p yozgan. */
  addMessage(user: number, admin: number | null, text: string, key: string | null): "added" | "same" | false {
    if (key && this.one("SELECT 1 FROM messages WHERE user_id = ? AND client_key = ?", user, key)) return "same";
    if (admin === null && this.one<{ n: number }>("SELECT count(*) n FROM messages WHERE user_id = ? AND admin_id IS NULL AND created_at > ?", user, this.now() - 10 * MINUTE)!.n >= MESSAGES_PER_WINDOW) return false;
    this.sql.exec("INSERT INTO messages (user_id, admin_id, text, created_at, client_key) VALUES (?,?,?,?,?)", user, admin, text, this.now(), key);
    return "added";
  }
  /** Eskisidan yangisiga tartiblangan bo'lak. */
  messages(user: number, at: { after?: number; before?: number }, limit: number): Message[] {
    const q = "SELECT m.*, a.name admin_name FROM messages m LEFT JOIN users a ON a.id = m.admin_id WHERE m.user_id = ?";
    return at.after !== undefined ? this.all<Message>(`${q} AND m.id > ? ORDER BY m.id LIMIT 200`, user, at.after)
      : this.all<Message>(`${q} AND m.id < ? ORDER BY m.id DESC LIMIT ?`, user, at.before ?? Number.MAX_SAFE_INTEGER, limit).reverse();
  }
  /** side tomoni suhbatni ochdi: ikkinchi tomonning xabarlari o'qilgan bo'ladi. */
  readChat(user: number, side: "u" | "a") {
    this.live.set(`${side}:${user}`, this.now());
    this.sql.exec(`UPDATE messages SET read = 1 WHERE user_id = ? AND read = 0 AND admin_id IS ${side === "u" ? "NOT NULL" : "NULL"}`, user);
  }
  /** side tomonining ikkinchi tomon ko'rgan oxirgi xabari. */
  seenUpTo = (user: number, side: "u" | "a") =>
    this.one<{ id: number | null }>(`SELECT max(id) id FROM messages WHERE user_id = ? AND read = 1 AND admin_id IS ${side === "u" ? "NULL" : "NOT NULL"}`, user)!.id ?? 0;
  /** Admin uchun javob kutayotgan mijozlar soni, mijoz uchun o'qilmagan xabarlar soni. */
  unread = (user: number) => this.isAdmin(user)
    ? this.one<{ n: number }>("SELECT count(DISTINCT user_id) n FROM messages WHERE read = 0 AND admin_id IS NULL")!.n
    : this.one<{ n: number }>("SELECT count(*) n FROM messages WHERE read = 0 AND user_id = ? AND admin_id IS NOT NULL", user)!.n;
  /** Hamma mijozlar, ko'p buyurtma qilgani birinchi. */
  customers(q: string, offset: number, limit: number): Customer[] {
    const digits = q.replace(/\D/g, "");
    return this.all<Customer>(
      `SELECT u.id, u.name, u.phone, u.username, ${VERIFIED} verified, ${DONE_ORDERS} done FROM users u
       WHERE ? = '' OR instr(lower(u.name), lower(?)) OR instr(coalesce(u.username, ''), lower(?)) OR (length(?) > 2 AND instr(coalesce(u.phone, ''), ?))
       ORDER BY done DESC, u.name, u.id LIMIT ? OFFSET ?`, q, q, q.replace(/^@/, "") || q, digits, digits, limit, offset);
  }
  /** q bo'sh: suhbatlar, oxirgisi birinchi. Aks holda ism, telefon yoki username bo'yicha hamma mijozlar. */
  threads(q: string): Thread[] {
    const digits = q.replace(/\D/g, "");
    return this.all<Thread>(
      `SELECT u.id, u.name, u.phone, ${VERIFIED} verified, m.text, m.admin_id, m.created_at,
        (SELECT count(*) FROM messages n WHERE n.user_id = u.id AND n.read = 0 AND n.admin_id IS NULL) unread
       FROM users u LEFT JOIN messages m ON m.id = (SELECT max(id) FROM messages WHERE user_id = u.id)
       WHERE CASE WHEN ? = '' THEN m.id IS NOT NULL ELSE instr(lower(u.name), lower(?)) OR instr(coalesce(u.username, ''), lower(?)) OR (length(?) > 2 AND instr(coalesce(u.phone, ''), ?)) END
       ORDER BY m.id DESC NULLS LAST, u.name LIMIT 50`, q, q, q.replace(/^@/, "") || q, digits, digits);
  }

  // --- Postlar ---
  private static POST = `SELECT p.*, (SELECT count(*) FROM post_likes l WHERE l.post_id = p.id) likes, (SELECT count(*) FROM comments c WHERE c.post_id = p.id) comments,
    EXISTS (SELECT 1 FROM post_likes l WHERE l.post_id = p.id AND l.user_id = ?) liked FROM posts p`;
  /** Muddati o'tgan post o'chirilishini kutmasdan yashiriladi. */
  private alive = () => this.now() - POST_LIFE;
  post = (id: number, user = 0) => this.one<Post>(`${Store.POST} WHERE p.id = ? AND p.created_at > ?`, user, id, this.alive());
  posts = (user: number, before: number, limit: number) =>
    this.all<Post>(`${Store.POST} WHERE p.id < ? AND p.created_at > ? ORDER BY p.id DESC LIMIT ?`, user, before, this.alive(), limit);
  addPost = (text: string, photo: string | null, item: number | null) =>
    this.one<{ id: number }>("INSERT INTO posts (text, photo, item_id, created_at) VALUES (?,?,?,?) RETURNING id", text, photo, item, this.now())!.id;
  updatePost(id: number, text: string, photo: string | null, item: number | null) {
    this.sql.exec("UPDATE posts SET text = ?, photo = ?, item_id = ? WHERE id = ?", text, photo, item, id);
  }
  deletePost(id: number) { this.sql.exec("DELETE FROM posts WHERE id = ?", id); }
  purgePosts() { this.sql.exec("DELETE FROM posts WHERE created_at <= ?", this.alive()); }
  newPosts = (user: number) => this.one<{ n: number }>(
    "SELECT count(*) n FROM posts WHERE created_at > ? AND id > coalesce((SELECT seen_post FROM users WHERE id = ?), 0)", this.alive(), user)!.n;
  seePosts(user: number) { this.sql.exec("UPDATE users SET seen_post = coalesce((SELECT max(id) FROM posts), seen_post) WHERE id = ?", user); }
  likePost(id: number, user: number, on: boolean) {
    if (on) this.sql.exec("INSERT OR IGNORE INTO post_likes VALUES (?,?)", id, user);
    else this.sql.exec("DELETE FROM post_likes WHERE post_id = ? AND user_id = ?", id, user);
  }
  comments = (post: number, before: number, limit: number) => this.all<Comment>(
    `SELECT c.*, u.name user_name, ${VERIFIED} verified, EXISTS (SELECT 1 FROM staff s WHERE s.user_id = c.user_id AND s.role IN ('owner','admin')) official
     FROM comments c JOIN users u ON u.id = c.user_id WHERE c.post_id = ? AND c.id < ? ORDER BY c.id DESC LIMIT ?`, post, before, limit);
  /** Bir xil izoh ketma-ket ikki marta yozilmaydi (sust internetda qayta yuborish). false: juda ko'p yozilgan. */
  addComment(post: number, user: number, text: string): "added" | "same" | false {
    const last = this.one<{ text: string }>("SELECT text FROM comments WHERE post_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1", post, user);
    if (last?.text === text) return "same";
    const n = this.one<{ n: number }>("SELECT count(*) n FROM comments WHERE user_id = ? AND created_at > ?", user, this.now() - 10 * MINUTE)!.n;
    if (n >= COMMENTS_PER_WINDOW && !this.isAdmin(user)) return false;
    this.sql.exec("INSERT INTO comments (post_id, user_id, text, created_at) VALUES (?,?,?,?)", post, user, text, this.now());
    return "added";
  }
  /** Izohni yozgan odam yoki admin o'chira oladi. */
  deleteComment(id: number, user: number) {
    this.sql.exec("DELETE FROM comments WHERE id = ? AND (user_id = ? OR ?)", id, user, this.isAdmin(user) ? 1 : 0);
  }

  // --- Istoriyalar ---
  /** Yangisi birinchi. views: ko'rgan mijozlar soni, adminlar hisoblanmaydi. */
  stories = (user: number) => this.all<Story>(
    `SELECT s.*, EXISTS (SELECT 1 FROM story_views v WHERE v.story_id = s.id AND v.user_id = ?) seen,
      (SELECT count(*) FROM story_views v WHERE v.story_id = s.id AND NOT EXISTS (SELECT 1 FROM staff t WHERE t.user_id = v.user_id AND t.role IN ('owner','admin'))) views
     FROM stories s WHERE s.created_at > ? ORDER BY s.id DESC`, user, this.now() - STORY_LIFE);
  story = (id: number) => this.one<{ photo: string }>("SELECT photo FROM stories WHERE id = ? AND created_at > ?", id, this.now() - STORY_LIFE);
  addStory(photo: string, text: string, item: number | null) {
    this.sql.exec("INSERT INTO stories (photo, text, item_id, created_at) VALUES (?,?,?,?)", photo, text, item, this.now());
  }
  seeStory(id: number, user: number) { if (this.story(id)) this.sql.exec("INSERT OR IGNORE INTO story_views VALUES (?,?)", id, user); }
  deleteStory(id: number) { this.sql.exec("DELETE FROM stories WHERE id = ?", id); }
  purgeStories() { this.sql.exec("DELETE FROM stories WHERE created_at <= ?", this.now() - STORY_LIFE); }

  // --- Rejali ishlar: bron eslatmasi va ommaviy xabar ---
  takeReminders(): Booking[] {
    const due = this.all<Booking>(
      `${Store.BOOKING} WHERE b.status = 'confirmed' AND b.reminded = 0 AND b.starts_at <= ? LIMIT 20`, this.now() + REMIND_BEFORE);
    for (const b of due) this.sql.exec("UPDATE bookings SET reminded = 1 WHERE id = ?", b.id);
    return due.filter((b) => b.starts_at > this.now());
  }
  addBroadcast(text: string): boolean {
    if (this.one("SELECT 1 FROM broadcasts WHERE done = 0")) return false;
    this.sql.exec("INSERT INTO broadcasts (text, created_at) VALUES (?,?)", text, this.now());
    return true;
  }
  broadcasts = () => this.all<{ id: number; text: string; sent: number; done: number; created_at: number }>(
    "SELECT id, text, sent, done, created_at FROM broadcasts ORDER BY id DESC LIMIT 10");
  customerCount = () => this.one<{ n: number }>("SELECT count(*) n FROM users")!.n;
  /** Navbatdagi oluvchilar. Kursor yuborishdan oldin suriladi: uzilish bo'lsa hech kim ikki marta olmaydi. */
  takeBroadcast(limit: number): { id: number; text: string; users: number[] } | null {
    const b = this.one<{ id: number; text: string; cursor: number }>("SELECT id, text, cursor FROM broadcasts WHERE done = 0 ORDER BY id LIMIT 1");
    if (!b) return null;
    const users = this.all<{ id: number }>("SELECT id FROM users WHERE id > ? ORDER BY id LIMIT ?", b.cursor, limit).map((u) => u.id);
    this.sql.exec("UPDATE broadcasts SET cursor = ?, done = ? WHERE id = ?", users.at(-1) ?? b.cursor, users.length < limit ? 1 : 0, b.id);
    return { id: b.id, text: b.text, users };
  }
  broadcastSent(id: number, n: number) { this.sql.exec("UPDATE broadcasts SET sent = sent + ? WHERE id = ?", n, id); }
  /** Keyingi rejali ish vaqti. */
  nextJob(): number | null {
    if (this.one("SELECT 1 FROM broadcasts WHERE done = 0")) return this.now() + 1500;
    const t = this.one<{ t: number | null }>("SELECT min(starts_at) t FROM bookings WHERE status = 'confirmed' AND reminded = 0")!.t;
    const p = this.one<{ t: number | null }>("SELECT min(created_at) t FROM posts")!.t;
    const s = this.one<{ t: number | null }>("SELECT min(created_at) t FROM stories")!.t;
    const next = [t && t - REMIND_BEFORE, p && p + POST_LIFE, s && s + STORY_LIFE].filter((x) => x !== null);
    return next.length ? Math.max(this.now() + 1000, Math.min(...next)) : null;
  }

  // --- Hisobot ---
  /** Oxirgi 7 kun tushumi, kunma-kun. */
  daily(): { day: number; revenue: number }[] {
    const today = dayStart(this.now());
    return Array.from({ length: 7 }, (_, i) => today - (6 - i) * DAY).map((day) => ({
      day, revenue: this.one<{ r: number }>("SELECT coalesce(sum(total),0) r FROM orders WHERE status = 'done' AND created_at >= ? AND created_at < ?", day, day + DAY)!.r,
    }));
  }
  stats(from: number) {
    const o = this.one<{ total: number; done: number; lost: number; revenue: number }>(
      `SELECT count(*) total, coalesce(sum(status='done'),0) done, coalesce(sum(status IN ('rejected','cancelled')),0) lost,
       coalesce(sum(CASE WHEN status='done' THEN total ELSE 0 END),0) revenue FROM orders WHERE created_at >= ?`, from)!;
    const bookings = this.one<{ n: number }>("SELECT count(*) n FROM bookings WHERE created_at >= ?", from)!.n;
    const top = this.all<{ name: string; qty: number }>(
      `SELECT l.value->>'name' name, sum(l.value->>'qty') qty FROM orders o, json_each(o.lines) l
       WHERE o.status = 'done' AND o.created_at >= ? GROUP BY l.value->>'item_id' ORDER BY qty DESC LIMIT 5`, from);
    return { ...o, bookings, top };
  }
}
