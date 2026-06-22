# MusicDNA 🧬

> Deeper music compatibility than Last.fm has ever shown you.

Compare two Last.fm users and get a full compatibility analysis — artist overlap, genre fingerprints, listening behavior patterns, Music DNA profiles, personalised discovery recommendations, and taste evolution over time.

## Architecture

```
Browser (HTML/CSS/JS)
  │  ← fetches Last.fm API directly (CORS allowed)
  │  → sends processed data to Python backend
  ▼
Python / Flask  (app.py)
  │  → writes JSON to temp file
  ▼
C++ Engine  (engine/analyzer.cpp)
  │  ← reads JSON input
  │  → rank-weighted artist similarity
  │  → Jaccard genre / track / album similarity  
  │  → Shannon entropy diversity scores
  │  → 24-hour histogram behavior similarity (cosine)
  │  → weighted overall compatibility
  │  ← outputs JSON metrics
  ▼
Python assembles response → Browser renders dashboard
```

## What's computed

| Metric | Algorithm |
|--------|-----------|
| Artist similarity | Rank-weighted overlap (top positions score higher) |
| Track similarity | Jaccard coefficient |
| Genre similarity | Jaccard on aggregated Last.fm artist tags |
| Album similarity | Jaccard coefficient |
| Behavior similarity | Cosine similarity of 24-hour listening histograms |
| **Overall compatibility** | Weighted combination (35/20/20/15/10) |
| Explorer score | Niche ratio from playcount distribution |
| Diversity score | Shannon entropy of artist playcounts |
| Artist loyalty | Top-5 concentration ratio |
| Mainstream score | Average playcount of top artists |

## Features

- **Compatibility ring** — animated arc showing overall score
- **Score breakdown** — five individual similarity dimensions
- **Shared Taste** — shared artists / tracks / genres + Venn diagram
- **Music DNA** — per-user profile: explorer, diversity, loyalty, mainstream, night owl
- **Insights** — plain-English compatibility breakdown (✓ matches, ✗ differences)
- **Discovery Engine** — artists each user loves that the other is missing
- **Taste Evolution** — artist overlap across 7 day / 1 / 3 / 6 / 12 month windows
- **Activity Chart** — monthly scrobble volume comparison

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
