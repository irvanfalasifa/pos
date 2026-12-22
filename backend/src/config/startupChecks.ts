import bcrypt from 'bcryptjs'
import { prisma } from '../lib/prisma.js'
import { IS_PRODUCTION } from './env.js'

const DEMO_PASSWORD = 'Pos12345!'

/**
 * Mencari akun aktif yang masih memakai password demo. Di mode produksi, server menolak menyala
 * sampai akun itu diganti atau dinonaktifkan.
 */
export async function checkDemoAccounts() {
  const users = await prisma.user.findMany({
    where: { isActive: true, deletedAt: null },
    select: { email: true, passwordHash: true },
  })

  const weak: string[] = []
  for (const u of users) {
    if (await bcrypt.compare(DEMO_PASSWORD, u.passwordHash)) weak.push(u.email)
  }

  if (weak.length === 0) return

  const list = weak.map((email) => `  - ${email}`).join('\n')

  if (IS_PRODUCTION) {
    console.error(
      `\nSERVER DITOLAK MENYALA: masih ada akun aktif dengan password demo.\n${list}\n\n` +
        'Jalankan "npm run create-owner" untuk membuat Owner sungguhan,\n' +
        'lalu "npm run disable-demo" untuk menonaktifkan akun demo.\n',
    )
    process.exit(1)
  }

  console.warn(`PERINGATAN: ${weak.length} akun aktif masih memakai password demo (aman hanya untuk pengembangan).`)
}