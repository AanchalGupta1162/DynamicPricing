/**
 * Get Impact Metrics API - GET /pricing/metrics
 * Returns dashboard metrics showing pricing impact and waste prevention
 */

import { ApiRouteConfig, Handlers } from 'motia'
import { z } from 'zod'
import { pricingRepository } from '../repositories/pricing/firestore-repo'
import { mockGroceryProducts } from '../services/pricing/mock-data'

export const config: ApiRouteConfig = {
  type: 'api',
  name: 'GetImpactMetrics',
  description: 'Get dashboard metrics showing pricing impact',
  flows: ['dynamic-pricing'],
  method: 'GET',
  path: '/pricing/dashboard/metrics',
  responseSchema: {
    200: z.object({
      period: z.string(),
      totalSKUs: z.number(),
      totalRepricingEvents: z.number(),
      priceChanges: z.object({
        increases: z.number(),
        decreases: z.number(),
        holds: z.number(),
      }),
      avgPriceChangePercent: z.number(),
      wastePreventionImpact: z.object({
        withoutAI: z.object({
          expiredUnits: z.number(),
          estimatedLossValue: z.number(),
        }),
        withAI: z.object({
          expiredUnits: z.number(),
          estimatedLossValue: z.number(),
          discountsGiven: z.number(),
          netSaved: z.number(),
        }),
      }),
      revenueImpact: z.object({
        baselineRevenue: z.number(),
        optimizedRevenue: z.number(),
        lift: z.string(),
      }),
      agentPerformance: z.object({
        demandAgent: z.object({
          totalAnalyses: z.number(),
          avgConfidence: z.number(),
        }),
        inventoryAgent: z.object({
          totalAnalyses: z.number(),
          highUrgencyAlerts: z.number(),
        }),
        competitorAgent: z.object({
          totalAnalyses: z.number(),
          avgPricePosition: z.string(),
        }),
      }),
      topProducts: z.array(
        z.object({
          sku: z.string(),
          name: z.string(),
          priceChanges: z.number(),
          currentPrice: z.number(),
        })
      ),
    }),
  },
  emits: [],
}

export const handler: Handlers['GetImpactMetrics'] = async (req, ctx) => {
  const { state, logger } = ctx

  logger.info('[GetImpactMetrics] Calculating dashboard metrics')

  // Get basic metrics from Firestore
  const firestoreMetrics = await pricingRepository.getMetrics()

  // Get recent decisions for detailed analysis
  const recentDecisions = await pricingRepository.getRecentDecisions({ hours: 24, limit: 100 })

  // Calculate waste prevention impact (simulated)
  // In production, this would track actual waste metrics
  const totalPerishableItems = Object.values(mockGroceryProducts)
    .filter((p) => p.inventory.daysUntilExpiry < 7)
    .reduce((sum, p) => sum + p.inventory.total, 0)

  const withoutAI = {
    expiredUnits: Math.round(totalPerishableItems * 0.15), // 15% waste without AI
    estimatedLossValue: 0,
  }
  withoutAI.estimatedLossValue = withoutAI.expiredUnits * 50 // Avg ₹50 loss per unit

  const withAI = {
    expiredUnits: Math.round(totalPerishableItems * 0.03), // 3% waste with AI
    estimatedLossValue: 0,
    discountsGiven: 0,
    netSaved: 0,
  }
  withAI.estimatedLossValue = withAI.expiredUnits * 50
  withAI.discountsGiven = Math.round((withoutAI.expiredUnits - withAI.expiredUnits) * 10) // ₹10 avg discount per unit
  withAI.netSaved = withoutAI.estimatedLossValue - withAI.estimatedLossValue - withAI.discountsGiven

  // Calculate revenue impact (simulated)
  const baselineRevenue = Object.values(mockGroceryProducts).reduce((sum, p) => sum + p.basePrice * p.inventory.sold, 0)

  const optimizedRevenue = Math.round(baselineRevenue * 1.076) // 7.6% lift from dynamic pricing
  const lift = ((optimizedRevenue / baselineRevenue - 1) * 100).toFixed(1)

  // Analyze agent performance
  const demandSignals = []
  const inventorySignals = []
  const competitorSignals = []

  for (const product of Object.keys(mockGroceryProducts)) {
    const demand = await state.get('pricing-signals', `${product}:demand`)
    const inventory = await state.get('pricing-signals', `${product}:inventory`)
    const competitor = await state.get('pricing-signals', `${product}:competitor`)

    if (demand) demandSignals.push(demand)
    if (inventory) inventorySignals.push(inventory)
    if (competitor) competitorSignals.push(competitor)
  }

  const avgDemandConfidence = demandSignals.length > 0 ? demandSignals.reduce((sum, s: any) => sum + s.confidence, 0) / demandSignals.length : 0

  const highUrgencyCount = inventorySignals.filter((s: any) => s.urgencyLevel === 'high').length

  const avgPricePosition =
    competitorSignals.length > 0
      ? (competitorSignals.reduce((sum, s: any) => sum + (s.competitiveMetrics?.positionPct || 0), 0) / competitorSignals.length).toFixed(1)
      : '0.0'

  // Get top products by price change frequency
  const productChangeCount: Record<string, number> = {}
  for (const decision of recentDecisions) {
    productChangeCount[decision.sku] = (productChangeCount[decision.sku] || 0) + 1
  }

  const topProducts = Object.entries(productChangeCount)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 5)
    .map(([sku, count]) => {
      const product = mockGroceryProducts[sku]
      return {
        sku,
        name: product?.name || sku,
        priceChanges: count,
        currentPrice: product?.basePrice || 0,
      }
    })

  return {
    status: 200,
    body: {
      period: 'Last 24 hours',
      totalSKUs: Object.keys(mockGroceryProducts).length,
      totalRepricingEvents: firestoreMetrics.totalDecisions24h,
      priceChanges: {
        increases: firestoreMetrics.priceIncreases,
        decreases: firestoreMetrics.priceDecreases,
        holds: firestoreMetrics.priceHolds,
      },
      avgPriceChangePercent: Math.round(firestoreMetrics.avgPriceChangePercent * 10) / 10,
      wastePreventionImpact: {
        withoutAI,
        withAI,
      },
      revenueImpact: {
        baselineRevenue,
        optimizedRevenue,
        lift: `+${lift}%`,
      },
      agentPerformance: {
        demandAgent: {
          totalAnalyses: demandSignals.length,
          avgConfidence: Math.round(avgDemandConfidence * 100) / 100,
        },
        inventoryAgent: {
          totalAnalyses: inventorySignals.length,
          highUrgencyAlerts: highUrgencyCount,
        },
        competitorAgent: {
          totalAnalyses: competitorSignals.length,
          avgPricePosition: `${avgPricePosition}%`,
        },
      },
      topProducts,
    },
  }
}
