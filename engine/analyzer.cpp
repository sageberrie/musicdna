#include <iostream>
#include <fstream>
#include <sstream>
#include <vector>
#include <string>
#include <unordered_map>
#include <unordered_set>
#include <algorithm>
#include <cmath>
#include <numeric>
#include <nlohmann/json.hpp>

using json = nlohmann::json;

// ── Jaccard similarity between two ranked lists ──────────────────────────────
double jaccard(const std::vector<std::string>& a, const std::vector<std::string>& b) {
    std::unordered_set<std::string> sa(a.begin(), a.end());
    std::unordered_set<std::string> sb(b.begin(), b.end());
    int inter = 0;
    for (auto& x : sa) if (sb.count(x)) inter++;
    int uni = (int)(sa.size() + sb.size()) - inter;
    return uni ? (double)inter / uni : 0.0;
}

// ── Rank-weighted overlap (top items count more) ─────────────────────────────
double rankWeightedOverlap(const std::vector<std::string>& a, const std::vector<std::string>& b, int topN = 30) {
    int n = std::min((int)std::min(a.size(), b.size()), topN);
    if (n == 0) return 0.0;
    std::unordered_map<std::string, int> rankB;
    for (int i = 0; i < (int)b.size() && i < topN; i++) rankB[b[i]] = i;
    double score = 0.0, maxScore = 0.0;
    for (int i = 0; i < (int)a.size() && i < topN; i++) {
        double w = 1.0 / (i + 1);
        maxScore += w;
        if (rankB.count(a[i])) {
            int j = rankB[a[i]];
            double wB = 1.0 / (j + 1);
            score += std::sqrt(w * wB);
        }
    }
    return maxScore > 0 ? score / maxScore : 0.0;
}

// ── Diversity score (how spread across unique items) ─────────────────────────
double diversityScore(const std::vector<std::string>& items, const std::vector<int>& plays) {
    if (items.empty()) return 0.0;
    int total = std::accumulate(plays.begin(), plays.end(), 0);
    if (total == 0) return 0.0;
    // Shannon entropy normalized
    double entropy = 0.0;
    for (auto p : plays) {
        double prob = (double)p / total;
        if (prob > 0) entropy -= prob * std::log2(prob);
    }
    double maxEntropy = std::log2(std::max((int)items.size(), 1));
    return maxEntropy > 0 ? entropy / maxEntropy : 0.0;
}

// ── Explorer score: how unique is the catalog vs mainstream ──────────────────
double explorerScore(const std::vector<int>& playcounts) {
    if (playcounts.empty()) return 0.0;
    // Lower avg listener count relative to top item = more niche
    double total = std::accumulate(playcounts.begin(), playcounts.end(), 0.0);
    double avg = total / playcounts.size();
    double maxPlay = *std::max_element(playcounts.begin(), playcounts.end());
    // Niche ratio: how much spread away from single-artist domination
    return maxPlay > 0 ? 1.0 - (avg / maxPlay) * 0.5 : 0.5;
}

// ── Listening time behavior similarity ───────────────────────────────────────
double behaviorSimilarity(const std::vector<int>& hoursA, const std::vector<int>& hoursB) {
    if (hoursA.empty() || hoursB.empty()) return 0.5;
    // Build hour histograms
    std::vector<double> histA(24, 0), histB(24, 0);
    for (int h : hoursA) histA[h % 24]++;
    for (int h : hoursB) histB[h % 24]++;
    // Normalize
    double sumA = std::accumulate(histA.begin(), histA.end(), 0.0);
    double sumB = std::accumulate(histB.begin(), histB.end(), 0.0);
    if (sumA > 0) for (auto& x : histA) x /= sumA;
    if (sumB > 0) for (auto& x : histB) x /= sumB;
    // Cosine similarity
    double dot = 0, normA = 0, normB = 0;
    for (int i = 0; i < 24; i++) {
        dot += histA[i] * histB[i];
        normA += histA[i] * histA[i];
        normB += histB[i] * histB[i];
    }
    double denom = std::sqrt(normA) * std::sqrt(normB);
    return denom > 0 ? dot / denom : 0.0;
}

// ── Weighted overall compatibility ───────────────────────────────────────────
double overallCompat(double artist, double track, double genre, double behavior, double album) {
    return artist * 0.35 + track * 0.20 + genre * 0.20 + behavior * 0.15 + album * 0.10;
}

// ── Items in A not in B ──────────────────────────────────────────────────────
std::vector<std::string> onlyIn(const std::vector<std::string>& a, const std::vector<std::string>& b, int limit = 5) {
    std::unordered_set<std::string> sb(b.begin(), b.end());
    std::vector<std::string> result;
    for (auto& x : a) {
        if (!sb.count(x)) {
            result.push_back(x);
            if ((int)result.size() >= limit) break;
        }
    }
    return result;
}

// ── Shared items ─────────────────────────────────────────────────────────────
std::vector<std::string> shared(const std::vector<std::string>& a, const std::vector<std::string>& b, int limit = 10) {
    std::unordered_set<std::string> sb(b.begin(), b.end());
    std::vector<std::string> result;
    for (auto& x : a) {
        if (sb.count(x)) {
            result.push_back(x);
            if ((int)result.size() >= limit) break;
        }
    }
    return result;
}

// ── Peak hour detection ──────────────────────────────────────────────────────
int peakHour(const std::vector<int>& hours) {
    if (hours.empty()) return 12;
    std::vector<int> hist(24, 0);
    for (int h : hours) hist[h % 24]++;
    return (int)(std::max_element(hist.begin(), hist.end()) - hist.begin());
}

bool isNightOwl(const std::vector<int>& hours) {
    if (hours.empty()) return false;
    int nightCount = 0;
    for (int h : hours) if (h >= 22 || h < 4) nightCount++;
    return nightCount > (int)hours.size() * 0.3;
}

std::string listeningStyle(int ph) {
    if (ph >= 22 || ph < 4) return "night owl";
    if (ph >= 18) return "evening listener";
    if (ph >= 12) return "afternoon vibes";
    if (ph >= 6) return "morning person";
    return "insomniac";
}

int main(int argc, char* argv[]) {
    if (argc < 2) {
        std::cerr << "Usage: analyzer <input_json_file>\n";
        return 1;
    }

    std::ifstream f(argv[1]);
    if (!f.is_open()) {
        std::cerr << "Cannot open: " << argv[1] << "\n";
        return 1;
    }
    json input;
    try { f >> input; } catch(...) { std::cerr << "JSON parse error\n"; return 1; }

    auto toVec = [](const json& arr) -> std::vector<std::string> {
        std::vector<std::string> v;
        for (auto& x : arr) v.push_back(x.get<std::string>());
        return v;
    };
    auto toIntVec = [](const json& arr) -> std::vector<int> {
        std::vector<int> v;
        for (auto& x : arr) v.push_back(x.get<int>());
        return v;
    };

    auto artistsA    = toVec(input["a"]["artists"]);
    auto artistsB    = toVec(input["b"]["artists"]);
    auto tracksA     = toVec(input["a"]["tracks"]);
    auto tracksB     = toVec(input["b"]["tracks"]);
    auto albumsA     = toVec(input["a"]["albums"]);
    auto albumsB     = toVec(input["b"]["albums"]);
    auto genresA     = toVec(input["a"]["genres"]);
    auto genresB     = toVec(input["b"]["genres"]);
    auto hoursA      = toIntVec(input["a"]["hours"]);
    auto hoursB      = toIntVec(input["b"]["hours"]);
    auto playsA      = toIntVec(input["a"]["artistPlays"]);
    auto playsB      = toIntVec(input["b"]["artistPlays"]);

    double artistSim   = rankWeightedOverlap(artistsA, artistsB, 40);
    double trackSim    = jaccard(tracksA, tracksB);
    double genreSim    = jaccard(genresA, genresB);
    double albumSim    = jaccard(albumsA, albumsB);
    double behaviorSim = behaviorSimilarity(hoursA, hoursB);
    double compat      = overallCompat(artistSim, trackSim, genreSim, behaviorSim, albumSim);

    // DNA profiles
    double divA = diversityScore(artistsA, playsA);
    double divB = diversityScore(artistsB, playsB);
    double expA = explorerScore(playsA);
    double expB = explorerScore(playsB);

    // Loyalty: concentration in top 5 artists
    auto loyaltyScore = [](const std::vector<int>& plays) -> double {
        if (plays.empty()) return 0.5;
        int total = std::accumulate(plays.begin(), plays.end(), 0);
        int topSum = 0;
        for (int i = 0; i < std::min((int)plays.size(), 5); i++) topSum += plays[i];
        return total > 0 ? (double)topSum / total : 0.5;
    };
    double loyA = loyaltyScore(playsA);
    double loyB = loyaltyScore(playsB);

    int phA = peakHour(hoursA), phB = peakHour(hoursB);

    // Mainstream: check if top artists have very high play counts
    auto mainstreamScore = [](const std::vector<int>& plays) -> double {
        if (plays.empty()) return 0.5;
        int top5 = 0;
        for (int i = 0; i < std::min((int)plays.size(), 5); i++) top5 += plays[i];
        double avg5 = top5 / std::min((int)plays.size(), 5);
        // Normalize: >10000 plays = mainstream
        return std::min(1.0, avg5 / 10000.0);
    };
    double mainA = mainstreamScore(playsA);
    double mainB = mainstreamScore(playsB);

    json out;
    out["artistSim"]   = std::round(artistSim * 1000) / 10.0;
    out["trackSim"]    = std::round(trackSim * 1000) / 10.0;
    out["genreSim"]    = std::round(genreSim * 1000) / 10.0;
    out["albumSim"]    = std::round(albumSim * 1000) / 10.0;
    out["behaviorSim"] = std::round(behaviorSim * 1000) / 10.0;
    out["compat"]      = std::round(compat * 1000) / 10.0;

    out["sharedArtists"] = shared(artistsA, artistsB, 8);
    out["sharedTracks"]  = shared(tracksA,  tracksB,  8);
    out["sharedGenres"]  = shared(genresA,  genresB,  6);
    out["onlyA"]         = onlyIn(artistsA, artistsB, 6);
    out["onlyB"]         = onlyIn(artistsB, artistsA, 6);
    out["recoForB"]      = onlyIn(artistsA, artistsB, 5);
    out["recoForA"]      = onlyIn(artistsB, artistsA, 5);

    out["dna"]["a"]["diversity"]   = std::round(divA * 100);
    out["dna"]["a"]["explorer"]    = std::round(expA * 100);
    out["dna"]["a"]["loyalty"]     = std::round(loyA * 100);
    out["dna"]["a"]["mainstream"]  = std::round(mainA * 100);
    out["dna"]["a"]["nightOwl"]    = isNightOwl(hoursA);
    out["dna"]["a"]["peakHour"]    = phA;
    out["dna"]["a"]["style"]       = listeningStyle(phA);

    out["dna"]["b"]["diversity"]   = std::round(divB * 100);
    out["dna"]["b"]["explorer"]    = std::round(expB * 100);
    out["dna"]["b"]["loyalty"]     = std::round(loyB * 100);
    out["dna"]["b"]["mainstream"]  = std::round(mainB * 100);
    out["dna"]["b"]["nightOwl"]    = isNightOwl(hoursB);
    out["dna"]["b"]["peakHour"]    = phB;
    out["dna"]["b"]["style"]       = listeningStyle(phB);

    std::cout << out.dump(2) << std::endl;
    return 0;
}
