import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import Modal from '../../components/Modal'
import Toggle from '../../components/Toggle'
import { getCategories, getProducts } from '../../services/products'
import { createPromotion, updatePromotion } from '../../services/promotions'
import type { Promotion, PromotionInput, PromotionType } from '../../services/promotions'
import { useToastStore } from '../../stores/toastStore'
import { dayNames } from '../../lib/promoFormat'

const fieldClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition focus:border-amber-500 focus:ring-4 focus:ring-amber-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white'
const labelClass = 'mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300'
const sectionClass = 'rounded-2xl border border-slate-200 p-4 dark:border-slate-800'

const typeOptions: { value: PromotionType; label: string }[] = [
  { value: 'PERCENT', label: 'Persentase' },
  { value: 'FIXED', label: 'Nominal' },
  { value: 'BUY_X_GET_Y', label: 'Beli X gratis Y' },
]

const localDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('sv-SE') : '')

export default function PromotionModal({ promo, onClose }: { promo: Promotion | null; onClose: () => void }) {
  const queryClient = useQueryClient()
  const push = useToastStore((s) => s.push)

  const productsQuery = useQuery({
    queryKey: ['promo-products'],
    queryFn: () => getProducts({ search: '', categoryId: null, status: 'active' }),
  })
  const categoriesQuery = useQuery({ queryKey: ['categories'], queryFn: getCategories })
  const products = productsQuery.data ?? []
  const categories = (categoriesQuery.data ?? []).filter((c) => c.isActive)

  const [name, setName] = useState(promo?.name ?? '')
  const [code, setCode] = useState(promo?.code ?? '')
  const [type, setType] = useState<PromotionType>(promo?.type ?? 'PERCENT')
  const [value, setValue] = useState(
    promo ? String(promo.type === 'PERCENT' ? promo.value / 100 : promo.value || '') : '',
  )
  const [buyQty, setBuyQty] = useState(String(promo?.buyQty ?? 2))
  const [getQty, setGetQty] = useState(String(promo?.getQty ?? 1))
  const [maxDiscount, setMaxDiscount] = useState(promo?.maxDiscount ? String(promo.maxDiscount) : '')
  const [minSubtotal, setMinSubtotal] = useState(promo?.minSubtotal ? String(promo.minSubtotal) : '')
  const [startDate, setStartDate] = useState(localDate(promo?.startDate ?? null))
  const [endDate, setEndDate] = useState(localDate(promo?.endDate ?? null))
  const [startTime, setStartTime] = useState(promo?.startTime ?? '')
  const [endTime, setEndTime] = useState(promo?.endTime ?? '')
  const [days, setDays] = useState<number[]>(promo?.daysOfWeek ?? [])
  const [usageLimit, setUsageLimit] = useState(promo?.usageLimit ? String(promo.usageLimit) : '')
  const [stackable, setStackable] = useState(promo?.stackable ?? false)
  const [categoryIds, setCategoryIds] = useState<number[]>(promo?.categories.map((c) => c.id) ?? [])
  const [productIds, setProductIds] = useState<number[]>(promo?.products.map((p) => p.id) ?? [])
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')

  const mutation = useMutation({
    mutationFn: (data: PromotionInput) => (promo ? updatePromotion(promo.id, data) : createPromotion(data)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['promotions'] })
      push('success', promo ? 'Promo diperbarui' : 'Promo dibuat')
      onClose()
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Gagal menyimpan promo'),
  })

  const toggle = (list: number[], id: number) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id])

  function handleSubmit() {
    setError('')
    if (!name.trim()) return setError('Nama promo wajib diisi')

    const cleanCode = code.trim().toUpperCase().replace(/\s+/g, '')
    if (cleanCode && !/^[A-Z0-9_-]{3,30}$/.test(cleanCode)) {
      return setError('Kode hanya boleh huruf, angka, strip, atau garis bawah (3 sampai 30 karakter)')
    }

    let stored = 0
    const number = Number(value.replace(',', '.'))
    if (type === 'PERCENT') {
      stored = Math.round(number * 100)
      if (!Number.isFinite(number) || stored < 1 || stored > 10000) return setError('Persentase harus antara 0,01 dan 100')
    } else if (type === 'FIXED') {
      stored = Math.round(number)
      if (!Number.isFinite(number) || stored < 1) return setError('Nilai diskon minimal Rp1')
    } else {
      if (productIds.length === 0 && categoryIds.length === 0) {
        return setError('Pilih produk atau kategori sasaran untuk promo Beli X Gratis Y')
      }
    }

    const buy = Number(buyQty)
    const get = Number(getQty)
    if (type === 'BUY_X_GET_Y' && (!Number.isInteger(buy) || buy < 1 || !Number.isInteger(get) || get < 1)) {
      return setError('Jumlah beli dan jumlah gratis harus bilangan bulat minimal 1')
    }

    if (!!startTime !== !!endTime) return setError('Jam mulai dan jam selesai harus diisi bersamaan')
    if (startDate && endDate && startDate > endDate) return setError('Tanggal mulai tidak boleh setelah tanggal berakhir')

    const max = maxDiscount === '' ? null : Number(maxDiscount)
    const min = minSubtotal === '' ? 0 : Number(minSubtotal)
    const limit = usageLimit === '' ? null : Number(usageLimit)
    if ((max !== null && (!Number.isInteger(max) || max < 1)) || !Number.isInteger(min) || min < 0) {
      return setError('Batas diskon dan minimum belanja harus bilangan bulat')
    }
    if (limit !== null && (!Number.isInteger(limit) || limit < 1)) return setError('Kuota pemakaian harus bilangan bulat minimal 1')

    mutation.mutate({
      name: name.trim(),
      code: cleanCode || null,
      type,
      value: stored,
      buyQty: type === 'BUY_X_GET_Y' ? buy : 1,
      getQty: type === 'BUY_X_GET_Y' ? get : 1,
      maxDiscount: type === 'PERCENT' ? max : null,
      minSubtotal: min,
      startDate: startDate || null,
      endDate: endDate || null,
      startTime: startTime || null,
      endTime: endTime || null,
      daysOfWeek: days,
      usageLimit: limit,
      stackable,
      productIds,
      categoryIds,
    })
  }

  const visibleProducts = products.filter((p) => p.name.toLowerCase().includes(search.trim().toLowerCase()))

  const chip = (active: boolean) =>
    `rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
      active
        ? 'bg-amber-500 text-white shadow-md shadow-amber-500/30'
        : 'bg-slate-100 text-slate-700 hover:bg-amber-100 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-amber-500/20'
    }`

  return (
    <Modal title={promo ? 'Ubah Promo' : 'Promo Baru'} onClose={onClose} wide>
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="pm-name">Nama promo</label>
            <input id="pm-name" className={fieldClass} value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label className={labelClass} htmlFor="pm-code">Kode voucher (opsional)</label>
            <input id="pm-code" className={`${fieldClass} uppercase`} value={code} maxLength={30} onChange={(e) => setCode(e.target.value)} placeholder="Kosongkan agar berlaku otomatis" />
          </div>
        </div>

        <div className={sectionClass}>
          <p className="mb-3 text-sm font-semibold text-slate-800 dark:text-white">Jenis dan nilai</p>
          <div className="flex flex-wrap gap-2">
            {typeOptions.map((t) => (
              <button key={t.value} type="button" onClick={() => setType(t.value)} className={chip(type === t.value)}>
                {t.label}
              </button>
            ))}
          </div>

          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {type !== 'BUY_X_GET_Y' ? (
              <div>
                <label className={labelClass} htmlFor="pm-value">{type === 'PERCENT' ? 'Persentase diskon (%)' : 'Nilai diskon (Rp)'}</label>
                <input id="pm-value" inputMode="decimal" className={fieldClass} value={value} onChange={(e) => setValue(e.target.value)} />
              </div>
            ) : (
              <>
                <div>
                  <label className={labelClass} htmlFor="pm-buy">Beli (jumlah)</label>
                  <input id="pm-buy" type="number" min={1} className={fieldClass} value={buyQty} onChange={(e) => setBuyQty(e.target.value)} />
                </div>
                <div>
                  <label className={labelClass} htmlFor="pm-get">Gratis (jumlah)</label>
                  <input id="pm-get" type="number" min={1} className={fieldClass} value={getQty} onChange={(e) => setGetQty(e.target.value)} />
                </div>
              </>
            )}

            {type === 'PERCENT' && (
              <div>
                <label className={labelClass} htmlFor="pm-max">Batas maksimum diskon (Rp, opsional)</label>
                <input id="pm-max" type="number" min={1} className={fieldClass} value={maxDiscount} onChange={(e) => setMaxDiscount(e.target.value)} />
              </div>
            )}
            <div>
              <label className={labelClass} htmlFor="pm-min">Minimum belanja (Rp, opsional)</label>
              <input id="pm-min" type="number" min={0} className={fieldClass} value={minSubtotal} onChange={(e) => setMinSubtotal(e.target.value)} />
            </div>
          </div>
        </div>

        <div className={sectionClass}>
          <p className="text-sm font-semibold text-slate-800 dark:text-white">Sasaran</p>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            {type === 'BUY_X_GET_Y' ? 'Wajib dipilih.' : 'Kosongkan semuanya agar berlaku untuk seluruh pesanan.'}
          </p>

          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-400">Kategori</p>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => (
              <button key={c.id} type="button" onClick={() => setCategoryIds((l) => toggle(l, c.id))} className={chip(categoryIds.includes(c.id))}>
                {c.name}
              </button>
            ))}
          </div>

          <p className="mb-2 mt-4 text-xs font-medium uppercase tracking-wide text-slate-400">Produk ({productIds.length} dipilih)</p>
          <input className={fieldClass} placeholder="Cari produk..." value={search} onChange={(e) => setSearch(e.target.value)} />
          <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-2 dark:border-slate-800">
            {visibleProducts.map((p) => (
              <li key={p.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800">
                  <input type="checkbox" className="h-4 w-4 accent-amber-500" checked={productIds.includes(p.id)} onChange={() => setProductIds((l) => toggle(l, p.id))} />
                  {p.name}
                </label>
              </li>
            ))}
          </ul>
        </div>

        <div className={sectionClass}>
          <p className="mb-3 text-sm font-semibold text-slate-800 dark:text-white">Jadwal</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass} htmlFor="pm-sd">Mulai tanggal</label>
              <input id="pm-sd" type="date" className={fieldClass} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </div>
            <div>
              <label className={labelClass} htmlFor="pm-ed">Sampai tanggal</label>
              <input id="pm-ed" type="date" className={fieldClass} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
            <div>
              <label className={labelClass} htmlFor="pm-st">Jam mulai</label>
              <input id="pm-st" type="time" className={fieldClass} value={startTime} onChange={(e) => setStartTime(e.target.value)} />
            </div>
            <div>
              <label className={labelClass} htmlFor="pm-et">Jam selesai</label>
              <input id="pm-et" type="time" className={fieldClass} value={endTime} onChange={(e) => setEndTime(e.target.value)} />
            </div>
          </div>
          <p className="mb-2 mt-4 text-xs font-medium uppercase tracking-wide text-slate-400">Hari berlaku (kosong = setiap hari)</p>
          <div className="flex flex-wrap gap-2">
            {dayNames.map((d, i) => (
              <button key={d} type="button" onClick={() => setDays((l) => toggle(l, i))} className={chip(days.includes(i))}>
                {d}
              </button>
            ))}
          </div>
        </div>

        <div className={sectionClass}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass} htmlFor="pm-limit">Kuota pemakaian (opsional)</label>
              <input id="pm-limit" type="number" min={1} className={fieldClass} value={usageLimit} onChange={(e) => setUsageLimit(e.target.value)} placeholder="Tanpa batas" />
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-3 pb-2 text-sm font-medium text-slate-700 dark:text-slate-300">
                <Toggle checked={stackable} onChange={setStackable} label="Dapat digabung dengan promo lain" />
                Dapat digabung dengan promo lain
              </label>
            </div>
          </div>
        </div>

        {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-400">{error}</p>}

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
            Batal
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={mutation.isPending}
            className="flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-amber-500/30 transition hover:bg-amber-600 active:scale-[0.98] disabled:opacity-70"
          >
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Simpan
          </button>
        </div>
      </div>
    </Modal>
  )
}