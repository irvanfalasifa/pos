import { useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import Modal from '../../components/Modal'
import { createSupplier, updateSupplier } from '../../services/purchasing'
import type { Supplier, SupplierInput } from '../../services/purchasing'
import { useToastStore } from '../../stores/toastStore'

const fieldClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition focus:border-amber-500 focus:ring-4 focus:ring-amber-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white'
const labelClass = 'mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300'

export default function SupplierModal({ supplier, onClose }: { supplier: Supplier | null; onClose: () => void }) {
  const queryClient = useQueryClient()
  const push = useToastStore((s) => s.push)

  const [name, setName] = useState(supplier?.name ?? '')
  const [contactName, setContactName] = useState(supplier?.contactName ?? '')
  const [phone, setPhone] = useState(supplier?.phone ?? '')
  const [email, setEmail] = useState(supplier?.email ?? '')
  const [address, setAddress] = useState(supplier?.address ?? '')
  const [notes, setNotes] = useState(supplier?.notes ?? '')
  const [error, setError] = useState('')

  const mutation = useMutation({
    mutationFn: (data: SupplierInput) => (supplier ? updateSupplier(supplier.id, data) : createSupplier(data)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['suppliers'] })
      push('success', supplier ? 'Pemasok diperbarui' : 'Pemasok ditambahkan')
      onClose()
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Gagal menyimpan pemasok'),
  })

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!name.trim()) return setError('Nama pemasok wajib diisi')
    if (email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Email tidak valid')

    mutation.mutate({
      name: name.trim(),
      contactName: contactName.trim() || null,
      phone: phone.trim() || null,
      email: email.trim() || null,
      address: address.trim() || null,
      notes: notes.trim() || null,
    })
  }

  return (
    <Modal title={supplier ? 'Ubah Pemasok' : 'Pemasok Baru'} onClose={onClose} wide>
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={labelClass} htmlFor="sp-name">Nama pemasok</label>
            <input id="sp-name" className={fieldClass} value={name} maxLength={80} autoFocus onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <label className={labelClass} htmlFor="sp-contact">Nama kontak</label>
            <input id="sp-contact" className={fieldClass} value={contactName} maxLength={60} onChange={(e) => setContactName(e.target.value)} />
          </div>
          <div>
            <label className={labelClass} htmlFor="sp-phone">Telepon</label>
            <input id="sp-phone" className={fieldClass} value={phone} maxLength={30} onChange={(e) => setPhone(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass} htmlFor="sp-email">Email</label>
            <input id="sp-email" type="email" className={fieldClass} value={email} maxLength={100} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass} htmlFor="sp-address">Alamat</label>
            <input id="sp-address" className={fieldClass} value={address} maxLength={200} onChange={(e) => setAddress(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass} htmlFor="sp-notes">Catatan</label>
            <textarea id="sp-notes" rows={2} className={fieldClass} value={notes} maxLength={300} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>

        {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-400">{error}</p>}

        <div className="flex justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-800">
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
            Batal
          </button>
          <button type="submit" disabled={mutation.isPending} className="flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-amber-500/30 transition hover:bg-amber-600 active:scale-[0.98] disabled:opacity-70">
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Simpan
          </button>
        </div>
      </form>
    </Modal>
  )
}