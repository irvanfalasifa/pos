import type { OrderStatus, PaymentStatus } from './pos'
import type { Product } from './products'

// Halaman pelanggan memanggil /api lewat alamat yang sama dengan halamannya (diteruskan oleh proxy Vite)
const BASE = '/api/public'

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json' },
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.message ?? 'Terjadi kesalahan. Coba lagi.')
  return data as T
}

export type PublicProduct = Product & { available: boolean }

export type PublicMenu = {
  business: { name: string }
  table: { name: string; area: string }
  categories: { id: number; name: string }[]
  products: PublicProduct[]
}

export type PublicQuote = {
  subtotal: number
  discounts: { name: string; amount: number }[]
  discountTotal: number
  serviceBp: number
  serviceAmount: number
  taxBp: number
  taxAmount: number
  roundingAmount: number
  total: number
}

export type PublicItem = {
  productId: number
  variantId: number | null
  modifierIds: number[]
  quantity: number
  note: string | null
}

export type PublicOrderStatus = {
  number: string
  status: OrderStatus
  paymentStatus: PaymentStatus
  total: number
  cancelReason: string | null
}

export const getPublicMenu = (token: string) => request<PublicMenu>(`/menu/${token}`)

export const getPublicQuote = (token: string, items: PublicItem[]) =>
  request<PublicQuote>(`/quote/${token}`, { method: 'POST', body: JSON.stringify({ items }) })

export const createPublicOrder = (
  token: string,
  data: { items: PublicItem[]; customerName: string | null; note: string | null },
) =>
  request<{ number: string; status: OrderStatus; total: number }>(`/orders/${token}`, {
    method: 'POST',
    body: JSON.stringify(data),
  })

export const getPublicOrderStatus = (token: string, number: string) =>
  request<PublicOrderStatus>(`/orders/${token}/${number}`)