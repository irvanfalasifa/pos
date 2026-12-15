import { api } from './api'

export type Supplier = {
  id: number
  name: string
  contactName: string | null
  phone: string | null
  email: string | null
  address: string | null
  notes: string | null
  isActive: boolean
  _count: { purchaseOrders: number }
}

export type PurchaseStatus = 'DRAFT' | 'ORDERED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'CANCELLED'

export type PurchaseRow = {
  id: number
  number: string
  status: PurchaseStatus
  orderDate: string
  expectedDate: string | null
  subtotal: number
  isPaid: boolean
  supplier: { id: number; name: string }
  createdBy: { name: string }
  items: { quantityOrdered: number; quantityReceived: number }[]
}

export type PurchaseItem = {
  id: number
  ingredientId: number
  unitLabel: string
  unitFactor: number
  quantityOrdered: number
  quantityReceived: number
  unitPrice: number
  lineTotal: number
  ingredient: { id: number; name: string; unit: string }
}

export type ReceiptRow = {
  id: number
  number: string
  receivedAt: string
  notes: string | null
  receivedBy: { name: string }
  items: {
    id: number
    quantityReceived: number
    unitCost: number
    purchaseOrderItem: { unitLabel: string; ingredient: { name: string } }
  }[]
}

export type PurchaseDetail = {
  id: number
  number: string
  status: PurchaseStatus
  orderDate: string
  expectedDate: string | null
  subtotal: number
  notes: string | null
  invoiceNumber: string | null
  isPaid: boolean
  paidAt: string | null
  cancelReason: string | null
  supplier: { id: number; name: string }
  createdBy: { name: string }
  items: PurchaseItem[]
  receipts: ReceiptRow[]
}

export type PurchaseInput = {
  supplierId: number
  expectedDate: string | null
  notes: string | null
  items: { ingredientId: number; unitMode: 'PURCHASE' | 'USAGE'; quantity: number; unitPrice: number }[]
}

export type SupplierInput = {
  name: string
  contactName: string | null
  phone: string | null
  email: string | null
  address: string | null
  notes: string | null
}

export const getSuppliers = () => api<Supplier[]>('/suppliers')

export const createSupplier = (data: SupplierInput) =>
  api<Supplier>('/suppliers', { method: 'POST', body: JSON.stringify(data) })

export const updateSupplier = (id: number, data: Partial<SupplierInput> & { isActive?: boolean }) =>
  api<Supplier>(`/suppliers/${id}`, { method: 'PATCH', body: JSON.stringify(data) })

export function getPurchaseOrders(params: { status: string; search: string }) {
  const query = new URLSearchParams()
  if (params.status) query.set('status', params.status)
  if (params.search) query.set('search', params.search)
  return api<PurchaseRow[]>(`/purchase-orders?${query.toString()}`)
}

export const getPurchaseOrder = (id: number) => api<PurchaseDetail>(`/purchase-orders/${id}`)

export const createPurchaseOrder = (data: PurchaseInput) =>
  api<PurchaseDetail>('/purchase-orders', { method: 'POST', body: JSON.stringify(data) })

export const updatePurchaseOrder = (id: number, data: PurchaseInput) =>
  api<PurchaseDetail>(`/purchase-orders/${id}`, { method: 'PUT', body: JSON.stringify(data) })

export const sendPurchaseOrder = (id: number) =>
  api<PurchaseDetail>(`/purchase-orders/${id}/send`, { method: 'POST' })

export const cancelPurchaseOrder = (id: number, reason: string) =>
  api<PurchaseDetail>(`/purchase-orders/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) })

export const closePurchaseOrder = (id: number) =>
  api<PurchaseDetail>(`/purchase-orders/${id}/close`, { method: 'POST' })

export const setPurchasePayment = (id: number, data: { isPaid: boolean; invoiceNumber: string | null }) =>
  api<PurchaseDetail>(`/purchase-orders/${id}/payment`, { method: 'POST', body: JSON.stringify(data) })

export const receiveGoods = (
  id: number,
  data: { notes: string | null; items: { purchaseOrderItemId: number; quantity: number; unitCost: number }[] },
) => api<PurchaseDetail>(`/purchase-orders/${id}/receipts`, { method: 'POST', body: JSON.stringify(data) })