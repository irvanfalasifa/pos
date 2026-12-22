import { prisma } from './lib/prisma.js'

async function main() {
  // Pastikan masih ada Owner aktif selain akun demo, supaya tidak terkunci dari aplikasi
  const realOwners = await prisma.user.count({
    where: {
      isActive: true,
      deletedAt: null,
      NOT: { email: { endsWith: '@pos.local' } },
      roles: { some: { role: { name: 'owner' } } },
    },
  })

  if (realOwners === 0) {
    throw new Error('Belum ada Owner sungguhan yang aktif. Jalankan "npm run create-owner" terlebih dahulu.')
  }

  const result = await prisma.user.updateMany({
    where: { email: { endsWith: '@pos.local' }, isActive: true },
    data: { isActive: false, tokenVersion: { increment: 1 } },
  })

  console.log(`${result.count} akun demo dinonaktifkan dan sesinya diakhiri.`)
  console.log('Bila perlu, akun itu bisa diaktifkan lagi lewat menu Pengguna.')
}

main()
  .catch((e) => {
    console.error(`Gagal: ${e instanceof Error ? e.message : e}`)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())