import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { getPurchaseReport } from '../../services/reports'
import { formatRupiah } from '../../lib/format'
import { purchaseStatusInfo, shortDate } from '../../lib/purchaseFormat'
import { downloadCsv } from '../../lib/reportFormat'

const card = 'rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900'
const th = 'px-4 py-3 font-medium'
const thead =
  'border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400'

export default function PurchaseReportTab({ from, to }: { from: string; to: string }) {
  const query = useQuery({ queryKey: ['report-purchases', from, to], queryFn: () => getPurchaseReport(from, to) })
  const data = query.data

  if (query.isLoading) return <div className="h-48 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
  if (query.isError || !data) {
    return <p className="p-10 text-center text-sm text-red-600">{query.error instanceof Error ? query.error.message : 'Gagal memuat'}</p>
  }

  function exportCsv() {
    if (!data) return
    downloadCsv(`pembelian_${from}_${to}.csv`, [
      ['Jenis', 'Nama', 'Jumlah (satuan pakai)', 'Nilai (Rp)'],
      ...data.bySupplier.map((s) => ['Pemasok', s.name, s.receipts, s.value]),
      ...data.byIngredient.map((i) => ['Bahan', `${i.name} (${i.unit})`, i.quantity, i.value]),
    ])
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: 'Pembelian diterima', value: formatRupiah(data.totals.receivedValue) },
          { label: 'Penerimaan barang', value: String(data.totals.receipts) },
          { label: 'PO dibuat', value: String(data.totals.ordersCreated) },
          { label: 'Hutang ke pemasok (saat ini)', value: formatRupiah(data.totals.payable) },
        ].map((s) => (
          <div key={s.label} className={card}>
            <p className="text-sm text-slate-500 dark:text-slate-400">{s.label}</p>
            <p className="mt-1 text-xl font-bold text-slate-800 dark:text-white">{s.value}</p>
          </div>
        ))}
      </div>

      <div className="flex justify-end">
        <button onClick={exportCsv} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">
          <Download className="h-4 w-4" />
          Unduh CSV
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <h3 className="border-b border-slate-200 px-5 py-4 font-semibold text-slate-800 dark:border-slate-800 dark:text-white">Per pemasok</h3>
          {data.bySupplier.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">Belum ada penerimaan barang pada periode ini.</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className={thead}>
                <tr>
                  <th className={th}>Pemasok</th>
                  <th className={th}>Penerimaan</th>
                  <th className={`${th} text-right`}>Nilai</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.bySupplier.map((s) => (
                  <tr key={s.supplierId}>
                    <td className="px-4 py-3 font-medium text-slate-800 dark:text-white">{s.name}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{s.receipts}</td>
                    <td className="px-4 py-3 text-right font-medium text-slate-800 dark:text-white">{formatRupiah(s.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <h3 className="border-b border-slate-200 px-5 py-4 font-semibold text-slate-800 dark:border-slate-800 dark:text-white">Per bahan</h3>
          {data.byIngredient.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">Belum ada penerimaan barang pada periode ini.</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className={thead}>
                <tr>
                  <th className={th}>Bahan</th>
                  <th className={th}>Jumlah</th>
                  <th className={`${th} text-right`}>Nilai</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.byIngredient.map((i) => (
                  <tr key={i.ingredientId}>
                    <td className="px-4 py-3 font-medium text-slate-800 dark:text-white">{i.name}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {i.quantity.toLocaleString('id-ID')} {i.unit}
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-slate-800 dark:text-white">{formatRupiah(i.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {data.payables.length > 0 && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <h3 className="border-b border-slate-200 px-5 py-4 font-semibold text-slate-800 dark:border-slate-800 dark:text-white">Hutang belum lunas</h3>
          <ul className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
            {data.payables.map((p) => (
              <li key={p.id} className="flex items-center justify-between px-5 py-3">
                <span className="text-slate-700 dark:text-slate-200">
                  {p.number} <span className="text-slate-400">· {p.supplier}</span>
                </span>
                <span className="font-semibold text-rose-600 dark:text-rose-400">{formatRupiah(p.value)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <h3 className="border-b border-slate-200 px-5 py-4 font-semibold text-slate-800 dark:border-slate-800 dark:text-white">PO yang dibuat pada periode ini</h3>
        {data.orders.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">Tidak ada PO.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-120 text-left text-sm">
              <thead className={thead}>
                <tr>
                  <th className={th}>No. PO</th>
                  <th className={th}>Pemasok</th>
                  <th className={th}>Tanggal</th>
                  <th className={th}>Status</th>
                  <th className={`${th} text-right`}>Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.orders.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-3 font-medium text-slate-800 dark:text-white">{o.number}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{o.supplier.name}</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{shortDate(o.createdAt)}</td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${purchaseStatusInfo[o.status].className}`}>{purchaseStatusInfo[o.status].label}</span>
                    </td>
                    <td className="px-4 py-3 text-right font-medium text-slate-800 dark:text-white">{formatRupiah(o.subtotal)}</td>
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