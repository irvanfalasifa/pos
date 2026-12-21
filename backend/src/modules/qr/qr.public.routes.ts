import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import type { AuthUser } from '../../middleware/auth.js'
import { getSettings } from '../settings/settings.service.js'
import { PricingError, priceCart } from '../pos/orderPricing.js'
import { createOrder } from '../pos/pos.routes.js'
import { emitOrdersChanged, emitTablesChanged } from '../../realtime/socket.js'
import { QR_USER_EMAIL, getQrSettings, getQrUserId, loadAvailability } from './qr.service.js'

export const qrPublicRouter = Router()

// Endpoint ini terbuka untuk umum, jadi dibatasi per alamat IP
const readLimiter = rateLimit({
  windowMs: 60_000,
  limit: 90,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Terlalu banyak permintaan. Coba lagi sebentar.' },
})

const orderLimiter = rateLimit({
  windowMs: 60_000,
  limit: 6,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Terlalu banyak pesanan dalam waktu singkat. Tunggu sebentar atau panggil pelayan.' },
})

const MAX_PENDING_PER_TABLE = 3

async function findTable(token: unknown) {
  if (typeof token !== 'string' || token.length < 16 || token.length > 64) return null

  return prisma.restaurantTable.findFirst({
    where: { qrToken: token, qrActive: true, isActive: true },
    include: { area: { select: { name: true } } },
  })
}

const INVALID = { message: 'QR Code tidak valid atau sudah dinonaktifkan. Mohon panggil pelayan.' }

const itemSchema = z.object({
  productId: z.number().int().positive(),
  variantId: z.number().int().positive().nullable().optional(),
  modifierIds: z.array(z.number().int().positive()).max(20).default([]),
  quantity: z.number().int().min(1).max(20),
  note: z.string().trim().max(120).nullable().optional(),
})

/* ---------------- Menu ---------------- */

qrPublicRouter.get('/public/menu/:token', readLimiter, async (req, res) => {
  const table = await findTable(req.params.token)
  if (!table) return res.status(404).json(INVALID)

  const [categories, products, settings, availability] = await Promise.all([
    prisma.category.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }] }),
    prisma.product.findMany({
      where: { isActive: true, category: { isActive: true } },
      orderBy: { name: 'asc' },
      include: {
        category: { select: { id: true, name: true } },
        variants: { where: { isActive: true }, orderBy: { id: 'asc' } },
        modifierGroups: {
          include: { group: { include: { options: { where: { isActive: true }, orderBy: { id: 'asc' } } } } },
        },
      },
    }),
    getSettings(),
    loadAvailability(),
  ])

  const shaped = products.map((p) => {
    const variants = p.variants.filter((v) => availability.canMake(p.id, v.id))
    const available = p.variants.length > 0 ? variants.length > 0 : availability.canMake(p.id, null)

    return {
      id: p.id,
      name: p.name,
      sku: null,
      description: p.description,
      price: p.price,
      isActive: true,
      categoryId: p.categoryId,
      category: p.category,
      available,
      variants: variants.map((v) => ({ id: v.id, name: v.name, priceDelta: v.priceDelta })),
      modifierGroups: p.modifierGroups
        .filter((m) => m.group.isActive && m.group.options.length > 0)
        .map((m) => ({
          groupId: m.groupId,
          group: {
            id: m.group.id,
            name: m.group.name,
            minSelect: m.group.minSelect,
            maxSelect: m.group.maxSelect,
            isActive: true,
            options: m.group.options.map((o) => ({ id: o.id, name: o.name, price: o.price })),
          },
        })),
    }
  })

  const used = new Set(shaped.map((p) => p.categoryId))

  res.json({
    business: { name: settings.businessName },
    table: { name: table.name, area: table.area.name },
    categories: categories.filter((c) => used.has(c.id)).map((c) => ({ id: c.id, name: c.name })),
    products: shaped,
  })
})

/* ---------------- Rincian harga ---------------- */

qrPublicRouter.post('/public/quote/:token', readLimiter, async (req, res) => {
  const table = await findTable(req.params.token)
  if (!table) return res.status(404).json(INVALID)

  const parsed = z.object({ items: z.array(itemSchema).min(1).max(30) }).safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Keranjang tidak valid' })

  try {
    const priced = await priceCart({ items: parsed.data.items })
    res.json({
      subtotal: priced.subtotal,
      discounts: priced.discounts,
      discountTotal: priced.discountTotal,
      serviceBp: priced.serviceBp,
      serviceAmount: priced.serviceAmount,
      taxBp: priced.taxBp,
      taxAmount: priced.taxAmount,
      roundingAmount: priced.roundingAmount,
      total: priced.total,
    })
  } catch (e) {
    if (e instanceof PricingError) return res.status(400).json({ message: e.message })
    throw e
  }
})

/* ---------------- Kirim pesanan ---------------- */

const orderSchema = z.object({
  items: z.array(itemSchema).min(1).max(30),
  customerName: z.string().trim().max(40).nullable().optional(),
  note: z.string().trim().max(200).nullable().optional(),
})

qrPublicRouter.post('/public/orders/:token', orderLimiter, async (req, res) => {
  const table = await findTable(req.params.token)
  if (!table) return res.status(404).json(INVALID)

  const parsed = orderSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Pesanan tidak valid' })
  const d = parsed.data

  // Mencegah banjir pesanan palsu: terlalu banyak yang menunggu konfirmasi
  const pending = await prisma.order.count({ where: { tableId: table.id, type: 'QR_TABLE', status: 'DRAFT' } })
  if (pending >= MAX_PENDING_PER_TABLE) {
    return res.status(429).json({
      message: 'Masih ada pesanan yang menunggu konfirmasi kasir. Mohon tunggu sebentar atau panggil pelayan.',
    })
  }

  try {
    // Pastikan bahan cukup sebelum pesanan diterima
    const priced = await priceCart({ items: d.items })
    const availability = await loadAvailability()
    for (const line of priced.lines) {
      if (!availability.canMake(line.product.id, line.variant?.id ?? null)) {
        throw new PricingError(`${line.product.name}${line.variant ? ` (${line.variant.name})` : ''} sedang habis`)
      }
    }

    const qr = await getQrSettings()
    const status = qr.autoConfirm ? 'PLACED' : 'DRAFT'

    const qrUser: AuthUser = {
      id: await getQrUserId(),
      name: 'Pelanggan (QR)',
      email: QR_USER_EMAIL,
      roles: [],
      permissions: [],
      mustChangePassword: false,
      tokenVersion: 0,
    }

    const order = await createOrder(
      {
        type: 'DINE_IN',
        tableId: table.id,
        customerName: d.customerName || null,
        note: d.note || null,
        items: d.items,
        promoCode: null,
        manualDiscount: null,
      },
      qrUser,
      { type: 'QR_TABLE', status },
    )

    emitOrdersChanged({ id: order.id, number: order.number, status: order.status, reason: 'created' })
    if (status === 'PLACED') emitTablesChanged()

    res.status(201).json({ number: order.number, status: order.status, total: order.total })
  } catch (e) {
    if (e instanceof PricingError) return res.status(400).json({ message: e.message })
    throw e
  }
})

/* ---------------- Status pesanan untuk pelanggan ---------------- */

qrPublicRouter.get('/public/orders/:token/:number', readLimiter, async (req, res) => {
  const table = await findTable(req.params.token)
  if (!table) return res.status(404).json(INVALID)

  const number = String(req.params.number)

  // Hanya pesanan QR di meja ini dalam 24 jam terakhir
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const order = await prisma.order.findFirst({
    where: { number, tableId: table.id, type: 'QR_TABLE', createdAt: { gte: since } },
    select: { number: true, status: true, paymentStatus: true, total: true, cancelReason: true },
  })
  if (!order) return res.status(404).json({ message: 'Pesanan tidak ditemukan' })

  res.json(order)
})