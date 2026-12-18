import { useState } from 'react'
import Modal from '../../components/Modal'
import ApprovalFields from '../../components/ApprovalFields'
import { useCartStore } from '../../stores/cartStore'
import { useAuthStore } from '../../stores/authStore'
import type { Approver } from '../../services/pos'

const fieldClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition focus:border-amber-500 focus:ring-4 focus:ring-amber-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white'
const labelClass = 'mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300'

const presets = ['Komplain pelanggan', 'Pelanggan setia', 'Kompensasi keterlambatan', 'Kesalahan harga']

export default function ManualDiscountModal({ onClose }: { onClose: () => void }) {
  const user = useAuthStore((s) => s.user)
  const current = useCartStore((s) => s.manualDiscount)
  const setManualDiscount = useCartStore((s) => s.setManualDiscount)

  const needsApproval = !user?.permissions.includes('discount.manual')

  const [type, setType] = useState<'PERCENT' | 'FIXED'>(current?.type ?? 'PERCENT')
  const [value, setValue] = useState(current ? String(current.type === 'PERCENT' ? current.value / 100 : current.value) : '')
  const [reason, setReason] = useState(current?.reason ?? '')
  const [approver, setApprover] = useState<Approver>(current?.approver ?? { email: '', password: '' })
  const [error, setError] = useState('')

  function apply() {
    setError('')
    const number = Number(value.replace(',', '.'))
    if (!Number.isFinite(number) || number <= 0) return setError('Isi nilai diskon')

    let stored: number
    if (type === 'PERCENT') {
      stored = Math.round(number * 100)
      if (stored < 1 || stored > 10000) return setError('Persentase harus antara 0,01 dan 100')
    } else {
      stored = Math.round(number)
      if (stored < 1) return setError('Nilai diskon minimal Rp1')
    }

    if (reason.trim().length < 3) return setError('Isi alasan diskon (minimal 3 huruf)')
    if (needsApproval && (!approver.email.trim() || !approver.password)) {
      return setError('Isi email dan password pemberi otorisasi')
    }

    setManualDiscount({ type, value: stored, reason: reason.trim(), approver: needsApproval ? approver : null })
    onClose()
  }

  return (
    <Modal title="Diskon manual" onClose={onClose}>
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-2">
          {(['PERCENT', 'FIXED'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setType(t)}
              className={`rounded-xl border-2 px-4 py-2.5 text-sm font-semibold transition ${
                type === t
                  ? 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300'
                  : 'border-slate-200 text-slate-700 hover:border-amber-300 dark:border-slate-700 dark:text-slate-200'
              }`}
            >
              {t === 'PERCENT' ? 'Persen (%)' : 'Nominal (Rp)'}
            </button>
          ))}
        </div>

        <div>
          <label className={labelClass} htmlFor="md-value">{type === 'PERCENT' ? 'Persentase diskon' : 'Nilai diskon (Rp)'}</label>
          <input id="md-value" inputMode="decimal" autoFocus className={fieldClass} value={value} onChange={(e) => setValue(e.target.value)} />
        </div>

        <div>
          <label className={labelClass} htmlFor="md-reason">Alasan</label>
          <div className="mb-2 flex flex-wrap gap-2">
            {presets.map((p) => (
              <button key={p} type="button" onClick={() => setReason(p)} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-amber-100 hover:text-amber-800 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-amber-500/20">
                {p}
              </button>
            ))}
          </div>
          <input id="md-reason" className={fieldClass} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>

        {needsApproval && <ApprovalFields value={approver} onChange={setApprover} />}

        {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-400">{error}</p>}

        <div className="flex flex-wrap justify-end gap-2">
          {current && (
            <button
              onClick={() => {
                setManualDiscount(null)
                onClose()
              }}
              className="mr-auto rounded-xl px-4 py-2.5 text-sm font-medium text-red-600 transition hover:bg-red-50 dark:hover:bg-red-500/10"
            >
              Hapus diskon
            </button>
          )}
          <button onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
            Batal
          </button>
          <button onClick={apply} className="rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-amber-500/30 transition hover:bg-amber-600 active:scale-[0.98]">
            Terapkan
          </button>
        </div>
      </div>
    </Modal>
  )
}