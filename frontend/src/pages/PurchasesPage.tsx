import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Search, Truck } from 'lucide-react'
import Toggle from '../components/Toggle'
import SupplierModal from './purchasing/SupplierModal'
import PurchaseOrderModal from './purchasing/PurchaseOrderModal'
import PurchaseOrderDetail from './purchasing/PurchaseOrderDetail'
import { getPurchaseOrders, getSuppliers, updateSupplier } from '../services/purchasing'
import type { PurchaseDetail, Supplier } from '../services/purchasing'
import { useAuthStore } from '../stores/authStore'
import { useToastStore } from '../stores/toastStore'
import { formatRupiah } from '../lib/format'
import { purchaseStatusInfo, shortDate } from '../lib/purchaseFormat'

type Tab = 'orders' | 'suppliers'

const statusFilters = [
  { value: '', label: 'Semua' },
  { value: 'DRAFT', label: 'Draf' },
  { value: 'ORDERED', label: 'Dipesan' },
  { value: 'PARTIALLY_RECEIVED', label: 'Sebagian' },
  { value: 'RECEIVED', label: 'Diterima' },
  { value: 'CANCELLED', label: 'Dibatalkan' },
]

export default function PurchasesPage() {
  const user = useAuthStore((s) => s.user)
  const push = useToastStore((s) => s.push)
  const queryClient = useQueryClient()
  const canManage = !!user?.permissions.includes('purchase.manage')

  const [tab, setTab] = useState<Tab>('orders')
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [poForm, setPoForm] = useState<PurchaseDetail | 'new' | null>(null)
  const [detailId, setDetailId] = useState<number | null>(null)
  const [supplierForm, setSupplierForm] = useState<Supplier | 'new' | null>(null)

  const ordersQuery = useQuery({
    queryKey: ['purchase-orders', status, search.trim()],
    queryFn: () => getPurchaseOrders({ status, search: search.trim() }),
  })
  const suppliersQuery = useQuery({ queryKey: ['suppliers'], queryFn: getSuppliers })

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: number; isActive: boolean }) => updateSupplier(id, { isActive }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['suppliers'] }),
    onError: (e) => push('error', e instanceof Error ? e.message : 'Gagal mengubah status pemasok'),
  })

  const orders = ordersQuery.data ?? []
  const suppliers = suppliersQuery.data ?? []

  const chip = (active: boolean) =>
    `whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium transition ${
      active
        ? 'bg-amber-500 text-white shadow-md shadow-amber-500/30'
        : 'border border-slate-200 bg-white text-slate-600 hover:bg-amber-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
    }`

  const th = 'px-4 py-3 font-medium'
  const thead =
    'border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400'

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-white">Pembelian</h1>
          <p className="mt-1 text-slate-500 dark:text-slate-400">Purchase order, penerimaan barang, dan pemasok.</p>
        </div>
        {canManage && (
          <button
            onClick={() => (tab === 'orders' ? setPoForm('new') : setSupplierForm('new'))}
            className="flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-amber-500/30 transition hover:bg-amber-600 active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" />
            {tab === 'orders' ? 'PO Baru' : 'Pemasok Baru'}
          </button>
        )}
      </div>

      <div className="flex gap-2">
        <button className={chip(tab === 'orders')} onClick={() => setTab('orders')}>
          Purchase Order
        </button>
        <button className={chip(tab === 'suppliers')} onClick={() => setTab('suppliers')}>
          Pemasok
        </button>
      </div>

      {tab === 'orders' ? (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-1 gap-2 overflow-x-auto pb-1">
              {statusFilters.map((f) => (
                <button key={f.value} className={chip(status === f.value)} onClick={() => setStatus(f.value)}>
                  {f.label}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nomor PO..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-800 outline-none transition focus:border-amber-500 focus:ring-4 focus:ring-amber-500/20 sm:w-56 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            {ordersQuery.isLoading ? (
              <div className="space-y-px">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-16 animate-pulse bg-slate-100 dark:bg-slate-800/60" />
                ))}
              </div>
            ) : ordersQuery.isError ? (
              <p className="p-10 text-center text-sm text-red-600">
                {ordersQuery.error instanceof Error ? ordersQuery.error.message : 'Gagal memuat PO'}
              </p>
            ) : orders.length === 0 ? (
              <div className="flex flex-col items-center p-12 text-center">
                <div className="rounded-2xl bg-amber-100 p-4 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
                  <Truck className="h-8 w-8" />
                </div>
                <p className="mt-4 font-semibold text-slate-700 dark:text-slate-200">Belum ada purchase order</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-160 text-left text-sm">
                  <thead className={thead}>
                    <tr>
                      <th className={th}>No. PO</th>
                      <th className={th}>Pemasok</th>
                      <th className={th}>Tanggal</th>
                      <th className={th}>Status</th>
                      <th className={th}>Diterima</th>
                      <th className={th}>Total</th>
                      <th className={th}>Tagihan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {orders.map((o) => {
                      const ordered = o.items.reduce((s, i) => s + i.quantityOrdered, 0)
                      const received = o.items.reduce((s, i) => s + Math.min(i.quantityReceived, i.quantityOrdered), 0)
                      const pct = ordered > 0 ? Math.round((received / ordered) * 100) : 0

                      return (
                        <tr key={o.id} onClick={() => setDetailId(o.id)} className="cursor-pointer transition hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="px-4 py-3 font-medium text-slate-800 dark:text-white">{o.number}</td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{o.supplier.name}</td>
                          <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{shortDate(o.orderDate)}</td>
                          <td className="px-4 py-3">
                            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${purchaseStatusInfo[o.status].className}`}>
                              {purchaseStatusInfo[o.status].label}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <div className="h-2 w-20 rounded-full bg-slate-100 dark:bg-slate-800">
                                <div className="h-2 rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
                              </div>
                              <span className="text-xs text-slate-500 dark:text-slate-400">{pct}%</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-800 dark:text-white">{formatRupiah(o.subtotal)}</td>
                          <td className="px-4 py-3">
                            {o.status === 'DRAFT' || o.status === 'CANCELLED' ? (
                              '—'
                            ) : o.isPaid ? (
                              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">Lunas</span>
                            ) : (
                              <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-700 dark:bg-rose-500/15 dark:text-rose-400">Belum lunas</span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          {suppliersQuery.isLoading ? (
            <div className="h-40 animate-pulse bg-slate-100 dark:bg-slate-800/60" />
          ) : suppliers.length === 0 ? (
            <p className="p-10 text-center text-sm text-slate-500">Belum ada pemasok.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-160 text-left text-sm">
                <thead className={thead}>
                  <tr>
                    <th className={th}>Pemasok</th>
                    <th className={th}>Kontak</th>
                    <th className={th}>Alamat</th>
                    <th className={th}>PO</th>
                    {canManage && <th className={th}>Aktif</th>}
                    {canManage && <th className={`${th} text-right`}>Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {suppliers.map((s) => (
                    <tr key={s.id} className={s.isActive ? '' : 'opacity-60'}>
                      <td className="px-4 py-3 font-medium text-slate-800 dark:text-white">{s.name}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {s.contactName ?? '—'}
                        {s.phone && <span className="block text-xs text-slate-400">{s.phone}</span>}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{s.address ?? '—'}</td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{s._count.purchaseOrders}</td>
                      {canManage && (
                        <td className="px-4 py-3">
                          <Toggle
                            checked={s.isActive}
                            disabled={toggleMutation.isPending}
                            onChange={(value) => toggleMutation.mutate({ id: s.id, isActive: value })}
                            label={`Pemasok ${s.name} aktif`}
                          />
                        </td>
                      )}
                      {canManage && (
                        <td className="px-4 py-3 text-right">
                          <button onClick={() => setSupplierForm(s)} aria-label={`Ubah ${s.name}`} className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 dark:hover:bg-slate-800">
                            <Pencil className="h-4 w-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {poForm && (
        <PurchaseOrderModal
          key={poForm === 'new' ? 'new' : poForm.id}
          po={poForm === 'new' ? null : poForm}
          onClose={() => setPoForm(null)}
          onSaved={(saved) => {
            setPoForm(null)
            setDetailId(saved.id)
          }}
        />
      )}
      {detailId !== null && (
        <PurchaseOrderDetail
          id={detailId}
          onClose={() => setDetailId(null)}
          onEdit={(po) => {
            setDetailId(null)
            setPoForm(po)
          }}
        />
      )}
      {supplierForm && (
        <SupplierModal
          key={supplierForm === 'new' ? 'new' : supplierForm.id}
          supplier={supplierForm === 'new' ? null : supplierForm}
          onClose={() => setSupplierForm(null)}
        />
      )}
    </div>
  )
}