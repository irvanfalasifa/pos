import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Loader2, QrCode, X } from 'lucide-react'
import { confirmQrOrder, getQrPending, rejectQrOrder } from '../../services/qr'
import { useAuthStore } from '../../stores/authStore'
import { useToastStore } from '../../stores/toastStore'
import { formatRupiah } from '../../lib/format'

const presets = ['Menu habis', 'Meja tidak sesuai', 'Pesanan tidak jelas']

export default function QrPendingPanel() {
  const user = useAuthStore((s) => s.user)
  const queryClient = useQueryClient()
  const push = useToastStore((s) => s.push)
  const canAct = !!user?.permissions.includes('order.create')

  const [rejecting, setRejecting] = useState<number | null>(null)
  const [reason, setReason] = useState('')

  const query = useQuery({ queryKey: ['qr-pending'], queryFn: getQrPending, refetchInterval: 15_000, enabled: canAct })
  const orders = query.data ?? []

  const refresh = () => {
    for (const key of ['qr-pending', 'orders', 'tables', 'kds']) queryClient.invalidateQueries({ queryKey: [key] })
  }
  const onError = (e: unknown) => {
    push('error', e instanceof Error ? e.message : 'Terjadi kesalahan')
    refresh()
  }

  const confirmMutation = useMutation({
    mutationFn: confirmQrOrder,
    onSuccess: (r) => {
      refresh()
      push('success', `Pesanan ${r.number} dikonfirmasi dan dikirim ke dapur`)
    },
    onError,
  })

  const rejectMutation = useMutation({
    mutationFn: ({ id, why }: { id: number; why: string }) => rejectQrOrder(id, why),
    onSuccess: (r) => {
      refresh()
      setRejecting(null)
      setReason('')
      push('success', `Pesanan ${r.number} ditolak`)
    },
    onError,
  })

  if (!canAct || orders.length === 0) return null

  const busy = confirmMutation.isPending || rejectMutation.isPending

  return (
    <section className="space-y-3 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 dark:border-amber-500/50 dark:bg-amber-500/10">
      <h2 className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-200">
        <QrCode className="h-5 w-5" />
        {orders.length} pesanan QR menunggu konfirmasi
      </h2>

      <ul className="space-y-3">
        {orders.map((o) => (
          <li key={o.id} className="rounded-xl bg-white p-4 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-bold text-slate-800 dark:text-white">
                  Meja {o.table?.name ?? '—'} <span className="font-normal text-slate-400">· {o.number}</span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {new Date(o.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                  {o.customerName ? ` · ${o.customerName}` : ''}
                </p>
              </div>
              <p className="font-bold text-slate-800 dark:text-white">{formatRupiah(o.total)}</p>
            </div>

            <ul className="mt-2 space-y-0.5 text-sm text-slate-600 dark:text-slate-300">
              {o.items.map((item) => (
                <li key={item.id}>
                  <span className="font-medium">{item.quantity}×</span> {item.productName}
                  {item.variantName ? ` (${item.variantName})` : ''}
                  {item.modifiers.length > 0 && (
                    <span className="text-slate-500 dark:text-slate-400"> · {item.modifiers.map((m) => m.name).join(', ')}</span>
                  )}
                  {item.note && <span className="italic text-slate-500 dark:text-slate-400"> · “{item.note}”</span>}
                </li>
              ))}
            </ul>
            {o.note && <p className="mt-1 text-sm italic text-slate-500 dark:text-slate-400">Catatan: {o.note}</p>}

            {rejecting === o.id ? (
              <div className="mt-3 space-y-2">
                <div className="flex flex-wrap gap-2">
                  {presets.map((p) => (
                    <button key={p} onClick={() => setReason(p)} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-amber-100 dark:bg-slate-800 dark:text-slate-200">
                      {p}
                    </button>
                  ))}
                </div>
                <input
                  value={reason}
                  maxLength={200}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Alasan penolakan (dilihat pelanggan)"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <div className="flex gap-2">
                  <button
                    disabled={busy || reason.trim().length < 3}
                    onClick={() => rejectMutation.mutate({ id: o.id, why: reason.trim() })}
                    className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                  >
                    Tolak pesanan
                  </button>
                  <button onClick={() => setRejecting(null)} className="rounded-xl px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
                    Kembali
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-3 flex gap-2">
                <button
                  disabled={busy}
                  onClick={() => confirmMutation.mutate(o.id)}
                  className="flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 active:scale-[0.98] disabled:opacity-60"
                >
                  {confirmMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                  Konfirmasi
                </button>
                <button
                  disabled={busy}
                  onClick={() => {
                    setRejecting(o.id)
                    setReason('')
                  }}
                  className="flex items-center gap-2 rounded-xl border border-red-200 px-4 py-2 text-sm font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-60 dark:border-red-500/40 dark:hover:bg-red-500/10"
                >
                  <X className="h-4 w-4" />
                  Tolak
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}