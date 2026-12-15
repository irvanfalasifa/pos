import { Router } from 'express'
import { z } from 'zod'
import { requireAuth, requirePermission } from '../../middleware/auth.js'
import { parseRange } from './reports.service.js'
import { buildInventoryReport, buildProfitReport, buildPurchaseReport } from './stockReports.service.js'

export const stockReportsRouter = Router()

const rangeQuery = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
})

const RANGE_ERROR = 'Rentang tanggal tidak valid (maksimal 366 hari)'
const guard = [requireAuth, requirePermission('report.view')] as const

stockReportsRouter.get('/reports/inventory', ...guard, async (req, res) => {
  const parsed = rangeQuery.safeParse(req.query)
  const range = parsed.success ? parseRange(parsed.data.from, parsed.data.to) : null
  if (!parsed.success || !range) return res.status(400).json({ message: RANGE_ERROR })

  res.json(await buildInventoryReport(range, parsed.data.from, parsed.data.to))
})

stockReportsRouter.get('/reports/purchases', ...guard, async (req, res) => {
  const parsed = rangeQuery.safeParse(req.query)
  const range = parsed.success ? parseRange(parsed.data.from, parsed.data.to) : null
  if (!parsed.success || !range) return res.status(400).json({ message: RANGE_ERROR })

  res.json(await buildPurchaseReport(range, parsed.data.from, parsed.data.to))
})

stockReportsRouter.get('/reports/profit', ...guard, async (req, res) => {
  const parsed = rangeQuery.safeParse(req.query)
  const range = parsed.success ? parseRange(parsed.data.from, parsed.data.to) : null
  if (!parsed.success || !range) return res.status(400).json({ message: RANGE_ERROR })

  res.json(await buildProfitReport(range, parsed.data.from, parsed.data.to))
})