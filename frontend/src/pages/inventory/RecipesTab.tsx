import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Plus, Search, Trash2 } from 'lucide-react'
import Modal from '../../components/Modal'
import { getIngredients, getRecipeData, saveModifierUsage, saveRecipe } from '../../services/inventory'
import type { Ingredient, RecipeModifier, RecipeProduct } from '../../services/inventory'
import { useToastStore } from '../../stores/toastStore'
import { formatRupiah } from '../../lib/format'

const fieldClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition focus:border-amber-500 focus:ring-4 focus:ring-amber-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white'

type Row = { key: number; ingredientId: string; quantity: string }
let rowKey = 0

function IngredientRows({
  rows,
  setRows,
  ingredients,
  disabled,
}: {
  rows: Row[]
  setRows: (rows: Row[]) => void
  ingredients: Ingredient[]
  disabled: boolean
}) {
  const update = (key: number, patch: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  return (
    <div className="space-y-2">
      {rows.map((r) => {
        const ing = ingredients.find((i) => String(i.id) === r.ingredientId)
        return (
          <div key={r.key} className="flex items-center gap-2">
            <select
              aria-label="Bahan"
              disabled={disabled}
              className={fieldClass}
              value={r.ingredientId}
              onChange={(e) => update(r.key, { ingredientId: e.target.value })}
            >
              <option value="">Pilih bahan...</option>
              {ingredients
                .filter((i) => i.isActive || String(i.id) === r.ingredientId)
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name}
                  </option>
                ))}
            </select>
            <input
              type="number"
              min={1}
              aria-label="Jumlah"
              disabled={disabled}
              className={`${fieldClass} max-w-28`}
              value={r.quantity}
              onChange={(e) => update(r.key, { quantity: e.target.value })}
            />
            <span className="w-12 shrink-0 text-sm text-slate-500 dark:text-slate-400">{ing?.unit ?? ''}</span>
            {!disabled && (
              <button
                type="button"
                aria-label="Hapus bahan"
                onClick={() => setRows(rows.filter((x) => x.key !== r.key))}
                className="rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}

function toPayload(rows: Row[]): { ingredientId: number; quantity: number }[] | string {
  const items: { ingredientId: number; quantity: number }[] = []
  for (const r of rows) {
    if (!r.ingredientId && !r.quantity) continue
    const quantity = Number(r.quantity)
    if (!r.ingredientId) return 'Pilih bahan di setiap baris'
    if (!Number.isInteger(quantity) || quantity < 1) return 'Jumlah harus bilangan bulat minimal 1'
    items.push({ ingredientId: Number(r.ingredientId), quantity })
  }
  return items
}

/* ---------- Editor resep satu lingkup (semua varian / varian tertentu) ---------- */

function RecipeForm({
  product,
  variantId,
  ingredients,
  canManage,
}: {
  product: RecipeProduct
  variantId: number | null
  ingredients: Ingredient[]
  canManage: boolean
}) {
  const queryClient = useQueryClient()
  const push = useToastStore((s) => s.push)

  const recipe = product.recipes.find((r) => r.variantId === variantId)
  const [rows, setRows] = useState<Row[]>(
    recipe?.items.map((i) => ({ key: rowKey++, ingredientId: String(i.ingredientId), quantity: String(i.quantity) })) ?? [],
  )
  const [yieldQty, setYieldQty] = useState(String(recipe?.yieldQuantity ?? 1))
  const [error, setError] = useState('')

  const mutation = useMutation({
    mutationFn: (items: { ingredientId: number; quantity: number }[]) =>
      saveRecipe({ productId: product.id, variantId, yieldQuantity: Number(yieldQty), items }),
    onSuccess: (_d, items) => {
      queryClient.invalidateQueries({ queryKey: ['recipe-data'] })
      push('success', items.length === 0 ? 'Resep dihapus' : 'Resep disimpan')
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Gagal menyimpan resep'),
  })

  function save() {
    setError('')
    const y = Number(yieldQty)
    if (!Number.isInteger(y) || y < 1) return setError('Hasil porsi harus bilangan bulat minimal 1')
    const payload = toPayload(rows)
    if (typeof payload === 'string') return setError(payload)
    mutation.mutate(payload)
  }

  // Estimasi HPP per porsi dari biaya rata-rata bahan saat ini
  const y = Number(yieldQty) || 1
  const hpp =
    rows.reduce((sum, r) => {
      const ing = ingredients.find((i) => String(i.id) === r.ingredientId)
      return sum + (ing ? ing.averageCost * (Number(r.quantity) || 0) : 0)
    }, 0) / y
  const variant = product.variants.find((v) => v.id === variantId)
  const price = product.price + (variant?.priceDelta ?? 0)
  const hasRows = rows.some((r) => r.ingredientId)

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <label htmlFor="r-yield" className="text-sm font-medium text-slate-700 dark:text-slate-300">
          Resep ini menghasilkan
        </label>
        <input
          id="r-yield"
          type="number"
          min={1}
          disabled={!canManage}
          className={`${fieldClass} max-w-24`}
          value={yieldQty}
          onChange={(e) => setYieldQty(e.target.value)}
        />
        <span className="text-sm text-slate-500 dark:text-slate-400">porsi</span>
      </div>

      <IngredientRows rows={rows} setRows={setRows} ingredients={ingredients} disabled={!canManage} />

      {canManage && (
        <button
          type="button"
          onClick={() => setRows([...rows, { key: rowKey++, ingredientId: '', quantity: '' }])}
          className="flex items-center gap-1.5 text-sm font-medium text-amber-600 hover:underline dark:text-amber-400"
        >
          <Plus className="h-4 w-4" />
          Tambah bahan
        </button>
      )}

      {hasRows && (
        <div className="grid gap-3 rounded-2xl bg-slate-50 p-4 text-sm sm:grid-cols-3 dark:bg-slate-800/60">
          <div>
            <p className="text-slate-500 dark:text-slate-400">Estimasi HPP / porsi</p>
            <p className="font-bold text-slate-800 dark:text-white">{formatRupiah(Math.round(hpp))}</p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">Harga jual</p>
            <p className="font-bold text-slate-800 dark:text-white">{formatRupiah(price)}</p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">Margin kasar</p>
            <p className="font-bold text-emerald-600 dark:text-emerald-400">
              {formatRupiah(Math.round(price - hpp))}
              {price > 0 && <span className="ml-1 text-xs font-medium">({Math.round(((price - hpp) / price) * 100)}%)</span>}
            </p>
          </div>
        </div>
      )}

      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-400">{error}</p>}

      {canManage && (
        <div className="flex flex-wrap gap-2">
          <button
            onClick={save}
            disabled={mutation.isPending}
            className="flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-amber-500/30 transition hover:bg-amber-600 active:scale-[0.98] disabled:opacity-60"
          >
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Simpan resep
          </button>
          <p className="self-center text-xs text-slate-500 dark:text-slate-400">Mengosongkan semua bahan lalu menyimpan akan menghapus resep.</p>
        </div>
      )}
    </div>
  )
}

/* ---------- Pemakaian bahan oleh modifier ---------- */

function ModifierUsageModal({
  modifier,
  ingredients,
  onClose,
}: {
  modifier: RecipeModifier
  ingredients: Ingredient[]
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const push = useToastStore((s) => s.push)

  const [rows, setRows] = useState<Row[]>(
    modifier.ingredients.map((i) => ({ key: rowKey++, ingredientId: String(i.ingredientId), quantity: String(i.quantity) })),
  )
  const [error, setError] = useState('')

  const mutation = useMutation({
    mutationFn: (items: { ingredientId: number; quantity: number }[]) => saveModifierUsage(modifier.id, items),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['recipe-data'] })
      push('success', 'Pemakaian modifier disimpan')
      onClose()
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Gagal menyimpan'),
  })

  function save() {
    setError('')
    const payload = toPayload(rows)
    if (typeof payload === 'string') return setError(payload)
    mutation.mutate(payload)
  }

  return (
    <Modal title={`${modifier.group.name} · ${modifier.name}`} onClose={onClose}>
      <div className="space-y-4">
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Bahan tambahan yang dipakai setiap kali modifier ini dipilih (per porsi yang dipesan).
        </p>
        <IngredientRows rows={rows} setRows={setRows} ingredients={ingredients} disabled={false} />
        <button
          type="button"
          onClick={() => setRows([...rows, { key: rowKey++, ingredientId: '', quantity: '' }])}
          className="flex items-center gap-1.5 text-sm font-medium text-amber-600 hover:underline dark:text-amber-400"
        >
          <Plus className="h-4 w-4" />
          Tambah bahan
        </button>
        {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-400">{error}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
            Batal
          </button>
          <button
            onClick={save}
            disabled={mutation.isPending}
            className="flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-amber-500/30 transition hover:bg-amber-600 active:scale-[0.98] disabled:opacity-60"
          >
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Simpan
          </button>
        </div>
      </div>
    </Modal>
  )
}

/* ---------- Tab ---------- */

export default function RecipesTab({ canManage }: { canManage: boolean }) {
  const dataQuery = useQuery({ queryKey: ['recipe-data'], queryFn: getRecipeData })
  const ingredientsQuery = useQuery({ queryKey: ['ingredients'], queryFn: getIngredients })

  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [scope, setScope] = useState<number | null>(null)
  const [modifierEdit, setModifierEdit] = useState<RecipeModifier | null>(null)

  const products = dataQuery.data?.products ?? []
  const modifiers = dataQuery.data?.modifiers ?? []
  const ingredients = ingredientsQuery.data ?? []

  const filtered = products.filter((p) => p.name.toLowerCase().includes(search.trim().toLowerCase()))
  const selected = products.find((p) => p.id === selectedId) ?? null

  if (dataQuery.isLoading) return <div className="h-64 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
  if (dataQuery.isError) {
    return <p className="p-10 text-center text-sm text-red-600">{dataQuery.error instanceof Error ? dataQuery.error.message : 'Gagal memuat resep'}</p>
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari produk..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-sm text-slate-800 outline-none focus:border-amber-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <ul className="mt-3 max-h-[28rem] space-y-1 overflow-y-auto">
            {filtered.map((p) => (
              <li key={p.id}>
                <button
                  onClick={() => {
                    setSelectedId(p.id)
                    setScope(null)
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm transition ${
                    selectedId === p.id
                      ? 'bg-amber-500 text-white'
                      : 'text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="truncate">{p.name}</span>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${
                      p.recipes.length > 0
                        ? selectedId === p.id
                          ? 'bg-white/25 text-white'
                          : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                        : selectedId === p.id
                          ? 'bg-white/25 text-white'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {p.recipes.length > 0 ? 'Ada resep' : 'Belum'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
          {!selected ? (
            <p className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
              Pilih produk di sebelah kiri untuk melihat atau mengatur resepnya. Produk tanpa resep tidak memengaruhi stok.
            </p>
          ) : (
            <div className="space-y-4">
              <div>
                <h3 className="text-lg font-bold text-slate-800 dark:text-white">{selected.name}</h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">{selected.category.name}</p>
              </div>

              {selected.variants.length > 0 && (
                <div>
                  <p className="mb-2 text-sm font-medium text-slate-700 dark:text-slate-300">Resep untuk</p>
                  <div className="flex flex-wrap gap-2">
                    {[{ id: null as number | null, name: 'Semua varian' }, ...selected.variants].map((v) => {
                      const has = selected.recipes.some((r) => r.variantId === v.id)
                      return (
                        <button
                          key={v.id ?? 'all'}
                          onClick={() => setScope(v.id)}
                          className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
                            scope === v.id
                              ? 'bg-amber-500 text-white shadow-md shadow-amber-500/30'
                              : 'bg-slate-100 text-slate-700 hover:bg-amber-100 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-amber-500/20'
                          }`}
                        >
                          {v.name}
                          {has && <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-emerald-400" />}
                        </button>
                      )
                    })}
                  </div>
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    Resep varian didahulukan. Varian tanpa resep sendiri memakai resep “Semua varian”.
                  </p>
                </div>
              )}

              <RecipeForm
                key={`${selected.id}-${scope ?? 'all'}-${JSON.stringify(selected.recipes)}`}
                product={selected}
                variantId={scope}
                ingredients={ingredients}
                canManage={canManage}
              />
            </div>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="font-semibold text-slate-800 dark:text-white">Pemakaian bahan oleh modifier</h3>
        <p className="mb-4 text-sm text-slate-500 dark:text-slate-400">
          Contoh: modifier Extra Shot menambah biji kopi. Stok berkurang otomatis setiap kali modifier dipilih.
        </p>
        {modifiers.length === 0 ? (
          <p className="text-sm text-slate-500">Belum ada modifier.</p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {modifiers.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-medium text-slate-800 dark:text-white">
                    {m.name} <span className="font-normal text-slate-400">· {m.group.name}</span>
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {m.ingredients.length === 0
                      ? 'Tidak memakai bahan'
                      : m.ingredients.map((i) => `${i.ingredient.name} ${i.quantity} ${i.ingredient.unit}`).join(', ')}
                  </p>
                </div>
                {canManage && (
                  <button
                    onClick={() => setModifierEdit(m)}
                    className="rounded-xl border border-slate-200 px-3.5 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Atur
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {modifierEdit && (
        <ModifierUsageModal
          key={modifierEdit.id}
          modifier={modifierEdit}
          ingredients={ingredients}
          onClose={() => setModifierEdit(null)}
        />
      )}
    </div>
  )
}