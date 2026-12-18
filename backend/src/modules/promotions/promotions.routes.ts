import { Router } from 'express'
import type { Response } from 'express'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { requireAuth, requirePermission } from '../../middleware/auth.js'
import type { AuthUser } from '../../middleware/auth.js'
import { auditData } from '../audit/audit.service.js'
import type { JsonObject } from '../audit/audit.service.js'
import { parseRange } from '../reports/reports.service.js'

export const promotionsRouter = Router()

const viewGuard = [requireAuth, requirePermission('promo.view')] as const
const manageGuard = [requireAuth, requirePermission('promo.manage')] as const

class PromoError extends Error {
  status: number

  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

function prismaCode(e: unknown): string | undefined {
  return typeof e === 'object' && e !== null && 'code' in e
    ? String((e as { code: unknown }).code)
    : undefined
}

function parseId(value: unknown): number | null {
  const n = Number(value)
  return Number.isInteger(n) && n > 0 ? n : null
}

function sendError(e: unknown, res: Response) {
  if (e instanceof PromoError) return res.status(e.status).json({ message: e.message })
  if (prismaCode(e) === 'P2002') return res.status(409).json({ message: 'Kode promo sudah dipakai promo lain' })
  if (prismaCode(e) === 'P2003') return res.status(400).json({ message: 'Produk atau kategori sasaran tidak ditemukan' })
  if (prismaCode(e) === 'P2025') return res.status(404).json({ message: 'Promo tidak ditemukan' })
  throw e
}

const sum = (values: number[]) => values.reduce((s, v) => s + v, 0)
const dayKey = (d: Date) => d.toLocaleDateString('sv-SE')

/* ---------------- Daftar dan perubahan promo ---------------- */

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const timeString = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)

const promoSchema = z.object({
  name: z.string().trim().min(1).max(80),
  code: z.string().trim().max(30).nullable().optional(),
  type: z.enum(['PERCENT', 'FIXED', 'BUY_X_GET_Y']),
  value: z.number().int().min(0).max(1_000_000_000),
  buyQty: z.number().int().min(1).max(100).default(1),
  getQty: z.number().int().min(1).max(100).default(1),
  maxDiscount: z.number().int().min(1).max(1_000_000_000).nullable().optional(),
  minSubtotal: z.number().int().min(0).max(1_000_000_000).default(0),
  startDate: dateString.nullable().optional(),
  endDate: dateString.nullable().optional(),
  startTime: timeString.nullable().optional(),
  endTime: timeString.nullable().optional(),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  usageLimit: z.number().int().min(1).max(1_000_000).nullable().optional(),
  stackable: z.boolean().default(false),
  productIds: z.array(z.number().int().positive()).max(200).default([]),
  categoryIds: z.array(z.number().int().positive()).max(50).default([]),
})

type PromoInput = z.infer<typeof promoSchema>

function normalizeCode(code: string | null | undefined): string | null {
  return code ? code.toUpperCase().replace(/\s+/g, '') : null
}

function validate(d: PromoInput) {
  const code = normalizeCode(d.code)
  if (code && !/^[A-Z0-9_-]{3,30}$/.test(code)) {
    throw new PromoError('Kode promo hanya boleh huruf, angka, strip, atau garis bawah (3 sampai 30 karakter)')
  }
  if (d.type === 'PERCENT' && (d.value < 1 || d.value > 10000)) {
    throw new PromoError('Persentase harus antara 0,01% dan 100%')
  }
  if (d.type === 'FIXED' && d.value < 1) throw new PromoError('Nilai diskon nominal minimal Rp1')
  if (d.type === 'BUY_X_GET_Y' && d.productIds.length === 0 && d.categoryIds.length === 0) {
    throw new PromoError('Promo Beli X Gratis Y harus punya produk atau kategori sasaran')
  }
  if (!!d.startTime !== !!d.endTime) throw new PromoError('Jam mulai dan jam selesai harus diisi bersamaan')
  if (d.startDate && d.endDate && d.startDate > d.endDate) {
    throw new PromoError('Tanggal mulai tidak boleh setelah tanggal berakhir')
  }
}

function toData(d: PromoInput) {
  return {
    name: d.name,
    code: normalizeCode(d.code),
    type: d.type,
    value: d.type === 'BUY_X_GET_Y' ? 0 : d.value,
    buyQty: d.buyQty,
    getQty: d.getQty,
    maxDiscount: d.type === 'PERCENT' ? (d.maxDiscount ?? null) : null,
    minSubtotal: d.minSubtotal,
    startDate: d.startDate ? new Date(`${d.startDate}T00:00:00`) : null,
    endDate: d.endDate ? new Date(`${d.endDate}T00:00:00`) : null,
    startTime: d.startTime ?? null,
    endTime: d.endTime ?? null,
    daysOfWeek: [...new Set(d.daysOfWeek)].sort().join(','),
    usageLimit: d.usageLimit ?? null,
    stackable: d.stackable,
  }
}

type Summarizable = ReturnType<typeof toData> & { products: number[]; categories: number[]; isActive?: boolean }

function summary(p: Summarizable): JsonObject {
  return {
    name: p.name,
    code: p.code,
    type: p.type,
    value: p.value,
    buyQty: p.buyQty,
    getQty: p.getQty,
    maxDiscount: p.maxDiscount,
    minSubtotal: p.minSubtotal,
    startDate: p.startDate ? dayKey(p.startDate) : null,
    endDate: p.endDate ? dayKey(p.endDate) : null,
    startTime: p.startTime,
    endTime: p.endTime,
    days: p.daysOfWeek,
    usageLimit: p.usageLimit,
    stackable: p.stackable,
    products: p.products,
    categories: p.categories,
  }
}

const listInclude = {
  products: { include: { product: { select: { id: true, name: true } } } },
  categories: { include: { category: { select: { id: true, name: true } } } },
} as const

promotionsRouter.get('/promotions', ...viewGuard, async (_req, res) => {
  const promos = await prisma.promotion.findMany({ orderBy: { id: 'desc' }, include: listInclude })

  res.json(
    promos.map((p) => ({
      ...p,
      daysOfWeek: p.daysOfWeek ? p.daysOfWeek.split(',').map(Number) : [],
      products: p.products.map((x) => x.product),
      categories: p.categories.map((x) => x.category),
    })),
  )
})

promotionsRouter.post('/promotions', ...manageGuard, async (req, res) => {
  const parsed = promoSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Data promo tidak valid' })
  const d = parsed.data
  const actor = res.locals.user as AuthUser

  try {
    validate(d)
    const data = toData(d)

    const created = await prisma.$transaction(async (tx) => {
      const promo = await tx.promotion.create({
        data: {
          ...data,
          products: { create: [...new Set(d.productIds)].map((productId) => ({ productId })) },
          categories: { create: [...new Set(d.categoryIds)].map((categoryId) => ({ categoryId })) },
        },
      })

      await tx.auditLog.create({
        data: auditData({
          userId: actor.id,
          action: 'PROMOTION_CREATED',
          entityType: 'Promotion',
          entityId: promo.id,
          afterData: summary({ ...data, products: d.productIds, categories: d.categoryIds }),
        }),
      })
      return promo
    })

    res.status(201).json(created)
  } catch (e) {
    return sendError(e, res)
  }
})

promotionsRouter.put('/promotions/:id', ...manageGuard, async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ message: 'ID tidak valid' })

  const parsed = promoSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Data promo tidak valid' })
  const d = parsed.data
  const actor = res.locals.user as AuthUser

  try {
    validate(d)
    const data = toData(d)

    const updated = await prisma.$transaction(async (tx) => {
      const before = await tx.promotion.findUnique({
        where: { id },
        include: { products: { select: { productId: true } }, categories: { select: { categoryId: true } } },
      })
      if (!before) throw new PromoError('Promo tidak ditemukan', 404)

      await tx.promotionProduct.deleteMany({ where: { promotionId: id } })
      await tx.promotionCategory.deleteMany({ where: { promotionId: id } })

      const promo = await tx.promotion.update({
        where: { id },
        data: {
          ...data,
          products: { create: [...new Set(d.productIds)].map((productId) => ({ productId })) },
          categories: { create: [...new Set(d.categoryIds)].map((categoryId) => ({ categoryId })) },
        },
      })

      await tx.auditLog.create({
        data: auditData({
          userId: actor.id,
          action: 'PROMOTION_UPDATED',
          entityType: 'Promotion',
          entityId: id,
          beforeData: summary({
            ...before,
            products: before.products.map((x) => x.productId),
            categories: before.categories.map((x) => x.categoryId),
          }),
          afterData: summary({ ...data, products: d.productIds, categories: d.categoryIds }),
        }),
      })
      return promo
    })

    res.json(updated)
  } catch (e) {
    return sendError(e, res)
  }
})

promotionsRouter.patch('/promotions/:id/active', ...manageGuard, async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ message: 'ID tidak valid' })

  const parsed = z.object({ isActive: z.boolean() }).safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Data tidak valid' })
  const actor = res.locals.user as AuthUser

  try {
    const promo = await prisma.$transaction(async (tx) => {
      const before = await tx.promotion.findUnique({ where: { id } })
      if (!before) throw new PromoError('Promo tidak ditemukan', 404)

      const updated = await tx.promotion.update({ where: { id }, data: { isActive: parsed.data.isActive } })

      await tx.auditLog.create({
        data: auditData({
          userId: actor.id,
          action: 'PROMOTION_UPDATED',
          entityType: 'Promotion',
          entityId: id,
          beforeData: { name: before.name, isActive: before.isActive },
          afterData: { name: before.name, isActive: updated.isActive },
        }),
      })
      return updated
    })
    res.json(promo)
  } catch (e) {
    return sendError(e, res)
  }
})

/* ---------------- Laporan promosi ---------------- */

const rangeQuery = z.object({ from: dateString, to: dateString })

promotionsRouter.get('/reports/promotions', requireAuth, requirePermission('report.view'), async (req, res) => {
  const parsed = rangeQuery.safeParse(req.query)
  const range = parsed.success ? parseRange(parsed.data.from, parsed.data.to) : null
  if (!parsed.success || !range) return res.status(400).json({ message: 'Rentang tanggal tidak valid (maksimal 366 hari)' })

  const [rows, salesAgg] = await Promise.all([
    prisma.orderDiscount.findMany({
      where: {
        order: {
          createdAt: { gte: range.start, lt: range.end },
          status: { not: 'CANCELLED' },
          paymentStatus: { in: ['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'] },
        },
      },
      orderBy: { id: 'desc' },
      select: {
        id: true,
        kind: true,
        promotionId: true,
        name: true,
        code: true,
        amount: true,
        reason: true,
        approvedById: true,
        order: { select: { number: true, createdAt: true, createdBy: { select: { name: true } } } },
      },
    }),
    prisma.order.aggregate({
      where: {
        createdAt: { gte: range.start, lt: range.end },
        status: { not: 'CANCELLED' },
        paymentStatus: { in: ['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'] },
      },
      _sum: { subtotal: true },
    }),
  ])

  const promoRows = rows.filter((r) => r.kind === 'PROMOTION')
  const manualRows = rows.filter((r) => r.kind === 'MANUAL')

  const promoMap = new Map<string, { name: string; code: string | null; uses: number; amount: number }>()
  for (const r of promoRows) {
    const key = String(r.promotionId ?? r.name)
    const entry = promoMap.get(key) ?? { name: r.name, code: r.code, uses: 0, amount: 0 }
    entry.uses += 1
    entry.amount += r.amount
    promoMap.set(key, entry)
  }

  const staffMap = new Map<string, { count: number; total: number }>()
  for (const r of manualRows) {
    const entry = staffMap.get(r.order.createdBy.name) ?? { count: 0, total: 0 }
    entry.count += 1
    entry.total += r.amount
    staffMap.set(r.order.createdBy.name, entry)
  }

  const approverIds = [...new Set(manualRows.map((r) => r.approvedById).filter((v): v is number => v !== null))]
  const approvers = approverIds.length
    ? await prisma.user.findMany({ where: { id: { in: approverIds } }, select: { id: true, name: true } })
    : []
  const approverName = new Map(approvers.map((a) => [a.id, a.name]))

  const promoTotal = sum(promoRows.map((r) => r.amount))
  const manualTotal = sum(manualRows.map((r) => r.amount))
  const subtotalSum = salesAgg._sum.subtotal ?? 0

  res.json({
    range: { from: parsed.data.from, to: parsed.data.to, days: range.days },
    totals: {
      discountTotal: promoTotal + manualTotal,
      promoTotal,
      manualTotal,
      promoUses: promoRows.length,
      manualCount: manualRows.length,
      shareOfSales: subtotalSum > 0 ? (promoTotal + manualTotal) / subtotalSum : 0,
    },
    byPromotion: [...promoMap.entries()]
      .map(([key, v]) => ({ key, ...v }))
      .sort((a, b) => b.amount - a.amount),
    manual: manualRows.slice(0, 100).map((r) => ({
      id: r.id,
      number: r.order.number,
      amount: r.amount,
      reason: r.reason,
      by: r.order.createdBy.name,
      approvedBy: r.approvedById ? (approverName.get(r.approvedById) ?? null) : null,
      createdAt: r.order.createdAt,
    })),
    manualByStaff: [...staffMap.entries()]
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.total - a.total),
  })
})