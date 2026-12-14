import { useQuery } from '@tanstack/react-query'
import Modal from '../../components/Modal'
import { getMovements } from '../../services/inventory'
import type { Ingredient } from '../../services/inventory'
import { formatQty, movementLabel } from '../../lib/inventoryFormat'

export default function HistoryModal({ ingredient, onClose }: { ingredient: Ingredient; onClose: () => void }) {
  const query = useQuery({
    queryKey: ['stock-movements', ingredient.id],
    queryFn: () => getMovements(ingredient.id),
  })
  const movements = query.data ?? []

  return (
    <Modal title={`Riwayat stok · ${ingredient.name}`} onClose={onClose} wide>
      {query.isLoading ? (
        <div className="h-40 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />
      ) : movements.length === 0 ? (
        <p className="py-8 text-center text-sm text-slate-500">Belum ada pergerakan stok.</p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {movements.map((m) => {
            const incoming = m.quantityIn > 0
            return (
              <li key={m.id} className="flex items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-800 dark:text-white">
                    {movementLabel[m.type]}
                    {m.reason && <span className="font-normal text-slate-500 dark:text-slate-400"> · {m.reason}</span>}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {new Date(m.createdAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })} · {m.createdBy.name}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className={`font-semibold ${incoming ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                    {incoming ? '+' : '−'}
                    {(incoming ? m.quantityIn : m.quantityOut).toLocaleString('id-ID')} {ingredient.unit}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">saldo {formatQty(m.balanceAfter, ingredient)}</p>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}