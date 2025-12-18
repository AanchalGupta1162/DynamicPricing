"""
Competitor Price Monitor AI Agent - Python Event Step
Analyzes competitive positioning and market pricing to maintain competitiveness
"""

import os
import json
from datetime import datetime

# Google Generative AI SDK
try:
    import google.generativeai as genai
    genai.configure(api_key=os.environ.get('GOOGLE_API_KEY', ''))
    HAS_GENAI = True
except Exception as e:
    print(f"⚠️  Google AI SDK not available: {e}")
    HAS_GENAI = False

config = {
    'type': 'event',
    'name': 'CompetitorMonitorAgent',
    'description': 'AI agent monitoring competitor prices and market positioning',
    'flows': ['dynamic-pricing'],
    'subscribes': ['analyze-pricing'],
    'emits': ['competitor-analysis-complete'],
}


async def handler(data, context):
    """
    Analyze competitor pricing and recommend competitive adjustments
    
    Args:
        data: { sku, currentPrice, competitorPrices, productInfo }
        context: { logger, state, emit, traceId }
    """
    logger = context.logger
    state = context.state
    emit = context.emit
    
    sku = data.get('sku')
    current_price = data.get('currentPrice', 0)
    competitor_prices = data.get('competitorPrices', [])
    product_info = data.get('productInfo', {})
    
    logger.info(f"[CompetitorAgent] Analyzing competitive position for {sku}")
    
    # Calculate market metrics
    if competitor_prices:
        avg_competitor = sum(competitor_prices) / len(competitor_prices)
        min_competitor = min(competitor_prices)
        max_competitor = max(competitor_prices)
        price_position_pct = ((current_price / avg_competitor) - 1) * 100 if avg_competitor > 0 else 0
    else:
        avg_competitor = current_price
        min_competitor = current_price
        max_competitor = current_price
        price_position_pct = 0
    
    product_name = product_info.get('name', sku)
    category = product_info.get('category', 'general')
    brand_positioning = product_info.get('brandPositioning', 'value')  # 'premium' or 'value'
    
    # Call AI for analysis
    if HAS_GENAI and os.environ.get('GOOGLE_API_KEY'):
        try:
            analysis = await analyze_competition_with_ai(
                product_name=product_name,
                category=category,
                current_price=current_price,
                competitor_prices=competitor_prices,
                avg_competitor=avg_competitor,
                price_position_pct=price_position_pct,
                brand_positioning=brand_positioning
            )
        except Exception as e:
            logger.error(f"AI analysis failed: {e}")
            # Fallback to rule-based
            analysis = fallback_competitor_analysis(
                current_price, avg_competitor, price_position_pct, brand_positioning
            )
    else:
        logger.warn("Using fallback competitor analysis (no AI configured)")
        analysis = fallback_competitor_analysis(
            current_price, avg_competitor, price_position_pct, brand_positioning
        )
    
    # Create agent signal
    signal = {
        'agent': 'competitor-monitor',
        'sku': sku,
        'recommendation': analysis['recommendation'],
        'confidence': analysis['confidence'],
        'reasoning': analysis['reasoning'],
        'timestamp': datetime.utcnow().isoformat(),
        'competitiveMetrics': {
            'ourPrice': current_price,
            'avgCompetitor': round(avg_competitor, 2),
            'minCompetitor': min_competitor,
            'maxCompetitor': max_competitor,
            'positionPct': round(price_position_pct, 1),
            'competitorCount': len(competitor_prices),
        }
    }
    
    # Write to shared state
    await state.set('pricing-signals', f'{sku}:competitor', signal)
    
    logger.info(f"[CompetitorAgent] {sku} → {analysis['recommendation']}")
    logger.info(f"[CompetitorAgent] Position: {price_position_pct:+.1f}% vs market avg")
    logger.info(f"[CompetitorAgent] Reasoning: {analysis['reasoning']}")
    
    # Emit completion event
    await emit({
        'topic': 'competitor-analysis-complete',
        'data': {'sku': sku, 'agent': 'competitor-monitor'}
    })
    
    return signal


async def analyze_competition_with_ai(product_name, category, current_price, competitor_prices, avg_competitor, price_position_pct, brand_positioning):
    """Use Google Gemini AI to analyze competitive positioning"""
    
    model = genai.GenerativeModel('gemini-1.5-flash')
    
    prompt = f"""You are a competitive pricing AI for retail.

Product: {product_name}
Category: {category}
Brand Positioning: {brand_positioning} (value-oriented or premium)

Pricing Analysis:
- Our Current Price: ₹{current_price}
- Competitor Prices: {competitor_prices}
- Average Competitor Price: ₹{avg_competitor:.2f}
- Our Position: {price_position_pct:+.1f}% vs market average

Strategy Guidelines:
- If we're >10% more expensive than average AND value brand → recommend "decrease"
- If we're >5% cheaper than average → can safely "increase" while staying competitive
- If within ±5% of market → recommend "hold" (competitive equilibrium)
- If premium brand, being 10-15% above market is acceptable
- If value brand (DMart style), should be at or below market average

Respond ONLY with valid JSON (no markdown):
{{
  "recommendation": "increase" | "decrease" | "hold",
  "confidence": 0.0-1.0,
  "reasoning": "2-3 sentences explaining competitive positioning strategy"
}}"""
    
    response = model.generate_content(prompt)
    text = response.text.strip()
    
    # Clean up response
    if text.startswith('```json'):
        text = text.replace('```json', '').replace('```', '').strip()
    
    analysis = json.loads(text)
    
    # Validate
    assert analysis['recommendation'] in ['increase', 'decrease', 'hold']
    assert 0 <= analysis['confidence'] <= 1
    
    return analysis


def fallback_competitor_analysis(current_price, avg_competitor, price_position_pct, brand_positioning):
    """Rule-based fallback when AI is not available"""
    
    # Premium brand can be higher
    premium_threshold = 15 if brand_positioning == 'premium' else 5
    
    # Too expensive compared to market
    if price_position_pct > premium_threshold:
        return {
            'recommendation': 'decrease',
            'confidence': 0.85,
            'reasoning': f'Our price is {price_position_pct:+.1f}% above market average (₹{avg_competitor:.2f}). Recommend alignment to maintain competitiveness.'
        }
    
    # Significantly cheaper - room to increase
    if price_position_pct < -8:
        return {
            'recommendation': 'increase',
            'confidence': 0.80,
            'reasoning': f'Our price is {abs(price_position_pct):.1f}% below market average. Can safely increase while remaining competitive.'
        }
    
    # Competitive equilibrium
    if -5 <= price_position_pct <= 5:
        return {
            'recommendation': 'hold',
            'confidence': 0.75,
            'reasoning': f'Price within competitive range ({price_position_pct:+.1f}% vs market). Maintain current positioning.'
        }
    
    # Default to hold
    return {
        'recommendation': 'hold',
        'confidence': 0.70,
        'reasoning': f'Price position acceptable ({price_position_pct:+.1f}% vs market average ₹{avg_competitor:.2f}).'
    }
