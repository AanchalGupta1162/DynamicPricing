/**
 * Firestore repository for price history and audit logs
 * Provides durable persistence for pricing decisions
 */

import { initializeApp, cert, getApps, type ServiceAccount } from 'firebase-admin/app'
import { getFirestore, type Firestore } from 'firebase-admin/firestore'

let db: Firestore | null = null

/**
 * Initialize Firebase Admin SDK
 * Safe to call multiple times - will reuse existing instance
 */
function initializeFirebase(): Firestore {
  if (db) return db

  try {
    // Check if already initialized
    if (getApps().length === 0) {
      const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT
        ? JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)
        : null

      if (!serviceAccount) {
        console.warn('⚠️  FIREBASE_SERVICE_ACCOUNT not configured - using mock data only')
        // Return a mock for development
        return null as any
      }

      initializeApp({
        credential: cert(serviceAccount as ServiceAccount),
        projectId: process.env.FIREBASE_PROJECT_ID,
      })
    }

    db = getFirestore()
    return db
  } catch (error) {
    console.error('Failed to initialize Firebase:', error)
    throw error
  }
}

export interface PriceDecision {
  sku: string
  oldPrice: number
  newPrice: number
  priceChange: number
  priceChangePercent: number
  agentSignals: Array<{
    agent: string
    recommendation: 'increase' | 'decrease' | 'hold'
    confidence: number
    reasoning: string
    timestamp: string
  }>
  rationale: string
  timestamp: string
  metadata?: {
    inventory?: any
    demandData?: any
    constraints?: any
  }
}

export const pricingRepository = {
  /**
   * Save a price decision to Firestore for audit trail
   */
  savePriceDecision: async (decision: Omit<PriceDecision, 'timestamp' | 'priceChange' | 'priceChangePercent'>): Promise<string | null> => {
    try {
      const firestore = initializeFirebase()
      if (!firestore) {
        console.log('📝 [Mock] Would save to Firestore:', decision)
        return 'mock-id-' + Date.now()
      }

      const timestamp = new Date().toISOString()
      const priceChange = decision.newPrice - decision.oldPrice
      const priceChangePercent = (priceChange / decision.oldPrice) * 100

      const fullDecision: PriceDecision = {
        ...decision,
        priceChange,
        priceChangePercent,
        timestamp,
      }

      const docRef = await firestore.collection('price-history').add(fullDecision)
      console.log(`💾 Saved price decision to Firestore: ${docRef.id}`)
      return docRef.id
    } catch (error) {
      console.error('Failed to save price decision:', error)
      // Don't throw - pricing should continue even if logging fails
      return null
    }
  },

  /**
   * Get price history for a specific SKU
   */
  getPriceHistory: async (sku: string, options: { limit?: number } = {}): Promise<PriceDecision[]> => {
    try {
      const firestore = initializeFirebase()
      if (!firestore) {
        console.log('📝 [Mock] Would fetch from Firestore for SKU:', sku)
        return []
      }

      const limit = options.limit || 20
      const snapshot = await firestore
        .collection('price-history')
        .where('sku', '==', sku)
        .orderBy('timestamp', 'desc')
        .limit(limit)
        .get()

      return snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      })) as PriceDecision[]
    } catch (error) {
      console.error('Failed to fetch price history:', error)
      return []
    }
  },

  /**
   * Get all recent price decisions (for metrics/dashboard)
   */
  getRecentDecisions: async (options: { limit?: number; hours?: number } = {}): Promise<PriceDecision[]> => {
    try {
      const firestore = initializeFirebase()
      if (!firestore) {
        return []
      }

      const limit = options.limit || 50
      const hours = options.hours || 24

      const cutoffTime = new Date()
      cutoffTime.setHours(cutoffTime.getHours() - hours)

      const snapshot = await firestore
        .collection('price-history')
        .where('timestamp', '>=', cutoffTime.toISOString())
        .orderBy('timestamp', 'desc')
        .limit(limit)
        .get()

      return snapshot.docs.map((doc) => ({
        id: doc.id,
        ...doc.data(),
      })) as PriceDecision[]
    } catch (error) {
      console.error('Failed to fetch recent decisions:', error)
      return []
    }
  },

  /**
   * Get aggregated metrics for dashboard
   */
  getMetrics: async (): Promise<{
    totalDecisions24h: number
    avgPriceChangePercent: number
    priceIncreases: number
    priceDecreases: number
    priceHolds: number
  }> => {
    try {
      const decisions = await pricingRepository.getRecentDecisions({ hours: 24 })

      const metrics = decisions.reduce(
        (acc, decision) => {
          acc.totalDecisions24h++
          acc.avgPriceChangePercent += decision.priceChangePercent

          if (decision.priceChange > 0) acc.priceIncreases++
          else if (decision.priceChange < 0) acc.priceDecreases++
          else acc.priceHolds++

          return acc
        },
        {
          totalDecisions24h: 0,
          avgPriceChangePercent: 0,
          priceIncreases: 0,
          priceDecreases: 0,
          priceHolds: 0,
        }
      )

      if (metrics.totalDecisions24h > 0) {
        metrics.avgPriceChangePercent /= metrics.totalDecisions24h
      }

      return metrics
    } catch (error) {
      console.error('Failed to calculate metrics:', error)
      return {
        totalDecisions24h: 0,
        avgPriceChangePercent: 0,
        priceIncreases: 0,
        priceDecreases: 0,
        priceHolds: 0,
      }
    }
  },
}
