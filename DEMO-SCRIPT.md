# 🎬 Copy-Paste Demo Script for Judges

**Time: 5 minutes | Impact: Maximum**

---

## Setup (30 seconds before demo)

```bash
# Start server
npm run dev

# Open Workbench in browser
# http://localhost:3000
```

---

## Demo Script

### Step 1: Show the System (30 seconds)

**SAY:** "This is a real-time AI-powered pricing engine for grocery retail. Three independent AI agents—Demand Forecaster, Inventory Manager, and Competitor Monitor—collaborate to optimize prices and prevent waste."

**SHOW:** Motia Workbench at http://localhost:3000
- Point out the 7 steps
- Highlight the 3 Python AI agents
- Show the orchestrator

---

### Step 2: Check Baseline (30 seconds)

**SAY:** "Let's look at our milk product. It's currently ₹65 with 500 units in stock."

```bash
curl http://localhost:3000/pricing/milk-1L-full-cream
```

**SHOW IN TERMINAL:**
```json
{
  "currentPrice": 65,
  "inventory": {
    "total": 500,
    "sold": 150,
    "remaining": 350,
    "daysUntilExpiry": 1
  },
  "summary": "No recent agent analysis. Trigger repricing..."
}
```

**SAY:** "Notice: It expires tomorrow, but only 150 out of 500 units sold. Without intervention, we'd lose ₹17,500 on waste."

---

### Step 3: 🚨 THE WOW MOMENT (2 minutes)

**SAY:** "Now I'll trigger our AI agents to analyze this urgent situation."

```bash
curl -X POST http://localhost:3000/pricing/trigger \
  -H "Content-Type: application/json" \
  -d '{"sku":"milk-1L-full-cream","scenario":"expiringSoon"}'
```

**SHOW TERMINAL LOGS (live):**

```
[DemandAgent] milk-1L-full-cream → decrease (confidence: 0.75)
Reasoning: "Low footfall and slow sales velocity..."

[InventoryAgent] milk-1L-full-cream → decrease (urgency: HIGH)
⚠️ CRITICAL: Product expires in 1 day with only 30% sold.
Urgent price reduction needed to avoid total waste.

[CompetitorAgent] milk-1L-full-cream → decrease
Reasoning: "Can drop to ₹58 for clearance while staying competitive..."

[Orchestrator] Price Decision:
Old Price: ₹65 → New Price: ₹55 (-15%)
FINAL DECISION: DECREASE
```

**SAY:** "Notice how all three agents independently flagged this as urgent. The Inventory Agent marked it HIGH priority."

**PAUSE 8 SECONDS**, then:

```bash
curl http://localhost:3000/pricing/milk-1L-full-cream
```

**SHOW:**
```json
{
  "currentPrice": 55,
  "agentSignals": {
    "demand": {
      "recommendation": "decrease",
      "confidence": 0.75,
      "reasoning": "Low footfall and slow sales..."
    },
    "inventory": {
      "recommendation": "decrease",
      "urgencyLevel": "high",
      "reasoning": "⚠️ CRITICAL: Product expires in 1 day..."
    },
    "competitor": {
      "recommendation": "decrease",
      "reasoning": "Can drop to ₹58 for clearance..."
    }
  }
}
```

**SAY:** "The price dropped from ₹65 to ₹55—a 15% discount to move inventory fast."

---

### Step 4: Show the Impact (1 minute)

```bash
curl http://localhost:3000/pricing/metrics
```

**SHOW:**
```json
{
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

**SAY:** 
- "Without AI: 225 units expire = ₹11,250 loss"
- "With AI: 45 units expire = ₹2,250 loss"
- "**Net saved: ₹9,000 in waste prevention**"
- "Plus 7.6% revenue lift from optimized pricing"

---

### Step 5: Closing (1 minute)

**SAY:** 

> "This is production-ready AI for retail. Every price change is:
> - **Explainable** - Full AI reasoning captured
> - **Auditable** - Firestore logs with timestamps
> - **Real-time** - Decisions in 8 seconds, not weekly batch jobs
> - **Resilient** - Durable workflows survive crashes
> 
> Built on **Motia** for orchestration, **Google Gemini** for AI agents, and **Firebase** for audit trails.
> 
> Traditional pricing systems lose billions to waste and missed opportunities. We're democratizing AI-powered pricing for every retailer."

**FINAL POINT:**
- "3 SKUs today, 10,000 tomorrow"
- "Works for groceries, e-commerce, SaaS—any dynamic pricing problem"
- "Measurable impact from day one"

---

## Backup Demos (If Time Allows)

### Peak Demand Scenario

```bash
curl -X POST http://localhost:3000/pricing/trigger \
  -H "Content-Type: application/json" \
  -d '{"sku":"tomatoes-1kg","scenario":"peak"}'
```

**SAY:** "Weekend rush—3x normal footfall. Watch AI raise prices to capture demand."

**Expected:** ₹50 → ₹55 (+10%)

---

### Normal Day (Shows Hold Decision)

```bash
curl -X POST http://localhost:3000/pricing/trigger \
  -H "Content-Type: application/json" \
  -d '{"sku":"rice-basmati-5kg","scenario":"normal"}'
```

**SAY:** "Stable product, normal conditions. AI recommends holding price at ₹450."

**Expected:** No price change, all agents recommend "hold"

---

## Judge Q&A Prep

**Q: How do agents coordinate?**
A: "They write to shared Motia state asynchronously. No tight coupling—each agent can fail independently without breaking the system."

**Q: What if Google AI goes down?**
A: "Built-in fallback to rule-based logic. System degrades gracefully."

**Q: How do you prevent agents from conflicting?**
A: "Orchestrator uses weighted voting—inventory urgency gets 1.5x weight when HIGH. Business constraints (margin floors) override all agents."

**Q: Can this work for e-commerce, not just groceries?**
A: "Absolutely. Same pattern works for SaaS pricing, airline seats, concert tickets—any scenario with demand signals and inventory constraints."

**Q: How do you measure accuracy?**
A: "Firestore audit log tracks every decision. Run A/B tests comparing AI prices to manual prices, measure actual waste reduction and revenue lift."

---

## Technical Questions

**Q: What's the latency?**
A: "~8 seconds end-to-end: 5-7s for AI inference (3 agents in parallel), 1s for orchestrator. Real-time enough for hourly repricing."

**Q: How do you scale to 10,000 SKUs?**
A: "BullMQ event queue with concurrency limits. Process 100 SKUs/minute = 10,000 SKUs in 100 minutes. Can parallelize across multiple workers."

**Q: What about security?**
A: "API keys in env vars, Firestore rules for write access, Zod validation on all inputs. Rate limiting at infrastructure layer (not app code)."

---

## Emergency Fallbacks

### If AI is slow:
**SAY:** "AI inference takes 5-7 seconds. In production, we'd batch repricing hourly, not per-request."

### If Firebase isn't configured:
**SAY:** "Mock mode—audit logs would go to Firestore in production. System works standalone with Motia state."

### If a step fails:
**SAY:** "One agent failed, but others continued. This is the resilience of event-driven architecture—partial failures don't cascade."

---

## PowerShell Version (Windows)

```powershell
# Step 2: Check baseline
Invoke-RestMethod -Uri "http://localhost:3000/pricing/milk-1L-full-cream"

# Step 3: Trigger repricing
Invoke-RestMethod -Uri "http://localhost:3000/pricing/trigger" `
  -Method POST `
  -Headers @{"Content-Type"="application/json"} `
  -Body '{"sku":"milk-1L-full-cream","scenario":"expiringSoon"}'

# Wait 10 seconds
Start-Sleep -Seconds 10

# Check result
Invoke-RestMethod -Uri "http://localhost:3000/pricing/milk-1L-full-cream"

# Step 4: Show metrics
Invoke-RestMethod -Uri "http://localhost:3000/pricing/metrics"
```

---

## Pre-Demo Checklist

- [ ] Server running: `npm run dev`
- [ ] Workbench open in browser
- [ ] Terminal visible for logs
- [ ] Commands ready in clipboard
- [ ] Google AI key configured (or fallback ready)
- [ ] Network stable (for AI calls)
- [ ] Backup: Have metrics pre-loaded if live demo fails

---

**🎯 SUCCESS METRICS:**
- Judges understand multi-agent collaboration
- Waste prevention impact is clear (₹9,000 saved)
- Transparency & auditability demonstrated
- "Wow" moment achieved (expiry scenario)

**Total Time: 5 minutes ✅**

Good luck! 🚀
