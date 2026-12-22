import { CORS_ORIGINS, PORT, TRUST_PROXY } from './config/env.js'
import { createServer } from 'node:http'
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import cookieParser from 'cookie-parser'
import { rateLimit } from 'express-rate-limit'
import { authRouter } from './modules/auth/auth.routes.js'
import { productsRouter } from './modules/products/products.routes.js'
import { modifiersRouter } from './modules/products/modifiers.routes.js'
import { posRouter } from './modules/pos/pos.routes.js'
import { kdsRouter } from './modules/kds/kds.routes.js'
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
import { initSocket } from './realtime/socket.js'
import { errorHandler, noStore, notFoundHandler, originGuard, requestLogger } from './middleware/security.js'
import { checkDemoAccounts } from './config/startupChecks.js'

const app = express()

// Percaya header proxy hanya dari sumber yang ditentukan di .env
app.set('trust proxy', TRUST_PROXY)

app.use(helmet())
app.use(cors({ origin: CORS_ORIGINS, credentials: true }))
app.use(requestLogger)
app.use(express.json({ limit: '100kb' }))
app.use(cookieParser())

// Batas umum cukup longgar karena semua perangkat restoran bisa berbagi satu alamat IP
const apiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 1200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Terlalu banyak permintaan. Coba lagi sebentar.' },
})

const loginLimiter = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Terlalu banyak percobaan login. Coba lagi sebentar.' },
})

app.use('/api', noStore)
app.use('/api', apiLimiter)
app.use('/api/auth/login', loginLimiter)
app.use('/api', originGuard)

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

app.use('/api', notFoundHandler)
app.use(errorHandler)

process.on('unhandledRejection', (reason) => {
  console.error(`${new Date().toISOString()} unhandledRejection`, reason)
})

process.on('uncaughtException', (error) => {
  console.error(`${new Date().toISOString()} uncaughtException`, error)
  process.exit(1)
})

await checkDemoAccounts()

// Socket.IO berbagi server HTTP yang sama dengan Express
const httpServer = createServer(app)
initSocket(httpServer)

httpServer.listen(PORT, () => {
  console.log(`Backend berjalan di http://localhost:${PORT}`)
})