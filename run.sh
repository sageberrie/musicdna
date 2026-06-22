#!/usr/bin/env bash
# MusicDNA — build & run script
set -e

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

echo "==> Installing Python dependencies…"
pip install -r requirements.txt --break-system-packages -q 2>/dev/null || \
  pip install -r requirements.txt -q

echo "==> Building C++ analysis engine…"
if [ ! -f engine/include/nlohmann/json.hpp ]; then
  echo "    Downloading nlohmann/json header…"
  mkdir -p engine/include/nlohmann
  curl -sL "https://raw.githubusercontent.com/nlohmann/json/develop/single_include/nlohmann/json.hpp" \
    -o engine/include/nlohmann/json.hpp
fi
g++ -O2 -std=c++17 -I./engine/include engine/analyzer.cpp -o engine/analyzer
echo "    Engine built: engine/analyzer"

echo "==> Starting MusicDNA server on http://localhost:5177"
python3 app.py
