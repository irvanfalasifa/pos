import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useCartStore } from '../stores/cartStore'
import { getQuote } from '../services/pos'

// Rincian harga keranjang dari server. Berubah otomatis saat isi keranjang, kode promo, atau diskon manual berubah.
export function useQuote() {
  const lines = useCartStore((s) => s.lines)
  const promoCode = useCartStore((s) => s.promoCode)
  const manual = useCartStore((s) => s.manualDiscount)

  const payload = {
    items: lines.map((l) => ({
      productId: l.productId,
      variantId: l.variantId,
      modifierIds: l.modifiers.map((m) => m.id),
      quantity: l.quantity,
      note: l.note || null,
    })),
    promoCode: promoCode || null,
    manualDiscount: manual ? { type: manual.type, value: manual.value } : null,
  }

  return useQuery({
    queryKey: ['quote', payload],
    queryFn: () => getQuote(payload),
    enabled: lines.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
    retry: false,
  })
}