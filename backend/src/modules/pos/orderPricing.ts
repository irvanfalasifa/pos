import { prisma } from '../../lib/prisma.js'
import { getSettings } from '../settings/settings.service.js'
import { applyPromotions, loadPromotions } from '../promotions/promotions.service.js'
import type { AppliedDiscount } from '../promotions/promotions.service.js'

export class PricingError extends Error {}

export type ItemInput = {
  productId: number
  variantId?: number | null
  modifierIds: number[]
  quantity: number
  note?: string | null
}

export type ManualInput = { type: 'PERCENT' | 'FIXED'; value: number }

const sum = (values: number[]) => values.reduce((s, v) => s + v, 0)

/**
 * Satu-satunya tempat harga pesanan dihitung. Dipakai oleh pembuatan pesanan dan oleh quote keranjang,
 * sehingga angka di layar kasir selalu sama dengan yang tersimpan.
 * Urutan: subtotal → diskon → service → pajak → pembulatan.
 */
export async function priceCart(
  input: { items: ItemInput[]; promoCode?: string | null; manual?: ManualInput | null },
  now = new Date(),
) {
  // 1. Muat produk dari database. Harga SELALU diambil dari sini, bukan dari browser.
  const productIds = [...new Set(input.items.map((i) => i.productId))]
  const products = await prisma.product.findMany({
    where: { id: { in: productIds }, isActive: true },
    include: {
      variants: { where: { isActive: true } },
      modifierGroups: {
        include: { group: { include: { options: { where: { isActive: true } } } } },
      },
    },
  })
  const byId = new Map(products.map((p) => [p.id, p]))

  // 2. Validasi tiap item dan hitung harganya
  const lines = input.items.map((item) => {
    const product = byId.get(item.productId)
    if (!product) throw new PricingError('Ada produk yang tidak ditemukan atau sudah nonaktif')

    let variant: (typeof product.variants)[number] | null = null
    if (product.variants.length > 0) {
      variant = product.variants.find((v) => v.id === item.variantId) ?? null
      if (!variant) throw new PricingError(`Pilih varian untuk ${product.name}`)
    } else if (item.variantId) {
      throw new PricingError(`Varian tidak valid untuk ${product.name}`)
    }

    const selectedIds = new Set(item.modifierIds)
    if (selectedIds.size !== item.modifierIds.length) {
      throw new PricingError(`Pilihan modifier untuk ${product.name} tidak valid`)
    }

    const chosen: { id: number; name: string; price: number }[] = []
    for (const { group } of product.modifierGroups) {
      if (!group.isActive) continue
      const picked = group.options.filter((o) => selectedIds.has(o.id))
      if (picked.length < group.minSelect) {
        throw new PricingError(`${product.name}: pilih minimal ${group.minSelect} untuk ${group.name}`)
      }
      if (picked.length > group.maxSelect) {
        throw new PricingError(`${product.name}: ${group.name} maksimal ${group.maxSelect} pilihan`)
      }
      chosen.push(...picked)
    }
    if (chosen.length !== selectedIds.size) {
      throw new PricingError(`Ada modifier yang tidak valid untuk ${product.name}`)
    }

    const unitPrice = product.price + (variant?.priceDelta ?? 0) + sum(chosen.map((m) => m.price))

    return {
      product,
      variant,
      chosen,
      quantity: item.quantity,
      note: item.note,
      unitPrice,
      lineTotal: unitPrice * item.quantity,
    }
  })

  const subtotal = sum(lines.map((l) => l.lineTotal))

  // 3. Promo otomatis dan kode voucher
  const promos = await loadPromotions(prisma)
  const { discounts: promoDiscounts, promoCodeStatus } = applyPromotions(
    lines.map((l) => ({
      productId: l.product.id,
      categoryId: l.product.categoryId,
      quantity: l.quantity,
      unitPrice: l.unitPrice,
      lineTotal: l.lineTotal,
    })),
    promos,
    input.promoCode,
    now,
  )

  // 4. Diskon manual dihitung dari sisa setelah promo
  const discounts: AppliedDiscount[] = [...promoDiscounts]
  if (input.manual) {
    const remaining = subtotal - sum(promoDiscounts.map((d) => d.amount))
    const amount =
      input.manual.type === 'PERCENT'
        ? Math.round((remaining * input.manual.value) / 10000)
        : Math.min(input.manual.value, remaining)

    if (amount > 0) {
      discounts.push({ kind: 'MANUAL', promotionId: null, name: 'Diskon manual', code: null, amount })
    }
  }
  const discountTotal = sum(discounts.map((d) => d.amount))

  // 5. Service, pajak, dan pembulatan dihitung dari nilai setelah diskon
  const s = await getSettings()
  const net = subtotal - discountTotal
  const serviceAmount = Math.round((net * s.serviceBp) / 10000)
  const taxable = s.taxBase === 'SUBTOTAL' ? net : net + serviceAmount
  const taxAmount = Math.round((taxable * s.taxBp) / 10000)
  const beforeRounding = net + serviceAmount + taxAmount
  const roundingAmount =
    s.roundingStep > 0 ? Math.round(beforeRounding / s.roundingStep) * s.roundingStep - beforeRounding : 0

  return {
    lines,
    subtotal,
    discounts,
    discountTotal,
    promoCodeStatus,
    serviceBp: s.serviceBp,
    serviceAmount,
    taxBp: s.taxBp,
    taxAmount,
    roundingAmount,
    total: beforeRounding + roundingAmount,
  }
}