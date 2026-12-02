#!/bin/bash
set -e

if ! command -v node &> /dev/null; then
  echo "Error: Node.js 18+ is required."
  exit 1
fi

if [ ! -d "node_modules" ]; then
  echo "Installing dependencies..."
  npm install
fi

if [ ! -f ".env" ] && [ -f ".env.example" ]; then
  echo "Tip: Copy .env.example to .env to enable SMTP email delivery (running in Local Mode)."
fi

node server.js
