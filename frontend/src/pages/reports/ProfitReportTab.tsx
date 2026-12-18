import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { getProfitReport } from '../../services/reports'
import { formatRupiah } from '../../lib/format'
import { downloadCsv } from '../../lib/reportFormat'

const card = 'rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900'
const th = 'px-4 py-3 font-medium'
const percent = (v: number) => `${(v * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`

export default function ProfitReportTab({ from, to }: { from: string; to: string }) {
  const query = useQuery({ queryKey: ['report-profit', from, to], queryFn: () => getProfitReport(from, to) })
  const data = query.data

  if (query.isLoading) return <div className="h-48 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
  if (query.isError || !data) {
    return <p className="p-10 text-center text-sm text-red-600">{query.error instanceof Error ? query.error.message : 'Gagal memuat'}</p>
  }

  function exportCsv() {
    if (!data) return
    downloadCsv(`laba-kotor_${from}_${to}.csv`, [
      ['Produk', 'Terjual', 'Penjualan (Rp)', 'Estimasi HPP (Rp)', 'Estimasi laba (Rp)', 'Margin (%)', 'Ada resep'],
      ...data.products.map((p) => [p.name, p.quantity, p.revenue, p.estCost, p.estProfit, Math.round(p.margin * 1000) / 10, p.hasRecipe ? 'Ya' : 'Tidak']),
    ])
  }

  const lowCoverage = data.coverage < 0.8

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className={card}>
          <p className="text-sm text-slate-500 dark:text-slate-400">Penjualan menu bersih</p>
          <p className="mt-1 text-xl font-bold text-slate-800 dark:text-white">{formatRupiah(data.sales.netMenuSales)}</p>
          <p className="text-xs text-slate-400">sebelum pajak dan service</p>
        </div>
        <div className={card}>
          <p className="text-sm text-slate-500 dark:text-slate-400">HPP bahan baku</p>
          <p className="mt-1 text-xl font-bold text-slate-800 dark:text-white">{formatRupiah(data.cogs)}</p>
          <p className="text-xs text-slate-400">dari ledger stok</p>
        </div>
        <div className="rounded-2xl bg-amber-500 p-4 text-white shadow-lg shadow-amber-500/30">
          <p className="text-sm text-white/80">Laba kotor</p>
          <p className="mt-1 text-xl font-bold">{formatRupiah(data.grossProfit)}</p>
        </div>
        <div className={card}>
          <p className="text-sm text-slate-500 dark:text-slate-400">Margin kotor</p>
          <p className="mt-1 text-xl font-bold text-emerald-600 dark:text-emerald-400">{percent(data.margin)}</p>
        </div>
      </div>

      <div
        className={`rounded-2xl px-5 py-4 text-sm ${
          lowCoverage
            ? 'bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300'
            : 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300'
        }`}
      >
        <strong>Cakupan resep: {percent(data.coverage)}</strong> dari nilai penjualan berasal dari produk yang punya resep.
        {lowCoverage
          ? ' Produk tanpa resep tidak punya HPP, sehingga laba kotor tampak lebih besar dari sebenarnya. Lengkapi resep di menu Inventori.'
          : ' Angka laba kotor cukup mewakili.'}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className={card}>
          <h3 className="font-semibold text-slate-800 dark:text-white">Dari penjualan ke laba kotor</h3>
          <ul className="mt-3 divide-y divide-slate-100 text-sm dark:divide-slate-800">
            {[
              ['Penjualan menu (sebelum diskon dan refund)', data.sales.menuSales, false],
              ['Diskon', -data.sales.discounts, false],
              ['Refund (bagian menu)', -data.sales.refunded, false],
              ['Penjualan menu bersih', data.sales.netMenuSales, true],
              ['HPP bahan baku', -data.cogs, false],
              ['Laba kotor', data.grossProfit, true],
            ].map(([label, value, strong]) => (
              <li key={String(label)} className={`flex justify-between py-2.5 ${strong ? 'font-bold text-slate-800 dark:text-white' : 'text-slate-600 dark:text-slate-300'}`}>
                <span>{label}</span>
                <span>{formatRupiah(Number(value))}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className={card}>
          <h3 className="font-semibold text-slate-800 dark:text-white">Ditampilkan terpisah</h3>
          <ul className="mt-3 divide-y divide-slate-100 text-sm dark:divide-slate-800">
            {[
              ['Service charge', data.sales.service],
              ['Pajak', data.sales.tax],
              ['Pembulatan', data.sales.rounding],
              ['Biaya waste (tidak termasuk HPP di atas)', data.wasteCost],
            ].map(([label, value]) => (
              <li key={String(label)} className="flex justify-between py-2.5 text-slate-600 dark:text-slate-300">
                <span>{label}</span>
                <span className="font-medium text-slate-800 dark:text-white">{formatRupiah(Number(value))}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            Laba bersih belum dihitung karena biaya operasional (gaji, sewa, listrik, dan lain-lain) belum dicatat di aplikasi.
          </p>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <h3 className="font-semibold text-slate-800 dark:text-white">Estimasi margin per produk</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">Memakai resep dan biaya rata-rata bahan saat ini, jadi hanya perkiraan.</p>
          </div>
          <button onClick={exportCsv} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
            <Download className="h-4 w-4" />
            Unduh CSV
          </button>
        </div>
        {data.products.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">Belum ada penjualan pada periode ini.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-160 text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
                <tr>
                  <th className={th}>Produk</th>
                  <th className={th}>Terjual</th>
                  <th className={th}>Penjualan</th>
                  <th className={th}>Est. HPP</th>
                  <th className={th}>Est. laba</th>
                  <th className={th}>Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.products.map((p) => (
                  <tr key={p.productId}>
                    <td className="px-4 py-3 font-medium text-slate-800 dark:text-white">
                      {p.name}
                      {!p.hasRecipe && (
                        <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">tanpa resep</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{p.quantity}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{formatRupiah(p.revenue)}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{p.hasRecipe ? formatRupiah(p.estCost) : '—'}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{p.hasRecipe ? formatRupiah(p.estProfit) : '—'}</td>
                    <td className="px-4 py-3 font-medium text-emerald-600 dark:text-emerald-400">{p.hasRecipe ? percent(p.margin) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}