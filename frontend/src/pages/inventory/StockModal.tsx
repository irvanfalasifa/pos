import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import Modal from '../../components/Modal'
import { addStockMovement } from '../../services/inventory'
import type { Ingredient, MovementKind } from '../../services/inventory'
import { useToastStore } from '../../stores/toastStore'
import { formatQty } from '../../lib/inventoryFormat'

const kinds: { value: MovementKind; label: string; sign: 1 | -1; presets: string[] }[] = [
  { value: 'MANUAL_IN', label: 'Stok masuk', sign: 1, presets: ['Pembelian tunai', 'Titipan', 'Pindahan dari gudang'] },
  { value: 'MANUAL_OUT', label: 'Stok keluar', sign: -1, presets: ['Dipakai di luar pesanan', 'Sampel', 'Pinjam'] },
  { value: 'ADJUST_UP', label: 'Koreksi (+)', sign: 1, presets: ['Hasil hitung fisik lebih banyak', 'Salah catat sebelumnya'] },
  { value: 'ADJUST_DOWN', label: 'Koreksi (−)', sign: -1, presets: ['Hasil hitung fisik lebih sedikit', 'Salah catat sebelumnya'] },
  { value: 'WASTE', label: 'Waste', sign: -1, presets: ['Rusak', 'Kedaluwarsa', 'Tumpah', 'Salah buat'] },
]

const fieldClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition focus:border-amber-500 focus:ring-4 focus:ring-amber-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white'
const labelClass = 'mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300'

export default function StockModal({ ingredient, onClose }: { ingredient: Ingredient; onClose: () => void }) {
  const queryClient = useQueryClient()
  const push = useToastStore((s) => s.push)

  const [kind, setKind] = useState<MovementKind>('MANUAL_IN')
  const [quantity, setQuantity] = useState('')
  const [useLarge, setUseLarge] = useState(false)
  const [cost, setCost] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')

  const current = kinds.find((k) => k.value === kind)!
  const hasPurchase = !!ingredient.purchaseUnit && !!ingredient.purchaseFactor
  const multiplier = useLarge && hasPurchase ? ingredient.purchaseFactor! : 1

  const qtyUsage = Math.round((Number(quantity) || 0) * multiplier)
  const after = ingredient.currentStock + current.sign * qtyUsage

  const mutation = useMutation({
    mutationFn: () => {
      const costInput = cost === '' ? null : Number(cost)
      return addStockMovement(ingredient.id, {
        type: kind,
        quantity: qtyUsage,
        unitCost: kind === 'MANUAL_IN' && costInput !== null ? costInput / multiplier : null,
        reason: reason.trim(),
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ingredients'] })
      queryClient.invalidateQueries({ queryKey: ['inventory-summary'] })
      queryClient.invalidateQueries({ queryKey: ['stock-movements', ingredient.id] })
      push('success', 'Stok diperbarui')
      onClose()
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Gagal memperbarui stok'),
  })

  let problem: string | null = null
  if (qtyUsage <= 0) problem = 'Isi jumlah'
  else if (reason.trim().length < 3) problem = 'Isi alasan (minimal 3 huruf)'

  return (
    <Modal title={`Atur stok · ${ingredient.name}`} onClose={onClose}>
      <div className="space-y-5">
        <div className="rounded-2xl bg-slate-50 p-4 text-sm dark:bg-slate-800/60">
          <p className="text-slate-500 dark:text-slate-400">Stok saat ini</p>
          <p className="text-lg font-bold text-slate-800 dark:text-white">{formatQty(ingredient.currentStock, ingredient)}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          {kinds.map((k) => (
            <button
              key={k.value}
              type="button"
              onClick={() => {
                setKind(k.value)
                setReason('')
              }}
              className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
                kind === k.value
                  ? 'bg-amber-500 text-white shadow-md shadow-amber-500/30'
                  : 'bg-slate-100 text-slate-700 hover:bg-amber-100 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-amber-500/20'
              }`}
            >
              {k.label}
            </button>
          ))}
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label className="text-sm font-medium text-slate-700 dark:text-slate-300" htmlFor="st-qty">
              Jumlah ({useLarge && hasPurchase ? ingredient.purchaseUnit : ingredient.unit})
            </label>
            {hasPurchase && (
              <button type="button" onClick={() => setUseLarge((v) => !v)} className="text-xs font-medium text-amber-600 hover:underline dark:text-amber-400">
                Ganti ke {useLarge ? ingredient.unit : ingredient.purchaseUnit}
              </button>
            )}
          </div>
          <input id="st-qty" type="number" min={0} autoFocus className={fieldClass} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
          {qtyUsage > 0 && (
            <p className={`mt-2 text-sm font-medium ${after < 0 ? 'text-red-600 dark:text-red-400' : 'text-slate-600 dark:text-slate-300'}`}>
              Stok setelahnya: {formatQty(after, ingredient)}
            </p>
          )}
        </div>

        {kind === 'MANUAL_IN' && (
          <div>
            <label className={labelClass} htmlFor="st-cost">
              Harga per {useLarge && hasPurchase ? ingredient.purchaseUnit : ingredient.unit} (Rp, opsional)
            </label>
            <input id="st-cost" type="number" min={0} className={fieldClass} value={cost} onChange={(e) => setCost(e.target.value)} />
          </div>
        )}

        <div>
          <label className={labelClass} htmlFor="st-reason">Alasan</label>
          <div className="mb-2 flex flex-wrap gap-2">
            {current.presets.map((p) => (
              <button key={p} type="button" onClick={() => setReason(p)} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-amber-100 hover:text-amber-800 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-amber-500/20">
                {p}
              </button>
            ))}
          </div>
          <input id="st-reason" className={fieldClass} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>

        {(error || problem) && (
          <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-400">{error || problem}</p>
        )}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
            Batal
          </button>
          <button
            disabled={!!problem || mutation.isPending}
            onClick={() => {
              setError('')
              mutation.mutate()
            }}
            className="flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-amber-500/30 transition hover:bg-amber-600 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
          >
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Catat
          </button>
        </div>
      </div>
    </Modal>
  )
}