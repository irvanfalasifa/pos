import 'dotenv/config'

export const NODE_ENV = process.env.NODE_ENV ?? 'development'
export const IS_PRODUCTION = NODE_ENV === 'production'

function fail(message: string): never {
  throw new Error(message)
}

const secret = process.env.JWT_SECRET
if (!secret || secret.length < 32) {
  fail('JWT_SECRET belum diatur atau terlalu pendek (minimal 32 karakter) di file .env')
}
if (!process.env.DATABASE_URL) {
  fail('DATABASE_URL belum diatur di file .env')
}

export const JWT_SECRET: string = secret

export const PORT = Number(process.env.PORT ?? 4000)
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) fail('PORT di file .env tidak valid')

// Alamat situs frontend yang boleh memanggil API
const rawOrigins = process.env.CORS_ORIGINS
if (IS_PRODUCTION && !rawOrigins) {
  fail('Mode produksi: CORS_ORIGINS wajib diisi di file .env (alamat situs frontend, pisahkan dengan koma)')
}
export const CORS_ORIGINS: string[] = (rawOrigins ?? 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim().replace(/\/+$/, ''))
  .filter(Boolean)

// Berapa proxy yang dipercaya agar alamat IP pengunjung terbaca benar
const trust = process.env.TRUST_PROXY ?? 'loopback'
export const TRUST_PROXY: boolean | number | string =
  trust === 'true' ? true : trust === 'false' ? false : /^\d+$/.test(trust) ? Number(trust) : trust

// Cookie hanya dikirim lewat HTTPS bila secure aktif. Bawaannya aktif di produksi.
export const COOKIE_SECURE: boolean = process.env.COOKIE_SECURE
  ? process.env.COOKIE_SECURE === 'true'
  : IS_PRODUCTION

if (IS_PRODUCTION && !COOKIE_SECURE) {
  console.warn('PERINGATAN: cookie login tidak memakai HTTPS (COOKIE_SECURE=false). Aman hanya di jaringan lokal tepercaya.')
}