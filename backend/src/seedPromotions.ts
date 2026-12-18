import { prisma } from './lib/prisma.js'

const permissions = [
  { code: 'promo.view', label: 'Lihat promosi' },
  { code: 'promo.manage', label: 'Kelola promosi' },
  { code: 'discount.manual', label: 'Beri diskon manual tanpa persetujuan' },
]

// Owner otomatis memiliki semua izin. Kasir sengaja tidak diberi discount.manual
// supaya diskon manual selalu butuh persetujuan manajer.
const access: Record<string, string[]> = {
  admin: ['promo.view', 'promo.manage', 'discount.manual'],
}

async function main() {
  for (const p of permissions) {
    await prisma.permission.upsert({ where: { code: p.code }, update: { label: p.label }, create: p })
  }

  for (const [roleName, codes] of Object.entries(access)) {
    const role = await prisma.role.findUniqueOrThrow({ where: { name: roleName } })
    for (const code of codes) {
      const perm = await prisma.permission.findUniqueOrThrow({ where: { code } })
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId: role.id, permissionId: perm.id } },
        update: {},
        create: { roleId: role.id, permissionId: perm.id },
      })
    }
  }

  // Promo contoh, hanya dibuat bila belum ada promo sama sekali
  if ((await prisma.promotion.count()) === 0) {
    const kopi = await prisma.category.findUnique({ where: { name: 'Kopi' } })
    const kentang = await prisma.product.findUnique({ where: { sku: 'CMP-001' } })

    await prisma.promotion.create({
      data: {
        name: 'Diskon Kopi 10%',
        type: 'PERCENT',
        value: 1000,
        maxDiscount: 15000,
        stackable: false,
        categories: kopi ? { create: [{ categoryId: kopi.id }] } : undefined,
      },
    })

    await prisma.promotion.create({
      data: { name: 'Voucher Hemat 10 Ribu', code: 'HEMAT10K', type: 'FIXED', value: 10000, minSubtotal: 50000, stackable: true },
    })

    if (kentang) {
      await prisma.promotion.create({
        data: {
          name: 'Beli 2 Gratis 1 Kentang Goreng',
          type: 'BUY_X_GET_Y',
          buyQty: 2,
          getQty: 1,
          stackable: true,
          products: { create: [{ productId: kentang.id }] },
        },
      })
    }
  }

  console.log('Izin dan promo contoh dibuat')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())