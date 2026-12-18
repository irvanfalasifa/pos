import { prisma } from '../../lib/prisma.js'

export async function loadPromotions(db: Pick<typeof prisma, 'promotion'>) {
  return db.promotion.findMany({
    where: { isActive: true },
    include: {
      products: { select: { productId: true } },
      categories: { select: { categoryId: true } },
    },
  })
}

export type PromoRow = Awaited<ReturnType<typeof loadPromotions>>[number]

export type CartLineInput = {
  productId: number
  categoryId: number
  quantity: number
  unitPrice: number
  lineTotal: number
}

export type AppliedDiscount = {
  kind: 'PROMOTION' | 'MANUAL'
  promotionId: number | null
  name: string
  code: string | null
  amount: number
}

export type PromoCodeStatus = { code: string; applied: boolean; message: string }

const sum = (values: number[]) => values.reduce((s, v) => s + v, 0)
const rupiah = (n: number) => `Rp${n.toLocaleString('id-ID')}`
const dayKey = (d: Date) => d.toLocaleDateString('sv-SE')

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return (h ?? 0) * 60 + (m ?? 0)
}

// Alasan sebuah promo tidak berlaku saat ini (null bila boleh dipakai)
export function scheduleProblem(p: PromoRow, now: Date): string | null {
  const today = dayKey(now)

  if (p.startDate && today < dayKey(p.startDate)) return 'Promo belum dimulai'
  if (p.endDate && today > dayKey(p.endDate)) return 'Promo sudah berakhir'

  if (p.daysOfWeek) {
    const days = p.daysOfWeek.split(',').map(Number)
    if (!days.includes(now.getDay())) return 'Promo tidak berlaku hari ini'
  }

  if (p.startTime && p.endTime) {
    const current = now.getHours() * 60 + now.getMinutes()
    const start = toMinutes(p.startTime)
    const end = toMinutes(p.endTime)
    // Rentang yang melewati tengah malam (mis. 22:00 sampai 02:00) juga didukung
    const inside = start <= end ? current >= start && current < end : current >= start || current < end
    if (!inside) return `Promo hanya berlaku pukul ${p.startTime}–${p.endTime}`
  }

  if (p.usageLimit !== null && p.usageCount >= p.usageLimit) return 'Batas pemakaian promo sudah habis'

  return null
}

// Tanpa produk atau kategori sasaran, promo berlaku untuk seluruh pesanan
function eligibleLines(p: PromoRow, lines: CartLineInput[]): CartLineInput[] {
  const productIds = new Set(p.products.map((x) => x.productId))
  const categoryIds = new Set(p.categories.map((x) => x.categoryId))
  if (productIds.size === 0 && categoryIds.size === 0) return lines
  return lines.filter((l) => productIds.has(l.productId) || categoryIds.has(l.categoryId))
}

function computeDiscount(p: PromoRow, lines: CartLineInput[], subtotal: number): number {
  if (subtotal < p.minSubtotal) return 0

  const eligible = eligibleLines(p, lines)
  const base = sum(eligible.map((l) => l.lineTotal))
  if (base <= 0) return 0

  let amount = 0
  if (p.type === 'PERCENT') {
    amount = Math.round((base * p.value) / 10000)
  } else if (p.type === 'FIXED') {
    amount = Math.min(p.value, base)
  } else {
    // Beli X gratis Y: setiap kelompok (X + Y) barang yang sama, Y barang gratis
    const group = p.buyQty + p.getQty
    for (const l of eligible) amount += Math.floor(l.quantity / group) * p.getQty * l.unitPrice
  }

  if (p.maxDiscount !== null) amount = Math.min(amount, p.maxDiscount)
  return Math.max(0, Math.min(amount, base))
}

export function applyPromotions(
  lines: CartLineInput[],
  promos: PromoRow[],
  promoCode: string | null | undefined,
  now: Date,
): { discounts: AppliedDiscount[]; promoCodeStatus: PromoCodeStatus | null } {
  const subtotal = sum(lines.map((l) => l.lineTotal))
  const code = promoCode?.trim().toUpperCase() || null

  let status: PromoCodeStatus | null = null
  let codePromo: PromoRow | undefined

  // Periksa kode yang diketik kasir
  if (code) {
    const found = promos.find((p) => p.code?.toUpperCase() === code)
    if (!found) {
      status = { code, applied: false, message: 'Kode promo tidak ditemukan atau sudah tidak aktif' }
    } else {
      const problem = scheduleProblem(found, now)
      if (problem) {
        status = { code, applied: false, message: problem }
      } else if (subtotal < found.minSubtotal) {
        status = { code, applied: false, message: `Minimum belanja ${rupiah(found.minSubtotal)} belum terpenuhi` }
      } else {
        codePromo = found
      }
    }
  }

  // Kandidat: promo otomatis, ditambah promo berkode yang kodenya valid
  const candidates: { promo: PromoRow; amount: number }[] = []
  for (const p of promos) {
    if (p.code !== null && p !== codePromo) continue
    if (scheduleProblem(p, now)) continue

    const amount = computeDiscount(p, lines, subtotal)
    if (amount > 0) candidates.push({ promo: p, amount })
  }

  const matched = codePromo
  if (matched && !status && !candidates.some((c) => c.promo === matched)) {
    status = { code: code ?? '', applied: false, message: 'Tidak ada produk di keranjang yang memenuhi syarat promo ini' }
  }

  // Dari promo yang tidak dapat digabung, hanya yang terbesar dipakai. Promo yang dapat digabung ikut semua.
  const bestSingle = candidates
    .filter((c) => !c.promo.stackable)
    .sort((a, b) => b.amount - a.amount)[0]
  const chosen = [...(bestSingle ? [bestSingle] : []), ...candidates.filter((c) => c.promo.stackable)]

  let remaining = subtotal
  const discounts: AppliedDiscount[] = []
  for (const c of chosen) {
    const amount = Math.min(c.amount, remaining)
    if (amount <= 0) continue
    remaining -= amount
    discounts.push({ kind: 'PROMOTION', promotionId: c.promo.id, name: c.promo.name, code: c.promo.code, amount })
  }

  if (matched && !status) {
    const applied = discounts.some((d) => d.promotionId === matched.id)
    status = applied
      ? { code: code ?? '', applied: true, message: `Kode ${code} diterapkan` }
      : {
          code: code ?? '',
          applied: false,
          message: 'Kode valid, tetapi promo lain yang lebih besar dipakai karena promo ini tidak dapat digabung',
        }
  }

  return { discounts, promoCodeStatus: status }
}