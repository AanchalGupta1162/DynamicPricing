/**
 * Trigger Repricing API - POST /pricing/trigger
 * Initiates dynamic repricing workflow for a SKU with specified scenario
 */

import { ApiRouteConfig, Handlers } from 'motia'
import { z } from 'zod'
import { mockGroceryProducts, mockDemandScenarios, getProductWithScenario } from '../services/pricing/mock-data'

const bodySchema = z.object({
  sku: z.string().describe('Product SKU to reprice'),
  scenario: z.enum(['normal', 'peak', 'slow', 'expiringSoon']).optional().describe('Demand scenario to simulate'),
})

export const config: ApiRouteConfig = {
  type: 'api',
  name: 'TriggerRepricing',
  description: 'Trigger dynamic repricing workflow for a SKU',
  flows: ['dynamic-pricing'],
  method: 'POST',
  path: '/pricing/trigger',
  bodySchema,
  responseSchema: {
    200: z.object({
      message: z.string(),
      sku: z.string(),
      scenario: z.string(),
      triggered: z.boolean(),
      estimatedCompletionMs: z.number(),
      workflow: z.object({
        step1: z.string(),
        step2: z.string(),
        step3: z.string(),
      }),
    }),
  },
  emits: ['analyze-pricing', 'finalize-pricing'],
}

export const handler: Handlers['TriggerRepricing'] = async (req, ctx) => {
  const { sku, scenario = 'normal' } = req.body
  const { emit, logger, state } = ctx

  // Validate SKU exists
  const product = mockGroceryProducts[sku]
  if (!product) {
    return {
      status: 400,
      body: {
        error: 'Invalid SKU',
        availableSkus: Object.keys(mockGroceryProducts),
      },
    }
  }

  // Get product with scenario
  const productWithScenario = getProductWithScenario(sku, scenario)
  const scenarioData = mockDemandScenarios[scenario]

  logger.info(`[TriggerRepricing] Starting repricing for ${sku} with ${scenario} scenario`)

  // Emit to all 3 agent steps simultaneously
  const analysisData = {
    sku,
    trafficData: {
      storeFootfall: scenarioData.storeFootfall || 1200,
      weatherCondition: scenarioData.weatherCondition || 'normal',
      dayOfWeek: scenarioData.dayOfWeek || 'weekday',
      onlineOrdersPerHour: scenarioData.onlineOrdersPerHour || 15,
    },
    inventory: productWithScenario.inventory,
    currentPrice: (await state.get<number>('current-prices', sku)) || product.basePrice,
    competitorPrices: product.constraints.competitorPrices,
    productInfo: {
      name: product.name,
      category: product.category,
      avgDailySales: product.historicalData.avgDailySales,
      currentSalesRate: product.inventory.sold / 24, // Rough estimate
      brandPositioning: 'value', // DMart-style value positioning
    },
  }

  // Trigger all 3 agents in parallel
  await emit({
    topic: 'analyze-pricing',
    data: analysisData,
  })

  logger.info(`[TriggerRepricing] Emitted analyze-pricing event to all 3 agents`)

  // Schedule orchestrator to run after agents complete
  // In production, orchestrator would subscribe to agent-completion events
  // For demo, we use a timeout to ensure agents finish first
  setTimeout(async () => {
    try {
      await emit({
        topic: 'finalize-pricing',
        data: { sku },
      })
      logger.info(`[TriggerRepricing] Emitted finalize-pricing event to orchestrator`)
    } catch (error) {
      logger.error('Failed to emit finalize-pricing', { error })
    }
  }, 8000) // 8 seconds for AI agents to complete

  return {
    status: 200,
    body: {
      message: `Dynamic repricing workflow initiated for ${product.name}`,
      sku,
      scenario,
      triggered: true,
      estimatedCompletionMs: 8000,
      workflow: {
        step1: '3 AI agents analyzing (demand, inventory, competitors) - ~5-7s',
        step2: 'Orchestrator aggregating signals and applying business rules - ~1s',
        step3: 'Price decision saved to state and Firestore',
      },
    },
  }
}
