import type { Ingredient, MovementType } from '../services/inventory'

export const movementLabel: Record<MovementType, string> = {
  OPENING: 'Stok awal',
  PURCHASE_IN: 'Pembelian',
  MANUAL_IN: 'Stok masuk',
  MANUAL_OUT: 'Stok keluar',
  ADJUSTMENT: 'Koreksi',
  WASTE: 'Waste',
  SALE_USAGE: 'Pemakaian pesanan',
  SALE_RETURN: 'Pengembalian pesanan',
}

type UnitInfo = Pick<Ingredient, 'unit' | 'purchaseUnit' | 'purchaseFactor'>

export function formatQty(qty: number, ing: UnitInfo): string {
  const base = `${qty.toLocaleString('id-ID')} ${ing.unit}`
  if (ing.purchaseUnit && ing.purchaseFactor && Math.abs(qty) >= ing.purchaseFactor) {
    const converted = (qty / ing.purchaseFactor).toLocaleString('id-ID', { maximumFractionDigits: 2 })
    return `${base} (≈ ${converted} ${ing.purchaseUnit})`
  }
  return base
}

export type StockStatus = 'EMPTY' | 'LOW' | 'OK'

export function stockStatus(ing: Pick<Ingredient, 'currentStock' | 'minimumStock'>): StockStatus {
  if (ing.currentStock <= 0) return 'EMPTY'
  if (ing.minimumStock > 0 && ing.currentStock <= ing.minimumStock) return 'LOW'
  return 'OK'
}

export const stockStatusInfo: Record<StockStatus, { label: string; className: string }> = {
  EMPTY: { label: 'Habis', className: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400' },
  LOW: { label: 'Menipis', className: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400' },
  OK: { label: 'Aman', className: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400' },
}

export function formatCost(value: number): string {
  return `Rp ${value.toLocaleString('id-ID', { maximumFractionDigits: 2 })}`
}