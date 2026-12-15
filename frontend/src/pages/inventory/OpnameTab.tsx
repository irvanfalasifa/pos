import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ClipboardCheck, Loader2, Plus } from 'lucide-react'
import Modal from '../../components/Modal'
import {
  approveOpname,
  cancelOpname,
  createOpname,
  getOpname,
  getOpnames,
  saveCounts,
  submitOpname,
} from '../../services/opname'
import type { OpnameDetail } from '../../services/opname'
import { useAuthStore } from '../../stores/authStore'
import { useToastStore } from '../../stores/toastStore'
import { formatRupiah } from '../../lib/format'
import { formatQty } from '../../lib/inventoryFormat'
import { opnameStatusInfo, shortDate } from '../../lib/purchaseFormat'

const fieldClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition focus:border-amber-500 focus:ring-4 focus:ring-amber-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white'

/* ---------- Penghitungan dan persetujuan ---------- */

function CountEditor({ detail, onClose }: { detail: OpnameDetail; onClose: () => void }) {
  const me = useAuthStore((s) => s.user)
  const queryClient = useQueryClient()
  const push = useToastStore((s) => s.push)

  const canManage = !!me?.permissions.includes('inventory.manage')
  const canApprove = !!me?.permissions.includes('inventory.approve')
  const isOwner = !!me?.roles.includes('owner')
  const isOwn = detail.createdById === me?.id

  const editable = detail.status === 'DRAFT' && canManage
  const [counts, setCounts] = useState<Record<number, string>>(
    Object.fromEntries(detail.items.map((i) => [i.ingredientId, i.physicalQty === null ? '' : String(i.physicalQty)])),
  )
  const [note, setNote] = useState('')
  const [cancelReason, setCancelReason] = useState('')
  const [cancelOpen, setCancelOpen] = useState(false)
  const [error, setError] = useState('')

  function refresh() {
    for (const key of ['stock-opnames', 'stock-opname', 'ingredients', 'inventory-summary']) {
      queryClient.invalidateQueries({ queryKey: [key] })
    }
  }
  const onError = (e: unknown) => setError(e instanceof Error ? e.message : 'Terjadi kesalahan')

  const payload = () =>
    detail.items.map((i) => ({
      ingredientId: i.ingredientId,
      physicalQty: counts[i.ingredientId] === '' || counts[i.ingredientId] === undefined ? null : Number(counts[i.ingredientId]),
    }))

  function validate(): boolean {
    for (const p of payload()) {
      if (p.physicalQty !== null && (!Number.isInteger(p.physicalQty) || p.physicalQty < 0)) {
        setError('Hasil hitung harus bilangan bulat, minimal 0')
        return false
      }
    }
    return true
  }

  const saveMutation = useMutation({
    mutationFn: () => saveCounts(detail.id, payload()),
    onSuccess: () => {
      refresh()
      push('success', 'Hitungan disimpan')
    },
    onError,
  })

  const submitMutation = useMutation({
    mutationFn: async () => {
      await saveCounts(detail.id, payload())
      return submitOpname(detail.id)
    },
    onSuccess: () => {
      refresh()
      push('success', 'Opname diajukan untuk persetujuan')
      onClose()
    },
    onError,
  })

  const approveMutation = useMutation({
    mutationFn: () => approveOpname(detail.id, note.trim()),
    onSuccess: (result) => {
      refresh()
      push('success', `Opname disetujui: ${result.adjusted} bahan dikoreksi`)
      onClose()
    },
    onError,
  })

  const cancelMutation = useMutation({
    mutationFn: () => cancelOpname(detail.id, cancelReason.trim()),
    onSuccess: () => {
      refresh()
      push('success', 'Opname dibatalkan')
      onClose()
    },
    onError,
  })

  // Rincian selisih
  const rows = detail.items.map((i) => {
    const raw = counts[i.ingredientId]
    const physical = raw === '' || raw === undefined ? null : Number(raw)
    const diff = physical === null || Number.isNaN(physical) ? null : physical - i.systemQty
    return { item: i, physical, diff, impact: diff === null ? 0 : diff * i.ingredient.averageCost }
  })
  const counted = rows.filter((r) => r.diff !== null).length
  const withDiff = rows.filter((r) => r.diff !== null && r.diff !== 0).length
  const totalImpact = Math.round(rows.reduce((s, r) => s + r.impact, 0))

  const busy = saveMutation.isPending || submitMutation.isPending || approveMutation.isPending || cancelMutation.isPending
  const btn = 'rounded-xl px-4 py-2.5 text-sm font-semibold transition active:scale-[0.98] disabled:opacity-60'

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { label: 'Sudah dihitung', value: `${counted} / ${detail.items.length}` },
          { label: 'Ada selisih', value: String(withDiff) },
          { label: 'Dampak nilai', value: formatRupiah(totalImpact) },
        ].map((s) => (
          <div key={s.label} className="rounded-2xl bg-slate-50 p-3 dark:bg-slate-800/60">
            <p className="text-xs text-slate-500 dark:text-slate-400">{s.label}</p>
            <p className="text-lg font-bold text-slate-800 dark:text-white">{s.value}</p>
          </div>
        ))}
      </div>

      <p className="text-xs text-slate-500 dark:text-slate-400">
        Kosongkan kolom hasil hitung untuk bahan yang tidak dihitung. Bahan itu tidak akan dikoreksi. Koreksi = hasil hitung
        dikurangi stok sistem saat opname dimulai.
      </p>

      <div className="max-h-96 overflow-auto rounded-2xl border border-slate-200 dark:border-slate-800">
        <table className="w-full min-w-120 text-left text-sm">
          <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-400">
            <tr>
              <th className="px-3 py-2.5 font-medium">Bahan</th>
              <th className="px-3 py-2.5 font-medium">Sistem</th>
              <th className="px-3 py-2.5 font-medium">Hitung fisik</th>
              <th className="px-3 py-2.5 font-medium">Selisih</th>
              <th className="px-3 py-2.5 text-right font-medium">Nilai</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map(({ item, diff, impact }) => (
              <tr key={item.id}>
                <td className="px-3 py-2 font-medium text-slate-800 dark:text-white">{item.ingredient.name}</td>
                <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{formatQty(item.systemQty, item.ingredient)}</td>
                <td className="px-3 py-2">
                  {editable ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={0}
                        aria-label={`Hitung ${item.ingredient.name}`}
                        className={`${fieldClass} max-w-28`}
                        value={counts[item.ingredientId] ?? ''}
                        onChange={(e) => setCounts((c) => ({ ...c, [item.ingredientId]: e.target.value }))}
                      />
                      <span className="text-xs text-slate-400">{item.ingredient.unit}</span>
                    </div>
                  ) : (
                    <span className="text-slate-600 dark:text-slate-300">
                      {item.physicalQty === null ? '—' : formatQty(item.physicalQty, item.ingredient)}
                    </span>
                  )}
                </td>
                <td
                  className={`px-3 py-2 font-medium ${
                    diff === null || diff === 0
                      ? 'text-slate-400'
                      : diff > 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {diff === null ? '—' : diff === 0 ? 'Sama' : `${diff > 0 ? '+' : ''}${diff.toLocaleString('id-ID')}`}
                </td>
                <td className="px-3 py-2 text-right text-slate-600 dark:text-slate-300">
                  {diff === null || diff === 0 ? '—' : formatRupiah(Math.round(impact))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {detail.status === 'SUBMITTED' && canApprove && (
        <div className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-500/40 dark:bg-amber-500/10">
          <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">Menunggu persetujuan</p>
          {isOwn && !isOwner ? (
            <p className="text-sm text-amber-800/80 dark:text-amber-300/80">Opname ini dibuat oleh Anda, jadi harus disetujui orang lain.</p>
          ) : (
            <>
              <input className={fieldClass} maxLength={200} placeholder="Catatan persetujuan (opsional)" value={note} onChange={(e) => setNote(e.target.value)} />
              <button
                disabled={busy}
                onClick={() => approveMutation.mutate()}
                className={`${btn} flex items-center gap-2 bg-emerald-600 text-white hover:bg-emerald-700`}
              >
                {approveMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Setujui dan koreksi stok
              </button>
            </>
          )}
        </div>
      )}

      {detail.status === 'CANCELLED' && detail.cancelReason && (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-400">Dibatalkan: {detail.cancelReason}</p>
      )}
      {detail.status === 'APPROVED' && (
        <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">
          Disetujui {detail.approvedBy?.name} pada {shortDate(detail.approvedAt)}. Selisih sudah dikoreksi di ledger stok.
        </p>
      )}

      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-400">{error}</p>}

      {cancelOpen && (
        <div className="space-y-2 rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-500/30 dark:bg-red-500/10">
          <input className={fieldClass} maxLength={200} placeholder="Alasan pembatalan" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
          <div className="flex gap-2">
            <button disabled={busy || cancelReason.trim().length < 3} onClick={() => cancelMutation.mutate()} className={`${btn} bg-red-600 text-white hover:bg-red-700`}>
              Batalkan opname
            </button>
            <button onClick={() => setCancelOpen(false)} className={`${btn} text-slate-600 hover:bg-white dark:text-slate-300`}>
              Kembali
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
        {editable && (
          <>
            <button
              disabled={busy}
              onClick={() => {
                setError('')
                if (validate()) saveMutation.mutate()
              }}
              className={`${btn} border border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800`}
            >
              {saveMutation.isPending && <Loader2 className="mr-1 inline h-4 w-4 animate-spin" />}
              Simpan hitungan
            </button>
            <button
              disabled={busy || counted === 0}
              onClick={() => {
                setError('')
                if (validate()) submitMutation.mutate()
              }}
              className={`${btn} bg-amber-500 text-white shadow-lg shadow-amber-500/30 hover:bg-amber-600`}
            >
              {submitMutation.isPending && <Loader2 className="mr-1 inline h-4 w-4 animate-spin" />}
              Ajukan persetujuan
            </button>
          </>
        )}
        {(detail.status === 'DRAFT' || detail.status === 'SUBMITTED') && (canApprove || (isOwn && canManage)) && !cancelOpen && (
          <button onClick={() => setCancelOpen(true)} className={`${btn} border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-500/40 dark:hover:bg-red-500/10`}>
            Batalkan opname
          </button>
        )}
      </div>
    </div>
  )
}

function OpnameDetailModal({ id, onClose }: { id: number; onClose: () => void }) {
  const query = useQuery({ queryKey: ['stock-opname', id], queryFn: () => getOpname(id) })
  const detail = query.data

  return (
    <Modal title={detail ? `${detail.code} · ${opnameStatusInfo[detail.status].label}` : 'Stock opname'} onClose={onClose} wide>
      {query.isLoading || !detail ? (
        <div className="h-48 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
      ) : (
        <CountEditor key={`${detail.id}-${detail.status}`} detail={detail} onClose={onClose} />
      )}
    </Modal>
  )
}

/* ---------- Tab ---------- */

export default function OpnameTab() {
  const me = useAuthStore((s) => s.user)
  const queryClient = useQueryClient()
  const push = useToastStore((s) => s.push)
  const canManage = !!me?.permissions.includes('inventory.manage')

  const [openId, setOpenId] = useState<number | null>(null)

  const query = useQuery({ queryKey: ['stock-opnames'], queryFn: getOpnames })
  const opnames = query.data ?? []

  const createMutation = useMutation({
    mutationFn: () => createOpname(null),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['stock-opnames'] })
      push('success', `Opname ${created.code} dimulai`)
      setOpenId(created.id)
    },
    onError: (e) => push('error', e instanceof Error ? e.message : 'Gagal memulai opname'),
  })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm text-slate-500 dark:text-slate-400">
          Hitung stok fisik, bandingkan dengan sistem, lalu ajukan. Koreksi stok baru berlaku setelah disetujui orang lain.
        </p>
        {canManage && (
          <button
            onClick={() => createMutation.mutate()}
            disabled={createMutation.isPending}
            className="flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-amber-500/30 transition hover:bg-amber-600 active:scale-[0.98] disabled:opacity-60"
          >
            {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Opname Baru
          </button>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {query.isLoading ? (
          <div className="h-32 animate-pulse bg-slate-100 dark:bg-slate-800/60" />
        ) : opnames.length === 0 ? (
          <div className="flex flex-col items-center p-12 text-center">
            <div className="rounded-2xl bg-amber-100 p-4 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
              <ClipboardCheck className="h-8 w-8" />
            </div>
            <p className="mt-4 font-semibold text-slate-700 dark:text-slate-200">Belum ada stock opname</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {opnames.map((o) => {
              const counted = o.items.filter((i) => i.physicalQty !== null).length
              return (
                <li key={o.id}>
                  <button onClick={() => setOpenId(o.id)} className="flex w-full flex-wrap items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-white">{o.code}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {shortDate(o.createdAt)} · dibuat {o.createdBy.name} · {counted}/{o.items.length} dihitung
                        {o.approvedBy ? ` · disetujui ${o.approvedBy.name}` : ''}
                      </p>
                    </div>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${opnameStatusInfo[o.status].className}`}>
                      {opnameStatusInfo[o.status].label}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {openId !== null && <OpnameDetailModal id={openId} onClose={() => setOpenId(null)} />}
    </div>
  )
}