import { useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import Modal from '../../components/Modal'
import { createIngredient, updateIngredient } from '../../services/inventory'
import type { Ingredient, IngredientInput } from '../../services/inventory'
import { useToastStore } from '../../stores/toastStore'

const fieldClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition focus:border-amber-500 focus:ring-4 focus:ring-amber-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white'
const labelClass = 'mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300'

export default function IngredientModal({
  ingredient,
  onClose,
}: {
  ingredient: Ingredient | null
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const push = useToastStore((s) => s.push)

  const [name, setName] = useState(ingredient?.name ?? '')
  const [sku, setSku] = useState(ingredient?.sku ?? '')
  const [unit, setUnit] = useState(ingredient?.unit ?? '')
  const [purchaseUnit, setPurchaseUnit] = useState(ingredient?.purchaseUnit ?? '')
  const [purchaseFactor, setPurchaseFactor] = useState(ingredient?.purchaseFactor ? String(ingredient.purchaseFactor) : '')
  const [minimumStock, setMinimumStock] = useState(String(ingredient?.minimumStock ?? 0))
  const [openingStock, setOpeningStock] = useState('')
  const [openingCost, setOpeningCost] = useState('')
  const [costPerPurchase, setCostPerPurchase] = useState(true)
  const [error, setError] = useState('')

  const hasPurchase = purchaseUnit.trim() !== ''
  const factor = Number(purchaseFactor)

  const mutation = useMutation({
    mutationFn: (data: IngredientInput & { openingStock: number; openingCost: number }) =>
      ingredient
        ? updateIngredient(ingredient.id, {
            name: data.name,
            sku: data.sku,
            unit: data.unit,
            purchaseUnit: data.purchaseUnit,
            purchaseFactor: data.purchaseFactor,
            minimumStock: data.minimumStock,
          })
        : createIngredient(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ingredients'] })
      queryClient.invalidateQueries({ queryKey: ['inventory-summary'] })
      queryClient.invalidateQueries({ queryKey: ['recipe-data'] })
      push('success', ingredient ? 'Bahan baku diperbarui' : 'Bahan baku ditambahkan')
      onClose()
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Gagal menyimpan bahan baku'),
  })

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')

    if (!name.trim()) return setError('Nama bahan wajib diisi')
    if (!unit.trim()) return setError('Satuan pemakaian wajib diisi (mis. gram, ml, pcs)')
    if (hasPurchase && (!Number.isInteger(factor) || factor < 1)) {
      return setError('Isi berapa satuan pemakaian dalam 1 satuan beli (bilangan bulat)')
    }

    const min = Number(minimumStock)
    if (!Number.isInteger(min) || min < 0) return setError('Stok minimum harus bilangan bulat, minimal 0')

    // Semua angka dikirim dalam satuan pemakaian
    const stockUsage = openingStock === '' ? 0 : Number(openingStock) * (hasPurchase && costPerPurchase ? 1 : 1)
    const costInput = openingCost === '' ? 0 : Number(openingCost)
    const costPerUsage = hasPurchase && costPerPurchase ? costInput / factor : costInput

    if (!ingredient && (!Number.isInteger(stockUsage) || stockUsage < 0)) return setError('Stok awal harus bilangan bulat')

    mutation.mutate({
      name: name.trim(),
      sku: sku.trim() || null,
      unit: unit.trim(),
      purchaseUnit: hasPurchase ? purchaseUnit.trim() : null,
      purchaseFactor: hasPurchase ? factor : null,
      minimumStock: min,
      openingStock: stockUsage,
      openingCost: costPerUsage,
    })
  }

  return (
    <Modal title={ingredient ? 'Ubah Bahan Baku' : 'Bahan Baku Baru'} onClose={onClose} wide>
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="i-name">Nama bahan</label>
            <input id="i-name" className={fieldClass} value={name} maxLength={60} autoFocus onChange={(e) => setName(e.target.value)} placeholder="Contoh: Biji kopi" />
          </div>
          <div>
            <label className={labelClass} htmlFor="i-sku">SKU (opsional)</label>
            <input id="i-sku" className={fieldClass} value={sku} maxLength={30} onChange={(e) => setSku(e.target.value)} />
          </div>

          <div>
            <label className={labelClass} htmlFor="i-unit">Satuan pemakaian</label>
            <input id="i-unit" list="unit-options" className={fieldClass} value={unit} maxLength={15} onChange={(e) => setUnit(e.target.value)} placeholder="gram, ml, pcs" />
            <datalist id="unit-options">
              <option value="gram" />
              <option value="ml" />
              <option value="pcs" />
            </datalist>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Satuan terkecil yang dipakai di resep. Tidak bisa diubah setelah ada riwayat stok.</p>
          </div>
          <div>
            <label className={labelClass} htmlFor="i-min">Stok minimum ({unit || 'satuan pakai'})</label>
            <input id="i-min" type="number" min={0} className={fieldClass} value={minimumStock} onChange={(e) => setMinimumStock(e.target.value)} />
          </div>

          <div>
            <label className={labelClass} htmlFor="i-pu">Satuan beli (opsional)</label>
            <input id="i-pu" className={fieldClass} value={purchaseUnit} maxLength={15} onChange={(e) => setPurchaseUnit(e.target.value)} placeholder="kg, liter, dus" />
          </div>
          <div>
            <label className={labelClass} htmlFor="i-pf">1 {purchaseUnit || 'satuan beli'} = ... {unit || 'satuan pakai'}</label>
            <input id="i-pf" type="number" min={1} disabled={!hasPurchase} className={`${fieldClass} disabled:opacity-50`} value={purchaseFactor} onChange={(e) => setPurchaseFactor(e.target.value)} placeholder="Contoh: 1000" />
          </div>
        </div>

        {!ingredient && (
          <div className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">Stok awal (opsional)</p>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass} htmlFor="i-os">Jumlah ({unit || 'satuan pakai'})</label>
                <input id="i-os" type="number" min={0} className={fieldClass} value={openingStock} onChange={(e) => setOpeningStock(e.target.value)} />
              </div>
              <div>
                <label className={labelClass} htmlFor="i-oc">
                  Harga per {hasPurchase && costPerPurchase ? purchaseUnit : unit || 'satuan pakai'} (Rp)
                </label>
                <input id="i-oc" type="number" min={0} className={fieldClass} value={openingCost} onChange={(e) => setOpeningCost(e.target.value)} />
                {hasPurchase && (
                  <button
                    type="button"
                    onClick={() => setCostPerPurchase((v) => !v)}
                    className="mt-1 text-xs font-medium text-amber-600 hover:underline dark:text-amber-400"
                  >
                    Ganti ke harga per {costPerPurchase ? unit : purchaseUnit}
                  </button>
                )}
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Harga dipakai untuk menghitung biaya rata-rata dan estimasi HPP.</p>
          </div>
        )}

        {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-400">{error}</p>}

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
            Batal
          </button>
          <button type="submit" disabled={mutation.isPending} className="flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-amber-500/30 transition hover:bg-amber-600 active:scale-[0.98] disabled:opacity-70">
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Simpan
          </button>
        </div>
      </form>
    </Modal>
  )
}