"""
Demand Forecaster AI Agent - Python Event Step
Analyzes demand signals (footfall, weather, sales velocity) to recommend price adjustments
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
    'name': 'DemandForecasterAgent',
    'description': 'AI agent analyzing demand signals for dynamic pricing',
    'flows': ['dynamic-pricing'],
    'subscribes': ['analyze-pricing'],
    'emits': ['demand-analysis-complete'],
}


async def handler(data, context):
    """
    Analyze demand signals and recommend price adjustments
    
    Args:
        data: { sku, trafficData, productInfo }
        context: { logger, state, emit, traceId }
    """
    logger = context.logger
    state = context.state
    emit = context.emit
    
    sku = data.get('sku')
    traffic_data = data.get('trafficData', {})
    product_info = data.get('productInfo', {})
    
    logger.info(f"[DemandAgent] Analyzing demand for {sku}")
    
    # Extract metrics
    footfall = traffic_data.get('storeFootfall', 1200)
    weather = traffic_data.get('weatherCondition', 'normal')
    day_of_week = traffic_data.get('dayOfWeek', 'weekday')
    online_orders = traffic_data.get('onlineOrdersPerHour', 15)
    
    product_name = product_info.get('name', sku)
    category = product_info.get('category', 'general')
    avg_daily_sales = product_info.get('avgDailySales', 100)
    current_sales_rate = product_info.get('currentSalesRate', 10)
    
    # Call AI for analysis
    if HAS_GENAI and os.environ.get('GOOGLE_API_KEY'):
        try:
            analysis = await analyze_demand_with_ai(
                product_name=product_name,
                category=category,
                footfall=footfall,
                weather=weather,
                day_of_week=day_of_week,
                avg_daily_sales=avg_daily_sales,
                current_sales_rate=current_sales_rate,
                online_orders=online_orders
            )
        except Exception as e:
            logger.error(f"AI analysis failed: {e}")
            # Fallback to rule-based
            analysis = fallback_demand_analysis(footfall, avg_daily_sales, current_sales_rate)
    else:
        logger.warn("Using fallback demand analysis (no AI configured)")
        analysis = fallback_demand_analysis(footfall, avg_daily_sales, current_sales_rate)
    
    # Create agent signal
    signal = {
        'agent': 'demand-forecaster',
        'sku': sku,
        'recommendation': analysis['recommendation'],
        'confidence': analysis['confidence'],
        'reasoning': analysis['reasoning'],
        'timestamp': datetime.utcnow().isoformat(),
        'metrics': {
            'footfall': footfall,
            'weather': weather,
            'salesRate': current_sales_rate,
        }
    }
    
    # Write to shared state
    await state.set('pricing-signals', f'{sku}:demand', signal)
    
    logger.info(f"[DemandAgent] {sku} → {analysis['recommendation']} (confidence: {analysis['confidence']:.2f})")
    logger.info(f"[DemandAgent] Reasoning: {analysis['reasoning']}")
    
    # Emit completion event
    await emit({
        'topic': 'demand-analysis-complete',
        'data': {'sku': sku, 'agent': 'demand-forecaster'}
    })
    
    return signal


async def analyze_demand_with_ai(product_name, category, footfall, weather, day_of_week, avg_daily_sales, current_sales_rate, online_orders):
    """Use Google Gemini AI to analyze demand"""
    
    model = genai.GenerativeModel('gemini-1.5-flash')
    
    prompt = f"""You are a demand forecasting AI for a grocery retail chain (like DMart/Walmart).

Product: {product_name}
Category: {category}

Current Situation:
- Store Footfall Today: {footfall} customers (baseline: 1200)
- Weather: {weather}
- Day: {day_of_week}
- Online Orders/Hour: {online_orders}
- Historical Avg Sales: {avg_daily_sales} units/day
- Current Sales Rate: {current_sales_rate} units/hour

Analysis Guidelines:
- If footfall/sales are 2x+ above baseline → strong demand → recommend "increase"
- If below baseline AND not weather-related → weak demand → recommend "decrease"
- If within normal range → recommend "hold"
- Consider: weekend vs weekday, weather impact, online trends

Respond ONLY with valid JSON (no markdown, no extra text):
{{
  "recommendation": "increase" | "decrease" | "hold",
  "confidence": 0.0-1.0,
  "reasoning": "2-3 sentence explanation focusing on demand signals"
}}"""
    
    response = model.generate_content(prompt)
    text = response.text.strip()
    
    # Clean up response (remove markdown if present)
    if text.startswith('```json'):
        text = text.replace('```json', '').replace('```', '').strip()
    
    analysis = json.loads(text)
    
    # Validate
    assert analysis['recommendation'] in ['increase', 'decrease', 'hold']
    assert 0 <= analysis['confidence'] <= 1
    assert len(analysis['reasoning']) > 10
    
    return analysis


def fallback_demand_analysis(footfall, avg_daily_sales, current_sales_rate):
    """Rule-based fallback when AI is not available"""
    
    baseline_footfall = 1200
    footfall_ratio = footfall / baseline_footfall
    
    # Simple rules
    if footfall_ratio >= 2.0:
        return {
            'recommendation': 'increase',
            'confidence': 0.85,
            'reasoning': f'Footfall is {footfall_ratio:.1f}x above baseline, indicating strong demand. Recommend price increase to capture value.'
        }
    elif footfall_ratio <= 0.6:
        return {
            'recommendation': 'decrease',
            'confidence': 0.75,
            'reasoning': f'Footfall is {footfall_ratio:.1f}x below baseline, indicating weak demand. Consider price reduction to stimulate sales.'
        }
    else:
        return {
            'recommendation': 'hold',
            'confidence': 0.70,
            'reasoning': f'Footfall is within normal range ({footfall_ratio:.1f}x baseline). Maintain current pricing.'
        }
