import { prisma } from './lib/prisma.js'

const permissions = [
  { code: 'purchase.view', label: 'Lihat pembelian dan pemasok' },
  { code: 'purchase.manage', label: 'Kelola pembelian dan pemasok' },
  { code: 'inventory.approve', label: 'Setujui stock opname' },
]

// Owner otomatis memiliki semua izin
const access: Record<string, string[]> = {
  admin: ['purchase.view', 'purchase.manage', 'inventory.approve'],
  inventory: ['purchase.view', 'purchase.manage'],
}

const suppliers = [
  { name: 'CV Sumber Rasa', contactName: 'Pak Hendra', phone: '0812-0000-1111', address: 'Pasar Induk, Jakarta' },
  { name: 'UD Segar Jaya', contactName: 'Bu Lestari', phone: '0813-0000-2222', address: 'Jl. Raya Bogor, Jakarta' },
]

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

  for (const s of suppliers) {
    await prisma.supplier.upsert({ where: { name: s.name }, update: {}, create: s })
  }

  console.log('Izin pembelian dan pemasok contoh dibuat')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())