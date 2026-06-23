# MusicDNA 🧬

Compare two Last.fm users and get a full compatibility analysis — artist overlap, genre fingerprints, listening behavior patterns, Music DNA profiles, personalised discovery recommendations, and taste evolution over time.

## Architecture

```

```

## What's computed

| Metric | Algorithm |


## Features

## Requirements

- Python 3.10+
- g++ with C++17 support
- Internet connection (browser fetches Last.fm API)

## Quick start

```bash
chmod +x run.sh
./run.sh
# Open http://localhost:5177
```

Or manually:

```bash
# 1. Install Python deps
pip install -r requirements.txt

# 2. Build C++ engine (nlohmann/json header needed)
mkdir -p engine/include/nlohmann
curl -sL https://raw.githubusercontent.com/nlohmann/json/develop/single_include/nlohmann/json.hpp \
  -o engine/include/nlohmann/json.hpp
g++ -O2 -std=c++17 -I./engine/include engine/analyzer.cpp -o engine/analyzer

# 3. Run
python3 app.py
```

## Last.fm API key

The bundled key (`a76f60c80e6a1ab8e6a26bcaa4ea6e67`) is a public read-only key.  
Get your own free key at https://www.last.fm/api/account/create and replace it in `static/js/main.js`.
