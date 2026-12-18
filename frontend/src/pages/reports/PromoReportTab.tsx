import { useQuery } from '@tanstack/react-query'
import { getPromoReport } from '../../services/promotions'
import { formatRupiah } from '../../lib/format'

const card = 'rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900'
const th = 'px-4 py-3 font-medium'
const thead =
  'border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400'

export default function PromoReportTab({ from, to }: { from: string; to: string }) {
  const query = useQuery({ queryKey: ['report-promotions', from, to], queryFn: () => getPromoReport(from, to) })
  const data = query.data

  if (query.isLoading) return <div className="h-48 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
  if (query.isError || !data) {
    return <p className="p-10 text-center text-sm text-red-600">{query.error instanceof Error ? query.error.message : 'Gagal memuat'}</p>
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Total diskon', value: formatRupiah(data.totals.discountTotal) },
          { label: 'Dari promo', value: `${formatRupiah(data.totals.promoTotal)} · ${data.totals.promoUses}×` },
          { label: 'Diskon manual', value: `${formatRupiah(data.totals.manualTotal)} · ${data.totals.manualCount}×` },
          { label: 'Porsi dari penjualan menu', value: `${(data.totals.shareOfSales * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%` },
        ].map((s) => (
          <div key={s.label} className={card}>
            <p className="text-sm text-slate-500 dark:text-slate-400">{s.label}</p>
            <p className="mt-1 text-xl font-bold text-slate-800 dark:text-white">{s.value}</p>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <h3 className="border-b border-slate-200 px-5 py-4 font-semibold text-slate-800 dark:border-slate-800 dark:text-white">Kinerja promo</h3>
        {data.byPromotion.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">Belum ada promo yang terpakai pada periode ini.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className={thead}>
              <tr>
                <th className={th}>Promo</th>
                <th className={th}>Dipakai</th>
                <th className={`${th} text-right`}>Nilai diskon</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.byPromotion.map((p) => (
                <tr key={p.key}>
                  <td className="px-4 py-3 font-medium text-slate-800 dark:text-white">
                    {p.name}
                    {p.code && <span className="ml-2 text-xs text-slate-400">{p.code}</span>}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{p.uses}×</td>
                  <td className="px-4 py-3 text-right font-medium text-slate-800 dark:text-white">{formatRupiah(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="border-b border-slate-200 px-5 py-4 font-semibold text-slate-800 dark:border-slate-800 dark:text-white">Diskon manual</h3>
          {data.manual.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">Tidak ada diskon manual pada periode ini.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-120 text-left text-sm">
                <thead className={thead}>
                  <tr>
                    <th className={th}>Pesanan</th>
                    <th className={th}>Jumlah</th>
                    <th className={th}>Alasan</th>
                    <th className={th}>Oleh</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.manual.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3 font-medium text-slate-800 dark:text-white">{m.number}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{formatRupiah(m.amount)}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{m.reason ?? '—'}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {m.by}
                        {m.approvedBy && <span className="block text-xs text-slate-400">disetujui {m.approvedBy}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className={card}>
          <h3 className="font-semibold text-slate-800 dark:text-white">Diskon manual per kasir</h3>
          {data.manualByStaff.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Tidak ada.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-sm dark:divide-slate-800">
              {data.manualByStaff.map((s) => (
                <li key={s.name} className="flex items-center justify-between py-2.5">
                  <span className="text-slate-700 dark:text-slate-200">
                    {s.name} <span className="text-slate-400">· {s.count}×</span>
                  </span>
                  <span className="font-semibold text-slate-800 dark:text-white">{formatRupiah(s.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}