import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Download, ExternalLink, Loader2, Printer, QrCode, RefreshCw } from 'lucide-react'
import { toDataURL } from 'qrcode'
import QrImage from '../components/QrImage'
import Toggle from '../components/Toggle'
import { generateAllQr, generateQr, getQrAdmin, qrUrl, saveQrSettings, setQrActive } from '../services/qr'
import type { QrSettings, QrTable } from '../services/qr'
import { useToastStore } from '../stores/toastStore'

const fieldClass =
  'w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition focus:border-amber-500 focus:ring-4 focus:ring-amber-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white'

type SheetItem = { business: string; name: string; dataUrl: string }

function SettingsCard({ initial }: { initial: QrSettings }) {
  const queryClient = useQueryClient()
  const push = useToastStore((s) => s.push)

  const [baseUrl, setBaseUrl] = useState(initial.publicBaseUrl)
  const [autoConfirm, setAutoConfirm] = useState(initial.autoConfirm)
  const [error, setError] = useState('')

  const mutation = useMutation({
    mutationFn: () => saveQrSettings({ publicBaseUrl: baseUrl.trim() || null, autoConfirm }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['qr-admin'] })
      push('success', 'Pengaturan QR disimpan')
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Gagal menyimpan'),
  })

  const effective = baseUrl.trim() || window.location.origin
  const isLocal = /localhost|127\.0\.0\.1/.test(effective)

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
      <h2 className="font-semibold text-slate-800 dark:text-white">Pengaturan</h2>

      <div>
        <label htmlFor="qr-base" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
          Alamat yang dibuka pelanggan
        </label>
        <input
          id="qr-base"
          className={fieldClass}
          value={baseUrl}
          onChange={(e) => setBaseUrl(e.target.value)}
          placeholder={window.location.origin}
        />
        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
          Contoh untuk uji coba di Wi-Fi: <code>http://192.168.1.20:5173</code> (alamat IP komputer ini, lihat <code>ipconfig</code>). Nanti
          diganti dengan alamat situs restoranmu.
        </p>
      </div>

      {isLocal && (
        <div className="flex gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Alamat <strong>localhost</strong> tidak bisa dibuka dari ponsel. Isi dengan alamat IP komputer ini sebelum mencetak QR.
          </span>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-800">
        <div>
          <p className="text-sm font-medium text-slate-800 dark:text-white">Konfirmasi otomatis</p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Bila mati, pesanan dari pelanggan menunggu dikonfirmasi kasir sebelum masuk dapur.
          </p>
        </div>
        <Toggle checked={autoConfirm} onChange={setAutoConfirm} label="Konfirmasi otomatis pesanan QR" />
      </div>

      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-500/10 dark:text-red-400">{error}</p>}

      <button
        onClick={() => {
          setError('')
          mutation.mutate()
        }}
        disabled={mutation.isPending}
        className="flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-white shadow-lg shadow-amber-500/30 transition hover:bg-amber-600 active:scale-[0.98] disabled:opacity-60"
      >
        {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
        Simpan pengaturan
      </button>
    </div>
  )
}

export default function QrAdminPage() {
  const queryClient = useQueryClient()
  const push = useToastStore((s) => s.push)

  const query = useQuery({ queryKey: ['qr-admin'], queryFn: getQrAdmin })
  const [sheet, setSheet] = useState<SheetItem[] | null>(null)

  const data = query.data
  const base = data?.settings.publicBaseUrl || window.location.origin

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['qr-admin'] })
  const onError = (e: unknown) => push('error', e instanceof Error ? e.message : 'Terjadi kesalahan')

  const generateMutation = useMutation({
    mutationFn: generateQr,
    onSuccess: () => {
      refresh()
      push('success', 'QR Code dibuat. Kode lama (bila ada) tidak berlaku lagi')
    },
    onError,
  })

  const allMutation = useMutation({
    mutationFn: generateAllQr,
    onSuccess: (r) => {
      refresh()
      push('success', r.created > 0 ? `${r.created} QR Code dibuat` : 'Semua meja sudah punya QR Code')
    },
    onError,
  })

  const activeMutation = useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) => setQrActive(id, active),
    onSuccess: refresh,
    onError,
  })

  // Cetak: kartu QR dibuat dulu, lalu dialog cetak dibuka
  useEffect(() => {
    if (!sheet) return
    const done = () => setSheet(null)
    window.addEventListener('afterprint', done, { once: true })
    const timer = setTimeout(() => window.print(), 200)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('afterprint', done)
    }
  }, [sheet])

  async function buildSheet(tables: QrTable[]): Promise<SheetItem[]> {
    const items: SheetItem[] = []
    for (const t of tables) {
      if (!t.qrToken || !t.qrActive) continue
      items.push({
        business: data?.businessName ?? '',
        name: t.name,
        dataUrl: await toDataURL(qrUrl(base, t.qrToken), { width: 640, margin: 2, errorCorrectionLevel: 'M' }),
      })
    }
    return items
  }

  async function print(tables: QrTable[]) {
    const items = await buildSheet(tables)
    if (items.length === 0) return push('error', 'Tidak ada QR aktif untuk dicetak')
    setSheet(items)
  }

  async function download(table: QrTable) {
    if (!table.qrToken) return
    const dataUrl = await toDataURL(qrUrl(base, table.qrToken), { width: 1024, margin: 2, errorCorrectionLevel: 'M' })
    const link = document.createElement('a')
    link.href = dataUrl
    link.download = `QR-Meja-${table.name}.png`
    document.body.appendChild(link)
    link.click()
    link.remove()
  }

  const allTables = (data?.areas ?? []).flatMap((a) => a.tables)

  const small =
    'flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800'

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-800 dark:text-white">QR Menu</h1>
          <p className="mt-1 text-slate-500 dark:text-slate-400">
            Pelanggan memindai QR di meja untuk memesan dari ponsel. Pembayaran tetap di kasir.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => allMutation.mutate()}
            disabled={allMutation.isPending}
            className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-60 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <QrCode className="h-4 w-4" />
            Buat QR semua meja
          </button>
          <button
            onClick={() => print(allTables)}
            className="flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-amber-500/30 transition hover:bg-amber-600 active:scale-[0.98]"
          >
            <Printer className="h-4 w-4" />
            Cetak semua
          </button>
        </div>
      </div>

      {query.isLoading ? (
        <div className="h-48 animate-pulse rounded-2xl bg-slate-200 dark:bg-slate-800" />
      ) : query.isError || !data ? (
        <p className="p-10 text-center text-sm text-red-600">
          {query.error instanceof Error ? query.error.message : 'Gagal memuat QR'}
        </p>
      ) : (
        <>
          <SettingsCard key={JSON.stringify(data.settings)} initial={data.settings} />

          {data.areas.map((area) => (
            <section key={area.id}>
              <h2 className="mb-3 font-semibold text-slate-700 dark:text-slate-200">{area.name}</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {area.tables.map((t) => {
                  const hasQr = !!t.qrToken
                  const url = hasQr ? qrUrl(base, t.qrToken as string) : ''

                  return (
                    <div key={t.id} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-lg font-bold text-slate-800 dark:text-white">{t.name}</p>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            !hasQr
                              ? 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300'
                              : t.qrActive
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400'
                                : 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400'
                          }`}
                        >
                          {!hasQr ? 'Belum ada' : t.qrActive ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </div>

                      <div className="mt-3 flex justify-center">
                        {hasQr ? (
                          <div className={t.qrActive ? '' : 'opacity-40'}>
                            <QrImage value={url} size={128} />
                          </div>
                        ) : (
                          <div className="flex h-32 w-32 items-center justify-center rounded-lg border-2 border-dashed border-slate-300 text-slate-400 dark:border-slate-700">
                            <QrCode className="h-8 w-8" />
                          </div>
                        )}
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2">
                        <button
                          onClick={() => generateMutation.mutate(t.id)}
                          disabled={generateMutation.isPending}
                          className={small}
                          title={hasQr ? 'Buat kode baru. Kode lama tidak berlaku lagi' : 'Buat QR Code'}
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          {hasQr ? 'Buat ulang' : 'Buat QR'}
                        </button>
                        {hasQr && (
                          <button onClick={() => download(t)} className={small}>
                            <Download className="h-3.5 w-3.5" />
                            Unduh
                          </button>
                        )}
                        {hasQr && t.qrActive && (
                          <button onClick={() => print([t])} className={small}>
                            <Printer className="h-3.5 w-3.5" />
                            Cetak
                          </button>
                        )}
                        {hasQr && t.qrActive && (
                          <a href={url} target="_blank" rel="noreferrer" className={small}>
                            <ExternalLink className="h-3.5 w-3.5" />
                            Buka
                          </a>
                        )}
                      </div>

                      {hasQr && (
                        <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                          <span className="text-xs text-slate-500 dark:text-slate-400">QR aktif</span>
                          <Toggle
                            checked={t.qrActive}
                            disabled={activeMutation.isPending}
                            onChange={(active) => activeMutation.mutate({ id: t.id, active })}
                            label={`QR meja ${t.name} aktif`}
                          />
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>
          ))}
        </>
      )}

      {/* Lembar cetak: tampil hanya saat dialog cetak dibuka */}
      {sheet &&
        createPortal(
          <div className="hidden print:block">
            <div className="grid grid-cols-2 gap-6 p-4">
              {sheet.map((item) => (
                <div key={item.name} className="break-inside-avoid rounded-xl border-2 border-black p-4 text-center text-black">
                  <p className="text-base font-semibold">{item.business}</p>
                  <p className="text-3xl font-extrabold">Meja {item.name}</p>
                  <img src={item.dataUrl} alt="" className="mx-auto my-2 h-56 w-56" />
                  <p className="text-sm">Pindai untuk memesan dari meja Anda</p>
                </div>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}