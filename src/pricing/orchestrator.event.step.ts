/**
 * Price Orchestrator - TypeScript Event Step
 * Aggregates AI agent recommendations and applies business rules to compute final price
 */

import { EventConfig, Handlers } from 'motia'
import { z } from 'zod'
import { pricingRepository } from '../repositories/pricing/firestore-repo'
import { mockGroceryProducts } from '../services/pricing/mock-data'

const inputSchema = z.object({
  sku: z.string(),
})

export const config: EventConfig = {
  type: 'event',
  name: 'PriceOrchestrator',
  description: 'Final decision maker - aggregates agent signals and applies business constraints',
  flows: ['dynamic-pricing'],
  subscribes: ['finalize-pricing'],
  emits: ['price-updated'],
  input: inputSchema,
}

interface AgentSignal {
  agent: string
  recommendation: 'increase' | 'decrease' | 'hold'
  confidence: number
  reasoning: string
  timestamp: string
  urgencyLevel?: string
  inventoryMetrics?: any
  competitiveMetrics?: any
  metrics?: any
}

export const handler: Handlers['PriceOrchestrator'] = async (input, ctx) => {
  const { sku } = input
  const { state, logger, emit } = ctx

  logger.info(`[Orchestrator] Computing final price for ${sku}`)

  // Get agent recommendations from shared state
  const demandSignal = await state.get<AgentSignal>('pricing-signals', `${sku}:demand`)
  const inventorySignal = await state.get<AgentSignal>('pricing-signals', `${sku}:inventory`)
  const competitorSignal = await state.get<AgentSignal>('pricing-signals', `${sku}:competitor`)

  // Validate we have all signals
  if (!demandSignal || !inventorySignal || !competitorSignal) {
    logger.error(`Missing agent signals for ${sku}`, {
      hasDemand: !!demandSignal,
      hasInventory: !!inventorySignal,
      hasCompetitor: !!competitorSignal,
    })
    return { error: 'Incomplete agent analysis' }
  }

  // Get product configuration
  const product = mockGroceryProducts[sku]
  if (!product) {
    logger.error(`Unknown SKU: ${sku}`)
    return { error: 'Unknown SKU' }
  }

  // Get current price from state (or use base price)
  const currentPrice = (await state.get<number>('current-prices', sku)) || product.basePrice

  logger.info(`[Orchestrator] Agent signals received:`, {
    demand: `${demandSignal.recommendation} (${demandSignal.confidence})`,
    inventory: `${inventorySignal.recommendation} (${inventorySignal.confidence})`,
    competitor: `${competitorSignal.recommendation} (${competitorSignal.confidence})`,
  })

  // Calculate weighted adjustment
  let adjustment = 0
  const reasons: string[] = []

  // Demand factor (weight: 0.10 = 10% price change)
  if (demandSignal.recommendation === 'increase') {
    const demandAdjustment = 0.1 * demandSignal.confidence
    adjustment += demandAdjustment
    reasons.push(`📈 Demand Agent (+${(demandAdjustment * 100).toFixed(1)}%): ${demandSignal.reasoning}`)
  } else if (demandSignal.recommendation === 'decrease') {
    const demandAdjustment = -0.05 * demandSignal.confidence
    adjustment += demandAdjustment
    reasons.push(`📉 Demand Agent (${(demandAdjustment * 100).toFixed(1)}%): ${demandSignal.reasoning}`)
  } else {
    reasons.push(`➡️ Demand Agent (hold): ${demandSignal.reasoning}`)
  }

  // Inventory factor (weight: 0.08-0.15 depending on urgency)
  const urgencyMultiplier = inventorySignal.urgencyLevel === 'high' ? 1.5 : 1.0
  if (inventorySignal.recommendation === 'increase') {
    const invAdjustment = 0.08 * inventorySignal.confidence * urgencyMultiplier
    adjustment += invAdjustment
    reasons.push(`📦 Inventory Agent (+${(invAdjustment * 100).toFixed(1)}%): ${inventorySignal.reasoning}`)
  } else if (inventorySignal.recommendation === 'decrease') {
    const invAdjustment = -0.1 * inventorySignal.confidence * urgencyMultiplier
    adjustment += invAdjustment
    reasons.push(`⚠️ Inventory Agent (${(invAdjustment * 100).toFixed(1)}%): ${inventorySignal.reasoning}`)
  } else {
    reasons.push(`📦 Inventory Agent (hold): ${inventorySignal.reasoning}`)
  }

  // Competitor factor (weight: 0.06)
  if (competitorSignal.recommendation === 'increase') {
    const compAdjustment = 0.06 * competitorSignal.confidence
    adjustment += compAdjustment
    reasons.push(`🏪 Competitor Agent (+${(compAdjustment * 100).toFixed(1)}%): ${competitorSignal.reasoning}`)
  } else if (competitorSignal.recommendation === 'decrease') {
    const compAdjustment = -0.06 * competitorSignal.confidence
    adjustment += compAdjustment
    reasons.push(`🏪 Competitor Agent (${(compAdjustment * 100).toFixed(1)}%): ${competitorSignal.reasoning}`)
  } else {
    reasons.push(`🏪 Competitor Agent (hold): ${competitorSignal.reasoning}`)
  }

  // Calculate new price
  let newPrice = currentPrice * (1 + adjustment)

  // Apply business constraints
  const minPrice = product.costBasis * (1 + product.constraints.minMargin)
  const maxPrice = product.constraints.maxPrice
  const floorPrice = product.constraints.floorPrice

  const constraintsApplied: string[] = []

  if (newPrice < minPrice && newPrice >= floorPrice) {
    newPrice = minPrice
    constraintsApplied.push(`🔒 Margin floor applied (${(product.constraints.minMargin * 100).toFixed(0)}% minimum)`)
  } else if (newPrice < floorPrice) {
    newPrice = floorPrice
    constraintsApplied.push(`🔒 Absolute floor applied (₹${floorPrice} clearance minimum)`)
  }

  if (newPrice > maxPrice) {
    newPrice = maxPrice
    constraintsApplied.push(`🔒 Price cap applied (₹${maxPrice} maximum)`)
  }

  // Round to 2 decimals
  newPrice = Math.round(newPrice * 100) / 100

  // Determine final action
  const priceChange = newPrice - currentPrice
  const priceChangePercent = (priceChange / currentPrice) * 100
  let action: string
  if (Math.abs(priceChange) < 0.5) {
    action = 'HOLD'
    newPrice = currentPrice // Don't change for tiny adjustments
  } else if (priceChange > 0) {
    action = 'INCREASE'
  } else {
    action = 'DECREASE'
  }

  // Build comprehensive rationale
  const rationale = `
📊 Price Decision for ${product.name}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Old Price: ₹${currentPrice.toFixed(2)} → New Price: ₹${newPrice.toFixed(2)}
Change: ${priceChange >= 0 ? '+' : ''}₹${priceChange.toFixed(2)} (${priceChangePercent >= 0 ? '+' : ''}${priceChangePercent.toFixed(1)}%)

FINAL DECISION: ${action}

Agent Recommendations:
${reasons.join('\n')}

${constraintsApplied.length > 0 ? `\nBusiness Constraints:\n${constraintsApplied.join('\n')}` : ''}

Aggregate Adjustment: ${(adjustment * 100).toFixed(1)}%
Urgency Level: ${inventorySignal.urgencyLevel?.toUpperCase() || 'NORMAL'}
  `.trim()

  logger.info(rationale)

  // Save to state
  await state.set('current-prices', sku, newPrice)

  // Save to Firestore for audit trail
  await pricingRepository.savePriceDecision({
    sku,
    oldPrice: currentPrice,
    newPrice,
    agentSignals: [demandSignal, inventorySignal, competitorSignal],
    rationale,
    metadata: {
      inventory: inventorySignal.inventoryMetrics,
      demandData: demandSignal.metrics,
      constraints: {
        minPrice,
        maxPrice,
        floorPrice,
        constraintsApplied,
      },
    },
  })

  // Emit price update event (for notifications, etc.)
  await emit({
    topic: 'price-updated',
    data: {
      sku,
      oldPrice: currentPrice,
      newPrice,
      change: priceChange,
      changePercent: priceChangePercent,
      action,
    },
  })

  return {
    sku,
    productName: product.name,
    oldPrice: currentPrice,
    newPrice,
    change: priceChange,
    changePercent: priceChangePercent,
    action,
    rationale,
    agentSignals: {
      demand: demandSignal,
      inventory: inventorySignal,
      competitor: competitorSignal,
    },
  }
}
