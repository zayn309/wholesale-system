/**
 * Demo data for development: 3 stores, 2 garages, one user per role, some products with stock.
 * All demo users share the password in SEED_PASSWORD (.env). Never run against production.
 */
import { PrismaClient, type Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const db = new PrismaClient();

async function main() {
  const password = process.env.SEED_PASSWORD;
  if (!password || password.length < 6) throw new Error("Set SEED_PASSWORD (6+ chars) in .env before seeding");
  if (await db.user.count()) {
    console.log("Database already has users; skipping seed.");
    return;
  }
  const hash = await bcrypt.hash(password, 10);

  const [store1, store2, store3, garageA, garageB] = await Promise.all([
    db.location.create({ data: { name: "المحل ١", type: "STORE" } }),
    db.location.create({ data: { name: "المحل ٢", type: "STORE" } }),
    db.location.create({ data: { name: "المحل ٣", type: "STORE" } }),
    db.location.create({ data: { name: "المخزن الرئيسي", type: "GARAGE" } }),
    db.location.create({ data: { name: "مخزن ٢", type: "GARAGE" } }),
  ]);
  void store2; void store3;

  const users: [string, string, Role, number | null][] = [
    ["admin", "مدير النظام", "ADMIN", null],
    ["manager", "المدير", "MANAGER", null],
    ["sales1", "مندوب ١", "ASSISTANT", store1.id],
    ["cashier1", "الخزنة ١", "CASHIER", store1.id],
    ["garage1", "أمين المخزن", "WAREHOUSE", garageA.id],
    ["loading1", "منطقة التحميل", "LOADING", garageA.id],
  ];
  const created = await Promise.all(
    users.map(([username, name, role, locationId]) =>
      db.user.create({ data: { username, name, role, locationId, passwordHash: hash } }),
    ),
  );
  const admin = created[0];

  const products = [
    ["P-1001", "كرتونة مناديل ٢٠ عبوة", "كرتونة", 240],
    ["P-1002", "زيت عباد الشمس ٥ لتر", "جركن", 410.5],
    ["P-1003", "سكر ١ كجم × ١٠", "شيكارة", 350],
    ["P-1004", "أرز مصري ٥ كجم", "شيكارة", 175],
    ["P-1005", "صابون سائل ٤ لتر", "جركن", 120],
  ] as const;

  for (const [code, name, unit, price] of products) {
    const p = await db.product.create({ data: { code, name, unit, price } });
    await db.stockMovement.createMany({
      data: [
        { productId: p.id, locationId: garageA.id, qty: 200, type: "STOCK_IN", userId: admin.id, note: "seed" },
        { productId: p.id, locationId: garageB.id, qty: 50, type: "STOCK_IN", userId: admin.id, note: "seed" },
      ],
    });
  }

  console.log(`Seeded. Users: ${users.map((u) => u[0]).join(", ")} (password from SEED_PASSWORD).`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
