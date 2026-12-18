import { api } from './api'

export type PromotionType = 'PERCENT' | 'FIXED' | 'BUY_X_GET_Y'

export type Promotion = {
  id: number
  name: string
  code: string | null
  type: PromotionType
  value: number
  buyQty: number
  getQty: number
  maxDiscount: number | null
  minSubtotal: number
  startDate: string | null
  endDate: string | null
  startTime: string | null
  endTime: string | null
  daysOfWeek: number[]
  usageLimit: number | null
  usageCount: number
  stackable: boolean
  isActive: boolean
  products: { id: number; name: string }[]
  categories: { id: number; name: string }[]
}

export type PromotionInput = {
  name: string
  code: string | null
  type: PromotionType
  value: number
  buyQty: number
  getQty: number
  maxDiscount: number | null
  minSubtotal: number
  startDate: string | null
  endDate: string | null
  startTime: string | null
  endTime: string | null
  daysOfWeek: number[]
  usageLimit: number | null
  stackable: boolean
  productIds: number[]
  categoryIds: number[]
}

export type PromoReport = {
  range: { from: string; to: string; days: number }
  totals: {
    discountTotal: number
    promoTotal: number
    manualTotal: number
    promoUses: number
    manualCount: number
    shareOfSales: number
  }
  byPromotion: { key: string; name: string; code: string | null; uses: number; amount: number }[]
  manual: {
    id: number
    number: string
    amount: number
    reason: string | null
    by: string
    approvedBy: string | null
    createdAt: string
  }[]
  manualByStaff: { name: string; count: number; total: number }[]
}

export const getPromotions = () => api<Promotion[]>('/promotions')

export const createPromotion = (data: PromotionInput) =>
  api<Promotion>('/promotions', { method: 'POST', body: JSON.stringify(data) })

export const updatePromotion = (id: number, data: PromotionInput) =>
  api<Promotion>(`/promotions/${id}`, { method: 'PUT', body: JSON.stringify(data) })

export const setPromotionActive = (id: number, isActive: boolean) =>
  api<Promotion>(`/promotions/${id}/active`, { method: 'PATCH', body: JSON.stringify({ isActive }) })

export const getPromoReport = (from: string, to: string) =>
  api<PromoReport>(`/reports/promotions?from=${from}&to=${to}`)