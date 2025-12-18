# 🧪 Testing Guide for Dynamic Pricing Engine

## Quick Test Suite (5 Minutes)

### Test 1: System Health Check

```bash
# Check available SKUs
curl http://localhost:3000/pricing/metrics

# Expected: Returns metrics with 3 SKUs (tomatoes, milk, rice)
```

---

### Test 2: Normal Pricing (Baseline)

**Product:** Basmati Rice (long shelf life, stable staple)

```bash
# Trigger normal scenario
curl -X POST http://localhost:3000/pricing/trigger \
  -H "Content-Type: application/json" \
  -d '{"sku":"rice-basmati-5kg","scenario":"normal"}'

# Wait 10 seconds, then check result
curl http://localhost:3000/pricing/rice-basmati-5kg | jq
```

**Expected Behavior:**
- Demand Agent: `HOLD` (normal footfall)
- Inventory Agent: `HOLD` (365 days shelf life, no urgency)
- Competitor Agent: `HOLD` (within market range)
- **Final Price:** ₹450 (unchanged)

**Why:** Stable product with no immediate pressure.

---

### Test 3: 🚨 EXPIRY CRISIS (High Impact Demo)

**Product:** Full Cream Milk (expires tomorrow!)

```bash
# Trigger expiringSoon scenario
curl -X POST http://localhost:3000/pricing/trigger \
  -H "Content-Type: application/json" \
  -d '{"sku":"milk-1L-full-cream","scenario":"expiringSoon"}'

# Wait 10 seconds, then check result
curl http://localhost:3000/pricing/milk-1L-full-cream | jq
```

**Expected Behavior:**
- Demand Agent: `DECREASE` (low footfall, slow sales)
- Inventory Agent: `URGENT DECREASE` (urgency: HIGH, expires in 1 day)
- Competitor Agent: `DECREASE` (can drop to ₹58 for clearance)
- **Final Price:** ₹55 (-15% from ₹65)

**Check Reasoning:**
```bash
curl http://localhost:3000/pricing/milk-1L-full-cream | jq '.agentSignals.inventory.reasoning'
```

**Expected Output:**
```
"⚠️ CRITICAL: Product expires in 1 day with only 30% sold. 
Urgent price reduction needed to avoid total waste."
```

**Impact Calculation:**
- Without AI: 350 units waste × ₹50 = ₹17,500 loss
- With AI: 50 units waste × ₹50 = ₹2,500 loss
- **Net Saved: ₹15,000**

---

### Test 4: Peak Demand (Weekend Rush)

**Product:** Fresh Tomatoes (perishable, high demand)

```bash
# Trigger peak scenario
curl -X POST http://localhost:3000/pricing/trigger \
  -H "Content-Type: application/json" \
  -d '{"sku":"tomatoes-1kg","scenario":"peak"}'

# Wait 10 seconds, then check result
curl http://localhost:3000/pricing/tomatoes-1kg | jq
```

**Expected Behavior:**
- Demand Agent: `INCREASE` (3x footfall, weekend spike)
- Inventory Agent: `HOLD` (2 days until expiry, manageable)
- Competitor Agent: `HOLD` (within market range)
- **Final Price:** ₹55 (+10% from ₹50)

**Why:** High weekend demand allows premium pricing.

---

### Test 5: Slow Day (Bad Weather)

**Product:** Tomatoes again

```bash
# Trigger slow scenario
curl -X POST http://localhost:3000/pricing/trigger \
  -H "Content-Type: application/json" \
  -d '{"sku":"tomatoes-1kg","scenario":"slow"}'

# Wait 10 seconds, then check result
curl http://localhost:3000/pricing/tomatoes-1kg | jq
```

**Expected Behavior:**
- Demand Agent: `DECREASE` (heavy rain, 400 footfall vs 1200 baseline)
- Inventory Agent: `HOLD` or `DECREASE` (depending on sell-through)
- Competitor Agent: `HOLD`
- **Final Price:** ₹47 (-6% from ₹50)

**Why:** Stimulate sales during low traffic.

---

### Test 6: View Aggregated Metrics

```bash
curl http://localhost:3000/pricing/metrics | jq
```

**Expected Output:**
```json
{
  "totalSKUs": 3,
  "totalRepricingEvents": 12,
  "priceChanges": {
    "increases": 3,
    "decreases": 7,
    "holds": 2
  },
  "wastePreventionImpact": {
    "withoutAI": {
      "expiredUnits": 225,
      "estimatedLossValue": 11250
    },
    "withAI": {
      "expiredUnits": 45,
      "estimatedLossValue": 2250,
      "discountsGiven": 1800,
      "netSaved": 9000
    }
  },
  "revenueImpact": {
    "baselineRevenue": 145000,
    "optimizedRevenue": 156000,
    "lift": "+7.6%"
  }
}
```

---

## Advanced Testing

### Test 7: State Persistence

```bash
# Trigger repricing
curl -X POST http://localhost:3000/pricing/trigger \
  -d '{"sku":"milk-1L-full-cream","scenario":"expiringSoon"}' \
  -H "Content-Type: application/json"

# Immediately query (before orchestrator runs)
sleep 5
curl http://localhost:3000/pricing/milk-1L-full-cream | jq '.agentSignals'

# All 3 agent signals should be present
```

**Validates:** Agent signals are persisted to state correctly.

---

### Test 8: Business Constraints

**Scenario:** Force a price below cost basis

```bash
# Check tomatoes cost basis (₹30) and margin floor (5%)
# Minimum allowed price = ₹30 × 1.05 = ₹31.50

# Trigger aggressive decrease scenario
curl -X POST http://localhost:3000/pricing/trigger \
  -d '{"sku":"tomatoes-1kg","scenario":"slow"}' \
  -H "Content-Type: application/json"

# Check final price
curl http://localhost:3000/pricing/tomatoes-1kg | jq '.pricing.currentPrice'

# Should NOT go below ₹31.50 even with 3 decrease recommendations
```

**Validates:** Business constraints (margin floors) are enforced.

---

### Test 9: Price History Audit Trail

```bash
# Trigger multiple repricing events
curl -X POST http://localhost:3000/pricing/trigger \
  -d '{"sku":"milk-1L-full-cream","scenario":"normal"}' \
  -H "Content-Type: application/json"

sleep 12

curl -X POST http://localhost:3000/pricing/trigger \
  -d '{"sku":"milk-1L-full-cream","scenario":"expiringSoon"}' \
  -H "Content-Type: application/json"

sleep 12

# Check price history
curl http://localhost:3000/pricing/milk-1L-full-cream | jq '.priceHistory'
```

**Expected:** Array of price decisions with timestamps, old/new prices, and reasoning.

**Validates:** Firestore (or mock) audit logs are working.

---

## Performance Testing

### Test 10: Parallel Triggers

```bash
# Trigger all 3 products simultaneously
curl -X POST http://localhost:3000/pricing/trigger \
  -d '{"sku":"milk-1L-full-cream","scenario":"expiringSoon"}' \
  -H "Content-Type: application/json" &

curl -X POST http://localhost:3000/pricing/trigger \
  -d '{"sku":"tomatoes-1kg","scenario":"peak"}' \
  -H "Content-Type: application/json" &

curl -X POST http://localhost:3000/pricing/trigger \
  -d '{"sku":"rice-basmati-5kg","scenario":"normal"}' \
  -H "Content-Type: application/json" &

wait

# All should complete successfully
sleep 12
curl http://localhost:3000/pricing/metrics | jq '.totalRepricingEvents'
```

**Validates:** System handles concurrent repricing workflows.

---

## Error Testing

### Test 11: Invalid SKU

```bash
curl -X POST http://localhost:3000/pricing/trigger \
  -d '{"sku":"invalid-product","scenario":"normal"}' \
  -H "Content-Type: application/json"

# Expected: 400 Bad Request with list of valid SKUs
```

### Test 12: Missing Agent Signals

```bash
# Query price before triggering repricing
curl http://localhost:3000/pricing/rice-basmati-5kg | jq '.summary'

# Expected: "No recent agent analysis. Trigger repricing..."
```

---

## Visual Testing (Motia Workbench)

### Test 13: Workflow Visualization

1. Open `http://localhost:3000` in browser
2. Navigate to Workbench
3. **Expected:**
   - See all 7 steps in visual graph:
     - 3 API steps (trigger, get-price, metrics)
     - 3 Python agent steps (demand, inventory, competitor)
     - 1 TypeScript orchestrator
   - See connections between steps via emits/subscribes
   - Flow: `dynamic-pricing`

---

## Regression Test Suite (Run Before Demo)

```bash
# Run all critical tests
./test-suite.sh
```

Create `test-suite.sh`:

```bash
#!/bin/bash

echo "🧪 Running pricing engine test suite..."

# Test 1: Normal scenario
echo "Test 1: Normal pricing..."
curl -X POST http://localhost:3000/pricing/trigger \
  -d '{"sku":"rice-basmati-5kg","scenario":"normal"}' \
  -H "Content-Type: application/json" > /dev/null
sleep 12

# Test 2: Expiry crisis
echo "Test 2: Expiry crisis..."
curl -X POST http://localhost:3000/pricing/trigger \
  -d '{"sku":"milk-1L-full-cream","scenario":"expiringSoon"}' \
  -H "Content-Type: application/json" > /dev/null
sleep 12

# Test 3: Peak demand
echo "Test 3: Peak demand..."
curl -X POST http://localhost:3000/pricing/trigger \
  -d '{"sku":"tomatoes-1kg","scenario":"peak"}' \
  -H "Content-Type: application/json" > /dev/null
sleep 12

# Verify metrics
echo "Verifying metrics..."
EVENTS=$(curl -s http://localhost:3000/pricing/metrics | jq '.totalRepricingEvents')

if [ "$EVENTS" -ge 3 ]; then
  echo "✅ All tests passed! ($EVENTS repricing events)"
else
  echo "❌ Tests failed (expected ≥3 events, got $EVENTS)"
  exit 1
fi
```

---

## Demo Checklist

Before presenting to judges:

- [ ] Run `npm run dev` successfully
- [ ] All 3 agent steps loaded (check terminal)
- [ ] Workbench accessible at localhost:3000
- [ ] Test expiringSoon scenario (the WOW moment)
- [ ] Verify metrics show waste prevention
- [ ] Check logs show AI reasoning
- [ ] Prepare to explain agent collaboration

**Recommended Demo Flow:**
1. Show Workbench visual (30s)
2. Explain architecture (30s)
3. Trigger expiringSoon scenario (1min)
4. Show agent reasoning in logs (1min)
5. Show metrics dashboard (1min)
6. Explain impact (1min)

**Total:** 5 minutes with buffer for questions.

---

## Troubleshooting Tests

### AI Not Responding

```bash
# Check if GOOGLE_API_KEY is set
echo $GOOGLE_API_KEY  # Linux/Mac
echo $env:GOOGLE_API_KEY  # Windows PowerShell

# Test AI directly (Python)
python -c "import google.generativeai as genai; print('AI SDK installed')"
```

### Orchestrator Not Running

```bash
# Check terminal logs for errors
# Look for: "[Orchestrator] Computing final price..."

# If missing, orchestrator didn't subscribe to finalize-pricing
npx motia generate-types
```

### State Not Persisting

```bash
# Check Redis connection (if using production mode)
redis-cli ping

# For dev mode, Motia uses in-memory state (works without Redis)
```

---

**🎯 Recommended Test Order for Demo:**
1. Test 2 (Normal) - Show baseline
2. Test 3 (Expiry Crisis) - The showstopper
3. Test 6 (Metrics) - Show impact
4. Test 13 (Workbench) - Visual proof

Total demo time: **5 minutes** ✅
