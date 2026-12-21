import { prisma } from './lib/prisma.js'
import { getQrUserId } from './modules/qr/qr.service.js'

const permissions = [{ code: 'qr.manage', label: 'Kelola QR Code menu meja' }]

// Owner otomatis memiliki semua izin
const access: Record<string, string[]> = {
  admin: ['qr.manage'],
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

  // Akun sistem pencatat pesanan dari QR (tidak aktif, tidak bisa login)
  await getQrUserId()

  console.log('Izin QR dan akun sistem dibuat')
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())