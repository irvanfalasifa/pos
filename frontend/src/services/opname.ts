import { api } from './api'

export type OpnameStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'CANCELLED'

export type OpnameRow = {
  id: number
  code: string
  status: OpnameStatus
  notes: string | null
  createdAt: string
  approvedAt: string | null
  cancelReason: string | null
  createdBy: { name: string }
  approvedBy: { name: string } | null
  items: { physicalQty: number | null }[]
}

export type OpnameItem = {
  id: number
  ingredientId: number
  systemQty: number
  physicalQty: number | null
  ingredient: {
    id: number
    name: string
    unit: string
    purchaseUnit: string | null
    purchaseFactor: number | null
    averageCost: number
  }
}

export type OpnameDetail = Omit<OpnameRow, 'items'> & { createdById: number; items: OpnameItem[] }

export const getOpnames = () => api<OpnameRow[]>('/stock-opnames')
export const getOpname = (id: number) => api<OpnameDetail>(`/stock-opnames/${id}`)

export const createOpname = (notes: string | null) =>
  api<OpnameDetail>('/stock-opnames', { method: 'POST', body: JSON.stringify({ notes }) })

export const saveCounts = (id: number, items: { ingredientId: number; physicalQty: number | null }[]) =>
  api<OpnameDetail>(`/stock-opnames/${id}/counts`, { method: 'PUT', body: JSON.stringify({ items }) })

export const submitOpname = (id: number) => api<OpnameDetail>(`/stock-opnames/${id}/submit`, { method: 'POST' })

export const approveOpname = (id: number, note: string) =>
  api<{ id: number; adjusted: number; valueImpact: number }>(`/stock-opnames/${id}/approve`, {
    method: 'POST',
    body: JSON.stringify({ note }),
  })

export const cancelOpname = (id: number, reason: string) =>
  api<OpnameDetail>(`/stock-opnames/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) })