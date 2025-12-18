#!/bin/bash
# Quick setup script for Dynamic Pricing Engine

echo "🚀 Setting up Dynamic Pricing Engine..."

# Install Node.js dependencies
echo "📦 Installing Node.js dependencies..."
npm install

# Install Python dependencies
echo "🐍 Installing Python dependencies..."
pip install google-generativeai

# Generate TypeScript types from Motia steps
echo "📝 Generating TypeScript types..."
npx motia generate-types

# Create .env if it doesn't exist
if [ ! -f .env ]; then
  echo "📋 Creating .env file..."
  cp .env.example .env
  echo "⚠️  Please edit .env and add your GOOGLE_API_KEY"
fi

echo "✅ Setup complete!"
echo ""
echo "Next steps:"
echo "1. Edit .env and add your GOOGLE_API_KEY"
echo "2. Run: npm run dev"
echo "3. Open: http://localhost:3000"
echo ""
echo "Demo commands:"
echo "  curl -X POST http://localhost:3000/pricing/trigger -H 'Content-Type: application/json' -d '{\"sku\":\"milk-1L-full-cream\",\"scenario\":\"expiringSoon\"}'"
echo ""
