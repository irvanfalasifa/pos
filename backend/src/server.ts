import './config/env.js'
import { createServer } from 'node:http'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import { prisma } from './lib/prisma.js'
import { authRouter } from './modules/auth/auth.routes.js'
import { productsRouter } from './modules/products/products.routes.js'
import { modifiersRouter } from './modules/products/modifiers.routes.js'
import { posRouter } from './modules/pos/pos.routes.js'
import { kdsRouter } from './modules/kds/kds.routes.js'
import { initSocket } from './realtime/socket.js'
import { requireAuth, requirePermission } from './middleware/auth.js'
import { orderActionsRouter } from './modules/pos/orderActions.routes.js'
import { auditRouter } from './modules/audit/audit.routes.js'
import { settingsRouter } from './modules/settings/settings.routes.js'
import { tablesAdminRouter } from './modules/pos/tablesAdmin.routes.js'
import { usersRouter } from './modules/users/users.routes.js'
import { shiftsRouter } from './modules/shifts/shifts.routes.js'
import { reportsRouter } from './modules/reports/reports.routes.js'
import { inventoryRouter } from './modules/inventory/inventory.routes.js'
import { purchasingRouter } from './modules/purchasing/purchasing.routes.js'
import { opnameRouter } from './modules/inventory/opname.routes.js'
import { stockReportsRouter } from './modules/reports/stockReports.routes.js'
import { promotionsRouter } from './modules/promotions/promotions.routes.js'
import { qrAdminRouter } from './modules/qr/qr.admin.routes.js'
import { qrPublicRouter } from './modules/qr/qr.public.routes.js'

const app = express()
// Percaya header proxy hanya bila permintaan datang dari komputer ini (proxy Vite atau reverse proxy di server)
app.set('trust proxy', 'loopback')

app.use(helmet())
app.use(cors({ origin: 'http://localhost:5173', credentials: true }))
app.use(express.json())
app.use(cookieParser())

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', message: 'Backend POS berjalan' })
})

app.use('/api/auth', authRouter)
app.use('/api', productsRouter)
app.use('/api', modifiersRouter)
app.use('/api', posRouter)
app.use('/api', kdsRouter)
app.use('/api', orderActionsRouter)
app.use('/api', auditRouter)
app.use('/api', settingsRouter)
app.use('/api', tablesAdminRouter)
app.use('/api', usersRouter)
app.use('/api', shiftsRouter)
app.use('/api', reportsRouter)
app.use('/api', inventoryRouter)
app.use('/api', purchasingRouter)
app.use('/api', opnameRouter)
app.use('/api', stockReportsRouter)
app.use('/api', promotionsRouter)
app.use('/api', qrAdminRouter)
app.use('/api', qrPublicRouter)

app.get('/api/roles', requireAuth, requirePermission('user.manage'), async (_req, res) => {
  const roles = await prisma.role.findMany({
    include: { permissions: { include: { permission: true } } },
  })
  res.json(roles)
})

app.get('/api/reports/ping', requireAuth, requirePermission('report.view'), (_req, res) => {
  res.json({ message: 'Berhasil: Anda boleh melihat laporan' })
})

const PORT = 4000

// Socket.IO berbagi server HTTP yang sama dengan Express
const httpServer = createServer(app)
initSocket(httpServer)

httpServer.listen(PORT, () => {
  console.log(`Backend berjalan di http://localhost:${PORT}`)
})