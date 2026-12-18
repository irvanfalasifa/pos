import { formatRupiah } from './format'
import type { Promotion } from '../services/promotions'

export const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']

export function describeValue(p: Pick<Promotion, 'type' | 'value' | 'buyQty' | 'getQty' | 'maxDiscount'>): string {
  if (p.type === 'PERCENT') {
    return `${p.value / 100}%${p.maxDiscount ? ` (maks ${formatRupiah(p.maxDiscount)})` : ''}`
  }
  if (p.type === 'FIXED') return formatRupiah(p.value)
  return `Beli ${p.buyQty} gratis ${p.getQty}`
}

const localDate = (iso: string) => new Date(iso).toLocaleDateString('sv-SE')

export function describeSchedule(p: Pick<Promotion, 'startDate' | 'endDate' | 'startTime' | 'endTime' | 'daysOfWeek'>): string {
  const parts: string[] = []
  if (p.startDate || p.endDate) {
    parts.push(`${p.startDate ? localDate(p.startDate) : '…'} s.d. ${p.endDate ? localDate(p.endDate) : '…'}`)
  }
  if (p.startTime && p.endTime) parts.push(`${p.startTime}–${p.endTime}`)
  if (p.daysOfWeek.length > 0 && p.daysOfWeek.length < 7) parts.push(p.daysOfWeek.map((d) => dayNames[d]).join(', '))
  return parts.length > 0 ? parts.join(' · ') : 'Selalu berlaku'
}

export function promoState(p: Promotion): { label: string; className: string } {
  const today = new Date().toLocaleDateString('sv-SE')
  const gray = 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'

  if (!p.isActive) return { label: 'Nonaktif', className: gray }
  if (p.usageLimit !== null && p.usageCount >= p.usageLimit) {
    return { label: 'Kuota habis', className: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400' }
  }
  if (p.endDate && today > localDate(p.endDate)) return { label: 'Berakhir', className: gray }
  if (p.startDate && today < localDate(p.startDate)) {
    return { label: 'Belum mulai', className: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-400' }
  }
  return { label: 'Aktif', className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400' }
}