import type { PurchaseStatus } from '../services/purchasing'
import type { OpnameStatus } from '../services/opname'

export const purchaseStatusInfo: Record<PurchaseStatus, { label: string; className: string }> = {
  DRAFT: { label: 'Draf', className: 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300' },
  ORDERED: { label: 'Dipesan', className: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400' },
  PARTIALLY_RECEIVED: {
    label: 'Diterima sebagian',
    className: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400',
  },
  RECEIVED: { label: 'Diterima', className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400' },
  CANCELLED: { label: 'Dibatalkan', className: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400' },
}

export const opnameStatusInfo: Record<OpnameStatus, { label: string; className: string }> = {
  DRAFT: { label: 'Menghitung', className: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400' },
  SUBMITTED: {
    label: 'Menunggu persetujuan',
    className: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400',
  },
  APPROVED: { label: 'Disetujui', className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400' },
  CANCELLED: { label: 'Dibatalkan', className: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400' },
}

export function shortDate(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })
}