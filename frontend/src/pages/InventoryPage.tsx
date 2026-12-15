import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Boxes, History, Pencil, Plus, Search, SlidersHorizontal } from 'lucide-react'
import Toggle from '../components/Toggle'
import IngredientModal from './inventory/IngredientModal'
import StockModal from './inventory/StockModal'
import HistoryModal from './inventory/HistoryModal'
import RecipesTab from './inventory/RecipesTab'
import { getIngredients, getInventorySummary, setNegativePolicy, updateIngredient } from '../services/inventory'
import type { Ingredient } from '../services/inventory'
import { useAuthStore } from '../stores/authStore'
import { useToastStore } from '../stores/toastStore'
import { formatRupiah } from '../lib/format'
import { formatCost, formatQty, stockStatus, stockStatusInfo } from '../lib/inventoryFormat'
import OpnameTab from './inventory/OpnameTab'

type Tab = 'ingredients' | 'recipes' | 'opname'

export default function InventoryPage() {
  const user = useAuthStore((s) => s.user)
  const push = useToastStore((s) => s.push)
  const queryClient = useQueryClient()

  const canManage = !!user?.permissions.includes('inventory.manage')
  const canPolicy = !!user?.permissions.includes('settings.manage')

  const [tab, setTab] = useState<Tab>('ingredients')
  const [search, setSearch] = useState('')
  const [onlyLow, setOnlyLow] = useState(false)
  const [formFor, setFormFor] = useState<Ingredient | 'new' | null>(null)
  const [stockFor, setStockFor] = useState<Ingredient | null>(null)
  const [historyFor, setHistoryFor] = useState<Ingredient | null>(null)

  const ingredientsQuery = useQuery({ queryKey: ['ingredients'], queryFn: getIngredients, refetchInterval: 30_000 })
  const summaryQuery = useQuery({ queryKey: ['inventory-summary'], queryFn: getInventorySummary, refetchInterval: 30_000 })

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: number; isActive: boolean }) => updateIngredient(id, { isActive }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ingredients'] })
      queryClient.invalidateQueries({ queryKey: ['inventory-summary'] })
    },
    onError: (e) => push('error', e instanceof Error ? e.message : 'Gagal mengubah status'),
  })

  const policyMutation = useMutation({
    mutationFn: (value: boolean) => setNegativePolicy(value),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory-summary'] })
      push('success', 'Kebijakan stok diperbarui')
    },
    onError: (e) => push('error', e instanceof Error ? e.message : 'Gagal menyimpan kebijakan'),
  })

  const summary = summaryQuery.data
  const ingredients = (ingredientsQuery.data ?? []).filter((i) => {
    if (search.trim() && !i.name.toLowerCase().includes(search.trim().toLowerCase())) return false
    if (onlyLow && stockStatus(i) === 'OK') return false
    return true
  })

  const chip = (active: boolean) =>
    `rounded-full px-4 py-1.5 text-sm font-medium transition ${
      active
        ? 'bg-amber-500 text-white shadow-md shadow-amber-500/30'
        : 'border border-slate-200 bg-white text-slate-600 hover:bg-amber-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
    }`

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-white">Inventori</h1>
          <p className="mt-1 text-slate-500 dark:text-slate-400">Bahan baku, stok, dan resep. Stok berkurang otomatis saat dapur mulai menyiapkan pesanan.</p>
        </div>
        {canManage && tab === 'ingredients' && (
          <button
            onClick={() => setFormFor('new')}
            className="flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-amber-500/30 transition hover:bg-amber-600 active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" />
            Bahan Baru
          </button>
        )}
      </div>

      <div className="flex gap-2">
        <button className={chip(tab === 'ingredients')} onClick={() => setTab('ingredients')}>
          Bahan baku
        </button>
        <button className={chip(tab === 'recipes')} onClick={() => setTab('recipes')}>
          Resep
        </button>
        <button className={chip(tab === 'opname')} onClick={() => setTab('opname')}>
          Stock opname
        </button>
      </div>

      {tab === 'opname' ? (
        <OpnameTab />
      ) : tab === 'recipes' ? (
        <RecipesTab canManage={canManage} />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { label: 'Jumlah bahan aktif', value: String(summary?.ingredients ?? '—') },
              { label: 'Stok menipis / habis', value: summary ? `${summary.lowStock} / ${summary.emptyStock}` : '—' },
              { label: 'Nilai persediaan', value: summary ? formatRupiah(summary.value) : '—' },
            ].map((s) => (
              <div key={s.label} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <p className="text-sm text-slate-500 dark:text-slate-400">{s.label}</p>
                <p className="mt-1 text-xl font-bold text-slate-800 dark:text-white">{s.value}</p>
              </div>
            ))}
          </div>

          {canPolicy && summary && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 dark:border-slate-800 dark:bg-slate-900">
              <div>
                <p className="font-medium text-slate-800 dark:text-white">Izinkan stok negatif</p>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Bila mati, dapur tidak bisa memulai pesanan yang bahannya tidak cukup.
                </p>
              </div>
              <Toggle
                checked={summary.allowNegativeStock}
                disabled={policyMutation.isPending}
                onChange={(value) => policyMutation.mutate(value)}
                label="Izinkan stok negatif"
              />
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari bahan baku..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-800 outline-none transition focus:border-amber-500 focus:ring-4 focus:ring-amber-500/20 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
              />
            </div>
            <button className={chip(onlyLow)} onClick={() => setOnlyLow((v) => !v)}>
              Hanya yang menipis
            </button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            {ingredientsQuery.isLoading ? (
              <div className="space-y-px">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-16 animate-pulse bg-slate-100 dark:bg-slate-800/60" />
                ))}
              </div>
            ) : ingredientsQuery.isError ? (
              <p className="p-10 text-center text-sm text-red-600">
                {ingredientsQuery.error instanceof Error ? ingredientsQuery.error.message : 'Gagal memuat bahan baku'}
              </p>
            ) : ingredients.length === 0 ? (
              <div className="flex flex-col items-center p-12 text-center">
                <div className="rounded-2xl bg-amber-100 p-4 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
                  <Boxes className="h-8 w-8" />
                </div>
                <p className="mt-4 font-semibold text-slate-700 dark:text-slate-200">Tidak ada bahan baku</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-200 text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Bahan</th>
                      <th className="px-4 py-3 font-medium">Stok</th>
                      <th className="px-4 py-3 font-medium">Minimum</th>
                      <th className="px-4 py-3 font-medium">Biaya rata-rata</th>
                      <th className="px-4 py-3 font-medium">Status</th>
                      {canManage && <th className="px-4 py-3 font-medium">Aktif</th>}
                      <th className="px-4 py-3 text-right font-medium">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {ingredients.map((i) => {
                      const status = stockStatusInfo[stockStatus(i)]
                      return (
                        <tr key={i.id} className={i.isActive ? '' : 'opacity-60'}>
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-800 dark:text-white">{i.name}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">{i.sku ?? `Satuan: ${i.unit}`}</p>
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-800 dark:text-white">{formatQty(i.currentStock, i)}</td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                            {i.minimumStock > 0 ? `${i.minimumStock.toLocaleString('id-ID')} ${i.unit}` : '—'}
                          </td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                            {i.averageCost > 0 ? `${formatCost(i.averageCost)} / ${i.unit}` : '—'}
                            {i.averageCost > 0 && i.purchaseUnit && i.purchaseFactor && (
                              <span className="block text-xs text-slate-400">{formatCost(i.averageCost * i.purchaseFactor)} / {i.purchaseUnit}</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${status.className}`}>{status.label}</span>
                          </td>
                          {canManage && (
                            <td className="px-4 py-3">
                              <Toggle
                                checked={i.isActive}
                                disabled={toggleMutation.isPending}
                                onChange={(value) => toggleMutation.mutate({ id: i.id, isActive: value })}
                                label={`Bahan ${i.name} aktif`}
                              />
                            </td>
                          )}
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-end gap-1">
                              {canManage && (
                                <button onClick={() => setStockFor(i)} title="Atur stok" aria-label={`Atur stok ${i.name}`} className="rounded-lg p-2 text-slate-500 transition hover:bg-amber-100 hover:text-amber-700 dark:hover:bg-amber-500/15">
                                  <SlidersHorizontal className="h-4 w-4" />
                                </button>
                              )}
                              <button onClick={() => setHistoryFor(i)} title="Riwayat stok" aria-label={`Riwayat ${i.name}`} className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 dark:hover:bg-slate-800">
                                <History className="h-4 w-4" />
                              </button>
                              {canManage && (
                                <button onClick={() => setFormFor(i)} title="Ubah bahan" aria-label={`Ubah ${i.name}`} className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 dark:hover:bg-slate-800">
                                  <Pencil className="h-4 w-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {formFor && (
        <IngredientModal
          key={formFor === 'new' ? 'new' : formFor.id}
          ingredient={formFor === 'new' ? null : formFor}
          onClose={() => setFormFor(null)}
        />
      )}
      {stockFor && <StockModal key={stockFor.id} ingredient={stockFor} onClose={() => setStockFor(null)} />}
      {historyFor && <HistoryModal ingredient={historyFor} onClose={() => setHistoryFor(null)} />}
    </div>
  )
}