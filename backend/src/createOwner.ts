import readline from 'node:readline'
import bcrypt from 'bcryptjs'
import { prisma } from './lib/prisma.js'

function ask(question: string, hidden = false): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })

  if (hidden) {
    // Karakter yang diketik tampil sebagai bintang
    const mute = rl as unknown as { _writeToOutput?: (text: string) => void }
    mute._writeToOutput = (text: string) => {
      process.stdout.write(text.startsWith(question) ? text : text.replace(/[^\r\n]/g, '*'))
    }
  }

  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close()
      if (hidden) process.stdout.write('\n')
      resolve(answer)
    })
  })
}

async function main() {
  console.log('Membuat akun Owner sungguhan\n')

  const name = (await ask('Nama lengkap: ')).trim()
  const email = (await ask('Email: ')).trim().toLowerCase()
  const password = await ask('Password (minimal 8 karakter, huruf dan angka): ', true)
  const confirm = await ask('Ulangi password: ', true)

  if (!name) throw new Error('Nama wajib diisi')
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Email tidak valid')
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new Error('Password minimal 8 karakter dan harus mengandung huruf serta angka')
  }
  if (password !== confirm) throw new Error('Konfirmasi password tidak sama')

  const existing = await prisma.user.findUnique({ where: { email } })
  if (existing) throw new Error('Email ini sudah terdaftar')

  const role = await prisma.role.findUniqueOrThrow({ where: { name: 'owner' } })

  await prisma.user.create({
    data: {
      name,
      email,
      passwordHash: await bcrypt.hash(password, 12),
      roles: { create: [{ roleId: role.id }] },
    },
  })

  console.log(`\nAkun Owner ${email} berhasil dibuat.`)
}

main()
  .catch((e) => {
    console.error(`\nGagal: ${e instanceof Error ? e.message : e}`)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())