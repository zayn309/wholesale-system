/**
 * Demo data for development: a plastics wholesaler (chairs, tables, household
 * plastics). 3 stores, 2 garages, 4 factories, one user per role, products with stock.
 * Factory names are made up. All demo users share the password in SEED_PASSWORD (.env).
 * Never run against production.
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

  // One at a time so ids follow this order (the main garage is the default garage).
  const loc = (name: string, type: "STORE" | "GARAGE") => db.location.create({ data: { name, type } });
  const store1 = await loc("المحل ١", "STORE");
  const store2 = await loc("المحل ٢", "STORE");
  const store3 = await loc("المحل ٣", "STORE");
  const garageA = await loc("المخزن الرئيسي", "GARAGE");
  const garageB = await loc("مخزن ٢", "GARAGE");

  // Each store's garages, closest first. Store 2 sits next to Garage 2.
  await db.storeGarage.createMany({
    data: [
      { storeId: store1.id, garageId: garageA.id, rank: 1 },
      { storeId: store1.id, garageId: garageB.id, rank: 2 },
      { storeId: store2.id, garageId: garageB.id, rank: 1 },
      { storeId: store2.id, garageId: garageA.id, rank: 2 },
      { storeId: store3.id, garageId: garageA.id, rank: 1 },
      { storeId: store3.id, garageId: garageB.id, rank: 2 },
    ],
  });

  const users: [string, string, Role, number | null][] = [
    ["admin", "مدير النظام", "ADMIN", null],
    ["manager", "المدير", "MANAGER", null],
    ["sales1", "مندوب ١", "ASSISTANT", store1.id],
    ["cashier1", "الخزنة ١", "CASHIER", store1.id],
    ["garage1", "أمين المخزن", "WAREHOUSE", garageA.id],
    ["loading1", "منطقة التحميل", "LOADING", garageA.id],
  ];
  const created = [];
  for (const [username, name, role, locationId] of users) {
    created.push(await db.user.create({ data: { username, name, role, locationId, passwordHash: hash } }));
  }
  const admin = created[0];

  const factoryNames = ["مصنع النور للبلاستيك", "مصنع الفجر للأدوات المنزلية", "مصنع الشروق للبلاستيك", "مصنع الوادي للأثاث البلاستيك"];
  const factories: Record<string, number> = {};
  for (const name of factoryNames) factories[name] = (await db.factory.create({ data: { name } })).id;
  const [nour, fagr, shorouk, wadi] = factoryNames;

  // [code, name, factory, unit, price, stock in main garage, stock in garage 2]
  const products: [string, string, string, string, number, number, number][] = [
    // Chairs: the same kind of chair from different factories, so the factory matters when searching.
    ["CH-101", "كرسي بلاستيك بمسند", nour, "قطعة", 320, 400, 120],
    ["CH-102", "كرسي بلاستيك بمسند", wadi, "قطعة", 285, 300, 80],
    ["CH-103", "كرسي بلاستيك بدون مسند (استول)", nour, "قطعة", 150, 500, 150],
    ["CH-104", "كرسي بلاستيك بمسند ومساند يد", shorouk, "قطعة", 410, 250, 60],
    ["CH-105", "كرسي أطفال بلاستيك", fagr, "قطعة", 120, 300, 100],
    ["CH-106", "كرسي حمام بلاستيك", fagr, "قطعة", 95, 200, 50],
    ["CH-107", "كرسي بلاستيك بمسند (دستة)", wadi, "دستة", 3300, 30, 10],
    // Tables.
    ["TB-201", "ترابيزة بلاستيك مستطيلة ٨٠×١٢٠", nour, "قطعة", 950, 120, 30],
    ["TB-202", "ترابيزة بلاستيك مربعة ٨٠×٨٠", wadi, "قطعة", 780, 150, 40],
    ["TB-203", "ترابيزة بلاستيك دائرية ٩٠ سم", shorouk, "قطعة", 860, 90, 20],
    ["TB-204", "ترابيزة أطفال بلاستيك", fagr, "قطعة", 260, 160, 40],
    ["TB-205", "طقم ترابيزة أطفال + ٢ كرسي", fagr, "طقم", 480, 80, 20],
    // Storage and household.
    ["ST-301", "دولاب بلاستيك ٤ أدراج", shorouk, "قطعة", 1150, 70, 20],
    ["ST-302", "رف بلاستيك ٤ أدوار", nour, "قطعة", 540, 100, 25],
    ["ST-303", "صندوق تخزين بغطاء ٥٠ لتر", fagr, "قطعة", 210, 250, 60],
    ["ST-304", "حامل أحذية بلاستيك ٥ أدوار", shorouk, "قطعة", 330, 90, 20],
    ["HH-401", "جردل بلاستيك ١٠ لتر", fagr, "قطعة", 65, 600, 200],
    ["HH-402", "طشت بلاستيك كبير", fagr, "قطعة", 140, 300, 80],
    ["HH-403", "سبت غسيل بلاستيك", nour, "قطعة", 110, 260, 60],
    ["HH-404", "سلة مهملات بدواسة", shorouk, "قطعة", 175, 180, 40],
    ["HH-405", "شماعات بلاستيك (دستة)", fagr, "دستة", 90, 400, 100],
  ];

  for (const [code, name, factory, unit, price, stockA, stockB] of products) {
    const p = await db.product.create({ data: { code, name, factoryId: factories[factory], unit, price } });
    await db.stockMovement.createMany({
      data: [
        { productId: p.id, locationId: garageA.id, qty: stockA, type: "STOCK_IN", userId: admin.id, note: "seed" },
        { productId: p.id, locationId: garageB.id, qty: stockB, type: "STOCK_IN", userId: admin.id, note: "seed" },
      ],
    });
  }

  console.log(
    `Seeded ${products.length} products from ${factoryNames.length} factories. ` +
      `Users: ${users.map((u) => u[0]).join(", ")} (password from SEED_PASSWORD).`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
