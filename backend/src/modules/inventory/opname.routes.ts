import { Router } from 'express'
import type { Response } from 'express'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { requireAuth, requirePermission } from '../../middleware/auth.js'
import type { AuthUser } from '../../middleware/auth.js'
import { auditData } from '../audit/audit.service.js'
import { StockError, applyMovement } from './stock.service.js'

export const opnameRouter = Router()

const viewGuard = [requireAuth, requirePermission('inventory.view')] as const
const manageGuard = [requireAuth, requirePermission('inventory.manage')] as const

class OpnameError extends Error {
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
  if (e instanceof OpnameError) return res.status(e.status).json({ message: e.message })
  if (e instanceof StockError) return res.status(e.status).json({ message: e.message, code: e.code })
  if (prismaCode(e) === 'P2025') return res.status(404).json({ message: 'Data tidak ditemukan' })
  throw e
}

const detailInclude = {
  createdBy: { select: { name: true } },
  approvedBy: { select: { name: true } },
  items: {
    orderBy: { ingredient: { name: 'asc' } },
    include: {
      ingredient: {
        select: { id: true, name: true, unit: true, purchaseUnit: true, purchaseFactor: true, averageCost: true },
      },
    },
  },
} as const

opnameRouter.get('/stock-opnames', ...viewGuard, async (_req, res) => {
  const opnames = await prisma.stockOpname.findMany({
    orderBy: { id: 'desc' },
    take: 50,
    include: {
      createdBy: { select: { name: true } },
      approvedBy: { select: { name: true } },
      items: { select: { physicalQty: true } },
    },
  })
  res.json(opnames)
})

opnameRouter.get('/stock-opnames/:id', ...viewGuard, async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ message: 'ID tidak valid' })

  const opname = await prisma.stockOpname.findUnique({ where: { id }, include: detailInclude })
  if (!opname) return res.status(404).json({ message: 'Opname tidak ditemukan' })
  res.json(opname)
})

// Memulai opname: stok sistem saat ini difoto sebagai pembanding
opnameRouter.post('/stock-opnames', ...manageGuard, async (req, res) => {
  const parsed = z.object({ notes: z.string().trim().max(300).nullable().optional() }).safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Data tidak valid' })

  const actor = res.locals.user as AuthUser

  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const opname = await prisma.$transaction(async (tx) => {
          const ingredients = await tx.ingredient.findMany({
            where: { isActive: true },
            select: { id: true, currentStock: true },
          })
          if (ingredients.length === 0) throw new OpnameError('Belum ada bahan baku aktif')

          const now = new Date()
          const start = new Date(now)
          start.setHours(0, 0, 0, 0)
          const datePart = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
          const count = await tx.stockOpname.count({ where: { createdAt: { gte: start } } })

          return tx.stockOpname.create({
            data: {
              code: `OP-${datePart}-${String(count + 1).padStart(4, '0')}`,
              notes: parsed.data.notes || null,
              createdById: actor.id,
              items: {
                create: ingredients.map((i) => ({ ingredientId: i.id, systemQty: i.currentStock })),
              },
            },
            include: detailInclude,
          })
        })
        return res.status(201).json(opname)
      } catch (e) {
        if (prismaCode(e) === 'P2002' && attempt < 4) continue
        throw e
      }
    }

    throw new OpnameError('Gagal membuat kode opname, silakan coba lagi')
  } catch (e) {
    return sendError(e, res)
  }
})

const countsSchema = z.object({
  items: z
    .array(
      z.object({
        ingredientId: z.number().int().positive(),
        physicalQty: z.number().int().min(0).max(1_000_000_000).nullable(),
      }),
    )
    .max(500),
})

opnameRouter.put('/stock-opnames/:id/counts', ...manageGuard, async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ message: 'ID tidak valid' })

  const parsed = countsSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Data hitungan tidak valid' })

  try {
    const opname = await prisma.$transaction(async (tx) => {
      const existing = await tx.stockOpname.findUnique({ where: { id } })
      if (!existing) throw new OpnameError('Opname tidak ditemukan', 404)
      if (existing.status !== 'DRAFT') throw new OpnameError('Hitungan hanya bisa diubah saat opname berstatus menghitung')

      for (const item of parsed.data.items) {
        await tx.stockOpnameItem.updateMany({
          where: { stockOpnameId: id, ingredientId: item.ingredientId },
          data: { physicalQty: item.physicalQty },
        })
      }

      return tx.stockOpname.findUniqueOrThrow({ where: { id }, include: detailInclude })
    })
    res.json(opname)
  } catch (e) {
    return sendError(e, res)
  }
})

opnameRouter.post('/stock-opnames/:id/submit', ...manageGuard, async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ message: 'ID tidak valid' })

  try {
    const counted = await prisma.stockOpnameItem.count({ where: { stockOpnameId: id, physicalQty: { not: null } } })
    if (counted === 0) throw new OpnameError('Isi minimal satu hasil hitung fisik sebelum diajukan')

    const result = await prisma.stockOpname.updateMany({
      where: { id, status: 'DRAFT' },
      data: { status: 'SUBMITTED' },
    })
    if (result.count === 0) throw new OpnameError('Opname ini tidak berstatus menghitung', 409)

    res.json(await prisma.stockOpname.findUniqueOrThrow({ where: { id }, include: detailInclude }))
  } catch (e) {
    return sendError(e, res)
  }
})

opnameRouter.post(
  '/stock-opnames/:id/approve',
  requireAuth,
  requirePermission('inventory.approve'),
  async (req, res) => {
    const id = parseId(req.params.id)
    if (!id) return res.status(400).json({ message: 'ID tidak valid' })

    const actor = res.locals.user as AuthUser

    try {
      const result = await prisma.$transaction(async (tx) => {
        const opname = await tx.stockOpname.findUnique({
          where: { id },
          include: { items: { include: { ingredient: { select: { name: true, averageCost: true } } } } },
        })
        if (!opname) throw new OpnameError('Opname tidak ditemukan', 404)
        if (opname.status !== 'SUBMITTED') throw new OpnameError('Opname ini tidak sedang menunggu persetujuan')

        if (opname.createdById === actor.id && !actor.roles.includes('owner')) {
          throw new OpnameError('Anda tidak dapat menyetujui opname yang Anda buat sendiri', 403)
        }

        const claimed = await tx.stockOpname.updateMany({
          where: { id, status: 'SUBMITTED' },
          data: { status: 'APPROVED', approvedById: actor.id, approvedAt: new Date() },
        })
        if (claimed.count === 0) throw new OpnameError('Status opname baru saja berubah', 409)

        let adjusted = 0
        let valueImpact = 0

        for (const item of opname.items) {
          if (item.physicalQty === null) continue

          // Koreksi = hasil hitung - stok sistem saat opname dimulai,
          // sehingga penjualan yang terjadi selama penghitungan tidak ikut terhapus.
          const diff = item.physicalQty - item.systemQty
          if (diff === 0) continue

          await applyMovement(tx, {
            ingredientId: item.ingredientId,
            type: 'ADJUSTMENT',
            ...(diff > 0 ? { quantityIn: diff } : { quantityOut: -diff }),
            reason: `Stock opname ${opname.code}`,
            referenceType: 'StockOpname',
            referenceId: id,
            userId: actor.id,
            allowNegative: true,
          })

          adjusted += 1
          valueImpact += diff * item.ingredient.averageCost
        }

        const impact = Math.round(valueImpact)

        await tx.auditLog.create({
          data: auditData({
            userId: actor.id,
            action: 'STOCK_OPNAME_APPROVED',
            entityType: 'StockOpname',
            entityId: id,
            afterData: { code: opname.code, itemsAdjusted: adjusted, valueImpact: impact },
            reason: typeof req.body?.note === 'string' ? req.body.note.slice(0, 200) : null,
          }),
        })

        return { adjusted, valueImpact: impact }
      })

      res.json({ id, ...result })
    } catch (e) {
      return sendError(e, res)
    }
  },
)

opnameRouter.post('/stock-opnames/:id/cancel', requireAuth, async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ message: 'ID tidak valid' })

  const parsed = z.object({ reason: z.string().trim().min(3).max(200) }).safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Alasan pembatalan wajib diisi (minimal 3 huruf)' })

  const actor = res.locals.user as AuthUser

  try {
    const opname = await prisma.stockOpname.findUnique({ where: { id } })
    if (!opname) throw new OpnameError('Opname tidak ditemukan', 404)

    const canApprove = actor.permissions.includes('inventory.approve')
    const isCreator = opname.createdById === actor.id && actor.permissions.includes('inventory.manage')
    if (!canApprove && !isCreator) throw new OpnameError('Anda tidak punya izin untuk tindakan ini', 403)

    const result = await prisma.stockOpname.updateMany({
      where: { id, status: { in: ['DRAFT', 'SUBMITTED'] } },
      data: { status: 'CANCELLED', cancelReason: parsed.data.reason },
    })
    if (result.count === 0) throw new OpnameError('Opname ini sudah selesai dan tidak dapat dibatalkan', 409)

    res.json(await prisma.stockOpname.findUniqueOrThrow({ where: { id }, include: detailInclude }))
  } catch (e) {
    return sendError(e, res)
  }
})