import axios from 'axios'
import { AppError } from '../utils/AppError.js'
import type { NutritionFieldSet } from '../utils/healthLogic.js'
import { lookupBarcodeListCom } from './barcodeListClient.js'
import {
  enrichMissingMicronutrientsOnly,
  enrichProductNutritionByName,
} from './nutritionEnrichmentClient.js'

export interface MicronutrientFields {
  vitaminA_ug: number | null
  vitaminC_mg: number | null
  vitaminD_ug: number | null
  calcium_mg: number | null
  iron_mg: number | null
  potassium_mg: number | null
}

export interface MappedBarcodeProduct {
  barcode: string
  extractedNutrition: NutritionFieldSet
  micronutrients: MicronutrientFields
  ingredients: string[]
  allergens: string[]
  warnings: string[]
}

interface OffProductPayload {
  status?: number
  product?: {
    product_name?: string
    brands?: string
    serving_size?: string
    ingredients_text?: string
    allergens_tags?: string[]
    nutriments?: Record<string, unknown>
  }
}

function readNum(
  nutriments: Record<string, unknown>,
  key: string,
): number | null {
  const val = nutriments[key]
  if (typeof val === 'number' && Number.isFinite(val)) {
    return val
  }
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val)
    if (Number.isFinite(parsed)) {
      return parsed
    }
  }
  return null
}

function roundMacro(val: number | null): number | null {
  return val === null ? null : Math.round(val * 100) / 100
}

function toMilligrams(
  nutriments: Record<string, unknown>,
  baseKey: string,
  suffix: '_serving' | '_100g',
): number | null {
  const raw =
    readNum(nutriments, `${baseKey}${suffix}`) ??
    (suffix === '_serving' ? readNum(nutriments, `${baseKey}_100g`) : null)
  if (raw === null) return null
  const unit = String(nutriments[`${baseKey}_unit`] ?? 'g').toLowerCase()
  if (unit === 'mg') return Math.round(raw * 10) / 10
  if (unit === 'µg' || unit === 'ug' || unit === 'mcg') {
    return Math.round((raw / 1000) * 100) / 100
  }
  // Open Food Facts stores *_100g / *_serving values in grams by default.
  return Math.round(raw * 1000 * 10) / 10
}

function toMicrograms(
  nutriments: Record<string, unknown>,
  baseKey: string,
  suffix: '_serving' | '_100g',
): number | null {
  const raw =
    readNum(nutriments, `${baseKey}${suffix}`) ??
    (suffix === '_serving' ? readNum(nutriments, `${baseKey}_100g`) : null)
  if (raw === null) return null
  const unit = String(nutriments[`${baseKey}_unit`] ?? 'g').toLowerCase()
  if (unit === 'µg' || unit === 'ug' || unit === 'mcg') {
    return Math.round(raw * 10) / 10
  }
  if (unit === 'mg') return Math.round(raw * 1000 * 10) / 10
  return Math.round(raw * 1_000_000 * 10) / 10
}

function hasAnyMicronutrient(m: MicronutrientFields): boolean {
  return Object.values(m).some((v) => v !== null)
}

export function mapOpenFoodFactsProduct(
  barcode: string,
  payload: OffProductPayload,
): MappedBarcodeProduct {
  const product = payload.product
  if (!product || payload.status === 0) {
    throw new AppError(
      404,
      'PRODUCT_NOT_FOUND',
      `Barcode ${barcode} was not found in Open Food Facts. You can upload a photo of the nutrition label instead.`,
    )
  }

  const nutriments = product.nutriments ?? {}
  const hasServing =
    Boolean(product.serving_size) &&
    readNum(nutriments, 'energy-kcal_serving') !== null
  const suffix: '_serving' | '_100g' = hasServing ? '_serving' : '_100g'

  const brandPrefix = product.brands ? `${product.brands.split(',')[0].trim()} — ` : ''
  const rawName = product.product_name?.trim() || `Product (${barcode})`
  const productName = rawName.toLowerCase().startsWith(brandPrefix.toLowerCase().trim())
    ? rawName
    : `${brandPrefix}${rawName}`

  const extractedNutrition: NutritionFieldSet = {
    productName,
    servingSize: hasServing ? (product.serving_size ?? '100 g') : '100 g',
    calories: roundMacro(readNum(nutriments, `energy-kcal${suffix}`)),
    proteinG: roundMacro(readNum(nutriments, `proteins${suffix}`)),
    carbohydratesG: roundMacro(readNum(nutriments, `carbohydrates${suffix}`)),
    totalFatG: roundMacro(readNum(nutriments, `fat${suffix}`)),
    saturatedFatG: roundMacro(readNum(nutriments, `saturated-fat${suffix}`)),
    transFatG: roundMacro(readNum(nutriments, `trans-fat${suffix}`)),
    totalSugarG: roundMacro(readNum(nutriments, `sugars${suffix}`)),
    addedSugarG: roundMacro(readNum(nutriments, `added-sugars${suffix}`)),
    sodiumMg: toMilligrams(nutriments, 'sodium', suffix),
  }

  const micronutrients: MicronutrientFields = {
    vitaminA_ug: toMicrograms(nutriments, 'vitamin-a', suffix),
    vitaminC_mg: toMilligrams(nutriments, 'vitamin-c', suffix),
    vitaminD_ug: toMicrograms(nutriments, 'vitamin-d', suffix),
    calcium_mg: toMilligrams(nutriments, 'calcium', suffix),
    iron_mg: toMilligrams(nutriments, 'iron', suffix),
    potassium_mg: toMilligrams(nutriments, 'potassium', suffix),
  }

  const ingredients = product.ingredients_text
    ? product.ingredients_text
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 30)
    : []

  const allergens = (product.allergens_tags ?? [])
    .map((tag) => tag.replace(/^[a-z]{2}:/, '').trim())
    .filter(Boolean)

  const warnings: string[] = []
  if (!hasServing) {
    warnings.push(
      'Values shown are per 100 g from Open Food Facts. Verify against the package label before confirming.',
    )
  }

  return {
    barcode,
    extractedNutrition,
    micronutrients,
    ingredients,
    allergens,
    warnings,
  }
}

const BARCODE_CACHE_TTL_MS = 15 * 60 * 1000
const barcodeResultCache = new Map<
  string,
  { expiresAt: number; value: MappedBarcodeProduct }
>()

function cloneCachedProduct(product: MappedBarcodeProduct): MappedBarcodeProduct {
  return {
    ...product,
    extractedNutrition: { ...product.extractedNutrition },
    micronutrients: { ...product.micronutrients },
    allergens: [...product.allergens],
    warnings: [...product.warnings],
  }
}

function withSoftTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ])
}

export async function lookupOpenFoodFactsBarcode(
  barcode: string,
): Promise<MappedBarcodeProduct> {
  const fields =
    'product_name,brands,serving_size,nutriments,ingredients_text,allergens_tags'
  try {
    const { data } = await axios.get<OffProductPayload>(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json`,
      {
        params: { fields },
        timeout: 4500,
        headers: {
          'User-Agent': 'NutriLens-AI/1.0 (Academic Mini Project)',
        },
      },
    )
    return mapOpenFoodFactsProduct(barcode, data)
  } catch (err) {
    if (err instanceof AppError) {
      throw err
    }
    if (axios.isAxiosError(err) && err.response?.status === 404) {
      throw new AppError(
        404,
        'PRODUCT_NOT_FOUND',
        `Barcode ${barcode} was not found in Open Food Facts. You can upload a photo of the nutrition label instead.`,
      )
    }
    throw new AppError(
      503,
      'BARCODE_LOOKUP_UNAVAILABLE',
      'Could not reach Open Food Facts right now. Please try again or upload a label photo.',
    )
  }
}

export async function lookupBarcodeProduct(
  barcode: string,
): Promise<MappedBarcodeProduct> {
  const cached = barcodeResultCache.get(barcode)
  if (cached && cached.expiresAt > Date.now()) {
    return cloneCachedProduct(cached.value)
  }

  // Run OpenFoodFacts and barcode-list.com in parallel for faster resolution
  const [offSettled, altSettled] = await Promise.allSettled([
    lookupOpenFoodFactsBarcode(barcode),
    lookupBarcodeListCom(barcode),
  ])

  let resolved: MappedBarcodeProduct
  if (offSettled.status === 'fulfilled') {
    resolved = offSettled.value
    if (
      resolved.extractedNutrition.productName === `Product (${barcode})` &&
      altSettled.status === 'fulfilled' &&
      altSettled.value?.extractedNutrition.productName
    ) {
      resolved.extractedNutrition.productName =
        altSettled.value.extractedNutrition.productName
    }
    if (resolved.extractedNutrition.calories === null) {
      resolved = await withSoftTimeout(
        enrichProductNutritionByName(resolved),
        3000,
        resolved,
      )
    } else if (!hasAnyMicronutrient(resolved.micronutrients)) {
      resolved = await withSoftTimeout(
        enrichMissingMicronutrientsOnly(resolved),
        2200,
        resolved,
      )
    }
  } else if (altSettled.status === 'fulfilled' && altSettled.value) {
    resolved = await withSoftTimeout(
      enrichProductNutritionByName(altSettled.value),
      3000,
      altSettled.value,
    )
  } else {
    const offErr = offSettled.reason
    if (offErr instanceof AppError && offErr.code === 'PRODUCT_NOT_FOUND') {
      throw new AppError(
        404,
        'PRODUCT_NOT_FOUND',
        `Barcode ${barcode} was not found in Open Food Facts or barcode-list.com. You can capture or upload a photo of the nutrition label instead.`,
      )
    }
    throw offErr
  }

  barcodeResultCache.set(barcode, {
    expiresAt: Date.now() + BARCODE_CACHE_TTL_MS,
    value: cloneCachedProduct(resolved),
  })
  return resolved
}
