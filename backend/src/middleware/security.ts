import type { NextFunction, Request, Response } from 'express'
import { CORS_ORIGINS } from '../config/env.js'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * Pertahanan tambahan terhadap CSRF: permintaan yang mengubah data hanya diterima bila
 * berasal dari situs yang diizinkan. Halaman menu publik tidak memakai login, jadi dikecualikan.
 */
export function originGuard(req: Request, res: Response, next: NextFunction) {
  if (SAFE_METHODS.has(req.method)) return next()
  if (req.path.startsWith('/public/')) return next()

  const origin = req.get('origin')
  // Permintaan dari alat non-browser tidak membawa Origin. Tanpa cookie sesi, tetap tidak bisa berbuat apa-apa.
  if (!origin) return next()

  if (CORS_ORIGINS.includes(origin.replace(/\/+$/, ''))) return next()

  return res.status(403).json({ message: 'Permintaan ditolak: asal tidak diizinkan' })
}

// Jawaban API berisi data usaha dan tidak boleh tersimpan di cache
export function noStore(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('Cache-Control', 'no-store')
  next()
}

// Mencatat perubahan data dan error. Token menu QR di alamat disamarkan.
export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const start = Date.now()

  res.on('finish', () => {
    if (req.method === 'GET' && res.statusCode < 400) return

    const path = req.originalUrl.split('?')[0]?.replace(/(\/public\/\w+\/)[^/]+/, '$1***') ?? ''
    console.log(`${new Date().toISOString()} ${req.method} ${path} ${res.statusCode} ${Date.now() - start}ms`)
  })

  next()
}

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ message: 'Endpoint tidak ditemukan' })
}

// Pesan untuk pengguna tetap singkat. Rincian teknis hanya masuk ke log server.
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  const e = err as { type?: string; status?: number }

  if (e.type === 'entity.too.large') return res.status(413).json({ message: 'Data yang dikirim terlalu besar' })
  if (e.type === 'entity.parse.failed') return res.status(400).json({ message: 'Format data tidak valid' })

  console.error(`${new Date().toISOString()} ERROR ${req.method} ${req.path}`, err)
  res.status(500).json({ message: 'Terjadi kesalahan pada server' })
}