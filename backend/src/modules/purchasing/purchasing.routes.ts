import { Router } from 'express'
import type { Response } from 'express'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { requireAuth, requirePermission } from '../../middleware/auth.js'
import type { AuthUser } from '../../middleware/auth.js'
import { StockError, applyMovement } from '../inventory/stock.service.js'

export const purchasingRouter = Router()

const viewGuard = [requireAuth, requirePermission('purchase.view')] as const
const manageGuard = [requireAuth, requirePermission('purchase.manage')] as const

class PurchaseError extends Error {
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
  if (e instanceof PurchaseError) return res.status(e.status).json({ message: e.message })
  if (e instanceof StockError) return res.status(e.status).json({ message: e.message, code: e.code })
  if (prismaCode(e) === 'P2002') return res.status(409).json({ message: 'Data dengan nama atau nomor yang sama sudah ada' })
  if (prismaCode(e) === 'P2025') return res.status(404).json({ message: 'Data tidak ditemukan' })
  throw e
}

const sum = (values: number[]) => values.reduce((s, v) => s + v, 0)
const text = (max: number) => z.string().trim().max(max).nullable().optional()
const blank = (value: string | null | undefined) => (value ? value : null)
const MAX_INT = 2_000_000_000

function datePart(d = new Date()) {
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
}

function startOfToday() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d
}

/* ---------------- Pemasok ---------------- */

const supplierSchema = z.object({
  name: z.string().trim().min(1).max(80),
  contactName: text(60),
  phone: text(30),
  email: z.union([z.literal(''), z.string().trim().email().max(100)]).nullable().optional(),
  address: text(200),
  notes: text(300),
})

const supplierInclude = { _count: { select: { purchaseOrders: true } } } as const

purchasingRouter.get('/suppliers', ...viewGuard, async (_req, res) => {
  res.json(await prisma.supplier.findMany({ orderBy: { name: 'asc' }, include: supplierInclude }))
})

purchasingRouter.post('/suppliers', ...manageGuard, async (req, res) => {
  const parsed = supplierSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Data pemasok tidak valid' })
  const d = parsed.data

  try {
    const supplier = await prisma.supplier.create({
      data: {
        name: d.name,
        contactName: blank(d.contactName),
        phone: blank(d.phone),
        email: blank(d.email),
        address: blank(d.address),
        notes: blank(d.notes),
      },
      include: supplierInclude,
    })
    res.status(201).json(supplier)
  } catch (e) {
    return sendError(e, res)
  }
})

const supplierPatch = supplierSchema.partial().extend({ isActive: z.boolean().optional() })

purchasingRouter.patch('/suppliers/:id', ...manageGuard, async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ message: 'ID tidak valid' })

  const parsed = supplierPatch.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Data pemasok tidak valid' })
  const d = parsed.data

  try {
    const supplier = await prisma.supplier.update({
      where: { id },
      data: {
        ...(d.name !== undefined ? { name: d.name } : {}),
        ...(d.contactName !== undefined ? { contactName: blank(d.contactName) } : {}),
        ...(d.phone !== undefined ? { phone: blank(d.phone) } : {}),
        ...(d.email !== undefined ? { email: blank(d.email) } : {}),
        ...(d.address !== undefined ? { address: blank(d.address) } : {}),
        ...(d.notes !== undefined ? { notes: blank(d.notes) } : {}),
        ...(d.isActive !== undefined ? { isActive: d.isActive } : {}),
      },
      include: supplierInclude,
    })
    res.json(supplier)
  } catch (e) {
    return sendError(e, res)
  }
})

/* ---------------- Purchase Order ---------------- */

const poItemSchema = z.object({
  ingredientId: z.number().int().positive(),
  unitMode: z.enum(['PURCHASE', 'USAGE']),
  quantity: z.number().int().min(1).max(1_000_000),
  unitPrice: z.number().int().min(0).max(100_000_000),
})

const poSchema = z.object({
  supplierId: z.number().int().positive(),
  expectedDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  notes: text(300),
  items: z.array(poItemSchema).min(1).max(50),
})

type PoInput = z.infer<typeof poSchema>

const detailInclude = {
  supplier: { select: { id: true, name: true } },
  createdBy: { select: { name: true } },
  items: {
    orderBy: { id: 'asc' },
    include: { ingredient: { select: { id: true, name: true, unit: true } } },
  },
  receipts: {
    orderBy: { id: 'desc' },
    include: {
      receivedBy: { select: { name: true } },
      items: {
        include: {
          purchaseOrderItem: { select: { unitLabel: true, ingredient: { select: { name: true } } } },
        },
      },
    },
  },
} as const

async function validateSupplier(supplierId: number) {
  const supplier = await prisma.supplier.findUnique({ where: { id: supplierId } })
  if (!supplier || !supplier.isActive) throw new PurchaseError('Pemasok tidak ditemukan atau sudah nonaktif')
}

// Satuan dan faktor konversi disalin ke PO, jadi perubahan bahan di kemudian hari tidak memengaruhinya
async function buildItems(items: PoInput['items']) {
  if (new Set(items.map((i) => i.ingredientId)).size !== items.length) {
    throw new PurchaseError('Satu bahan hanya boleh muncul sekali dalam satu PO')
  }

  const ingredients = await prisma.ingredient.findMany({ where: { id: { in: items.map((i) => i.ingredientId) } } })
  const byId = new Map(ingredients.map((i) => [i.id, i]))

  const built = items.map((i) => {
    const ing = byId.get(i.ingredientId)
    if (!ing) throw new PurchaseError('Ada bahan baku yang tidak ditemukan')

    let unitLabel = ing.unit
    let unitFactor = 1
    if (i.unitMode === 'PURCHASE') {
      if (!ing.purchaseUnit || !ing.purchaseFactor) throw new PurchaseError(`${ing.name} belum punya satuan beli`)
      unitLabel = ing.purchaseUnit
      unitFactor = ing.purchaseFactor
    }

    const lineTotal = i.quantity * i.unitPrice
    if (lineTotal > MAX_INT) throw new PurchaseError(`Nilai baris ${ing.name} terlalu besar`)

    return {
      ingredientId: i.ingredientId,
      unitLabel,
      unitFactor,
      quantityOrdered: i.quantity,
      unitPrice: i.unitPrice,
      lineTotal,
    }
  })

  if (sum(built.map((b) => b.lineTotal)) > MAX_INT) throw new PurchaseError('Total PO terlalu besar')
  return built
}

const listQuery = z.object({
  status: z.enum(['DRAFT', 'ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED']).optional(),
  supplierId: z.coerce.number().int().positive().optional(),
  search: z.string().trim().max(40).optional(),
})

purchasingRouter.get('/purchase-orders', ...viewGuard, async (req, res) => {
  const parsed = listQuery.safeParse(req.query)
  if (!parsed.success) return res.status(400).json({ message: 'Filter tidak valid' })
  const { status, supplierId, search } = parsed.data

  const orders = await prisma.purchaseOrder.findMany({
    where: {
      ...(status ? { status } : {}),
      ...(supplierId ? { supplierId } : {}),
      ...(search ? { number: { contains: search, mode: 'insensitive' as const } } : {}),
    },
    orderBy: { id: 'desc' },
    take: 200,
    include: {
      supplier: { select: { id: true, name: true } },
      createdBy: { select: { name: true } },
      items: { select: { quantityOrdered: true, quantityReceived: true } },
    },
  })
  res.json(orders)
})

purchasingRouter.get('/purchase-orders/:id', ...viewGuard, async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ message: 'ID tidak valid' })

  const po = await prisma.purchaseOrder.findUnique({ where: { id }, include: detailInclude })
  if (!po) return res.status(404).json({ message: 'PO tidak ditemukan' })
  res.json(po)
})

purchasingRouter.post('/purchase-orders', ...manageGuard, async (req, res) => {
  const parsed = poSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Data PO tidak valid' })

  const actor = res.locals.user as AuthUser
  const d = parsed.data

  try {
    await validateSupplier(d.supplierId)
    const items = await buildItems(d.items)
    const subtotal = sum(items.map((i) => i.lineTotal))

    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const po = await prisma.$transaction(async (tx) => {
          const count = await tx.purchaseOrder.count({ where: { createdAt: { gte: startOfToday() } } })
          const number = `PO-${datePart()}-${String(count + 1).padStart(4, '0')}`

          return tx.purchaseOrder.create({
            data: {
              number,
              supplierId: d.supplierId,
              expectedDate: d.expectedDate ? new Date(`${d.expectedDate}T00:00:00`) : null,
              notes: blank(d.notes),
              subtotal,
              createdById: actor.id,
              items: { create: items },
            },
            include: detailInclude,
          })
        })
        return res.status(201).json(po)
      } catch (e) {
        if (prismaCode(e) === 'P2002' && attempt < 4) continue
        throw e
      }
    }

    throw new PurchaseError('Gagal membuat nomor PO, silakan coba lagi')
  } catch (e) {
    return sendError(e, res)
  }
})

purchasingRouter.put('/purchase-orders/:id', ...manageGuard, async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ message: 'ID tidak valid' })

  const parsed = poSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Data PO tidak valid' })
  const d = parsed.data

  try {
    await validateSupplier(d.supplierId)
    const items = await buildItems(d.items)
    const subtotal = sum(items.map((i) => i.lineTotal))

    const po = await prisma.$transaction(async (tx) => {
      const existing = await tx.purchaseOrder.findUnique({ where: { id } })
      if (!existing) throw new PurchaseError('PO tidak ditemukan', 404)
      if (existing.status !== 'DRAFT') throw new PurchaseError('Hanya PO berstatus draf yang dapat diubah')

      await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: id } })

      return tx.purchaseOrder.update({
        where: { id },
        data: {
          supplierId: d.supplierId,
          expectedDate: d.expectedDate ? new Date(`${d.expectedDate}T00:00:00`) : null,
          notes: blank(d.notes),
          subtotal,
          items: { create: items },
        },
        include: detailInclude,
      })
    })
    res.json(po)
  } catch (e) {
    return sendError(e, res)
  }
})

purchasingRouter.post('/purchase-orders/:id/send', ...manageGuard, async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ message: 'ID tidak valid' })

  const result = await prisma.purchaseOrder.updateMany({ where: { id, status: 'DRAFT' }, data: { status: 'ORDERED' } })
  if (result.count === 0) return res.status(409).json({ message: 'PO ini bukan berstatus draf' })

  res.json(await prisma.purchaseOrder.findUniqueOrThrow({ where: { id }, include: detailInclude }))
})

purchasingRouter.post('/purchase-orders/:id/cancel', ...manageGuard, async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ message: 'ID tidak valid' })

  const parsed = z.object({ reason: z.string().trim().min(3).max(200) }).safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Alasan pembatalan wajib diisi (minimal 3 huruf)' })

  // Hanya PO yang belum menerima barang yang bisa dibatalkan
  const result = await prisma.purchaseOrder.updateMany({
    where: { id, status: { in: ['DRAFT', 'ORDERED'] } },
    data: { status: 'CANCELLED', cancelReason: parsed.data.reason },
  })
  if (result.count === 0) {
    return res.status(409).json({ message: 'PO ini tidak dapat dibatalkan (mungkin sudah menerima barang)' })
  }

  res.json(await prisma.purchaseOrder.findUniqueOrThrow({ where: { id }, include: detailInclude }))
})

// Menutup PO yang diterima sebagian: sisa pesanan dianggap tidak akan dikirim
purchasingRouter.post('/purchase-orders/:id/close', ...manageGuard, async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ message: 'ID tidak valid' })

  const result = await prisma.purchaseOrder.updateMany({
    where: { id, status: 'PARTIALLY_RECEIVED' },
    data: { status: 'RECEIVED' },
  })
  if (result.count === 0) return res.status(409).json({ message: 'Hanya PO yang diterima sebagian yang bisa ditutup' })

  res.json(await prisma.purchaseOrder.findUniqueOrThrow({ where: { id }, include: detailInclude }))
})

const paymentSchema = z.object({
  isPaid: z.boolean(),
  invoiceNumber: text(60),
})

purchasingRouter.post('/purchase-orders/:id/payment', ...manageGuard, async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ message: 'ID tidak valid' })

  const parsed = paymentSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Data pembayaran tidak valid' })

  const po = await prisma.purchaseOrder.findUnique({ where: { id } })
  if (!po) return res.status(404).json({ message: 'PO tidak ditemukan' })
  if (po.status === 'DRAFT' || po.status === 'CANCELLED') {
    return res.status(400).json({ message: 'Status pembayaran hanya untuk PO yang sudah dipesan' })
  }

  const updated = await prisma.purchaseOrder.update({
    where: { id },
    data: {
      isPaid: parsed.data.isPaid,
      paidAt: parsed.data.isPaid ? new Date() : null,
      ...(parsed.data.invoiceNumber !== undefined ? { invoiceNumber: blank(parsed.data.invoiceNumber) } : {}),
    },
    include: detailInclude,
  })
  res.json(updated)
})

/* ---------------- Penerimaan barang ---------------- */

const receiptSchema = z.object({
  notes: text(300),
  items: z
    .array(
      z.object({
        purchaseOrderItemId: z.number().int().positive(),
        quantity: z.number().int().min(0).max(1_000_000),
        unitCost: z.number().int().min(0).max(100_000_000).nullable().optional(),
      }),
    )
    .min(1)
    .max(50),
})

purchasingRouter.post('/purchase-orders/:id/receipts', ...manageGuard, async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ message: 'ID tidak valid' })

  const parsed = receiptSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Data penerimaan tidak valid' })

  const lines = parsed.data.items.filter((i) => i.quantity > 0)
  if (lines.length === 0) return res.status(400).json({ message: 'Isi jumlah barang yang diterima' })

  const actor = res.locals.user as AuthUser

  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const po = await prisma.$transaction(async (tx) => {
          const order = await tx.purchaseOrder.findUnique({
            where: { id },
            include: {
              supplier: { select: { name: true } },
              items: { include: { ingredient: { select: { name: true } } } },
            },
          })
          if (!order) throw new PurchaseError('PO tidak ditemukan', 404)
          if (order.status !== 'ORDERED' && order.status !== 'PARTIALLY_RECEIVED') {
            throw new PurchaseError('PO ini tidak sedang menunggu penerimaan barang')
          }

          const itemById = new Map(order.items.map((i) => [i.id, i]))
          const seen = new Set<number>()

          for (const line of lines) {
            const item = itemById.get(line.purchaseOrderItemId)
            if (!item) throw new PurchaseError('Ada baris yang bukan bagian dari PO ini')
            if (seen.has(item.id)) throw new PurchaseError('Satu baris hanya boleh muncul sekali')
            seen.add(item.id)

            const remaining = item.quantityOrdered - item.quantityReceived
            if (line.quantity > remaining) {
              throw new PurchaseError(
                `Jumlah diterima untuk ${item.ingredient.name} melebihi sisa pesanan (${remaining} ${item.unitLabel})`,
              )
            }
          }

          const count = await tx.goodsReceipt.count({ where: { receivedAt: { gte: startOfToday() } } })
          const number = `GR-${datePart()}-${String(count + 1).padStart(4, '0')}`

          const receipt = await tx.goodsReceipt.create({
            data: {
              number,
              purchaseOrderId: id,
              receivedById: actor.id,
              notes: blank(parsed.data.notes),
              items: {
                create: lines.map((l) => ({
                  purchaseOrderItemId: l.purchaseOrderItemId,
                  quantityReceived: l.quantity,
                  unitCost: l.unitCost ?? itemById.get(l.purchaseOrderItemId)?.unitPrice ?? 0,
                })),
              },
            },
          })

          for (const line of lines) {
            const item = itemById.get(line.purchaseOrderItemId)
            if (!item) continue
            const unitCost = line.unitCost ?? item.unitPrice

            // Penambahan bersyarat: gagal bila ada penerimaan lain yang baru saja masuk
            const updated = await tx.purchaseOrderItem.updateMany({
              where: { id: item.id, quantityReceived: { lte: item.quantityOrdered - line.quantity } },
              data: { quantityReceived: { increment: line.quantity } },
            })
            if (updated.count === 0) throw new PurchaseError('Data penerimaan baru saja berubah, muat ulang dan coba lagi', 409)

            // Stok bertambah sebesar jumlah aktual, dan biaya rata-rata ikut diperbarui
            await applyMovement(tx, {
              ingredientId: item.ingredientId,
              type: 'PURCHASE_IN',
              quantityIn: line.quantity * item.unitFactor,
              unitCost: unitCost / item.unitFactor,
              reason: `Penerimaan ${number} · ${order.supplier.name}`,
              referenceType: 'GoodsReceipt',
              referenceId: receipt.id,
              userId: actor.id,
              allowNegative: false,
            })
          }

          const refreshed = await tx.purchaseOrderItem.findMany({ where: { purchaseOrderId: id } })
          const complete = refreshed.every((i) => i.quantityReceived >= i.quantityOrdered)

          return tx.purchaseOrder.update({
            where: { id },
            data: { status: complete ? 'RECEIVED' : 'PARTIALLY_RECEIVED' },
            include: detailInclude,
          })
        })
        return res.status(201).json(po)
      } catch (e) {
        if (prismaCode(e) === 'P2002' && attempt < 4) continue
        throw e
      }
    }

    throw new PurchaseError('Gagal membuat nomor penerimaan, silakan coba lagi')
  } catch (e) {
    return sendError(e, res)
  }
})