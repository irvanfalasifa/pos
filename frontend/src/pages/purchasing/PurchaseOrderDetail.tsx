import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import Modal from '../../components/Modal'
import {
  cancelPurchaseOrder,
  closePurchaseOrder,
  getPurchaseOrder,
  receiveGoods,
  sendPurchaseOrder,
  setPurchasePayment,
} from '../../services/purchasing'
import type { PurchaseDetail } from '../../services/purchasing'
import { useAuthStore } from '../../stores/authStore'
import { useToastStore } from '../../stores/toastStore'
import { formatRupiah } from '../../lib/format'
import { purchaseStatusInfo, shortDate } from '../../lib/purchaseFormat'

const fieldClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition focus:border-amber-500 focus:ring-4 focus:ring-amber-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white'

/* ---------- Terima barang ---------- */

function ReceiveModal({ po, onClose }: { po: PurchaseDetail; onClose: () => void }) {
  const queryClient = useQueryClient()
  const push = useToastStore((s) => s.push)

  const open = po.items.filter((i) => i.quantityOrdered - i.quantityReceived > 0)
  const [qty, setQty] = useState<Record<number, string>>(
    Object.fromEntries(open.map((i) => [i.id, String(i.quantityOrdered - i.quantityReceived)])),
  )
  const [price, setPrice] = useState<Record<number, string>>(Object.fromEntries(open.map((i) => [i.id, String(i.unitPrice)])))
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')

  const mutation = useMutation({
    mutationFn: () =>
      receiveGoods(po.id, {
        notes: notes.trim() || null,
        items: open.map((i) => ({
          purchaseOrderItemId: i.id,
          quantity: Number(qty[i.id]) || 0,
          unitCost: Number(price[i.id]) || 0,
        })),
      }),
    onSuccess: () => {
      for (const key of ['purchase-orders', 'purchase-order', 'ingredients', 'inventory-summary']) {
        queryClient.invalidateQueries({ queryKey: [key] })
      }
      push('success', 'Barang diterima dan stok diperbarui')
      onClose()
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Gagal mencatat penerimaan'),
  })

  function submit() {
    setError('')
    for (const i of open) {
      const q = Number(qty[i.id] || 0)
      const remaining = i.quantityOrdered - i.quantityReceived
      if (!Number.isInteger(q) || q < 0) return setError('Jumlah harus bilangan bulat')
      if (q > remaining) return setError(`${i.ingredient.name}: melebihi sisa pesanan (${remaining} ${i.unitLabel})`)
    }
    if (open.every((i) => !Number(qty[i.id]))) return setError('Isi jumlah barang yang diterima')
    mutation.mutate()
  }

  return (
    <Modal title={`Terima barang · ${po.number}`} onClose={onClose} wide>
      <div className="space-y-4">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Isi jumlah yang benar-benar diterima dan harga sesuai faktur. Stok bertambah sebesar jumlah ini.
        </p>

        <div className="space-y-3">
          {open.map((i) => {
            const remaining = i.quantityOrdered - i.quantityReceived
            return (
              <div key={i.id} className="rounded-2xl border border-slate-200 p-3 dark:border-slate-800">
                <p className="font-medium text-slate-800 dark:text-white">{i.ingredient.name}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Dipesan {i.quantityOrdered} {i.unitLabel}, sisa {remaining} {i.unitLabel}
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-xs text-slate-500">Diterima ({i.unitLabel})</label>
                    <input type="number" min={0} className={fieldClass} value={qty[i.id] ?? ''} onChange={(e) => setQty((s) => ({ ...s, [i.id]: e.target.value }))} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-slate-500">Harga per {i.unitLabel} (Rp)</label>
                    <input type="number" min={0} className={fieldClass} value={price[i.id] ?? ''} onChange={(e) => setPrice((s) => ({ ...s, [i.id]: e.target.value }))} />
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        <input className={fieldClass} placeholder="Catatan penerimaan (opsional)" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} />

        {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-400">{error}</p>}

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
            Batal
          </button>
          <button
            onClick={submit}
            disabled={mutation.isPending}
            className="flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-60"
          >
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Catat penerimaan
          </button>
        </div>
      </div>
    </Modal>
  )
}

/* ---------- Detail PO ---------- */

export default function PurchaseOrderDetail({
  id,
  onClose,
  onEdit,
}: {
  id: number
  onClose: () => void
  onEdit: (po: PurchaseDetail) => void
}) {
  const user = useAuthStore((s) => s.user)
  const queryClient = useQueryClient()
  const push = useToastStore((s) => s.push)
  const canManage = !!user?.permissions.includes('purchase.manage')

  const query = useQuery({ queryKey: ['purchase-order', id], queryFn: () => getPurchaseOrder(id) })
  const po = query.data

  const [receiveOpen, setReceiveOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [cancelReason, setCancelReason] = useState('')
  const [invoice, setInvoice] = useState('')
  const [error, setError] = useState('')

  function refresh() {
    queryClient.invalidateQueries({ queryKey: ['purchase-orders'] })
    queryClient.invalidateQueries({ queryKey: ['purchase-order', id] })
  }

  const onError = (e: unknown) => setError(e instanceof Error ? e.message : 'Terjadi kesalahan')

  const sendMutation = useMutation({
    mutationFn: () => sendPurchaseOrder(id),
    onSuccess: () => {
      refresh()
      push('success', 'PO dikirim ke pemasok')
    },
    onError,
  })
  const closeMutation = useMutation({
    mutationFn: () => closePurchaseOrder(id),
    onSuccess: () => {
      refresh()
      push('success', 'PO ditutup')
    },
    onError,
  })
  const cancelMutation = useMutation({
    mutationFn: () => cancelPurchaseOrder(id, cancelReason.trim()),
    onSuccess: () => {
      refresh()
      setCancelOpen(false)
      push('success', 'PO dibatalkan')
    },
    onError,
  })
  const paymentMutation = useMutation({
    mutationFn: (isPaid: boolean) => setPurchasePayment(id, { isPaid, invoiceNumber: invoice.trim() || po?.invoiceNumber || null }),
    onSuccess: (_d, isPaid) => {
      refresh()
      push('success', isPaid ? 'Ditandai lunas' : 'Status lunas dibatalkan')
    },
    onError,
  })

  const busy = sendMutation.isPending || closeMutation.isPending || cancelMutation.isPending || paymentMutation.isPending
  const btn = 'rounded-xl px-4 py-2.5 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-60'

  return (
    <>
      <Modal title={po ? po.number : 'Detail PO'} onClose={onClose} wide>
        {query.isLoading || !po ? (
          <div className="h-48 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
        ) : (
          <div className="space-y-5">
            <div className="grid gap-3 rounded-2xl bg-slate-50 p-4 text-sm sm:grid-cols-2 dark:bg-slate-800/60">
              <div>
                <p className="text-slate-500 dark:text-slate-400">Pemasok</p>
                <p className="font-medium text-slate-800 dark:text-white">{po.supplier.name}</p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Status</p>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${purchaseStatusInfo[po.status].className}`}>
                  {purchaseStatusInfo[po.status].label}
                </span>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Tanggal PO · dibuat oleh</p>
                <p className="font-medium text-slate-800 dark:text-white">
                  {shortDate(po.orderDate)} · {po.createdBy.name}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Perkiraan tiba</p>
                <p className="font-medium text-slate-800 dark:text-white">{shortDate(po.expectedDate)}</p>
              </div>
              {po.notes && (
                <div className="sm:col-span-2">
                  <p className="text-slate-500 dark:text-slate-400">Catatan</p>
                  <p className="font-medium text-slate-800 dark:text-white">{po.notes}</p>
                </div>
              )}
              {po.cancelReason && (
                <div className="sm:col-span-2">
                  <p className="text-slate-500 dark:text-slate-400">Alasan pembatalan</p>
                  <p className="font-medium text-red-600 dark:text-red-400">{po.cancelReason}</p>
                </div>
              )}
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
              <table className="w-full min-w-120 text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Bahan</th>
                    <th className="px-4 py-3 font-medium">Dipesan</th>
                    <th className="px-4 py-3 font-medium">Diterima</th>
                    <th className="px-4 py-3 font-medium">Harga</th>
                    <th className="px-4 py-3 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {po.items.map((i) => (
                    <tr key={i.id}>
                      <td className="px-4 py-3 font-medium text-slate-800 dark:text-white">{i.ingredient.name}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {i.quantityOrdered} {i.unitLabel}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {i.quantityReceived} {i.unitLabel}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{formatRupiah(i.unitPrice)}</td>
                      <td className="px-4 py-3 text-right font-medium text-slate-800 dark:text-white">{formatRupiah(i.lineTotal)}</td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 font-bold text-slate-800 dark:bg-slate-800/40 dark:text-white">
                    <td className="px-4 py-3" colSpan={4}>Total PO</td>
                    <td className="px-4 py-3 text-right">{formatRupiah(po.subtotal)}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {po.receipts.length > 0 && (
              <div>
                <p className="mb-2 text-sm font-semibold text-slate-800 dark:text-white">Riwayat penerimaan</p>
                <ul className="space-y-2">
                  {po.receipts.map((r) => (
                    <li key={r.id} className="rounded-xl border border-slate-200 p-3 text-sm dark:border-slate-800">
                      <p className="font-medium text-slate-800 dark:text-white">
                        {r.number} <span className="font-normal text-slate-500">· {shortDate(r.receivedAt)} · {r.receivedBy.name}</span>
                      </p>
                      <p className="text-slate-600 dark:text-slate-300">
                        {r.items.map((i) => `${i.purchaseOrderItem.ingredient.name} ${i.quantityReceived} ${i.purchaseOrderItem.unitLabel} @ ${formatRupiah(i.unitCost)}`).join(' · ')}
                      </p>
                      {r.notes && <p className="text-xs italic text-slate-500">{r.notes}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {canManage && po.status !== 'DRAFT' && po.status !== 'CANCELLED' && (
              <div className="rounded-2xl border border-slate-200 p-4 dark:border-slate-800">
                <p className="text-sm font-semibold text-slate-800 dark:text-white">Tagihan pemasok</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <input
                    className={`${fieldClass} max-w-64`}
                    placeholder="Nomor faktur (opsional)"
                    maxLength={60}
                    value={invoice || po.invoiceNumber || ''}
                    onChange={(e) => setInvoice(e.target.value)}
                  />
                  {po.isPaid ? (
                    <>
                      <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                        Lunas {po.paidAt ? shortDate(po.paidAt) : ''}
                      </span>
                      <button disabled={busy} onClick={() => paymentMutation.mutate(false)} className="text-xs font-medium text-slate-500 hover:underline">
                        Batalkan status lunas
                      </button>
                    </>
                  ) : (
                    <button disabled={busy} onClick={() => paymentMutation.mutate(true)} className={`${btn} bg-slate-800 text-white hover:bg-slate-900 dark:bg-slate-700`}>
                      Tandai lunas
                    </button>
                  )}
                </div>
              </div>
            )}

            {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-400">{error}</p>}

            {cancelOpen && (
              <div className="space-y-2 rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-500/30 dark:bg-red-500/10">
                <input className={fieldClass} placeholder="Alasan pembatalan" maxLength={200} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
                <div className="flex gap-2">
                  <button disabled={busy || cancelReason.trim().length < 3} onClick={() => cancelMutation.mutate()} className={`${btn} bg-red-600 text-white hover:bg-red-700`}>
                    Batalkan PO
                  </button>
                  <button onClick={() => setCancelOpen(false)} className={`${btn} text-slate-600 hover:bg-white dark:text-slate-300`}>
                    Kembali
                  </button>
                </div>
              </div>
            )}

            {canManage && (
              <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
                {po.status === 'DRAFT' && (
                  <>
                    <button disabled={busy} onClick={() => sendMutation.mutate()} className={`${btn} bg-amber-500 text-white shadow-lg shadow-amber-500/30 hover:bg-amber-600`}>
                      {sendMutation.isPending && <Loader2 className="mr-1 inline h-4 w-4 animate-spin" />}
                      Kirim ke pemasok
                    </button>
                    <button onClick={() => onEdit(po)} className={`${btn} border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800`}>
                      Ubah draf
                    </button>
                  </>
                )}
                {(po.status === 'ORDERED' || po.status === 'PARTIALLY_RECEIVED') && (
                  <button onClick={() => setReceiveOpen(true)} className={`${btn} bg-emerald-600 text-white hover:bg-emerald-700`}>
                    Terima barang
                  </button>
                )}
                {po.status === 'PARTIALLY_RECEIVED' && (
                  <button
                    disabled={busy}
                    onClick={() => closeMutation.mutate()}
                    className={`${btn} border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800`}
                  >
                    Tutup PO (sisa tidak dikirim)
                  </button>
                )}
                {(po.status === 'DRAFT' || po.status === 'ORDERED') && !cancelOpen && (
                  <button onClick={() => setCancelOpen(true)} className={`${btn} border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-500/40 dark:hover:bg-red-500/10`}>
                    Batalkan
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      {receiveOpen && po && <ReceiveModal po={po} onClose={() => setReceiveOpen(false)} />}
    </>
  )
}