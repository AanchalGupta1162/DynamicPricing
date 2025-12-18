# test-pricing.ps1
# Easy test script for Dynamic Pricing Engine

Write-Host "`n=== Dynamic Pricing Engine Test Script ===" -ForegroundColor Cyan
Write-Host "Make sure the server is running (npm run dev)`n" -ForegroundColor Yellow

# Auto-detect server port (try 3000 first, then 3001)
$baseUrl = $null
$ports = @(3000, 3001)
foreach ($port in $ports) {
    try {
        $testUrl = "http://localhost:$port/pricing/milk-1L-full-cream"
        $null = Invoke-RestMethod -Uri $testUrl -TimeoutSec 5 -ErrorAction Stop
        $baseUrl = "http://localhost:$port"
        Write-Host "Server detected on port $port`n" -ForegroundColor Green
        break
    } catch {
        Write-Host "Port $port not responding..." -ForegroundColor Gray
    }
}

if (-not $baseUrl) {
    Write-Host "`nERROR: Server not responding on ports 3000 or 3001" -ForegroundColor Red
    Write-Host "Please start the server with: npm run dev`n" -ForegroundColor Yellow
    exit 1
}

# Test 1: Initial State
Write-Host "[1/5] Checking initial milk price..." -ForegroundColor Green
$initialPrice = Invoke-RestMethod -Uri "$baseUrl/pricing/milk-1L-full-cream"
Write-Host "Current Price: Rs.$($initialPrice.pricing.currentPrice)" -ForegroundColor White
Write-Host "Days Until Expiry: $($initialPrice.inventory.daysUntilExpiry)" -ForegroundColor White
Write-Host "Remaining Stock: $($initialPrice.inventory.remaining) units`n" -ForegroundColor White

# Test 2: Trigger EXPIRY CRISIS
Write-Host "[2/5] ALERT: Triggering EXPIRY CRISIS scenario..." -ForegroundColor Red
$triggerBody = @{
    sku = "milk-1L-full-cream"
    scenario = "expiringSoon"
} | ConvertTo-Json

$triggerResponse = Invoke-RestMethod -Uri "$baseUrl/pricing/trigger" -Method Post -Body $triggerBody -ContentType "application/json"
Write-Host "SUCCESS: $($triggerResponse.message)" -ForegroundColor Green
Write-Host "Workflow: $($triggerResponse.workflow.step1)`n          -> $($triggerResponse.workflow.step2)`n          -> $($triggerResponse.workflow.step3)`n" -ForegroundColor Gray

# Test 3: Wait for AI agents
Write-Host "[3/5] Waiting for AI agents to analyze (10 seconds)..." -ForegroundColor Yellow
for ($i = 10; $i -gt 0; $i--) {
    Write-Host "$i..." -NoNewline -ForegroundColor Yellow
    Start-Sleep -Seconds 1
}
Write-Host "`n"

# Test 4: Check new price
Write-Host "[4/5] Checking AI decision..." -ForegroundColor Green
$newPrice = Invoke-RestMethod -Uri "$baseUrl/pricing/milk-1L-full-cream"

Write-Host "`n--- PRICE DECISION ---" -ForegroundColor Cyan
Write-Host "Old Price: Rs.$($initialPrice.pricing.currentPrice)" -ForegroundColor White
Write-Host "New Price: Rs.$($newPrice.pricing.currentPrice)" -ForegroundColor Yellow
$priceChange = (($newPrice.pricing.currentPrice - $initialPrice.pricing.currentPrice) / $initialPrice.pricing.currentPrice) * 100
Write-Host "Change: $([math]::Round($priceChange, 2))%" -ForegroundColor $(if ($priceChange -lt 0) { "Red" } else { "Green" })

if ($newPrice.agentSignals -and $newPrice.agentSignals.demand) {
    Write-Host "`n--- AGENT RECOMMENDATIONS ---" -ForegroundColor Cyan
    Write-Host "Robot Demand Agent: $($newPrice.agentSignals.demand.recommendation.ToUpper())" -ForegroundColor White
    Write-Host "   Reasoning: $($newPrice.agentSignals.demand.reasoning)" -ForegroundColor Gray
    
    Write-Host "`nRobot Inventory Agent: $($newPrice.agentSignals.inventory.recommendation.ToUpper())" -ForegroundColor White
    Write-Host "   Reasoning: $($newPrice.agentSignals.inventory.reasoning)" -ForegroundColor Gray
    Write-Host "   Urgency: $($newPrice.agentSignals.inventory.urgencyLevel.ToUpper())" -ForegroundColor $(if ($newPrice.agentSignals.inventory.urgencyLevel -eq "high") { "Red" } else { "Yellow" })
    
    Write-Host "`nRobot Competitor Agent: $($newPrice.agentSignals.competitor.recommendation.ToUpper())" -ForegroundColor White
    Write-Host "   Reasoning: $($newPrice.agentSignals.competitor.reasoning)" -ForegroundColor Gray
} else {
    $warningMsg = "WARNING: No agent signals found. AI agents likely failed - check GOOGLE_API_KEY?"
    Write-Host "`n$warningMsg" -ForegroundColor Yellow
    Write-Host "   Fallback rule-based logic should still work. Check server logs." -ForegroundColor Gray
}

# Test 5: Dashboard metrics
Write-Host "`n[5/5] Fetching dashboard metrics..." -ForegroundColor Green
$metrics = Invoke-RestMethod -Uri "$baseUrl/pricing/dashboard/metrics"
Write-Host "`n--- IMPACT METRICS ---" -ForegroundColor Cyan
Write-Host "Total Repricing Events: $($metrics.totalRepricingEvents)" -ForegroundColor White
Write-Host "Waste Prevented: Rs.$($metrics.wastePreventionImpact.withAI.netSaved)" -ForegroundColor Green
Write-Host "Revenue Lift: $($metrics.revenueImpact.lift)" -ForegroundColor Green

Write-Host "`n=== Test Complete! ===" -ForegroundColor Cyan
Write-Host "For judge demo, highlight the 'Urgency: HIGH' and waste prevention savings!`n" -ForegroundColor Yellow
