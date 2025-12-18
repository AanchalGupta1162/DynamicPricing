/**
 * Mock data for grocery retail dynamic pricing system
 * Contains product catalog and demand scenarios for demo
 */

export interface GroceryProduct {
  sku: string
  name: string
  category: string
  basePrice: number
  costBasis: number
  inventory: {
    total: number
    sold: number
    daysUntilExpiry: number
    warehouseLocation?: string
    lastRestockHours?: number
  }
  constraints: {
    minMargin: number
    maxPrice: number
    floorPrice: number
    competitorPrices: number[]
  }
  historicalData: {
    avgDailySales: number
    peakDemand: string
    seasonality: string
  }
}

export const mockGroceryProducts: Record<string, GroceryProduct> = {
  'tomatoes-1kg': {
    sku: 'tomatoes-1kg',
    name: 'Fresh Tomatoes (1kg)',
    category: 'fresh-produce',
    basePrice: 50, // ₹50/kg
    costBasis: 30, // ₹30/kg wholesale
    inventory: {
      total: 1000, // 1000 kg in stock
      sold: 200, // 200 kg sold today
      daysUntilExpiry: 2, // Expires in 2 days
      warehouseLocation: 'mumbai-west',
    },
    constraints: {
      minMargin: 0.05, // 5% minimum (can sell near cost to avoid waste)
      maxPrice: 80, // ₹80 price ceiling
      floorPrice: 25, // ₹25 absolute minimum (below cost for clearance)
      competitorPrices: [48, 52, 45], // Big Bazaar, Reliance, local market
    },
    historicalData: {
      avgDailySales: 300, // Normally sell 300kg/day
      peakDemand: 'weekend',
      seasonality: 'monsoon_low',
    },
  },

  'milk-1L-full-cream': {
    sku: 'milk-1L-full-cream',
    name: 'Full Cream Milk (1L)',
    category: 'dairy',
    basePrice: 65,
    costBasis: 50,
    inventory: {
      total: 500,
      sold: 150, // Only 150/500 sold - needs to move fast!
      daysUntilExpiry: 1, // Expires tomorrow!
      lastRestockHours: 6,
    },
    constraints: {
      minMargin: 0.1,
      maxPrice: 75,
      floorPrice: 55,
      competitorPrices: [64, 66, 63],
    },
    historicalData: {
      avgDailySales: 400,
      peakDemand: 'morning',
      seasonality: 'stable',
    },
  },

  'rice-basmati-5kg': {
    sku: 'rice-basmati-5kg',
    name: 'Basmati Rice (5kg)',
    category: 'staples',
    basePrice: 450,
    costBasis: 320,
    inventory: {
      total: 200,
      sold: 45,
      daysUntilExpiry: 365, // Long shelf life
      warehouseLocation: 'delhi-central',
    },
    constraints: {
      minMargin: 0.2, // 20% minimum (higher for staples)
      maxPrice: 550,
      floorPrice: 380,
      competitorPrices: [455, 440, 465],
    },
    historicalData: {
      avgDailySales: 30,
      peakDemand: 'month_end', // Salary day buying
      seasonality: 'festival_spike',
    },
  },
}

export interface DemandScenario {
  storeFootfall?: number
  weatherCondition?: string
  dayOfWeek?: string
  onlineOrdersPerHour?: number
  urgency?: 'low' | 'medium' | 'high'
  daysUntilExpiry?: number
  competitorStockStatus?: string
}

export const mockDemandScenarios: Record<string, DemandScenario> = {
  normal: {
    storeFootfall: 1200,
    weatherCondition: 'sunny',
    dayOfWeek: 'tuesday',
    onlineOrdersPerHour: 15,
  },

  peak: {
    // Weekend/Festival
    storeFootfall: 3500,
    weatherCondition: 'holiday',
    dayOfWeek: 'saturday',
    onlineOrdersPerHour: 45,
  },

  slow: {
    // Rainy weekday
    storeFootfall: 400,
    weatherCondition: 'heavy_rain',
    dayOfWeek: 'monday',
    onlineOrdersPerHour: 5,
  },

  expiringSoon: {
    // Product expiring, need to move fast
    urgency: 'high',
    daysUntilExpiry: 1,
    competitorStockStatus: 'out_of_stock',
    storeFootfall: 800,
    weatherCondition: 'normal',
    dayOfWeek: 'wednesday',
  },
}

/**
 * Helper to get product with current state
 */
export function getProductWithScenario(sku: string, scenario: string = 'normal'): GroceryProduct & { scenario: DemandScenario } {
  const product = mockGroceryProducts[sku]
  if (!product) {
    throw new Error(`Unknown SKU: ${sku}`)
  }

  const scenarioData = mockDemandScenarios[scenario] || mockDemandScenarios.normal

  // For expiringSoon scenario, override product inventory
  if (scenario === 'expiringSoon') {
    return {
      ...product,
      inventory: {
        ...product.inventory,
        daysUntilExpiry: scenarioData.daysUntilExpiry || 1,
      },
      scenario: scenarioData,
    }
  }

  return {
    ...product,
    scenario: scenarioData,
  }
}
