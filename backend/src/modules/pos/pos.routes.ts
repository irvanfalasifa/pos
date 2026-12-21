import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { requireAuth, requirePermission } from '../../middleware/auth.js'
import type { AuthUser } from '../../middleware/auth.js'
import { emitOrdersChanged, emitTablesChanged } from '../../realtime/socket.js'
import { getSettings } from '../settings/settings.service.js'
import { ApprovalError, auditData, authorize } from '../audit/audit.service.js'
import { PricingError, priceCart } from './orderPricing.js'

export const posRouter = Router()

function prismaCode(e: unknown): string | undefined {
  return typeof e === 'object' && e !== null && 'code' in e
    ? String((e as { code: unknown }).code)
    : undefined
}

function parseId(value: unknown): number | null {
  const n = Number(value)
  return Number.isInteger(n) && n > 0 ? n : null
}

async function getRates() {
  const s = await getSettings()
  return { taxBp: s.taxBp, serviceBp: s.serviceBp, taxBase: s.taxBase, roundingStep: s.roundingStep }
}

export const orderInclude = {
  table: { select: { id: true, name: true } },
  createdBy: { select: { id: true, name: true } },
  items: { include: { modifiers: true }, orderBy: { id: 'asc' } },
  payments: {
    select: {
      id: true,
      method: true,
      amount: true,
      tendered: true,
      changeAmount: true,
      reference: true,
      createdAt: true,
    },
    orderBy: { id: 'asc' },
  },
  refunds: {
    select: { id: true, paymentId: true, amount: true, reason: true, createdAt: true },
    orderBy: { id: 'asc' },
  },
  discounts: {
    select: { id: true, kind: true, name: true, amount: true, reason: true },
    orderBy: { id: 'asc' },
  },
} as const

/* ---------------- Konfigurasi ---------------- */

async function getBusiness() {
  const s = await getSettings()
  return {
    businessName: s.businessName,
    businessAddress: s.businessAddress,
    businessPhone: s.businessPhone,
    receiptFooter: s.receiptFooter,
    receiptPaper: s.receiptPaper,
  }
}

posRouter.get('/pos/config', requireAuth, requirePermission('order.view'), async (_req, res) => {
  res.json({ ...(await getRates()), ...(await getBusiness()) })
})

/* ---------------- Meja ---------------- */

posRouter.get('/tables', requireAuth, requirePermission('order.view'), async (_req, res) => {
  const areas = await prisma.area.findMany({
    orderBy: { id: 'asc' },
    include: { tables: { where: { isActive: true }, orderBy: { name: 'asc' } } },
  })
  res.json(areas)
})

const statusSchema = z.object({
  status: z.enum(['AVAILABLE', 'OCCUPIED', 'RESERVED', 'CLEANING']),
})

posRouter.patch('/tables/:id/status', requireAuth, requirePermission('order.create'), async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ message: 'ID tidak valid' })

  const parsed = statusSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Status meja tidak valid' })

  const table = await prisma.restaurantTable.findUnique({ where: { id } })
  if (!table || !table.isActive) return res.status(404).json({ message: 'Meja tidak ditemukan' })

  const { status } = parsed.data
  const updated = await prisma.restaurantTable.update({
    where: { id },
    data: {
      status,
      occupiedSince: status === 'OCCUPIED' ? (table.occupiedSince ?? new Date()) : null,
    },
  })
  emitTablesChanged()
  res.json(updated)
})

/* ---------------- Pesanan ---------------- */

const orderItemSchema = z.object({
  productId: z.number().int().positive(),
  variantId: z.number().int().positive().nullable().optional(),
  modifierIds: z.array(z.number().int().positive()).max(30).default([]),
  quantity: z.number().int().min(1).max(99),
  note: z.string().trim().max(200).nullable().optional(),
})

const approverSchema = z
  .object({ email: z.string().trim().email(), password: z.string().min(1).max(200) })
  .nullable()
  .optional()

const orderSchema = z.object({
  type: z.enum(['DINE_IN', 'TAKEAWAY', 'DELIVERY']),
  tableId: z.number().int().positive().nullable().optional(),
  customerName: z.string().trim().max(60).nullable().optional(),
  note: z.string().trim().max(300).nullable().optional(),
  items: z.array(orderItemSchema).min(1).max(50),
  promoCode: z.string().trim().max(30).nullable().optional(),
  manualDiscount: z
    .object({
      type: z.enum(['PERCENT', 'FIXED']),
      value: z.number().int().min(1).max(1_000_000_000),
      reason: z.string().trim().min(3).max(200),
      approver: approverSchema,
    })
    .nullable()
    .optional(),
})

export type OrderInput = z.infer<typeof orderSchema>

export async function createOrder(
  input: OrderInput,
  user: AuthUser,
  options: { type?: 'QR_TABLE'; status?: 'DRAFT' | 'PLACED' } = {},
) {
  // Semua perhitungan harga, promo, service, pajak, dan pembulatan ada di satu tempat
  const priced = await priceCart({
    items: input.items,
    promoCode: input.promoCode,
    manual: input.manualDiscount
      ? { type: input.manualDiscount.type, value: input.manualDiscount.value }
      : null,
  })

  // Diskon manual wajib punya otorisasi: izin sendiri atau persetujuan manajer
  let manualApproverId: number | null = null
  if (input.manualDiscount) {
    manualApproverId = await authorize(user, 'discount.manual', input.manualDiscount.approver, 'manual-discount')
  }

  // Validasi meja
  let tableId: number | null = null
  if (input.type === 'DINE_IN') {
    const table = input.tableId
      ? await prisma.restaurantTable.findUnique({ where: { id: input.tableId } })
      : null
    if (!table || !table.isActive) throw new PricingError('Meja tidak ditemukan')
    if (table.status === 'CLEANING') throw new PricingError('Meja sedang dibersihkan')
    tableId = table.id
  }

  // Pesanan dari kasir yang punya shift aktif otomatis tertaut ke shift itu
  const shift = await prisma.shift.findFirst({ where: { userId: user.id, status: 'OPEN' }, select: { id: true } })

  // Nomor pesanan dicoba ulang bila bentrok dengan permintaan lain
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await prisma.$transaction(async (tx) => {
        const now = new Date()
        const start = new Date(now)
        start.setHours(0, 0, 0, 0)
        const datePart = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
        const count = await tx.order.count({ where: { createdAt: { gte: start } } })
        const number = `POS-${datePart}-${String(count + 1).padStart(4, '0')}`

        const order = await tx.order.create({
          data: {
            number,
            type: options.type ?? input.type,
            status: options.status ?? 'PLACED',
            tableId,
            customerName: input.customerName || null,
            note: input.note || null,
            subtotal: priced.subtotal,
            discountAmount: priced.discountTotal,
            serviceBp: priced.serviceBp,
            serviceAmount: priced.serviceAmount,
            taxBp: priced.taxBp,
            taxAmount: priced.taxAmount,
            roundingAmount: priced.roundingAmount,
            shiftId: shift?.id ?? null,
            total: priced.total,
            createdById: user.id,
            items: {
              create: priced.lines.map((l) => ({
                productId: l.product.id,
                variantId: l.variant?.id ?? null,
                productName: l.product.name,
                variantName: l.variant?.name ?? null,
                unitPrice: l.unitPrice,
                quantity: l.quantity,
                note: l.note || null,
                lineTotal: l.lineTotal,
                modifiers: {
                  create: l.chosen.map((m) => ({ modifierId: m.id, name: m.name, price: m.price })),
                },
              })),
            },
            discounts: {
              create: priced.discounts.map((d) => ({
                kind: d.kind,
                promotionId: d.promotionId,
                name: d.name,
                code: d.code,
                amount: d.amount,
                reason: d.kind === 'MANUAL' ? (input.manualDiscount?.reason ?? null) : null,
                approvedById: d.kind === 'MANUAL' ? manualApproverId : null,
              })),
            },
          },
          include: orderInclude,
        })

        // Kuota promo bertambah. Bila melebihi batas (misalnya direbut pesanan lain), seluruh pesanan dibatalkan.
        for (const d of priced.discounts) {
          if (d.kind !== 'PROMOTION' || d.promotionId === null) continue

          const promo = await tx.promotion.update({
            where: { id: d.promotionId },
            data: { usageCount: { increment: 1 } },
          })
          if (promo.usageLimit !== null && promo.usageCount > promo.usageLimit) {
            throw new PricingError(`Batas pemakaian promo ${promo.name} sudah habis`)
          }
        }

        const manual = priced.discounts.find((d) => d.kind === 'MANUAL')
        if (manual && input.manualDiscount) {
          await tx.auditLog.create({
            data: auditData({
              userId: user.id,
              action: 'MANUAL_DISCOUNT',
              entityType: 'Order',
              entityId: order.id,
              afterData: {
                number: order.number,
                amount: manual.amount,
                type: input.manualDiscount.type,
                value: input.manualDiscount.value,
              },
              reason: input.manualDiscount.reason,
              approvedById: manualApproverId,
            }),
          })
        }

        // Pesanan QR yang belum dikonfirmasi belum membuat meja terisi
        if (tableId && options.status !== 'DRAFT') {
          const table = await tx.restaurantTable.findUniqueOrThrow({ where: { id: tableId } })
          await tx.restaurantTable.update({
            where: { id: tableId },
            data: { status: 'OCCUPIED', occupiedSince: table.occupiedSince ?? new Date() },
          })
        }

        return order
      })
    } catch (e) {
      if (prismaCode(e) === 'P2002' && attempt < 4) continue
      throw e
    }
  }

  throw new PricingError('Gagal membuat nomor pesanan, silakan coba lagi')
}

posRouter.post('/orders', requireAuth, requirePermission('order.create'), async (req, res) => {
  const parsed = orderSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Data pesanan tidak valid' })

  if (parsed.data.type === 'DINE_IN' && !parsed.data.tableId) {
    return res.status(400).json({ message: 'Pilih meja untuk pesanan dine-in' })
  }

  const user = res.locals.user as AuthUser

  try {
    const order = await createOrder(parsed.data, user)
    emitOrdersChanged({ id: order.id, number: order.number, status: order.status, reason: 'created' })
    if (order.tableId) emitTablesChanged()
    res.status(201).json(order)
  } catch (e) {
    if (e instanceof PricingError) return res.status(400).json({ message: e.message })
    if (e instanceof ApprovalError) return res.status(e.status).json({ message: e.message, code: e.code })
    throw e
  }
})

// Rincian harga keranjang: promo, diskon, service, pajak, dan total, dihitung oleh server
const quoteSchema = z.object({
  items: z.array(orderItemSchema).min(1).max(50),
  promoCode: z.string().trim().max(30).nullable().optional(),
  manualDiscount: z
    .object({ type: z.enum(['PERCENT', 'FIXED']), value: z.number().int().min(1).max(1_000_000_000) })
    .nullable()
    .optional(),
})

posRouter.post('/pos/quote', requireAuth, requirePermission('order.create'), async (req, res) => {
  const parsed = quoteSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Data keranjang tidak valid' })

  try {
    const priced = await priceCart({
      items: parsed.data.items,
      promoCode: parsed.data.promoCode,
      manual: parsed.data.manualDiscount,
    })

    res.json({
      subtotal: priced.subtotal,
      discounts: priced.discounts,
      discountTotal: priced.discountTotal,
      promoCodeStatus: priced.promoCodeStatus,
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

const listQuery = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  search: z.string().trim().max(40).optional(),
})

posRouter.get('/orders', requireAuth, requirePermission('order.view'), async (req, res) => {
  const parsed = listQuery.safeParse(req.query)
  if (!parsed.success) return res.status(400).json({ message: 'Filter tidak valid' })
  const { date, search } = parsed.data

  const base = date ? new Date(`${date}T00:00:00`) : new Date()
  if (Number.isNaN(base.getTime())) return res.status(400).json({ message: 'Tanggal tidak valid' })

  const start = new Date(base)
  start.setHours(0, 0, 0, 0)
  const end = new Date(start)
  end.setDate(end.getDate() + 1)

  const orders = await prisma.order.findMany({
    where: {
      createdAt: { gte: start, lt: end },
      ...(search ? { number: { contains: search, mode: 'insensitive' as const } } : {}),
    },
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: orderInclude,
  })
  res.json(orders)
})

/* ---------------- Pembayaran ---------------- */

class PaymentError extends Error {
  status: number

  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

const paymentSchema = z.object({
  idempotencyKey: z.string().min(8).max(64),
  payments: z
    .array(
      z.object({
        method: z.enum(['CASH', 'QRIS', 'CARD', 'EWALLET', 'TRANSFER']),
        amount: z.number().int().min(1).max(1_000_000_000),
        tendered: z.number().int().min(0).max(1_000_000_000).nullable().optional(),
        reference: z.string().trim().max(60).nullable().optional(),
      }),
    )
    .min(1)
    .max(5),
})

type PaymentInput = z.infer<typeof paymentSchema>

async function payOrder(orderId: number, input: PaymentInput, userId: number) {
  // Permintaan yang sama yang terkirim ulang tidak boleh mencatat pembayaran ganda
  const duplicate = await prisma.payment.findFirst({
    where: { idempotencyKey: { startsWith: `${input.idempotencyKey}:` } },
  })
  if (duplicate) {
    if (duplicate.orderId !== orderId) throw new PaymentError('Kunci pembayaran sudah dipakai')
    return prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: orderInclude })
  }

  // Setiap pembayaran harus tertaut ke shift kasir yang sedang aktif
  const shift = await prisma.shift.findFirst({ where: { userId, status: 'OPEN' }, select: { id: true } })
  if (!shift) {
    throw new PaymentError('Buka shift terlebih dahulu di menu Shift sebelum menerima pembayaran', 403)
  }
  
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          const order = await tx.order.findUnique({ where: { id: orderId }, include: { payments: true } })
          if (!order) throw new PaymentError('Pesanan tidak ditemukan', 404)
          if (order.status === 'CANCELLED') throw new PaymentError('Pesanan sudah dibatalkan')
          if (order.status === 'DRAFT') {
            throw new PaymentError('Konfirmasi pesanan QR terlebih dahulu sebelum menerima pembayaran')
          }
          if (order.paymentStatus === 'REFUNDED' || order.paymentStatus === 'PARTIALLY_REFUNDED') {
          throw new PaymentError('Pesanan ini sudah direfund dan tidak bisa dibayar lagi')
          }

          const paid = order.payments.reduce((sum, p) => sum + p.amount, 0)
          const balance = order.total - paid
          if (balance <= 0) throw new PaymentError('Pesanan ini sudah lunas')

          const sum = input.payments.reduce((s, p) => s + p.amount, 0)
          if (sum > balance) throw new PaymentError('Jumlah pembayaran melebihi sisa tagihan')

          const rows = input.payments.map((p, index) => {
            const base = {
              method: p.method,
              amount: p.amount,
              reference: p.reference || null,
              idempotencyKey: `${input.idempotencyKey}:${index}`,
            }
            if (p.method === 'CASH') {
              if (p.tendered == null || p.tendered < p.amount) {
                throw new PaymentError('Uang diterima kurang dari jumlah tunai')
              }
              return { ...base, tendered: p.tendered, changeAmount: p.tendered - p.amount }
            }
            return { ...base, tendered: null, changeAmount: null }
          })

          await tx.payment.createMany({
            data: rows.map((r) => ({ ...r, orderId, createdById: userId, shiftId: shift.id })),
          })

                    const fullyPaid = paid + sum >= order.total
          // Pesanan yang sudah disajikan dan kini lunas otomatis selesai
          const completes = fullyPaid && order.status === 'SERVED'

          if (completes) {
            await tx.orderStatusLog.create({
              data: { orderId, fromStatus: 'SERVED', toStatus: 'COMPLETED', userId },
            })
          }

          return tx.order.update({
            where: { id: orderId },
            data: {
              paymentStatus: fullyPaid ? 'PAID' : 'PARTIALLY_PAID',
              ...(completes ? { status: 'COMPLETED' as const } : {}),
            },
            include: orderInclude,
          })
        },
        { isolationLevel: 'Serializable' },
      )
    } catch (e) {
      const code = prismaCode(e)
      if (code === 'P2034' && attempt < 3) continue
      if (code === 'P2002') {
        return prisma.order.findUniqueOrThrow({ where: { id: orderId }, include: orderInclude })
      }
      throw e
    }
  }

  throw new PaymentError('Server sedang sibuk, silakan coba lagi', 503)
}

posRouter.post('/orders/:id/payments', requireAuth, requirePermission('payment.create'), async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ message: 'ID tidak valid' })

  const parsed = paymentSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Data pembayaran tidak valid' })

  const user = res.locals.user as AuthUser

  try {
    const order = await payOrder(id, parsed.data, user.id)
    emitOrdersChanged({ id: order.id, number: order.number, status: order.status, reason: 'paid' })
    res.json(order)
  } catch (e) {
    if (e instanceof PaymentError) return res.status(e.status).json({ message: e.message })
    throw e
  }
})