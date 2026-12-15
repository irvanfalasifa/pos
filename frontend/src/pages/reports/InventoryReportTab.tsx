import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { getInventoryReport } from '../../services/reports'
import { formatRupiah } from '../../lib/format'
import { stockStatusInfo } from '../../lib/inventoryFormat'
import { downloadCsv } from '../../lib/reportFormat'

const card = 'rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900'
const th = 'px-4 py-3 font-medium'

export default function InventoryReportTab({ from, to }: { from: string; to: string }) {
  const query = useQuery({ queryKey: ['report-inventory', from, to], queryFn: () => getInventoryReport(from, to) })
  const data = query.data

  if (query.isLoading) return <div className="h-48 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
  if (query.isError || !data) {
    return <p className="p-10 text-center text-sm text-red-600">{query.error instanceof Error ? query.error.message : 'Gagal memuat'}</p>
  }

  function exportCsv() {
    if (!data) return
    downloadCsv(`stok-pemakaian_${from}_${to}.csv`, [
      ['Bahan', 'Satuan', 'Stok saat ini', 'Minimum', 'Nilai stok (Rp)', 'Masuk', 'Terpakai', 'Biaya pemakaian (Rp)', 'Waste', 'Biaya waste (Rp)', 'Koreksi'],
      ...data.rows.map((r) => [r.name, r.unit, r.currentStock, r.minimumStock, r.value, r.purchased, r.used, r.usageCost, r.waste, r.wasteCost, r.adjusted]),
    ])
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Nilai persediaan saat ini', value: formatRupiah(data.totals.stockValue) },
          { label: 'Biaya pemakaian bahan', value: formatRupiah(data.totals.usageCost) },
          { label: 'Biaya waste', value: formatRupiah(data.totals.wasteCost) },
          { label: 'Menipis / habis', value: `${data.totals.lowCount} / ${data.totals.emptyCount}` },
        ].map((s) => (
          <div key={s.label} className={card}>
            <p className="text-sm text-slate-500 dark:text-slate-400">{s.label}</p>
            <p className="mt-1 text-xl font-bold text-slate-800 dark:text-white">{s.value}</p>
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h3 className="font-semibold text-slate-800 dark:text-white">Stok dan pemakaian per bahan</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Kolom masuk, terpakai, waste, dan koreksi menghitung pergerakan pada periode terpilih.
            </p>
          </div>
          <button onClick={exportCsv} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
            <Download className="h-4 w-4" />
            Unduh CSV
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-200 text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
              <tr>
                <th className={th}>Bahan</th>
                <th className={th}>Stok</th>
                <th className={th}>Status</th>
                <th className={th}>Masuk</th>
                <th className={th}>Terpakai</th>
                <th className={th}>Biaya pakai</th>
                <th className={th}>Waste</th>
                <th className={th}>Koreksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-medium text-slate-800 dark:text-white">{r.name}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                    {r.currentStock.toLocaleString('id-ID')} {r.unit}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${stockStatusInfo[r.status].className}`}>{stockStatusInfo[r.status].label}</span>
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{r.purchased.toLocaleString('id-ID')}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{r.used.toLocaleString('id-ID')}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{formatRupiah(r.usageCost)}</td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                    {r.waste.toLocaleString('id-ID')}
                    {r.wasteCost > 0 && <span className="block text-xs text-slate-400">{formatRupiah(r.wasteCost)}</span>}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                    {r.adjusted > 0 ? '+' : ''}
                    {r.adjusted.toLocaleString('id-ID')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}