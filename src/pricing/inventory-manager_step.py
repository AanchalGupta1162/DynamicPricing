"""
Inventory Manager AI Agent - Python Event Step
Analyzes inventory levels, expiry dates, and sell-through rates to prevent waste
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
    'name': 'InventoryManagerAgent',
    'description': 'AI agent analyzing inventory and expiry to minimize waste',
    'flows': ['dynamic-pricing'],
    'subscribes': ['analyze-pricing'],
    'emits': ['inventory-analysis-complete'],
}


async def handler(data, context):
    """
    Analyze inventory levels and expiry urgency
    
    Args:
        data: { sku, inventory, productInfo }
        context: { logger, state, emit, traceId }
    """
    logger = context.logger
    state = context.state
    emit = context.emit
    
    sku = data.get('sku')
    inventory = data.get('inventory', {})
    product_info = data.get('productInfo', {})
    
    logger.info(f"[InventoryAgent] Analyzing inventory for {sku}")
    
    # Extract inventory metrics
    total = inventory.get('total', 100)
    sold = inventory.get('sold', 0)
    remaining = total - sold
    days_until_expiry = inventory.get('daysUntilExpiry', 365)
    
    product_name = product_info.get('name', sku)
    category = product_info.get('category', 'general')
    avg_daily_sales = product_info.get('avgDailySales', 10)
    
    # Calculate sell-through
    sellthrough_pct = (sold / total * 100) if total > 0 else 0
    
    # Estimate days to sell out at current rate
    if sold > 0:
        days_to_sellout = remaining / (sold / 1.0)  # Assuming data is for 1 day
    else:
        days_to_sellout = 999
    
    # Call AI for analysis
    if HAS_GENAI and os.environ.get('GOOGLE_API_KEY'):
        try:
            analysis = await analyze_inventory_with_ai(
                product_name=product_name,
                category=category,
                total=total,
                sold=sold,
                remaining=remaining,
                days_until_expiry=days_until_expiry,
                sellthrough_pct=sellthrough_pct,
                avg_daily_sales=avg_daily_sales,
                days_to_sellout=days_to_sellout
            )
        except Exception as e:
            logger.error(f"AI analysis failed: {e}")
            # Fallback to rule-based
            analysis = fallback_inventory_analysis(
                remaining, days_until_expiry, sellthrough_pct, days_to_sellout
            )
    else:
        logger.warn("Using fallback inventory analysis (no AI configured)")
        analysis = fallback_inventory_analysis(
            remaining, days_until_expiry, sellthrough_pct, days_to_sellout
        )
    
    # Create agent signal
    signal = {
        'agent': 'inventory-manager',
        'sku': sku,
        'recommendation': analysis['recommendation'],
        'confidence': analysis['confidence'],
        'reasoning': analysis['reasoning'],
        'urgencyLevel': analysis.get('urgencyLevel', 'low'),
        'timestamp': datetime.utcnow().isoformat(),
        'inventoryMetrics': {
            'remaining': remaining,
            'sellthrough': round(sellthrough_pct, 1),
            'daysUntilExpiry': days_until_expiry,
            'daysToSellout': round(days_to_sellout, 1) if days_to_sellout < 999 else None,
        }
    }
    
    # Write to shared state
    await state.set('pricing-signals', f'{sku}:inventory', signal)
    
    logger.info(f"[InventoryAgent] {sku} → {analysis['recommendation']} (urgency: {signal['urgencyLevel']})")
    logger.info(f"[InventoryAgent] Reasoning: {analysis['reasoning']}")
    
    # Emit completion event
    await emit({
        'topic': 'inventory-analysis-complete',
        'data': {'sku': sku, 'agent': 'inventory-manager'}
    })
    
    return signal


async def analyze_inventory_with_ai(product_name, category, total, sold, remaining, days_until_expiry, sellthrough_pct, avg_daily_sales, days_to_sellout):
    """Use Google Gemini AI to analyze inventory"""
    
    model = genai.GenerativeModel('gemini-1.5-flash')
    
    prompt = f"""You are an inventory management AI for perishable goods in retail.

Product: {product_name}
Category: {category}

Inventory Status:
- Total Stock: {total} units
- Sold Today: {sold} units
- Remaining: {remaining} units
- Sell-Through Rate: {sellthrough_pct:.1f}%
- Days Until Expiry: {days_until_expiry}
- Average Daily Sales: {avg_daily_sales} units
- Estimated Days to Sell Out: {days_to_sellout:.1f}

Critical Rules for Perishables:
1. If expiring in ≤1 day AND <50% sold → URGENT "decrease" (avoid total loss)
2. If expiring in 2 days AND <30% sold → recommend "decrease"
3. If days_to_sellout > days_until_expiry → recommend "decrease" (will expire before selling)
4. If >80% sold AND not expiring soon → recommend "increase" (high demand)
5. If staple item (long shelf life) AND slow sales → mild "decrease"
6. Otherwise → recommend "hold"

Respond ONLY with valid JSON (no markdown):
{{
  "recommendation": "increase" | "decrease" | "hold",
  "confidence": 0.0-1.0,
  "reasoning": "2-3 sentences focusing on expiry urgency and waste prevention",
  "urgencyLevel": "low" | "medium" | "high"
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
    assert analysis['urgencyLevel'] in ['low', 'medium', 'high']
    
    return analysis


def fallback_inventory_analysis(remaining, days_until_expiry, sellthrough_pct, days_to_sellout):
    """Rule-based fallback when AI is not available"""
    
    # URGENT: Expiring soon with low sales
    if days_until_expiry <= 1 and sellthrough_pct < 50:
        return {
            'recommendation': 'decrease',
            'confidence': 0.95,
            'reasoning': f'⚠️ CRITICAL: Product expires in {days_until_expiry} day(s) with only {sellthrough_pct:.0f}% sold. Urgent price reduction needed to avoid total waste.',
            'urgencyLevel': 'high'
        }
    
    # HIGH: Will expire before selling out
    if days_to_sellout > days_until_expiry and days_until_expiry <= 3:
        return {
            'recommendation': 'decrease',
            'confidence': 0.88,
            'reasoning': f'Inventory will take {days_to_sellout:.0f} days to sell but expires in {days_until_expiry} days. Price reduction recommended to accelerate sales.',
            'urgencyLevel': 'high'
        }
    
    # MEDIUM: Expiring in 2-3 days with poor sales
    if days_until_expiry <= 3 and sellthrough_pct < 30:
        return {
            'recommendation': 'decrease',
            'confidence': 0.80,
            'reasoning': f'Only {sellthrough_pct:.0f}% sold with {days_until_expiry} days until expiry. Recommend discount to move inventory.',
            'urgencyLevel': 'medium'
        }
    
    # Good sales, not expiring soon
    if sellthrough_pct > 80 and days_until_expiry > 7:
        return {
            'recommendation': 'increase',
            'confidence': 0.85,
            'reasoning': f'Strong sell-through ({sellthrough_pct:.0f}%) with adequate shelf life. Market can support higher pricing.',
            'urgencyLevel': 'low'
        }
    
    # Slow sales on long shelf-life items
    if days_until_expiry > 180 and sellthrough_pct < 25:
        return {
            'recommendation': 'decrease',
            'confidence': 0.65,
            'reasoning': f'Slow sales ({sellthrough_pct:.0f}% sold) on staple item. Mild price reduction could improve turnover.',
            'urgencyLevel': 'low'
        }
    
    # Default: maintain price
    return {
        'recommendation': 'hold',
        'confidence': 0.70,
        'reasoning': f'Inventory levels normal ({sellthrough_pct:.0f}% sold, {days_until_expiry} days until expiry). Maintain current pricing.',
        'urgencyLevel': 'low'
    }
