import { api } from './api'

export type MovementType =
  | 'OPENING'
  | 'PURCHASE_IN'
  | 'MANUAL_IN'
  | 'MANUAL_OUT'
  | 'ADJUSTMENT'
  | 'WASTE'
  | 'SALE_USAGE'
  | 'SALE_RETURN'

export type Ingredient = {
  id: number
  name: string
  sku: string | null
  unit: string
  purchaseUnit: string | null
  purchaseFactor: number | null
  currentStock: number
  minimumStock: number
  averageCost: number
  isActive: boolean
}

export type StockMovement = {
  id: number
  type: MovementType
  quantityIn: number
  quantityOut: number
  unitCost: number | null
  balanceAfter: number
  referenceType: string | null
  referenceId: number | null
  reason: string | null
  createdAt: string
  createdBy: { name: string }
}

export type InventorySummary = {
  ingredients: number
  lowStock: number
  emptyStock: number
  value: number
  allowNegativeStock: boolean
}

type RecipeLine = { ingredientId: number; quantity: number; ingredient: { name: string; unit: string } }

export type RecipeProduct = {
  id: number
  name: string
  price: number
  category: { name: string }
  variants: { id: number; name: string; priceDelta: number }[]
  recipes: { id: number; variantId: number | null; yieldQuantity: number; items: RecipeLine[] }[]
}

export type RecipeModifier = {
  id: number
  name: string
  group: { name: string }
  ingredients: RecipeLine[]
}

export type RecipeData = { products: RecipeProduct[]; modifiers: RecipeModifier[] }

export type IngredientInput = {
  name: string
  sku: string | null
  unit: string
  purchaseUnit: string | null
  purchaseFactor: number | null
  minimumStock: number
}

export type MovementKind = 'MANUAL_IN' | 'MANUAL_OUT' | 'ADJUST_UP' | 'ADJUST_DOWN' | 'WASTE'

export const getIngredients = () => api<Ingredient[]>('/inventory/ingredients')
export const getInventorySummary = () => api<InventorySummary>('/inventory/summary')

export const createIngredient = (data: IngredientInput & { openingStock: number; openingCost: number }) =>
  api<Ingredient>('/inventory/ingredients', { method: 'POST', body: JSON.stringify(data) })

export const updateIngredient = (id: number, data: Partial<IngredientInput> & { isActive?: boolean }) =>
  api<Ingredient>(`/inventory/ingredients/${id}`, { method: 'PATCH', body: JSON.stringify(data) })

export const addStockMovement = (
  id: number,
  data: { type: MovementKind; quantity: number; unitCost: number | null; reason: string },
) => api<Ingredient>(`/inventory/ingredients/${id}/movements`, { method: 'POST', body: JSON.stringify(data) })

export const getMovements = (id: number) => api<StockMovement[]>(`/inventory/ingredients/${id}/movements`)

export const setNegativePolicy = (allowNegativeStock: boolean) =>
  api<{ allowNegativeStock: boolean }>('/inventory/policy', {
    method: 'PUT',
    body: JSON.stringify({ allowNegativeStock }),
  })

export const getRecipeData = () => api<RecipeData>('/inventory/recipe-data')

export const saveRecipe = (data: {
  productId: number
  variantId: number | null
  yieldQuantity: number
  items: { ingredientId: number; quantity: number }[]
}) => api<{ ok: true }>('/inventory/recipes', { method: 'PUT', body: JSON.stringify(data) })

export const saveModifierUsage = (id: number, items: { ingredientId: number; quantity: number }[]) =>
  api<{ ok: true }>(`/inventory/modifiers/${id}/usage`, { method: 'PUT', body: JSON.stringify({ items }) })