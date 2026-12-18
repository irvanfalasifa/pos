import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Percent, Plus } from 'lucide-react'
import Toggle from '../components/Toggle'
import PromotionModal from './promotions/PromotionModal'
import { getPromotions, setPromotionActive } from '../services/promotions'
import type { Promotion } from '../services/promotions'
import { useAuthStore } from '../stores/authStore'
import { useToastStore } from '../stores/toastStore'
import { describeSchedule, describeValue, promoState } from '../lib/promoFormat'

export default function PromotionsPage() {
  const user = useAuthStore((s) => s.user)
  const push = useToastStore((s) => s.push)
  const queryClient = useQueryClient()
  const canManage = !!user?.permissions.includes('promo.manage')

  const [formFor, setFormFor] = useState<Promotion | 'new' | null>(null)

  const query = useQuery({ queryKey: ['promotions'], queryFn: getPromotions, refetchInterval: 30_000 })
  const promos = query.data ?? []

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: number; isActive: boolean }) => setPromotionActive(id, isActive),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['promotions'] }),
    onError: (e) => push('error', e instanceof Error ? e.message : 'Gagal mengubah status promo'),
  })

  const th = 'px-4 py-3 font-medium'

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-white">Promosi</h1>
          <p className="mt-1 text-slate-500 dark:text-slate-400">
            Promo otomatis dan kode voucher. Diskon dihitung lebih dulu, lalu service charge dan pajak dari nilai setelah diskon.
          </p>
        </div>
        {canManage && (
          <button
            onClick={() => setFormFor('new')}
            className="flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-amber-500/30 transition hover:bg-amber-600 active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" />
            Promo Baru
          </button>
        )}
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {query.isLoading ? (
          <div className="h-40 animate-pulse bg-slate-100 dark:bg-slate-800/60" />
        ) : query.isError ? (
          <p className="p-10 text-center text-sm text-red-600">
            {query.error instanceof Error ? query.error.message : 'Gagal memuat promo'}
          </p>
        ) : promos.length === 0 ? (
          <div className="flex flex-col items-center p-12 text-center">
            <div className="rounded-2xl bg-amber-100 p-4 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
              <Percent className="h-8 w-8" />
            </div>
            <p className="mt-4 font-semibold text-slate-700 dark:text-slate-200">Belum ada promo</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-200 text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                <tr>
                  <th className={th}>Promo</th>
                  <th className={th}>Nilai</th>
                  <th className={th}>Sasaran</th>
                  <th className={th}>Jadwal</th>
                  <th className={th}>Dipakai</th>
                  <th className={th}>Status</th>
                  {canManage && <th className={th}>Aktif</th>}
                  {canManage && <th className={`${th} text-right`}>Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {promos.map((p) => {
                  const state = promoState(p)
                  const targets = [...p.categories.map((c) => c.name), ...p.products.map((x) => x.name)]

                  return (
                    <tr key={p.id} className={p.isActive ? '' : 'opacity-60'}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-800 dark:text-white">{p.name}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {p.code ? `Kode ${p.code}` : 'Otomatis'} · {p.stackable ? 'dapat digabung' : 'tidak digabung'}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-700 dark:text-slate-200">
                        {describeValue(p)}
                        {p.minSubtotal > 0 && (
                          <span className="block text-xs text-slate-400">min. Rp{p.minSubtotal.toLocaleString('id-ID')}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {targets.length === 0 ? 'Seluruh pesanan' : targets.slice(0, 3).join(', ') + (targets.length > 3 ? ` +${targets.length - 3}` : '')}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{describeSchedule(p)}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {p.usageCount}
                        {p.usageLimit !== null ? ` / ${p.usageLimit}` : ''}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${state.className}`}>{state.label}</span>
                      </td>
                      {canManage && (
                        <td className="px-4 py-3">
                          <Toggle
                            checked={p.isActive}
                            disabled={toggleMutation.isPending}
                            onChange={(value) => toggleMutation.mutate({ id: p.id, isActive: value })}
                            label={`Promo ${p.name} aktif`}
                          />
                        </td>
                      )}
                      {canManage && (
                        <td className="px-4 py-3 text-right">
                          <button onClick={() => setFormFor(p)} aria-label={`Ubah ${p.name}`} className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 dark:hover:bg-slate-800">
                            <Pencil className="h-4 w-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {formFor && (
        <PromotionModal
          key={formFor === 'new' ? 'new' : formFor.id}
          promo={formFor === 'new' ? null : formFor}
          onClose={() => setFormFor(null)}
        />
      )}
    </div>
  )
}