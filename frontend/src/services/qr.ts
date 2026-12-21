import { api } from './api'
import type { Order } from './pos'

export type QrTable = {
  id: number
  name: string
  capacity: number
  qrToken: string | null
  qrActive: boolean
  qrCreatedAt: string | null
}

export type QrArea = { id: number; name: string; tables: QrTable[] }
export type QrSettings = { autoConfirm: boolean; publicBaseUrl: string }
export type QrAdminData = { areas: QrArea[]; settings: QrSettings; businessName: string }

export const getQrAdmin = () => api<QrAdminData>('/admin/qr')

export const generateQr = (tableId: number) =>
  api<QrTable>(`/admin/qr/tables/${tableId}/generate`, { method: 'POST' })

export const generateAllQr = () => api<{ created: number }>('/admin/qr/generate-all', { method: 'POST' })

export const setQrActive = (tableId: number, active: boolean) =>
  api<QrTable>(`/admin/qr/tables/${tableId}/active`, { method: 'PATCH', body: JSON.stringify({ active }) })

export const saveQrSettings = (data: { publicBaseUrl: string | null; autoConfirm: boolean }) =>
  api<QrSettings>('/admin/qr/settings', { method: 'PUT', body: JSON.stringify(data) })

export const getQrPending = () => api<Order[]>('/orders/qr-pending')

export const confirmQrOrder = (id: number) =>
  api<{ id: number; number: string }>(`/orders/${id}/confirm-qr`, { method: 'POST' })

export const rejectQrOrder = (id: number, reason: string) =>
  api<{ id: number; number: string }>(`/orders/${id}/reject-qr`, { method: 'POST', body: JSON.stringify({ reason }) })

export function qrUrl(baseUrl: string, token: string): string {
  return `${baseUrl.replace(/\/+$/, '')}/m/${token}`
}