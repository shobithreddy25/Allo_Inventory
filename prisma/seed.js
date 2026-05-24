const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('Clearing database...');
  await prisma.reservation.deleteMany();
  await prisma.stock.deleteMany();
  await prisma.warehouse.deleteMany();
  await prisma.product.deleteMany();

  console.log('Seeding warehouses...');
  const whSV = await prisma.warehouse.create({
    data: {
      name: 'Silicon Valley Hub',
      location: 'San Jose, California',
    },
  });

  const whEC = await prisma.warehouse.create({
    data: {
      name: 'East Coast Logistics',
      location: 'Newark, New Jersey',
    },
  });

  const whEU = await prisma.warehouse.create({
    data: {
      name: 'Euro Distribution Center',
      location: 'Rotterdam, Netherlands',
    },
  });

  console.log('Seeding products...');
  const prodMac = await prisma.product.create({
    data: {
      name: 'Apple MacBook Pro M3 Max',
      description: '16-inch, M3 Max chip with 16-core CPU, 40-core GPU, 48GB Unified Memory, 1TB SSD.',
    },
  });

  const prodIphone = await prisma.product.create({
    data: {
      name: 'iPhone 15 Pro Max',
      description: '256GB, Titanium Black, Super Retina XDR display, A17 Pro chip.',
    },
  });

  const prodSony = await prisma.product.create({
    data: {
      name: 'Sony WH-1000XM5 Headphones',
      description: 'Industry-leading noise canceling wireless over-ear headphones with auto NC optimizer.',
    },
  });

  const prodSwitch = await prisma.product.create({
    data: {
      name: 'Nintendo Switch OLED',
      description: '7-inch OLED screen, 64GB internal storage, vibrant neon red/neon blue controllers.',
    },
  });

  console.log('Seeding stock levels...');
  // MacBook Pro stock
  await prisma.stock.create({
    data: {
      productId: prodMac.id,
      warehouseId: whSV.id,
      totalUnits: 5,
      reservedUnits: 0,
    },
  });
  await prisma.stock.create({
    data: {
      productId: prodMac.id,
      warehouseId: whEU.id,
      totalUnits: 8,
      reservedUnits: 0,
    },
  });

  // iPhone stock
  await prisma.stock.create({
    data: {
      productId: prodIphone.id,
      warehouseId: whSV.id,
      totalUnits: 12,
      reservedUnits: 0,
    },
  });
  await prisma.stock.create({
    data: {
      productId: prodIphone.id,
      warehouseId: whEC.id,
      totalUnits: 15,
      reservedUnits: 0,
    },
  });

  // Sony headphones stock
  await prisma.stock.create({
    data: {
      productId: prodSony.id,
      warehouseId: whSV.id,
      totalUnits: 20,
      reservedUnits: 0,
    },
  });
  await prisma.stock.create({
    data: {
      productId: prodSony.id,
      warehouseId: whEC.id,
      totalUnits: 18,
      reservedUnits: 0,
    },
  });
  await prisma.stock.create({
    data: {
      productId: prodSony.id,
      warehouseId: whEU.id,
      totalUnits: 25,
      reservedUnits: 0,
    },
  });

  // Nintendo Switch stock
  await prisma.stock.create({
    data: {
      productId: prodSwitch.id,
      warehouseId: whEC.id,
      totalUnits: 30,
      reservedUnits: 0,
    },
  });
  await prisma.stock.create({
    data: {
      productId: prodSwitch.id,
      warehouseId: whEU.id,
      totalUnits: 1, // Keep 1 unit to easily test concurrency race condition
      reservedUnits: 0,
    },
  });

  console.log('Database seeded successfully!');
}

main()
  .catch((e) => {
    console.error('Error during seeding:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
