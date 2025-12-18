/**
 * Get Price Analysis API - GET /pricing/:sku
 * Returns current price, agent recommendations, and price history for a SKU
 */

import { ApiRouteConfig, Handlers } from 'motia'
import { z } from 'zod'
import { mockGroceryProducts } from '../services/pricing/mock-data'
import { pricingRepository } from '../repositories/pricing/firestore-repo'

const agentSignalSchema = z.object({
  agent: z.string(),
  recommendation: z.enum(['increase', 'decrease', 'hold']),
  confidence: z.number(),
  reasoning: z.string(),
  timestamp: z.string(),
  urgencyLevel: z.string().optional(),
  inventoryMetrics: z.any().optional(),
  competitiveMetrics: z.any().optional(),
  metrics: z.any().optional(),
})

export const config: ApiRouteConfig = {
  type: 'api',
  name: 'GetPriceAnalysis',
  description: 'Get current price, agent analysis, and price history for a SKU',
  flows: ['dynamic-pricing'],
  method: 'GET',
  path: '/pricing/:sku',
  responseSchema: {
    200: z.object({
      sku: z.string(),
      product: z.object({
        name: z.string(),
        category: z.string(),
        basePrice: z.number(),
      }),
      pricing: z.object({
        currentPrice: z.number(),
        lastUpdated: z.string().optional(),
      }),
      agentSignals: z.object({
        demand: agentSignalSchema.nullable(),
        inventory: agentSignalSchema.nullable(),
        competitor: agentSignalSchema.nullable(),
      }),
      priceHistory: z.array(z.any()),
      inventory: z.object({
        total: z.number(),
        sold: z.number(),
        remaining: z.number(),
        daysUntilExpiry: z.number(),
      }),
      summary: z.string(),
    }),
    404: z.object({
      error: z.string(),
      availableSkus: z.array(z.string()),
    }),
  },
  emits: [],
}

export const handler: Handlers['GetPriceAnalysis'] = async (req, ctx) => {
  const { sku } = req.pathParams
  const { state, logger } = ctx

  // Validate SKU
  const product = mockGroceryProducts[sku]
  if (!product) {
    return {
      status: 404,
      body: {
        error: `SKU '${sku}' not found`,
        availableSkus: Object.keys(mockGroceryProducts),
      },
    }
  }

  logger.info(`[GetPriceAnalysis] Fetching analysis for ${sku}`)

  // Get current price from state
  const currentPrice = (await state.get<number>('current-prices', sku)) || product.basePrice

  // Get agent signals from state
  const demandSignal = await state.get('pricing-signals', `${sku}:demand`)
  const inventorySignal = await state.get('pricing-signals', `${sku}:inventory`)
  const competitorSignal = await state.get('pricing-signals', `${sku}:competitor`)

  // Get price history from Firestore
  const history = await pricingRepository.getPriceHistory(sku, { limit: 10 })

  // Calculate remaining inventory
  const remaining = product.inventory.total - product.inventory.sold

  // Build summary
  const hasSignals = demandSignal && inventorySignal && competitorSignal
  let summary = ''

  if (hasSignals) {
    const recommendations = [
      demandSignal?.recommendation,
      inventorySignal?.recommendation,
      competitorSignal?.recommendation,
    ]
    const increaseCount = recommendations.filter((r) => r === 'increase').length
    const decreaseCount = recommendations.filter((r) => r === 'decrease').length

    if (increaseCount >= 2) {
      summary = `Strong signals for price increase. ${increaseCount}/3 agents recommend raising prices.`
    } else if (decreaseCount >= 2) {
      summary = `Strong signals for price decrease. ${decreaseCount}/3 agents recommend lowering prices.`
    } else {
      summary = `Mixed signals from agents. Careful price adjustment needed.`
    }

    if (inventorySignal?.urgencyLevel === 'high') {
      summary += ` ⚠️ HIGH URGENCY: ${inventorySignal.reasoning.substring(0, 100)}...`
    }
  } else {
    summary = `No recent agent analysis. Trigger repricing with POST /pricing/trigger to get AI recommendations.`
  }

  return {
    status: 200,
    body: {
      sku,
      product: {
        name: product.name,
        category: product.category,
        basePrice: product.basePrice,
      },
      pricing: {
        currentPrice,
        lastUpdated: history[0]?.timestamp || new Date().toISOString(),
      },
      agentSignals: {
        demand: demandSignal || null,
        inventory: inventorySignal || null,
        competitor: competitorSignal || null,
      },
      priceHistory: history.slice(0, 10),
      inventory: {
        total: product.inventory.total,
        sold: product.inventory.sold,
        remaining,
        daysUntilExpiry: product.inventory.daysUntilExpiry,
      },
      summary,
    },
  }
}
