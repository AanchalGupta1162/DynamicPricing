# Quick setup script for Dynamic Pricing Engine (Windows PowerShell)

Write-Host "🚀 Setting up Dynamic Pricing Engine..." -ForegroundColor Green

# Install Node.js dependencies
Write-Host "📦 Installing Node.js dependencies..." -ForegroundColor Yellow
npm install

# Install Python dependencies
Write-Host "🐍 Installing Python dependencies..." -ForegroundColor Yellow
pip install google-generativeai

# Generate TypeScript types from Motia steps
Write-Host "📝 Generating TypeScript types..." -ForegroundColor Yellow
npx motia generate-types

# Create .env if it doesn't exist
if (-not (Test-Path .env)) {
  Write-Host "📋 Creating .env file..." -ForegroundColor Yellow
  Copy-Item .env.example .env
  Write-Host "⚠️  Please edit .env and add your GOOGLE_API_KEY" -ForegroundColor Red
}

Write-Host "✅ Setup complete!" -ForegroundColor Green
Write-Host ""
Write-Host "Next steps:" -ForegroundColor Cyan
Write-Host "1. Edit .env and add your GOOGLE_API_KEY"
Write-Host "2. Run: npm run dev"
Write-Host "3. Open: http://localhost:3000"
Write-Host ""
Write-Host "Demo commands:" -ForegroundColor Cyan
Write-Host '  Invoke-WebRequest -Uri http://localhost:3000/pricing/trigger -Method POST -Headers @{"Content-Type"="application/json"} -Body ''{"sku":"milk-1L-full-cream","scenario":"expiringSoon"}'''
Write-Host ""
