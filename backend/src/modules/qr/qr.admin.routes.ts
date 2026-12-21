import { Router } from 'express'
import type { Response } from 'express'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { requireAuth, requirePermission } from '../../middleware/auth.js'
import type { AuthUser } from '../../middleware/auth.js'
import { auditData } from '../audit/audit.service.js'
import { getSettings } from '../settings/settings.service.js'
import { emitOrdersChanged, emitTablesChanged } from '../../realtime/socket.js'
import { orderInclude } from '../pos/pos.routes.js'
import { getQrSettings, newToken } from './qr.service.js'

export const qrAdminRouter = Router()

const guard = [requireAuth, requirePermission('qr.manage')] as const

class QrError extends Error {
  status: number

  constructor(message: string, status = 400) {
    super(message)
    this.status = status
  }
}

function parseId(value: unknown): number | null {
  const n = Number(value)
  return Number.isInteger(n) && n > 0 ? n : null
}

function sendError(e: unknown, res: Response) {
  if (e instanceof QrError) return res.status(e.status).json({ message: e.message })
  throw e
}

/* ---------------- Pengelolaan QR (admin) ---------------- */

qrAdminRouter.get('/admin/qr', ...guard, async (_req, res) => {
  const [areas, settings, business] = await Promise.all([
    prisma.area.findMany({
      orderBy: { id: 'asc' },
      include: {
        tables: {
          where: { isActive: true },
          orderBy: { name: 'asc' },
          select: { id: true, name: true, capacity: true, qrToken: true, qrActive: true, qrCreatedAt: true },
        },
      },
    }),
    getQrSettings(),
    getSettings(),
  ])

  res.json({ areas, settings, businessName: business.businessName })
})

// Membuat QR baru, atau mengganti token lama (kode lama langsung tidak berlaku)
qrAdminRouter.post('/admin/qr/tables/:id/generate', ...guard, async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ message: 'ID tidak valid' })

  const actor = res.locals.user as AuthUser

  try {
    const table = await prisma.$transaction(async (tx) => {
      const existing = await tx.restaurantTable.findFirst({ where: { id, isActive: true } })
      if (!existing) throw new QrError('Meja tidak ditemukan', 404)

      const updated = await tx.restaurantTable.update({
        where: { id },
        data: { qrToken: newToken(), qrActive: true, qrCreatedAt: new Date() },
        select: { id: true, name: true, capacity: true, qrToken: true, qrActive: true, qrCreatedAt: true },
      })

      await tx.auditLog.create({
        data: auditData({
          userId: actor.id,
          action: 'QR_GENERATED',
          entityType: 'Table',
          entityId: id,
          afterData: { name: existing.name, replaced: existing.qrToken !== null },
        }),
      })
      return updated
    })
    res.json(table)
  } catch (e) {
    return sendError(e, res)
  }
})

qrAdminRouter.post('/admin/qr/generate-all', ...guard, async (_req, res) => {
  const actor = res.locals.user as AuthUser

  const tables = await prisma.restaurantTable.findMany({
    where: { isActive: true, qrToken: null },
    select: { id: true },
  })

  await prisma.$transaction(async (tx) => {
    for (const t of tables) {
      await tx.restaurantTable.update({
        where: { id: t.id },
        data: { qrToken: newToken(), qrActive: true, qrCreatedAt: new Date() },
      })
    }
    if (tables.length > 0) {
      await tx.auditLog.create({
        data: auditData({
          userId: actor.id,
          action: 'QR_GENERATED',
          entityType: 'Table',
          entityId: 0,
          afterData: { name: 'Semua meja', created: tables.length },
        }),
      })
    }
  })

  res.json({ created: tables.length })
})

qrAdminRouter.patch('/admin/qr/tables/:id/active', ...guard, async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ message: 'ID tidak valid' })

  const parsed = z.object({ active: z.boolean() }).safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Data tidak valid' })

  const actor = res.locals.user as AuthUser

  try {
    const table = await prisma.$transaction(async (tx) => {
      const existing = await tx.restaurantTable.findFirst({ where: { id, isActive: true, qrToken: { not: null } } })
      if (!existing) throw new QrError('Meja ini belum punya QR Code', 404)

      const updated = await tx.restaurantTable.update({
        where: { id },
        data: { qrActive: parsed.data.active },
        select: { id: true, name: true, capacity: true, qrToken: true, qrActive: true, qrCreatedAt: true },
      })

      await tx.auditLog.create({
        data: auditData({
          userId: actor.id,
          action: 'QR_STATUS_CHANGED',
          entityType: 'Table',
          entityId: id,
          beforeData: { name: existing.name, active: existing.qrActive },
          afterData: { name: existing.name, active: parsed.data.active },
        }),
      })
      return updated
    })
    res.json(table)
  } catch (e) {
    return sendError(e, res)
  }
})

const settingsSchema = z.object({
  publicBaseUrl: z.string().trim().max(200).nullable().optional(),
  autoConfirm: z.boolean(),
})

qrAdminRouter.put('/admin/qr/settings', ...guard, async (req, res) => {
  const parsed = settingsSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Pengaturan tidak valid' })

  let baseUrl = parsed.data.publicBaseUrl ?? ''
  if (baseUrl) {
    try {
      const url = new URL(baseUrl)
      if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('protocol')
      baseUrl = baseUrl.replace(/\/+$/, '')
    } catch {
      return res.status(400).json({ message: 'Alamat tidak valid. Contoh: http://192.168.1.20:5173' })
    }
  }

  const actor = res.locals.user as AuthUser
  const before = await getQrSettings()
  const autoValue = parsed.data.autoConfirm ? '1' : '0'

  await prisma.$transaction(async (tx) => {
    await tx.setting.upsert({ where: { key: 'public_base_url' }, update: { value: baseUrl }, create: { key: 'public_base_url', value: baseUrl } })
    await tx.setting.upsert({ where: { key: 'qr_auto_confirm' }, update: { value: autoValue }, create: { key: 'qr_auto_confirm', value: autoValue } })

    await tx.auditLog.create({
      data: auditData({
        userId: actor.id,
        action: 'SETTINGS_UPDATED',
        entityType: 'Settings',
        entityId: 0,
        beforeData: { public_base_url: before.publicBaseUrl, qr_auto_confirm: before.autoConfirm ? '1' : '0' },
        afterData: { public_base_url: baseUrl, qr_auto_confirm: autoValue },
      }),
    })
  })

  res.json(await getQrSettings())
})

/* ---------------- Konfirmasi pesanan QR (staf) ---------------- */

qrAdminRouter.get('/orders/qr-pending', requireAuth, requirePermission('order.view'), async (_req, res) => {
  const orders = await prisma.order.findMany({
    where: { type: 'QR_TABLE', status: 'DRAFT' },
    orderBy: { createdAt: 'asc' },
    include: orderInclude,
  })
  res.json(orders)
})

qrAdminRouter.post('/orders/:id/confirm-qr', requireAuth, requirePermission('order.create'), async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ message: 'ID tidak valid' })

  const user = res.locals.user as AuthUser

  try {
    const order = await prisma.$transaction(async (tx) => {
      const result = await tx.order.updateMany({
        where: { id, status: 'DRAFT', type: 'QR_TABLE' },
        data: { status: 'PLACED' },
      })
      if (result.count === 0) throw new QrError('Pesanan ini sudah dikonfirmasi atau ditolak', 409)

      await tx.orderStatusLog.create({
        data: { orderId: id, fromStatus: 'DRAFT', toStatus: 'PLACED', userId: user.id },
      })

      const confirmed = await tx.order.findUniqueOrThrow({
        where: { id },
        select: { id: true, number: true, status: true, tableId: true },
      })

      // Meja baru dianggap terisi setelah pesanan dikonfirmasi
      if (confirmed.tableId) {
        const table = await tx.restaurantTable.findUniqueOrThrow({ where: { id: confirmed.tableId } })
        await tx.restaurantTable.update({
          where: { id: table.id },
          data: { status: 'OCCUPIED', occupiedSince: table.occupiedSince ?? new Date() },
        })
      }

      return confirmed
    })

    emitOrdersChanged({ id, number: order.number, status: order.status, reason: 'status' })
    if (order.tableId) emitTablesChanged()
    res.json({ id, number: order.number, status: order.status })
  } catch (e) {
    return sendError(e, res)
  }
})

qrAdminRouter.post('/orders/:id/reject-qr', requireAuth, requirePermission('order.create'), async (req, res) => {
  const id = parseId(req.params.id)
  if (!id) return res.status(400).json({ message: 'ID tidak valid' })

  const parsed = z.object({ reason: z.string().trim().min(3).max(200) }).safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Alasan penolakan wajib diisi (minimal 3 huruf)' })

  const user = res.locals.user as AuthUser

  try {
    const order = await prisma.$transaction(async (tx) => {
      const result = await tx.order.updateMany({
        where: { id, status: 'DRAFT', type: 'QR_TABLE' },
        data: { status: 'CANCELLED', cancelReason: parsed.data.reason, cancelledAt: new Date() },
      })
      if (result.count === 0) throw new QrError('Pesanan ini sudah dikonfirmasi atau ditolak', 409)

      await tx.orderStatusLog.create({
        data: { orderId: id, fromStatus: 'DRAFT', toStatus: 'CANCELLED', userId: user.id },
      })

      // Kuota promo yang sempat terpakai dikembalikan
      const uses = await tx.orderDiscount.findMany({
        where: { orderId: id, kind: 'PROMOTION', promotionId: { not: null } },
        select: { promotionId: true },
      })
      for (const use of uses) {
        if (use.promotionId !== null) {
          await tx.promotion.updateMany({
            where: { id: use.promotionId, usageCount: { gt: 0 } },
            data: { usageCount: { decrement: 1 } },
          })
        }
      }

      return tx.order.findUniqueOrThrow({ where: { id }, select: { number: true } })
    })

    emitOrdersChanged({ id, number: order.number, status: 'CANCELLED', reason: 'cancelled' })
    res.json({ id, number: order.number, status: 'CANCELLED' })
  } catch (e) {
    return sendError(e, res)
  }
})