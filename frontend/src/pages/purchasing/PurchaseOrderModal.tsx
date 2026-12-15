import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Plus, Trash2, Wand2 } from 'lucide-react'
import Modal from '../../components/Modal'
import { getIngredients } from '../../services/inventory'
import type { Ingredient } from '../../services/inventory'
import { createPurchaseOrder, getSuppliers, updatePurchaseOrder } from '../../services/purchasing'
import type { PurchaseDetail, PurchaseInput } from '../../services/purchasing'
import { useToastStore } from '../../stores/toastStore'
import { formatRupiah } from '../../lib/format'

const fieldClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition focus:border-amber-500 focus:ring-4 focus:ring-amber-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white'
const labelClass = 'mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300'

type Mode = 'PURCHASE' | 'USAGE'
type Row = { key: number; ingredientId: string; unitMode: Mode; quantity: string; unitPrice: string }

let rowKey = 0

function defaultMode(ing: Ingredient | undefined): Mode {
  return ing?.purchaseUnit && ing.purchaseFactor ? 'PURCHASE' : 'USAGE'
}

// Harga acuan per satuan pesan, dari biaya rata-rata bahan
function suggestedPrice(ing: Ingredient | undefined, mode: Mode): number {
  if (!ing) return 0
  const factor = mode === 'PURCHASE' && ing.purchaseFactor ? ing.purchaseFactor : 1
  return Math.round(ing.averageCost * factor)
}

export default function PurchaseOrderModal({
  po,
  onClose,
  onSaved,
}: {
  po: PurchaseDetail | null
  onClose: () => void
  onSaved: (po: PurchaseDetail) => void
}) {
  const queryClient = useQueryClient()
  const push = useToastStore((s) => s.push)

  const suppliersQuery = useQuery({ queryKey: ['suppliers'], queryFn: getSuppliers })
  const ingredientsQuery = useQuery({ queryKey: ['ingredients'], queryFn: getIngredients })
  const suppliers = (suppliersQuery.data ?? []).filter((s) => s.isActive || s.id === po?.supplier.id)
  const ingredients = ingredientsQuery.data ?? []

  const [supplierId, setSupplierId] = useState(po ? String(po.supplier.id) : '')
  const [expectedDate, setExpectedDate] = useState(po?.expectedDate ? po.expectedDate.slice(0, 10) : '')
  const [notes, setNotes] = useState(po?.notes ?? '')
  const [rows, setRows] = useState<Row[]>(
    po?.items.map((i) => ({
      key: rowKey++,
      ingredientId: String(i.ingredientId),
      unitMode: i.unitFactor > 1 ? 'PURCHASE' : 'USAGE',
      quantity: String(i.quantityOrdered),
      unitPrice: String(i.unitPrice),
    })) ?? [],
  )
  const [error, setError] = useState('')

  const mutation = useMutation({
    mutationFn: (data: PurchaseInput) => (po ? updatePurchaseOrder(po.id, data) : createPurchaseOrder(data)),
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ['purchase-orders'] })
      queryClient.invalidateQueries({ queryKey: ['purchase-order', saved.id] })
      push('success', po ? 'PO diperbarui' : `PO ${saved.number} dibuat sebagai draf`)
      onSaved(saved)
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Gagal menyimpan PO'),
  })

  function update(key: number, patch: Partial<Row>) {
    setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  }

  function pickIngredient(key: number, ingredientId: string) {
    const ing = ingredients.find((i) => String(i.id) === ingredientId)
    const mode = defaultMode(ing)
    update(key, { ingredientId, unitMode: mode, unitPrice: ing ? String(suggestedPrice(ing, mode)) : '' })
  }

  function pickMode(key: number, mode: Mode) {
    const row = rows.find((r) => r.key === key)
    const ing = ingredients.find((i) => String(i.id) === row?.ingredientId)
    update(key, { unitMode: mode, unitPrice: ing ? String(suggestedPrice(ing, mode)) : '' })
  }

  // Menambahkan bahan yang menipis dengan jumlah saran: cukup untuk 2x stok minimum
  function fillFromLowStock() {
    const present = new Set(rows.map((r) => r.ingredientId))
    const low = ingredients.filter(
      (i) => i.isActive && i.minimumStock > 0 && i.currentStock <= i.minimumStock && !present.has(String(i.id)),
    )

    if (low.length === 0) {
      push('success', 'Tidak ada bahan menipis yang belum masuk daftar')
      return
    }

    const added: Row[] = low.map((i) => {
      const need = Math.max(1, i.minimumStock * 2 - i.currentStock)
      const mode = defaultMode(i)
      const quantity = mode === 'PURCHASE' && i.purchaseFactor ? Math.max(1, Math.ceil(need / i.purchaseFactor)) : need
      return {
        key: rowKey++,
        ingredientId: String(i.id),
        unitMode: mode,
        quantity: String(quantity),
        unitPrice: String(suggestedPrice(i, mode)),
      }
    })
    setRows((list) => [...list, ...added])
  }

  const total = rows.reduce((s, r) => s + (Number(r.quantity) || 0) * (Number(r.unitPrice) || 0), 0)

  function handleSubmit() {
    setError('')
    if (!supplierId) return setError('Pilih pemasok')
    if (rows.length === 0) return setError('Tambahkan minimal satu bahan')

    const items: PurchaseInput['items'] = []
    for (const r of rows) {
      const quantity = Number(r.quantity)
      const unitPrice = Number(r.unitPrice)
      if (!r.ingredientId) return setError('Pilih bahan di setiap baris')
      if (!Number.isInteger(quantity) || quantity < 1) return setError('Jumlah harus bilangan bulat minimal 1')
      if (!Number.isInteger(unitPrice) || unitPrice < 0) return setError('Harga harus bilangan bulat, minimal 0')
      items.push({ ingredientId: Number(r.ingredientId), unitMode: r.unitMode, quantity, unitPrice })
    }

    mutation.mutate({
      supplierId: Number(supplierId),
      expectedDate: expectedDate || null,
      notes: notes.trim() || null,
      items,
    })
  }

  return (
    <Modal title={po ? `Ubah ${po.number}` : 'Purchase Order Baru'} onClose={onClose} wide>
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="po-supplier">Pemasok</label>
            <select id="po-supplier" className={fieldClass} value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">Pilih pemasok...</option>
              {suppliers.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="po-date">Perkiraan tiba (opsional)</label>
            <input id="po-date" type="date" className={fieldClass} value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
          </div>
        </div>

        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">Bahan yang dipesan</p>
            <button
              type="button"
              onClick={fillFromLowStock}
              className="flex items-center gap-1.5 rounded-lg bg-amber-100 px-3 py-1.5 text-sm font-medium text-amber-800 transition hover:bg-amber-200 dark:bg-amber-500/15 dark:text-amber-300"
            >
              <Wand2 className="h-4 w-4" />
              Isi dari stok menipis
            </button>
          </div>

          <div className="space-y-3">
            {rows.map((r) => {
              const ing = ingredients.find((i) => String(i.id) === r.ingredientId)
              const hasPurchase = !!ing?.purchaseUnit && !!ing.purchaseFactor
              const line = (Number(r.quantity) || 0) * (Number(r.unitPrice) || 0)

              return (
                <div key={r.key} className="rounded-2xl border border-slate-200 p-3 dark:border-slate-800">
                  <div className="grid gap-2 sm:grid-cols-12">
                    <select aria-label="Bahan" className={`${fieldClass} sm:col-span-5`} value={r.ingredientId} onChange={(e) => pickIngredient(r.key, e.target.value)}>
                      <option value="">Pilih bahan...</option>
                      {ingredients
                        .filter((i) => i.isActive || String(i.id) === r.ingredientId)
                        .map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.name}
                          </option>
                        ))}
                    </select>
                    <select
                      aria-label="Satuan"
                      className={`${fieldClass} sm:col-span-2`}
                      value={r.unitMode}
                      disabled={!hasPurchase}
                      onChange={(e) => pickMode(r.key, e.target.value as Mode)}
                    >
                      <option value="USAGE">{ing?.unit ?? 'satuan'}</option>
                      {hasPurchase && <option value="PURCHASE">{ing?.purchaseUnit}</option>}
                    </select>
                    <input type="number" min={1} aria-label="Jumlah" placeholder="Jumlah" className={`${fieldClass} sm:col-span-2`} value={r.quantity} onChange={(e) => update(r.key, { quantity: e.target.value })} />
                    <input type="number" min={0} aria-label="Harga satuan" placeholder="Harga" className={`${fieldClass} sm:col-span-3`} value={r.unitPrice} onChange={(e) => update(r.key, { unitPrice: e.target.value })} />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-sm">
                    <span className="text-slate-500 dark:text-slate-400">
                      {ing && r.unitMode === 'PURCHASE' && ing.purchaseFactor
                        ? `1 ${ing.purchaseUnit} = ${ing.purchaseFactor} ${ing.unit}`
                        : ''}
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="font-semibold text-slate-800 dark:text-white">{formatRupiah(line)}</span>
                      <button type="button" aria-label="Hapus baris" onClick={() => setRows((list) => list.filter((x) => x.key !== r.key))} className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          <button
            type="button"
            onClick={() => setRows((list) => [...list, { key: rowKey++, ingredientId: '', unitMode: 'USAGE', quantity: '', unitPrice: '' }])}
            className="mt-3 flex items-center gap-1.5 text-sm font-medium text-amber-600 hover:underline dark:text-amber-400"
          >
            <Plus className="h-4 w-4" />
            Tambah bahan
          </button>
        </div>

        <div>
          <label className={labelClass} htmlFor="po-notes">Catatan (opsional)</label>
          <textarea id="po-notes" rows={2} className={fieldClass} maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>

        <div className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3 dark:bg-slate-800/60">
          <span className="text-sm text-slate-600 dark:text-slate-300">Total PO</span>
          <span className="text-lg font-bold text-slate-800 dark:text-white">{formatRupiah(total)}</span>
        </div>

        {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-400">{error}</p>}

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
            Batal
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={mutation.isPending}
            className="flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-amber-500/30 transition hover:bg-amber-600 active:scale-[0.98] disabled:opacity-70"
          >
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Simpan draf
          </button>
        </div>
      </div>
    </Modal>
  )
}