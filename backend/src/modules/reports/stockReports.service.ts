import { prisma } from '../../lib/prisma.js'
import type { Range } from './reports.service.js'

const sum = (values: number[]) => values.reduce((s, v) => s + v, 0)

/* ---------------- Stok dan pemakaian ---------------- */

export async function buildInventoryReport(range: Range, from: string, to: string) {
  const [ingredients, movements] = await Promise.all([
    prisma.ingredient.findMany({ where: { isActive: true }, orderBy: { name: 'asc' } }),
    prisma.stockMovement.findMany({
      where: { createdAt: { gte: range.start, lt: range.end } },
      select: { ingredientId: true, type: true, quantityIn: true, quantityOut: true, unitCost: true },
    }),
  ])

  type Agg = { purchased: number; used: number; usageCost: number; waste: number; wasteCost: number; adjusted: number }
  const agg = new Map<number, Agg>()
  const get = (id: number) => {
    const existing = agg.get(id)
    if (existing) return existing
    const created: Agg = { purchased: 0, used: 0, usageCost: 0, waste: 0, wasteCost: 0, adjusted: 0 }
    agg.set(id, created)
    return created
  }

  for (const m of movements) {
    const a = get(m.ingredientId)
    const cost = m.unitCost ?? 0

    switch (m.type) {
      case 'OPENING':
      case 'PURCHASE_IN':
      case 'MANUAL_IN':
        a.purchased += m.quantityIn
        break
      case 'SALE_USAGE':
        a.used += m.quantityOut
        a.usageCost += m.quantityOut * cost
        break
      case 'SALE_RETURN':
        a.used -= m.quantityIn
        a.usageCost -= m.quantityIn * cost
        break
      case 'WASTE':
        a.waste += m.quantityOut
        a.wasteCost += m.quantityOut * cost
        break
      case 'ADJUSTMENT':
      case 'MANUAL_OUT':
        a.adjusted += m.quantityIn - m.quantityOut
        break
    }
  }

  const rows = ingredients.map((i) => {
    const a = agg.get(i.id) ?? { purchased: 0, used: 0, usageCost: 0, waste: 0, wasteCost: 0, adjusted: 0 }
    const status =
      i.currentStock <= 0 ? 'EMPTY' : i.minimumStock > 0 && i.currentStock <= i.minimumStock ? 'LOW' : 'OK'

    return {
      id: i.id,
      name: i.name,
      unit: i.unit,
      currentStock: i.currentStock,
      minimumStock: i.minimumStock,
      averageCost: i.averageCost,
      value: Math.round(Math.max(0, i.currentStock) * i.averageCost),
      status,
      purchased: a.purchased,
      used: a.used,
      usageCost: Math.round(a.usageCost),
      waste: a.waste,
      wasteCost: Math.round(a.wasteCost),
      adjusted: a.adjusted,
    }
  })

  return {
    range: { from, to, days: range.days },
    totals: {
      stockValue: sum(rows.map((r) => r.value)),
      usageCost: sum(rows.map((r) => r.usageCost)),
      wasteCost: sum(rows.map((r) => r.wasteCost)),
      lowCount: rows.filter((r) => r.status === 'LOW').length,
      emptyCount: rows.filter((r) => r.status === 'EMPTY').length,
    },
    rows,
  }
}

/* ---------------- Pembelian ---------------- */

export async function buildPurchaseReport(range: Range, from: string, to: string) {
  const [receiptItems, orders, unpaid] = await Promise.all([
    prisma.goodsReceiptItem.findMany({
      where: { goodsReceipt: { receivedAt: { gte: range.start, lt: range.end } } },
      select: {
        goodsReceiptId: true,
        quantityReceived: true,
        unitCost: true,
        purchaseOrderItem: {
          select: {
            unitFactor: true,
            ingredient: { select: { id: true, name: true, unit: true } },
            purchaseOrder: { select: { supplier: { select: { id: true, name: true } } } },
          },
        },
      },
    }),
    prisma.purchaseOrder.findMany({
      where: { createdAt: { gte: range.start, lt: range.end } },
      orderBy: { id: 'desc' },
      take: 100,
      select: {
        id: true,
        number: true,
        status: true,
        subtotal: true,
        isPaid: true,
        createdAt: true,
        supplier: { select: { name: true } },
      },
    }),
    // Hutang: PO yang barangnya sudah (sebagian) diterima tetapi belum ditandai lunas
    prisma.purchaseOrder.findMany({
      where: { isPaid: false, status: { in: ['ORDERED', 'PARTIALLY_RECEIVED', 'RECEIVED'] } },
      select: {
        id: true,
        number: true,
        supplier: { select: { name: true } },
        items: { select: { quantityReceived: true, unitPrice: true } },
      },
    }),
  ])

  const supplierMap = new Map<number, { name: string; value: number; receipts: Set<number> }>()
  const ingredientMap = new Map<number, { name: string; unit: string; quantity: number; value: number }>()

  for (const item of receiptItems) {
    const value = item.quantityReceived * item.unitCost
    const supplier = item.purchaseOrderItem.purchaseOrder.supplier
    const ing = item.purchaseOrderItem.ingredient

    const s = supplierMap.get(supplier.id) ?? { name: supplier.name, value: 0, receipts: new Set<number>() }
    s.value += value
    s.receipts.add(item.goodsReceiptId)
    supplierMap.set(supplier.id, s)

    const i = ingredientMap.get(ing.id) ?? { name: ing.name, unit: ing.unit, quantity: 0, value: 0 }
    i.quantity += item.quantityReceived * item.purchaseOrderItem.unitFactor
    i.value += value
    ingredientMap.set(ing.id, i)
  }

  const payables = unpaid
    .map((po) => ({
      id: po.id,
      number: po.number,
      supplier: po.supplier.name,
      value: sum(po.items.map((i) => i.quantityReceived * i.unitPrice)),
    }))
    .filter((p) => p.value > 0)

  const allReceiptIds = new Set(receiptItems.map((r) => r.goodsReceiptId))

  return {
    range: { from, to, days: range.days },
    totals: {
      receivedValue: sum(receiptItems.map((r) => r.quantityReceived * r.unitCost)),
      receipts: allReceiptIds.size,
      ordersCreated: orders.length,
      payable: sum(payables.map((p) => p.value)),
    },
    bySupplier: [...supplierMap.entries()]
      .map(([supplierId, s]) => ({ supplierId, name: s.name, value: s.value, receipts: s.receipts.size }))
      .sort((a, b) => b.value - a.value),
    byIngredient: [...ingredientMap.entries()]
      .map(([ingredientId, i]) => ({ ingredientId, ...i }))
      .sort((a, b) => b.value - a.value),
    orders,
    payables,
  }
}

/* ---------------- Laba kotor ---------------- */

export async function buildProfitReport(range: Range, from: string, to: string) {
  const orders = await prisma.order.findMany({
    where: {
      createdAt: { gte: range.start, lt: range.end },
      status: { not: 'CANCELLED' },
      paymentStatus: { in: ['PAID', 'PARTIALLY_REFUNDED', 'REFUNDED'] },
    },
    select: {
      id: true,
      subtotal: true,
      serviceAmount: true,
      taxAmount: true,
      roundingAmount: true,
      discountAmount: true,
      items: {
        select: {
          productId: true,
          productName: true,
          variantId: true,
          quantity: true,
          lineTotal: true,
          modifiers: { select: { modifierId: true } },
        },
      },
    },
  })
  const orderIds = orders.map((o) => o.id)

  const [refunds, saleMovements, wasteMovements, recipes, usages, ingredients] = await Promise.all([
    prisma.refund.findMany({
      where: { createdAt: { gte: range.start, lt: range.end }, order: { status: { not: 'CANCELLED' } } },
      select: { amount: true, order: { select: { subtotal: true, total: true, discountAmount: true } }, },
    }),
    // HPP aktual: pemakaian bahan pesanan-pesanan yang dihitung sebagai penjualan, dikurangi pengembalian
    orderIds.length
      ? prisma.stockMovement.findMany({
          where: {
            referenceType: 'Order',
            referenceId: { in: orderIds },
            type: { in: ['SALE_USAGE', 'SALE_RETURN'] },
          },
          select: { type: true, quantityIn: true, quantityOut: true, unitCost: true },
        })
      : [],
    prisma.stockMovement.findMany({
      where: { type: 'WASTE', createdAt: { gte: range.start, lt: range.end } },
      select: { quantityOut: true, unitCost: true },
    }),
    prisma.recipe.findMany({ where: { isActive: true }, include: { items: true } }),
    prisma.modifierIngredient.findMany(),
    prisma.ingredient.findMany({ select: { id: true, averageCost: true } }),
  ])

  const menuSales = sum(orders.map((o) => o.subtotal))
  const discounts = sum(orders.map((o) => o.discountAmount))
  // Refund memuat pajak dan service, jadi hanya porsi menu (setelah diskon) yang mengurangi penjualan menu
  const refundedMenu = Math.round(
    sum(
      refunds.map((r) =>
        r.order.total > 0 ? r.amount * ((r.order.subtotal - r.order.discountAmount) / r.order.total) : 0,
      ),
    ),
  )
  const netMenuSales = menuSales - discounts - refundedMenu

  const cogs = Math.round(
    sum(
      saleMovements.map((m) =>
        m.type === 'SALE_USAGE' ? m.quantityOut * (m.unitCost ?? 0) : -m.quantityIn * (m.unitCost ?? 0),
      ),
    ),
  )
  const wasteCost = Math.round(sum(wasteMovements.map((m) => m.quantityOut * (m.unitCost ?? 0))))

  const grossProfit = netMenuSales - cogs
  const margin = netMenuSales > 0 ? grossProfit / netMenuSales : 0

  // Estimasi per produk memakai resep dan biaya rata-rata bahan saat ini
  const costOf = new Map(ingredients.map((i) => [i.id, i.averageCost]))
  const recipeCost = (items: { ingredientId: number; quantity: number }[], yieldQty: number) =>
    sum(items.map((i) => i.quantity * (costOf.get(i.ingredientId) ?? 0))) / yieldQty

  const modifierCost = new Map<number, number>()
  for (const u of usages) {
    modifierCost.set(u.modifierId, (modifierCost.get(u.modifierId) ?? 0) + u.quantity * (costOf.get(u.ingredientId) ?? 0))
  }

  const productMap = new Map<number, { name: string; quantity: number; revenue: number; estCost: number; recipeRevenue: number }>()

  for (const order of orders) {
    for (const item of order.items) {
      const recipe =
        recipes.find((r) => r.productId === item.productId && r.variantId !== null && r.variantId === item.variantId) ??
        recipes.find((r) => r.productId === item.productId && r.variantId === null)

      const portion = recipe ? recipeCost(recipe.items, recipe.yieldQuantity) : 0
      const mods = sum(item.modifiers.map((m) => modifierCost.get(m.modifierId) ?? 0))

      const p = productMap.get(item.productId) ?? {
        name: item.productName,
        quantity: 0,
        revenue: 0,
        estCost: 0,
        recipeRevenue: 0,
      }
      p.quantity += item.quantity
      p.revenue += item.lineTotal
      p.estCost += (portion + mods) * item.quantity
      if (recipe) p.recipeRevenue += item.lineTotal
      productMap.set(item.productId, p)
    }
  }

  const totalItemRevenue = sum([...productMap.values()].map((p) => p.revenue))
  const recipeRevenue = sum([...productMap.values()].map((p) => p.recipeRevenue))

  const products = [...productMap.entries()]
    .map(([productId, p]) => {
      const estCost = Math.round(p.estCost)
      const estProfit = p.revenue - estCost
      return {
        productId,
        name: p.name,
        quantity: p.quantity,
        revenue: p.revenue,
        estCost,
        estProfit,
        margin: p.revenue > 0 ? estProfit / p.revenue : 0,
        hasRecipe: p.recipeRevenue > 0,
      }
    })
    .sort((a, b) => b.revenue - a.revenue)

  return {
    range: { from, to, days: range.days },
    sales: {
      orders: orders.length,
      menuSales,
      discounts,
      refunded: refundedMenu,
      netMenuSales,
      service: sum(orders.map((o) => o.serviceAmount)),
      tax: sum(orders.map((o) => o.taxAmount)),
      rounding: sum(orders.map((o) => o.roundingAmount)),
    },
    cogs,
    wasteCost,
    grossProfit,
    margin,
    coverage: totalItemRevenue > 0 ? recipeRevenue / totalItemRevenue : 0,
    products,
  }
}