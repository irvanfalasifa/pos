import { useEffect, useState } from 'react'
import { toDataURL } from 'qrcode'

export default function QrImage({ value, size = 128 }: { value: string; size?: number }) {
  const [src, setSrc] = useState('')

  useEffect(() => {
    let alive = true
    toDataURL(value, { width: size * 3, margin: 1, errorCorrectionLevel: 'M' }).then((url) => {
      if (alive) setSrc(url)
    })
    return () => {
      alive = false
    }
  }, [value, size])

  if (!src) {
    return <div style={{ width: size, height: size }} className="animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800" />
  }

  return <img src={src} width={size} height={size} alt="QR Code" className="rounded-lg bg-white p-1" />
}