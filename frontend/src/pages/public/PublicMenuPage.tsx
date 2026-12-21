import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query'
import { AlertCircle, ChefHat, Clock, Loader2, Minus, Plus, Search, ShoppingBag, Trash2, Utensils } from 'lucide-react'
import Modal from '../../components/Modal'
import ProductOptionsModal from '../cashier/ProductOptionsModal'
import {
  createPublicOrder,
  getPublicMenu,
  getPublicOrderStatus,
  getPublicQuote,
} from '../../services/publicMenu'
import type { PublicItem, PublicProduct } from '../../services/publicMenu'
import type { CartLine } from '../../stores/cartStore'
import { formatRupiah } from '../../lib/format'
import { formatPercent } from '../../lib/pricing'

const fieldClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition focus:border-amber-500 focus:ring-4 focus:ring-amber-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white'

const MAX_QTY = 20

function lineKey(line: Omit<CartLine, 'key'>): string {
  const mods = line.modifiers
    .map((m) => m.id)
    .sort((a, b) => a - b)
    .join(',')
  return `${line.productId}|${line.variantId ?? 0}|${mods}|${line.note.trim().toLowerCase()}`
}

// Keranjang pelanggan hanya ada di ponselnya sendiri
function usePublicCart() {
  const [lines, setLines] = useState<CartLine[]>([])

  const add = (line: Omit<CartLine, 'key'>) =>
    setLines((prev) => {
      const key = lineKey(line)
      const existing = prev.find((l) => l.key === key)
      if (existing) {
        return prev.map((l) => (l.key === key ? { ...l, quantity: Math.min(MAX_QTY, l.quantity + line.quantity) } : l))
      }
      return [...prev, { ...line, key }]
    })

  const setQuantity = (key: string, quantity: number) =>
    setLines((prev) =>
      quantity <= 0
        ? prev.filter((l) => l.key !== key)
        : prev.map((l) => (l.key === key ? { ...l, quantity: Math.min(MAX_QTY, quantity) } : l)),
    )

  const clear = () => setLines([])

  const items: PublicItem[] = lines.map((l) => ({
    productId: l.productId,
    variantId: l.variantId,
    modifierIds: l.modifiers.map((m) => m.id),
    quantity: l.quantity,
    note: l.note || null,
  }))

  return { lines, items, add, setQuantity, clear }
}

const statusText: Record<string, { title: string; text: string }> = {
  DRAFT: { title: 'Menunggu konfirmasi', text: 'Pesanan Anda sudah masuk. Kasir akan segera mengonfirmasinya.' },
  PLACED: { title: 'Diterima dapur', text: 'Pesanan sudah dikonfirmasi dan sedang antre di dapur.' },
  CONFIRMED: { title: 'Diterima dapur', text: 'Pesanan sudah dikonfirmasi dan sedang antre di dapur.' },
  PREPARING: { title: 'Sedang disiapkan', text: 'Dapur sedang menyiapkan pesanan Anda.' },
  READY: { title: 'Siap diantar', text: 'Pesanan sudah siap dan segera diantar ke meja Anda.' },
  SERVED: { title: 'Sudah disajikan', text: 'Selamat menikmati!' },
  COMPLETED: { title: 'Selesai', text: 'Terima kasih sudah berkunjung!' },
  CANCELLED: { title: 'Pesanan tidak dapat diproses', text: 'Mohon maaf. Silakan hubungi pelayan.' },
}

function OrderStatusView({ token, number, onNewOrder }: { token: string; number: string; onNewOrder: () => void }) {
  const query = useQuery({
    queryKey: ['public-order', token, number],
    queryFn: () => getPublicOrderStatus(token, number),
    refetchInterval: 8_000,
    retry: false,
  })

  const order = query.data
  const info = order ? (statusText[order.status] ?? statusText.DRAFT) : null
  const cancelled = order?.status === 'CANCELLED'

  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center p-6 text-center">
      <div
        className={`rounded-full p-5 ${
          cancelled
            ? 'bg-red-100 text-red-600 dark:bg-red-500/15 dark:text-red-400'
            : 'bg-amber-100 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400'
        }`}
      >
        {cancelled ? <AlertCircle className="h-10 w-10" /> : order?.status === 'PREPARING' ? <ChefHat className="h-10 w-10" /> : <Clock className="h-10 w-10" />}
      </div>

      <p className="mt-5 text-sm text-slate-500 dark:text-slate-400">Pesanan {number}</p>
      <h1 className="mt-1 text-2xl font-bold text-slate-800 dark:text-white">{info?.title ?? 'Memuat status...'}</h1>
      <p className="mt-2 text-slate-600 dark:text-slate-300">{info?.text}</p>

      {cancelled && order?.cancelReason && (
        <p className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-400">
          Alasan: {order.cancelReason}
        </p>
      )}

      {order && !cancelled && (
        <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">
          Total {formatRupiah(order.total)}. Pembayaran dilakukan di kasir.
        </p>
      )}

      <button
        onClick={onNewOrder}
        className="mt-8 rounded-xl bg-amber-500 px-6 py-3 font-semibold text-white shadow-lg shadow-amber-500/30 transition hover:bg-amber-600 active:scale-[0.98]"
      >
        Pesan lagi
      </button>
    </div>
  )
}

export default function PublicMenuPage() {
  const { token = '' } = useParams()
  const storageKey = `pos_qr_order_${token}`

  const menuQuery = useQuery({ queryKey: ['public-menu', token], queryFn: () => getPublicMenu(token), retry: false })
  const cart = usePublicCart()

  const [category, setCategory] = useState<number | null>(null)
  const [search, setSearch] = useState('')
  const [optionsFor, setOptionsFor] = useState<PublicProduct | null>(null)
  const [cartOpen, setCartOpen] = useState(false)
  const [customerName, setCustomerName] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [sentNumber, setSentNumber] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(storageKey)
    } catch {
      return null
    }
  })

  const quoteQuery = useQuery({
    queryKey: ['public-quote', token, cart.items],
    queryFn: () => getPublicQuote(token, cart.items),
    enabled: cart.items.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    retry: false,
  })
  const quote = quoteQuery.data

  const submit = useMutation({
    mutationFn: () => createPublicOrder(token, { items: cart.items, customerName: customerName.trim() || null, note: note.trim() || null }),
    onSuccess: (result) => {
      try {
        sessionStorage.setItem(storageKey, result.number)
      } catch {
        // abaikan bila penyimpanan browser tidak tersedia
      }
      setSentNumber(result.number)
      cart.clear()
      setNote('')
      setCartOpen(false)
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Gagal mengirim pesanan'),
  })

  useEffect(() => {
    document.title = menuQuery.data ? `Menu · ${menuQuery.data.business.name}` : 'Menu'
  }, [menuQuery.data])

  if (menuQuery.isLoading) {
    return <div className="flex min-h-screen items-center justify-center text-slate-500">Memuat menu...</div>
  }

  if (menuQuery.isError || !menuQuery.data) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center p-6 text-center">
        <div className="rounded-full bg-red-100 p-5 text-red-600 dark:bg-red-500/15 dark:text-red-400">
          <AlertCircle className="h-10 w-10" />
        </div>
        <h1 className="mt-5 text-xl font-bold text-slate-800 dark:text-white">Menu tidak dapat dibuka</h1>
        <p className="mt-2 text-slate-600 dark:text-slate-300">
          {menuQuery.error instanceof Error ? menuQuery.error.message : 'QR Code tidak valid. Mohon panggil pelayan.'}
        </p>
      </div>
    )
  }

  if (sentNumber) {
    return (
      <OrderStatusView
        token={token}
        number={sentNumber}
        onNewOrder={() => {
          try {
            sessionStorage.removeItem(storageKey)
          } catch {
            // abaikan
          }
          setSentNumber(null)
        }}
      />
    )
  }

  const menu = menuQuery.data
  const keyword = search.trim().toLowerCase()
  const visible = menu.products.filter(
    (p) => (category === null || p.categoryId === category) && (keyword === '' || p.name.toLowerCase().includes(keyword)),
  )

  const itemCount = cart.lines.reduce((s, l) => s + l.quantity, 0)
  const subtotal = cart.lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0)

  function pick(p: PublicProduct) {
    if (!p.available) return
    const hasOptions = p.variants.length > 0 || p.modifierGroups.length > 0
    if (hasOptions) return setOptionsFor(p)

    cart.add({
      productId: p.id,
      name: p.name,
      variantId: null,
      variantName: null,
      modifiers: [],
      unitPrice: p.price,
      quantity: 1,
      note: '',
    })
  }

  const chip = (active: boolean) =>
    `whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium transition ${
      active
        ? 'bg-amber-500 text-white shadow-md shadow-amber-500/30'
        : 'border border-slate-200 bg-white text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
    }`

  return (
    <div className="mx-auto min-h-screen max-w-2xl bg-slate-50 pb-28 dark:bg-slate-950">
      <header className="sticky top-0 z-20 space-y-3 border-b border-slate-200 bg-white/95 px-4 pb-3 pt-4 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl bg-amber-500 p-2 text-white">
              <Utensils className="h-5 w-5" />
            </div>
            <div className="leading-tight">
              <h1 className="font-bold text-slate-800 dark:text-white">{menu.business.name}</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">Meja {menu.table.name} · {menu.table.area}</p>
            </div>
          </div>
        </div>

        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari menu..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-800 outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1">
          <button onClick={() => setCategory(null)} className={chip(category === null)}>
            Semua
          </button>
          {menu.categories.map((c) => (
            <button key={c.id} onClick={() => setCategory(c.id)} className={chip(category === c.id)}>
              {c.name}
            </button>
          ))}
        </div>
      </header>

      <main className="space-y-3 p-4">
        {visible.length === 0 ? (
          <p className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">Menu tidak ditemukan.</p>
        ) : (
          visible.map((p) => (
            <button
              key={p.id}
              onClick={() => pick(p)}
              disabled={!p.available}
              className="flex w-full items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-left transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-2xl font-bold text-amber-700 dark:bg-amber-500/15 dark:text-amber-400">
                {p.name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-800 dark:text-white">{p.name}</p>
                {p.description && <p className="line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{p.description}</p>}
                <p className="mt-1 text-sm font-medium text-amber-600 dark:text-amber-400">
                  {p.variants.length > 1 ? 'mulai ' : ''}
                  {formatRupiah(p.price)}
                </p>
              </div>
              {p.available ? (
                <span className="shrink-0 rounded-full bg-amber-500 p-2 text-white">
                  <Plus className="h-4 w-4" />
                </span>
              ) : (
                <span className="shrink-0 rounded-full bg-slate-200 px-3 py-1 text-xs font-semibold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                  Habis
                </span>
              )}
            </button>
          ))
        )}
      </main>

      {itemCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 p-3">
          <button
            onClick={() => {
              setError('')
              setCartOpen(true)
            }}
            className="mx-auto flex w-full max-w-2xl items-center justify-between rounded-2xl bg-amber-500 px-5 py-4 font-semibold text-white shadow-xl shadow-amber-500/40 active:scale-[0.98]"
          >
            <span className="flex items-center gap-2">
              <ShoppingBag className="h-5 w-5" />
              Lihat pesanan · {itemCount} item
            </span>
            <span>{formatRupiah(quote?.total ?? subtotal)}</span>
          </button>
        </div>
      )}

      {optionsFor && (
        <ProductOptionsModal key={optionsFor.id} product={optionsFor} onAdd={cart.add} onClose={() => setOptionsFor(null)} />
      )}

      {cartOpen && (
        <Modal title="Pesanan Anda" onClose={() => setCartOpen(false)}>
          <div className="space-y-4">
            <ul className="space-y-3">
              {cart.lines.map((l) => (
                <li key={l.key} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-800 dark:text-white">
                        {l.name}
                        {l.variantName ? ` (${l.variantName})` : ''}
                      </p>
                      {l.modifiers.length > 0 && <p className="text-xs text-slate-500">{l.modifiers.map((m) => m.name).join(', ')}</p>}
                      {l.note && <p className="text-xs italic text-slate-500">“{l.note}”</p>}
                    </div>
                    <button aria-label={`Hapus ${l.name}`} onClick={() => cart.setQuantity(l.key, 0)} className="rounded-lg p-1.5 text-slate-400 hover:text-red-600">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <div className="flex items-center gap-1 rounded-lg border border-slate-200 p-0.5 dark:border-slate-700">
                      <button aria-label="Kurangi" onClick={() => cart.setQuantity(l.key, l.quantity - 1)} className="rounded-md p-1.5 text-slate-600 dark:text-slate-300">
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-7 text-center text-sm font-semibold text-slate-800 dark:text-white">{l.quantity}</span>
                      <button aria-label="Tambah" onClick={() => cart.setQuantity(l.key, l.quantity + 1)} className="rounded-md p-1.5 text-slate-600 dark:text-slate-300">
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="font-semibold text-slate-800 dark:text-white">{formatRupiah(l.unitPrice * l.quantity)}</p>
                  </div>
                </li>
              ))}
            </ul>

            <input className={fieldClass} placeholder="Nama Anda (opsional)" maxLength={40} value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
            <input className={fieldClass} placeholder="Catatan untuk pesanan (opsional)" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />

            <dl className="space-y-1 text-sm">
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <dt>Subtotal</dt>
                <dd>{formatRupiah(quote?.subtotal ?? subtotal)}</dd>
              </div>
              {quote?.discounts.map((d, i) => (
                <div key={`${d.name}-${i}`} className="flex justify-between text-emerald-600 dark:text-emerald-400">
                  <dt>{d.name}</dt>
                  <dd>-{formatRupiah(d.amount)}</dd>
                </div>
              ))}
              {quote && quote.serviceAmount > 0 && (
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <dt>Service charge ({formatPercent(quote.serviceBp)})</dt>
                  <dd>{formatRupiah(quote.serviceAmount)}</dd>
                </div>
              )}
              {quote && quote.taxAmount > 0 && (
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <dt>Pajak ({formatPercent(quote.taxBp)})</dt>
                  <dd>{formatRupiah(quote.taxAmount)}</dd>
                </div>
              )}
              {quote && quote.roundingAmount !== 0 && (
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <dt>Pembulatan</dt>
                  <dd>{formatRupiah(quote.roundingAmount)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-800 dark:border-slate-800 dark:text-white">
                <dt>Total</dt>
                <dd>{quote ? formatRupiah(quote.total) : 'Menghitung...'}</dd>
              </div>
            </dl>

            {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-400">{error}</p>}

            <button
              onClick={() => {
                setError('')
                submit.mutate()
              }}
              disabled={submit.isPending || cart.lines.length === 0}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-3.5 font-semibold text-white shadow-lg shadow-amber-500/30 transition hover:bg-amber-600 active:scale-[0.98] disabled:opacity-60"
            >
              {submit.isPending && <Loader2 className="h-5 w-5 animate-spin" />}
              Kirim Pesanan
            </button>
            <p className="text-center text-xs text-slate-500 dark:text-slate-400">Pembayaran dilakukan di kasir.</p>
          </div>
        </Modal>
      )}
    </div>
  )
}