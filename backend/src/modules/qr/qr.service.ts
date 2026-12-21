import { randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { prisma } from '../../lib/prisma.js'
import { allowsNegativeStock } from '../inventory/stock.service.js'

export const QR_USER_EMAIL = 'qr@system.local'

let cachedQrUserId: number | null = null

// Akun sistem untuk mencatat pesanan dari pelanggan. Tidak aktif, jadi tidak bisa dipakai login.
export async function getQrUserId(): Promise<number> {
  if (cachedQrUserId !== null) return cachedQrUserId

  const existing = await prisma.user.findUnique({ where: { email: QR_USER_EMAIL } })
  if (existing) {
    cachedQrUserId = existing.id
    return existing.id
  }

  try {
    const passwordHash = await bcrypt.hash(randomBytes(24).toString('hex'), 10)
    const created = await prisma.user.create({
      data: { name: 'Pelanggan (QR)', email: QR_USER_EMAIL, passwordHash, isActive: false },
    })
    cachedQrUserId = created.id
    return created.id
  } catch {
    // Dibuat bersamaan oleh permintaan lain
    const again = await prisma.user.findUniqueOrThrow({ where: { email: QR_USER_EMAIL } })
    cachedQrUserId = again.id
    return again.id
  }
}

// 24 byte acak: tidak bisa ditebak
export function newToken(): string {
  return randomBytes(24).toString('base64url')
}

export async function getQrSettings() {
  const rows = await prisma.setting.findMany({ where: { key: { in: ['qr_auto_confirm', 'public_base_url'] } } })
  const read = (key: string) => rows.find((r) => r.key === key)?.value

  return {
    autoConfirm: read('qr_auto_confirm') === '1',
    publicBaseUrl: read('public_base_url') ?? '',
  }
}

// Apakah bahan cukup untuk membuat satu porsi? Produk tanpa resep dianggap selalu tersedia.
export async function loadAvailability() {
  const [recipes, ingredients, allowNegative] = await Promise.all([
    prisma.recipe.findMany({ where: { isActive: true }, include: { items: true } }),
    prisma.ingredient.findMany({ select: { id: true, currentStock: true } }),
    allowsNegativeStock(prisma),
  ])

  const stock = new Map(ingredients.map((i) => [i.id, i.currentStock]))

  const enough = (recipe: (typeof recipes)[number]) =>
    allowNegative ||
    recipe.items.every((i) => (stock.get(i.ingredientId) ?? 0) >= Math.ceil(i.quantity / recipe.yieldQuantity))

  return {
    canMake(productId: number, variantId: number | null): boolean {
      const specific =
        variantId !== null ? recipes.find((r) => r.productId === productId && r.variantId === variantId) : undefined
      const recipe = specific ?? recipes.find((r) => r.productId === productId && r.variantId === null)
      return recipe ? enough(recipe) : true
    },
  }
}