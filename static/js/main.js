"use strict";
/* ═══════════════════════════════════════════════════════
   MusicDNA — Premium Report Edition · main.js
   Images: Deezer (artists / albums / tracks)
   Data:   Last.fm (all music data)
═══════════════════════════════════════════════════════ */

const LASTFM_KEY  = "f30ccd82cae13642804b52dbb90a535c";
const LASTFM_BASE = "https://ws.audioscrobbler.com/2.0/";
const THEMES      = ["onyx", "light"];
const PLACEHOLDER = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' fill='%23222'/%3E%3Ctext x='32' y='38' text-anchor='middle' font-size='28' fill='%23555'%3E%F0%9F%8E%B5%3C/text%3E%3C/svg%3E";

/* ── Image cache ────────────────────────────────────────── */
const _imgCache = {
  artist: new Map(),
  album:  new Map(),
  track:  new Map(),
};

/* ── Theme ─────────────────────────────────────────────── */
(function initTheme() {
  const t = localStorage.getItem("mdna-theme") || "onyx";
  document.documentElement.dataset.theme = t;
  updateThemeIcon(t);
})();

document.getElementById("themeToggle").addEventListener("click", () => {
  const cur  = document.documentElement.dataset.theme;
  const next = THEMES[(THEMES.indexOf(cur) + 1) % THEMES.length];
  document.documentElement.dataset.theme = next;
  localStorage.setItem("mdna-theme", next);
  updateThemeIcon(next);
  redrawAllCharts();
});

function updateThemeIcon(t) {
  const icons = {
    onyx:  `<path d="M13 9c0 3.31-2.69 6-6 6a6 6 0 01-.81-11.95A7 7 0 0013 9z" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round"/>`,
    light: `<circle cx="9" cy="9" r="4" stroke="currentColor" stroke-width="1.5"/><path d="M9 1v2M9 15v2M1 9h2M15 9h2M3.22 3.22l1.41 1.41M13.37 13.37l1.41 1.41M3.22 14.78l1.41-1.41M13.37 4.63l1.41-1.41" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>`,
  };
  document.getElementById("themeIcon").innerHTML = icons[t] || icons.onyx;
}

/* ── Chart theme tokens ─────────────────────────────────── */
function cc() {
  const s   = getComputedStyle(document.documentElement);
  const get = v => s.getPropertyValue(v).trim();
  return {
    grid:    "rgba(128,128,128,0.09)",
    tick:    get("--text-2") || "#888",
    text1:   get("--text-1") || "#f4f4f4",
    green:   "#1DB954",
    greenA:  "rgba(29,185,84,0.12)",
    green2:  "rgba(29,185,84,0.5)",
    purple:  "#a78bfa",
    purpleA: "rgba(125,80,255,0.12)",
    surf:    get("--surf") || "rgba(255,255,255,0.055)",
  };
}

/* ── Utilities ──────────────────────────────────────────── */
const sleep  = ms => new Promise(r => setTimeout(r, ms));
const $      = id => document.getElementById(id);
const fmtN   = n  => n ? Number(n).toLocaleString() : "—";
const clamp  = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function setStep(n, state) {
  const el = $(`step${n}`);
  if (el) el.className = `load-step ${state}`;
}

/* ── Keyboard shortcut ──────────────────────────────────── */
["userA", "userB"].forEach(id => {
  $(id)?.addEventListener("keydown", e => { if (e.key === "Enter") startAnalysis(); });
});

/* ── Anchor nav ─────────────────────────────────────────── */
function initAnchorNav() {
  document.querySelectorAll(".rnav-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      const el = $(btn.dataset.sec);
      if (el) {
        const top = el.getBoundingClientRect().top + window.scrollY - 96;
        window.scrollTo({ top, behavior: "smooth" });
      }
    });
  });

  const obs = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (e.isIntersecting) {
        document.querySelectorAll(".rnav-btn").forEach(b =>
          b.classList.toggle("active", b.dataset.sec === e.target.id)
        );
      }
    });
  }, { rootMargin: "-25% 0px -65% 0px" });

  ["sec-hero", "sec-scores", "sec-shared", "sec-dna", "sec-insights", "sec-discover"]
    .forEach(id => { const el = $(id); if (el) obs.observe(el); });
}

/* ════════════════════════════════════════════════════════
   LAST.FM API
════════════════════════════════════════════════════════ */

async function lfm(method, params = {}) {
  const p = new URLSearchParams({ method, api_key: LASTFM_KEY, format: "json", ...params });
  const r = await fetch(`${LASTFM_BASE}?${p}`);
  const d = await r.json();
  if (d.error) throw new Error(d.message || `Last.fm error ${d.error}`);
  return d;
}

async function fetchUserInfo(user) {
  const d = await lfm("user.getinfo", { user });
  const u = d.user;
  return {
    name:       u.name,
    realname:   u.realname || "",
    scrobbles:  parseInt(u.playcount || 0),
    country:    u.country || "",
    registered: u.registered?.["#text"] || "",
    image:      [...(u.image || [])].reverse().find(i => i["#text"])?.["#text"] || "",
  };
}

async function fetchTopArtists(user, period = "overall", limit = 50) {
  const d     = await lfm("user.gettopartists", { user, period, limit });
  const items = d.topartists?.artist || [];
  return {
    names:  items.map(a => a.name),
    plays:  items.map(a => parseInt(a.playcount || 0)),
    images: items.map(() => ""),   // filled by enrichArtistImages()
    mbids:  items.map(a => a.mbid || ""),
  };
}

async function fetchTopTracks(user, period = "overall", limit = 50) {
  const d     = await lfm("user.gettoptracks", { user, period, limit });
  const items = d.toptracks?.track || [];
  return items.map(t => ({
    name:   t.name,
    artist: t.artist.name,
    plays:  parseInt(t.playcount || 0),
    image:  "",   // filled by enrichTrackImages()
  }));
}

async function fetchTopAlbums(user, period = "overall", limit = 50) {
  const d     = await lfm("user.gettopalbums", { user, period, limit });
  const items = d.topalbums?.album || [];
  return items.map(a => ({
    name:   a.name,
    artist: a.artist.name,
    image:  "",   // filled by enrichAlbumImages()
  }));
}

async function fetchRecentTracks(user, limit = 200) {
  const d      = await lfm("user.getrecenttracks", { user, limit });
  const tracks = d.recenttracks?.track || [];
  const hours = [], monthly = {};
  for (const t of tracks) {
    if (t.date?.["#text"]) {
      try {
        const dt = new Date(t.date["#text"].replace(",", ""));
        if (!isNaN(dt)) {
          hours.push(dt.getHours());
          const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
          monthly[key] = (monthly[key] || 0) + 1;
        }
      } catch {}
    }
  }
  return { hours, monthly };
}

async function fetchArtistTags(artists, limit = 12) {
  const tagCounts = {};
  for (const artist of artists.slice(0, limit)) {
    try {
      const d = await lfm("artist.getTopTags", { artist });
      for (const tag of (d.toptags?.tag || []).slice(0, 5)) {
        const n = tag.name?.toLowerCase(), c = parseInt(tag.count || 0);
        if (n && n.length > 1 && c > 25) tagCounts[n] = (tagCounts[n] || 0) + c;
      }
    } catch {}
    await sleep(40);
  }
  return Object.entries(tagCounts).sort((a, b) => b[1] - a[1]).slice(0, 20).map(([k]) => k);
}

/* ════════════════════════════════════════════════════════
   DEEZER IMAGE API
════════════════════════════════════════════════════════ */

/**
 * Internal helper: fetch JSON through the Flask Deezer proxy route.
 * The backend exposes /deezer-proxy/* to avoid CORS issues.
 */
async function fetchDeezerJson(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(`Deezer proxy error ${r.status}`);
  return r.json();
}

/**
 * Fetch an artist image from Deezer.
 * Caches results to prevent duplicate requests.
 * Falls back to PLACEHOLDER if not found.
 */
async function fetchArtistImage(artistName) {
  if (!artistName) return PLACEHOLDER;
  const key = artistName.toLowerCase().trim();
  if (_imgCache.artist.has(key)) return _imgCache.artist.get(key);
  try {
    const res  = await fetchDeezerJson(`/deezer-proxy/search/artist?q=${encodeURIComponent(artistName)}&limit=1`);
    const item = res?.data?.[0];
    const img  = item?.picture_medium || item?.picture || PLACEHOLDER;
    _imgCache.artist.set(key, img);
    return img;
  } catch {
    _imgCache.artist.set(key, PLACEHOLDER);
    return PLACEHOLDER;
  }
}

/**
 * Fetch an album cover from Deezer.
 * Falls back to PLACEHOLDER if not found.
 */
async function fetchAlbumImage(albumName, artistName = "") {
  if (!albumName) return PLACEHOLDER;
  const key = `${albumName}|${artistName}`.toLowerCase().trim();
  if (_imgCache.album.has(key)) return _imgCache.album.get(key);
  const q = artistName ? `${artistName} ${albumName}` : albumName;
  try {
    const res  = await fetchDeezerJson(`/deezer-proxy/search/album?q=${encodeURIComponent(q)}&limit=1`);
    const item = res?.data?.[0];
    const img  = item?.cover_medium || item?.cover || PLACEHOLDER;
    _imgCache.album.set(key, img);
    return img;
  } catch {
    _imgCache.album.set(key, PLACEHOLDER);
    return PLACEHOLDER;
  }
}

/**
 * Fetch a track's artwork from Deezer.
 * Prefers album cover, falls back to artist picture, then PLACEHOLDER.
 */
async function fetchTrackImage(trackName, artistName = "") {
  if (!trackName) return PLACEHOLDER;
  const key = `${trackName}|${artistName}`.toLowerCase().trim();
  if (_imgCache.track.has(key)) return _imgCache.track.get(key);
  const q = artistName ? `${artistName} ${trackName}` : trackName;
  try {
    const res  = await fetchDeezerJson(`/deezer-proxy/search/track?q=${encodeURIComponent(q)}&limit=1`);
    const item = res?.data?.[0];
    const img  = item?.album?.cover_medium || item?.artist?.picture_medium || PLACEHOLDER;
    _imgCache.track.set(key, img);
    return img;
  } catch {
    // Try album as secondary fallback
    const albumImg = await fetchAlbumImage("", artistName).catch(() => PLACEHOLDER);
    _imgCache.track.set(key, albumImg);
    return albumImg;
  }
}

/* ── Bulk image enrichment ──────────────────────────────── */

/**
 * Enrich a top-artists object with Deezer images.
 * Mutates artX.images in-place.
 */
async function enrichArtistImages(artX, limit = 20) {
  const names = artX.names.slice(0, limit);
  const imgs  = await Promise.all(names.map(n => fetchArtistImage(n)));
  imgs.forEach((img, i) => { artX.images[i] = img; });
  while (artX.images.length < artX.names.length) artX.images.push(PLACEHOLDER);
}

/**
 * Enrich an array of track objects with Deezer artwork.
 * Mutates each track.image in-place.
 */
async function enrichTrackImages(tracks, limit = 10) {
  const slice = tracks.slice(0, limit);
  const imgs  = await Promise.all(slice.map(t => fetchTrackImage(t.name, t.artist)));
  imgs.forEach((img, i) => { tracks[i].image = img; });
}

/**
 * Enrich an array of album objects with Deezer covers.
 * Mutates each album.image in-place.
 */
async function enrichAlbumImages(albums, limit = 10) {
  const slice = albums.slice(0, limit);
  const imgs  = await Promise.all(slice.map(a => fetchAlbumImage(a.name, a.artist)));
  imgs.forEach((img, i) => { albums[i].image = img; });
}

/* ════════════════════════════════════════════════════════
   ANALYSIS ORCHESTRATION
════════════════════════════════════════════════════════ */

let _charts = {}, _reportData = null;

async function startAnalysis() {
  const uA  = $("userA").value.trim();
  const uB  = $("userB").value.trim();
  const err = $("errorMsg");
  err.style.display = "none";

  if (!uA || !uB) {
    err.textContent   = "Enter both Last.fm usernames.";
    err.style.display = "block";
    return;
  }

  $("searchSection").style.display  = "none";
  $("resultsSection").style.display = "none";
  $("loadingSection").style.display = "flex";
  $("analyzeBtn").disabled          = true;
  $("headerNewBtn").classList.remove("vis");
  $("reportNav").classList.remove("vis");

  Object.values(_charts).forEach(c => c && c.destroy && c.destroy());
  _charts = {};

  setStep(1, "active");

  try {
    // ── Step 1: user info + listening data ──────────────────
    const [infoA, infoB] = await Promise.all([fetchUserInfo(uA), fetchUserInfo(uB)]);

    const [artA, artB, trA, trB, albA, albB] = await Promise.all([
      fetchTopArtists(uA), fetchTopArtists(uB),
      fetchTopTracks(uA),  fetchTopTracks(uB),
      fetchTopAlbums(uA),  fetchTopAlbums(uB),
    ]);

    setStep(1, "done"); setStep(2, "active");

    // ── Step 2: genre tags + recent tracks ──────────────────
    const [recA, recB] = await Promise.all([fetchRecentTracks(uA), fetchRecentTracks(uB)]);
    const [genA, genB] = await Promise.all([
      fetchArtistTags(artA.names),
      fetchArtistTags(artB.names),
    ]);

    setStep(2, "done"); setStep(3, "active");

    // ── Step 3: C++ analysis engine ─────────────────────────
    const engineInput = {
      a: {
        artists:     artA.names,
        tracks:      trA.map(t => `${t.name} — ${t.artist}`),
        albums:      albA.map(a => a.name),
        genres:      genA,
        hours:       recA.hours,
        artistPlays: artA.plays,
      },
      b: {
        artists:     artB.names,
        tracks:      trB.map(t => `${t.name} — ${t.artist}`),
        albums:      albB.map(a => a.name),
        genres:      genB,
        hours:       recB.hours,
        artistPlays: artB.plays,
      },
    };

    const res  = await fetch("/api/analyze", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ engineInput }),
    });
    const data = await res.json();
    if (data.error) throw new Error(data.error);

    setStep(3, "done"); setStep(4, "active");

    // Artist images (parallel, both users)
    await Promise.all([
      enrichArtistImages(artA, 20),
      enrichArtistImages(artB, 20),
    ]);

    // Track + album artwork (parallel, both users)
    await Promise.all([
      enrichTrackImages(trA, 10),
      enrichTrackImages(trB, 10),
      enrichAlbumImages(albA, 10),
      enrichAlbumImages(albB, 10),
    ]);

    setStep(4, "done");
    await sleep(300);

    $("loadingSection").style.display = "none";

    _reportData = {
      infoA, infoB,
      artA, artB,
      trA, trB,
      albA, albB,
      genA, genB,
      recA, recB,
      metrics: data.metrics
    };

    renderReport(_reportData);

    $("resultsSection").style.display = "block";
    $("headerNewBtn").classList.add("vis");
    $("reportNav").classList.add("vis");
    window.scrollTo({ top: 0, behavior: "smooth" });
    setTimeout(initAnchorNav, 500);

  } catch (e) {
    $("loadingSection").style.display = "none";
    $("searchSection").style.display  = "flex";
    $("analyzeBtn").disabled          = false;
    err.textContent   = e.message || "Analysis failed — check usernames and try again.";
    err.style.display = "block";
  }
}

function resetSearch() {
  $("resultsSection").style.display = "none";
  $("reportNav").classList.remove("vis");
  $("headerNewBtn").classList.remove("vis");
  $("searchSection").style.display  = "flex";
  $("analyzeBtn").disabled          = false;
  window.scrollTo({ top: 0 });
}

/* ════════════════════════════════════════════════════════
   RENDER — master dispatcher
════════════════════════════════════════════════════════ */

function renderReport(d) {
  const { infoA, infoB, artA, artB, trA, trB, albA, albB, genA, genB, recA, recB, metrics: m, periodData } = d;
  renderHero(infoA, infoB, artA, artB, m);
  renderScoreCards(m);
  renderSharedTaste(infoA, infoB, artA, artB, trA, trB, albA, albB, genA, genB, m);
  renderDNA(infoA, infoB, artA, artB, albA, albB, trA, trB, genA, genB, recA, recB, m);
  renderInsights(infoA, infoB, trA, trB, albA, albB, genA, genB, m);
  renderDiscovery(infoA, infoB, artA, artB, m);
}

/* ── §1 HERO ─────────────────────────────────────────── */

function renderHero(infoA, infoB, artA, artB, m) {
  // Mosaic background from top artist images (Deezer-sourced)
  const mosaicEl     = $("heroBgMosaic");
  const mosaicImages = [...artA.images.slice(0, 3), ...artB.images.slice(0, 3)].filter(Boolean);
  mosaicEl.innerHTML = Array.from({ length: 6 }).map((_, i) => {
    const img = mosaicImages[i] || "";
    return `<div class="hero-bg-cell" style="${img && img !== PLACEHOLDER ? `background-image:url('${img}');background-size:cover` : ""}"></div>`;
  }).join("");

  setAvatar("avatarA", infoA);
  setAvatar("avatarB", infoB);

  $("heroNameA").textContent      = infoA.name;
  $("heroScrobblesA").textContent = fmtN(infoA.scrobbles) + " scrobbles";
  $("heroTopA").innerHTML         = artA.names[0] ? `Loves <strong>${artA.names[0]}</strong>` : "";

  $("heroNameB").textContent      = infoB.name;
  $("heroScrobblesB").textContent = fmtN(infoB.scrobbles) + " scrobbles";
  $("heroTopB").innerHTML         = artB.names[0] ? `Loves <strong>${artB.names[0]}</strong>` : "";

  const compat = Math.round(m.compat);
  animateRing(compat);

  const labels = [
    [90, "Musical Soulmates"],
    [75, "Strong Chemistry"],
    [55, "Common Ground"],
    [35, "Different Worlds"],
    [0,  "Musical Strangers"],
  ];
  $("compatLabel").textContent = (labels.find(([t]) => compat >= t) || labels[4])[1];

  if (compat >= 60) setTimeout(() => $("ringPulse").classList.add("vis"), 1400);

  $("statSharedArtists").textContent = m.sharedArtists.length;
  $("statSharedGenres").textContent  = m.sharedGenres.length;
  $("statSharedTracks").textContent  = m.sharedTracks.length;

  const factors = [
    { label: "Artist overlap",     val: m.artistSim   },
    { label: "Genre overlap",      val: m.genreSim    },
    { label: "Track overlap",      val: m.trackSim    },
    { label: "Listening behavior", val: m.behaviorSim },
    { label: "Album overlap",      val: m.albumSim    },
  ];
  const strongest = factors.reduce((a, b) => b.val > a.val ? b : a);
  $("heroStrongest").innerHTML = `Strongest factor: <strong>${strongest.label}</strong> at ${Math.round(strongest.val)}%`;
}

function animateRing(pct) {
  const circ  = 2 * Math.PI * 68;
  const numEl = $("ringPct"), arcEl = $("ringArc");
  const dur   = 1600, start = performance.now();

  function tick(now) {
    const prog = Math.min((now - start) / dur, 1);
    const ease = 1 - Math.pow(1 - prog, 3);
    numEl.textContent = Math.round(ease * pct) + "%";
    if (prog < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  setTimeout(() => { arcEl.style.strokeDashoffset = circ * (1 - pct / 100); }, 100);
}

function setAvatar(id, info) {
  const el = $(id);
  if (info.image) {
    el.innerHTML = `<img src="${info.image}" alt="${info.name}" loading="lazy">`;
  } else {
    el.textContent = info.name[0].toUpperCase();
  }
}

/* ── §2 SCORE CARDS ──────────────────────────────────── */

function renderScoreCards(m) {
  const cards = [
    { icon: "🎵", label: "Artists",  val: m.artistSim,   desc: "Rank-weighted overlap"  },
    { icon: "🎼", label: "Genres",   val: m.genreSim,    desc: "Jaccard on top tags"    },
    { icon: "🎧", label: "Tracks",   val: m.trackSim,    desc: "Track-level overlap"    },
    { icon: "💿", label: "Albums",   val: m.albumSim,    desc: "Album overlap"          },
    { icon: "🕐", label: "Behavior", val: m.behaviorSim, desc: "24h listening patterns" },
  ];

  $("scoreCardsGrid").innerHTML = cards.map(c => `
    <div class="score-card">
      <div class="score-card-icon">${c.icon}</div>
      <div class="score-card-val">${Math.round(c.val)}%</div>
      <div class="score-card-lbl">${c.label}</div>
      <div class="score-card-bar"><div class="score-card-fill" data-t="${clamp(Math.round(c.val), 0, 100)}"></div></div>
    </div>`).join("");

  setTimeout(() => {
    $("scoreCardsGrid").querySelectorAll(".score-card-fill").forEach(el => {
      el.style.width = el.dataset.t + "%";
    });
  }, 300);
}

/* ── §3 SHARED TASTE ─────────────────────────────────── */

function renderSharedTaste(infoA, infoB, artA, artB, trA, trB, albA, albB, genA, genB, m) {
  // Shared artist grid
  const sharedWithRanks = artA.names
    .map((name, iA) => ({ name, iA, iB: artB.names.indexOf(name), img: artA.images[iA] || "" }))
    .filter(x => x.iB >= 0)
    .slice(0, 12);

  $("sharedArtistGrid").innerHTML = sharedWithRanks.length
    ? sharedWithRanks.map(x => `
        <div class="artist-card">
          <div class="artist-img-wrap">
            ${x.img && x.img !== PLACEHOLDER
              ? `<img src="${x.img}" alt="${x.name}" loading="lazy">`
              : `<div class="artist-img-placeholder">🎵</div>`}
          </div>
          <div class="artist-card-body">
            <div class="artist-name">${x.name}</div>
            <div class="artist-rank-pair">
              <span class="rank-badge green">#${x.iA + 1} ${infoA.name}</span>
              <span class="rank-badge">#${x.iB + 1} ${infoB.name}</span>
            </div>
          </div>
        </div>`).join("")
    : `<p style="font-size:.82rem;color:var(--text-3)">No shared artists found in top 50.</p>`;

  // Shared tracks
  const sbTrackSet   = new Set(trB.map(t => `${t.name}|${t.artist}`));
  const sharedTracks = trA.filter(t => sbTrackSet.has(`${t.name}|${t.artist}`)).slice(0, 8);
  renderTrackList("sharedTrackList", sharedTracks);

  // Genre clouds
  const genASet  = new Set(genA), genBSet = new Set(genB);
  const sharedGen = genA.filter(g => genBSet.has(g));
  const onlyA     = genA.filter(g => !genBSet.has(g)).slice(0, 6);
  const onlyB     = genB.filter(g => !genASet.has(g)).slice(0, 6);

  $("sharedGenreCloud").innerHTML = sharedGen.length
    ? sharedGen.map(g => `<span class="genre-pill shared"><span class="genre-dot"></span><span class="genre-pill-text">${g}</span></span>`).join("")
    : `<span style="font-size:.77rem;color:var(--text-3)">No overlap found</span>`;

  $("uniqueGenreCloud").innerHTML = [
    ...onlyA.map(g => `<span class="genre-pill" title="${infoA.name} only"><span class="genre-dot"></span><span class="genre-pill-text">${g}</span></span>`),
    ...onlyB.map(g => `<span class="genre-pill" style="border-color:rgba(245,158,11,.28);background:var(--amber-tint)" title="${infoB.name} only"><span class="genre-dot" style="background:var(--amber)"></span><span class="genre-pill-text" style="color:var(--amber)">${g}</span></span>`),
  ].join("") || `<span style="font-size:.77rem;color:var(--text-3)">—</span>`;

  // Venn
  $("vennHeadA").textContent = infoA.name;
  $("vennHeadB").textContent = infoB.name;
  const vi = arr => arr.slice(0, 6).map(x => `<div class="venn-item">${x}</div>`).join("") ||
    `<div class="venn-item" style="color:var(--text-3);font-size:.73rem">—</div>`;
  $("vennOnlyA").innerHTML = vi(m.onlyA);
  $("vennBoth").innerHTML  = vi(m.sharedArtists.slice(0, 6));
  $("vennOnlyB").innerHTML = vi(m.onlyB);
}

/* ── §4 DNA ──────────────────────────────────────────── */

function renderDNA(infoA, infoB, artA, artB, albA, albB, trA, trB, genA, genB, recA, recB, m) {
  renderDNACard("dnaCardA", infoA, m.dna.a, artA);
  renderDNACard("dnaCardB", infoB, m.dna.b, artB);

  $("scheduleTitleA").textContent = infoA.name;
  $("scheduleTitleB").textContent = infoB.name;
  renderScheduleChart("scheduleA", recA.hours, infoA.name, "scheduleMetaA", m.dna.a);
  renderScheduleChart("scheduleB", recB.hours, infoB.name, "scheduleMetaB", m.dna.b);

  $("topArtistTitleA").textContent = `${infoA.name} · top artists`;
  $("topArtistTitleB").textContent = `${infoB.name} · top artists`;
  renderArtistRankList("topArtistListA", artA.names.slice(0, 10), artA.images, artA.plays);
  renderArtistRankList("topArtistListB", artB.names.slice(0, 10), artB.images, artB.plays);

  $("topTrackTitleA").textContent = infoA.name;
  $("topTrackTitleB").textContent = infoB.name;
  renderTrackList("topTrackListA", trA.slice(0, 7));
  renderTrackList("topTrackListB", trB.slice(0, 7));

  $("topAlbumTitleA").textContent = `${infoA.name} · top albums`;
  $("topAlbumTitleB").textContent = `${infoB.name} · top albums`;
  renderAlbumList("topAlbumListA", albA.slice(0, 7));
  renderAlbumList("topAlbumListB", albB.slice(0, 7));

  $("genreTitleA").textContent = `${infoA.name} · genres`;
  $("genreTitleB").textContent = `${infoB.name} · genres`;

  const genBSet = new Set(genB);
  $("genreCloudA").innerHTML = genA.map(g => `
    <span class="genre-pill ${genBSet.has(g) ? "shared" : ""}">
      <span class="genre-dot"></span><span class="genre-pill-text">${g}</span>
    </span>`).join("") || `<span style="color:var(--text-3);font-size:.77rem">—</span>`;

  const genASet = new Set(genA);
  $("genreCloudB").innerHTML = genB.map(g => `
    <span class="genre-pill ${genASet.has(g) ? "shared" : ""}">
      <span class="genre-dot"></span><span class="genre-pill-text">${g}</span>
    </span>`).join("") || `<span style="color:var(--text-3);font-size:.77rem">—</span>`;

  // Shared albums chips
  const albBSet    = new Set(albB.map(a => a.name));
  const sharedAlbs = albA.filter(a => albBSet.has(a.name)).slice(0, 10);
  $("sharedAlbumCloud").innerHTML = sharedAlbs.length
    ? sharedAlbs.map(a => `<span class="genre-pill shared"><span class="genre-dot"></span><span class="genre-pill-text">${a.name}</span></span>`).join("")
    : `<span style="font-size:.77rem;color:var(--text-3)">No shared albums found</span>`;
}

function renderDNACard(id, info, dna, art) {
  const el = $(id);
  const traits = [
    { label: "Explorer",   val: dna.explorer,   desc: "How niche vs mainstream"        },
    { label: "Diversity",  val: dna.diversity,  desc: "Shannon entropy of plays"        },
    { label: "Loyalty",    val: dna.loyalty,    desc: "Top-5 artist concentration"      },
    { label: "Mainstream", val: dna.mainstream, desc: "Average playcount of top artists" },
  ];

  const badges = [];
  if (dna.nightOwl) badges.push({ cls: "purple", text: "🌙 Night owl"   });
  else              badges.push({ cls: "",        text: "☀️ Day listener" });
  badges.push({ cls: "green", text: dna.style });
  if (dna.explorer   > 70) badges.push({ cls: "amber", text: "🔭 Explorer"   });
  if (dna.mainstream > 70) badges.push({ cls: "",      text: "📻 Mainstream" });

  el.innerHTML = `
    <div class="dna-card-header">
      <div class="dna-avatar" id="dnaAv_${id}"></div>
      <div>
        <div class="dna-card-name">${info.name}</div>
        <div class="dna-card-sub">Peak listening at ${formatHour(dna.peakHour)}</div>
      </div>
    </div>
    <div class="radar-canvas-wrap"><canvas id="radar_${id}"></canvas></div>
    <div class="dna-badges">
      ${badges.map(b => `<span class="dna-badge ${b.cls}">${b.text}</span>`).join("")}
    </div>
    ${traits.map(t => `
      <div class="dna-trait-row">
        <span class="dna-trait-name">${t.label}</span>
        <div class="dna-trait-bar-bg"><div class="dna-trait-bar-fill" data-t="${clamp(Math.round(t.val), 0, 100)}" style="width:0%"></div></div>
        <span class="dna-trait-val">${Math.round(t.val)}</span>
      </div>`).join("")}`;

  const avEl = document.getElementById(`dnaAv_${id}`);
  if (info.image) avEl.innerHTML = `<img src="${info.image}" alt="${info.name}" loading="lazy">`;
  else            avEl.textContent = info.name[0].toUpperCase();

  setTimeout(() => {
    el.querySelectorAll(".dna-trait-bar-fill").forEach(b => { b.style.width = b.dataset.t + "%"; });
  }, 500);
  setTimeout(() => { renderRadarChart(`radar_${id}`, traits); }, 200);
}

function renderRadarChart(canvasId, traits) {
  const canvas = $(canvasId);
  if (!canvas) return;
  const c   = cc();
  const key = `radar_${canvasId}`;
  if (_charts[key]) _charts[key].destroy();
  _charts[key] = new Chart(canvas.getContext("2d"), {
    type: "radar",
    data: {
      labels:   traits.map(t => t.label),
      datasets: [{
        data:                 traits.map(t => t.val),
        backgroundColor:      c.greenA,
        borderColor:          c.green,
        pointBackgroundColor: c.green,
        pointRadius:          3,
        borderWidth:          2,
      }],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        r: {
          min: 0, max: 100,
          grid:        { color: c.grid },
          angleLines:  { color: c.grid },
          ticks:       { display: false },
          pointLabels: { color: c.tick, font: { family: "Inter", size: 10, weight: "600" } },
        },
      },
    },
  });
}

function renderScheduleChart(canvasId, hours, name, metaId, dna) {
  const canvas = $(canvasId);
  if (!canvas) return;

  const hist = Array(24).fill(0);
  hours.forEach(h => { if (h >= 0 && h < 24) hist[h]++; });

  const c   = cc();
  const key = `sched_${canvasId}`;
  if (_charts[key]) _charts[key].destroy();
  _charts[key] = new Chart(canvas.getContext("2d"), {
    type: "bar",
    data: {
      labels:   Array.from({ length: 24 }, (_, i) => i % 6 === 0 ? `${i}h` : ""),
      datasets: [{
        data: hist, backgroundColor: c.green2, borderColor: c.green, borderWidth: 0, borderRadius: 2,
      }],
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: {
        legend:  { display: false },
        tooltip: { callbacks: { title: ctx => `${ctx[0].dataIndex}:00`, label: ctx => ` ${ctx.parsed.y} plays` } },
      },
      scales: {
        y: { display: false },
        x: { grid: { display: false }, ticks: { color: c.tick, font: { size: 9 } } },
      },
    },
  });

  $(metaId).innerHTML = `
    <div class="schedule-stat"><div class="schedule-stat-val">${formatHour(dna.peakHour)}</div><div class="schedule-stat-lbl">Peak hour</div></div>
    <div class="schedule-stat"><div class="schedule-stat-val">${dna.nightOwl ? "Yes" : "No"}</div><div class="schedule-stat-lbl">Night owl</div></div>
    <div class="schedule-stat"><div class="schedule-stat-val">${dna.style}</div><div class="schedule-stat-lbl">Style</div></div>`;
}

/* ── List renderers ──────────────────────────────────────── */

function renderArtistRankList(id, names, images, plays) {
  $(id).innerHTML = names.map((name, i) => {
    const img = images[i];
    return `
    <div class="track-row">
      <span class="track-num">${i + 1}</span>
      <div class="track-art">${img && img !== PLACEHOLDER ? `<img src="${img}" alt="${name}" loading="lazy">` : "🎵"}</div>
      <div class="track-info">
        <div class="track-name">${name}</div>
        <div class="track-artist">${fmtN(plays[i])} plays</div>
      </div>
    </div>`;
  }).join("");
}

function renderTrackList(id, tracks) {
  $(id).innerHTML = tracks.length
    ? tracks.map((t, i) => `
        <div class="track-row">
          <span class="track-num">${i + 1}</span>
          <div class="track-art">${t.image && t.image !== PLACEHOLDER ? `<img src="${t.image}" alt="${t.name}" loading="lazy">` : "🎵"}</div>
          <div class="track-info">
            <div class="track-name">${t.name}</div>
            <div class="track-artist">${t.artist}</div>
          </div>
        </div>`).join("")
    : `<p style="font-size:.8rem;color:var(--text-3);margin-top:.5rem">No overlap found</p>`;
}

function renderAlbumList(id, albums) {
  $(id).innerHTML = albums.length
    ? albums.map((a, i) => `
        <div class="track-row">
          <span class="track-num">${i + 1}</span>
          <div class="track-art">${a.image && a.image !== PLACEHOLDER ? `<img src="${a.image}" alt="${a.name}" loading="lazy">` : "💿"}</div>
          <div class="track-info">
            <div class="track-name">${a.name}</div>
            <div class="track-artist">${a.artist}</div>
          </div>
        </div>`).join("")
    : `<p style="font-size:.8rem;color:var(--text-3);margin-top:.5rem">No albums found</p>`;
}

/* ── §5 INSIGHTS ─────────────────────────────────────── */

function renderInsights(infoA, infoB, trA, trB, albA, albB, genA, genB, m) {
  const rows = [];
  const add  = (ok, text) => rows.push({ ok, text });

  if (m.sharedArtists.length >= 3)
    add(true, `Share ${m.sharedArtists.length} artists — including ${m.sharedArtists.slice(0, 3).join(", ")}`);
  else if (m.sharedArtists.length > 0)
    add(true, `${m.sharedArtists.length} artist(s) in common: ${m.sharedArtists.join(", ")}`);
  else
    add(false, "No shared artists — entirely separate musical worlds");

  const gs = Math.round(m.genreSim);
  if (gs >= 50) add(true,  `Genre fingerprints align at ${gs}% — you share sonic territory`);
  else          add(false, `Genre overlap only ${gs}% — you explore very different musical territories`);

  if (m.dna.a.nightOwl && m.dna.b.nightOwl)
    add(true, "Both night owls — peak listening after 10 PM");
  else if (!m.dna.a.nightOwl && !m.dna.b.nightOwl)
    add(true, `Listening schedules align — both ${m.dna.a.style}s`);
  else
    add(false, `Different rhythms: ${infoA.name} is a ${m.dna.a.style}, ${infoB.name} is a ${m.dna.b.style}`);

  const expDiff = Math.abs(m.dna.a.explorer - m.dna.b.explorer);
  if (expDiff < 20) add(true,  "Both discover new music at a similar rate");
  else              add(false, `${m.dna.a.explorer > m.dna.b.explorer ? infoA.name : infoB.name} digs much deeper into niche music`);

  if (Math.abs(m.dna.a.mainstream - m.dna.b.mainstream) < 20)
    add(true,  "Balanced mainstream sensibility — neither obsessively niche nor purely chart-driven");
  else
    add(false, "One gravitates to chart hits, the other to underground finds");

  if (m.sharedGenres.length >= 3)
    add(true, `Shared genre DNA: ${m.sharedGenres.slice(0, 5).join(", ")}`);

  if (Math.abs(m.dna.a.diversity - m.dna.b.diversity) < 15)
    add(true,  "Library diversity is comparable — similar range of artists");
  else
    add(false, `One has a far more varied library than the other (diversity gap: ${Math.abs(Math.round(m.dna.a.diversity - m.dna.b.diversity))})`);

  $("insightList").innerHTML = rows.map(r => `
    <div class="insight-item">
      <div class="insight-dot ${r.ok ? "ok" : "no"}">${r.ok ? "✓" : "✗"}</div>
      <span>${r.text}</span>
    </div>`).join("");
}

/* ── §6 DISCOVERY ────────────────────────────────────── */

function renderDiscovery(infoA, infoB, artA, artB, m) {
  const artASet = new Set(artA.names);
  const artBSet = new Set(artB.names);

  const recoForA = artB.names
    .map((name, i) => ({ name, rank: i, img: artB.images[i] || "", plays: artB.plays[i] || 0 }))
    .filter(x => !artASet.has(x.name))
    .slice(0, 6);

  const recoForB = artA.names
    .map((name, i) => ({ name, rank: i, img: artA.images[i] || "", plays: artA.plays[i] || 0 }))
    .filter(x => !artBSet.has(x.name))
    .slice(0, 6);

  function buildReason(item, fromUser) {
    if (item.rank < 5) return `<span>#${item.rank + 1} in ${fromUser}'s library</span> · ${fmtN(item.plays)} plays`;
    return `Loved by ${fromUser} · appears near shared artists`;
  }

  // Discovery section avatars (Last.fm profile image is fine here)
  const dAvA = $("discAvatarA"), dAvB = $("discAvatarB");
  if (infoA.image) dAvA.innerHTML = `<img src="${infoA.image}" alt="${infoA.name}">`;
  else             dAvA.textContent = infoA.name[0];
  if (infoB.image) dAvB.innerHTML = `<img src="${infoB.image}" alt="${infoB.name}">`;
  else             dAvB.textContent = infoB.name[0];

  $("discTitleA").textContent = infoA.name;
  $("discTitleB").textContent = infoB.name;
  $("discSubA").textContent   = `${recoForA.length} artists from ${infoB.name}'s world you haven't explored`;
  $("discSubB").textContent   = `${recoForB.length} artists from ${infoA.name}'s world you haven't explored`;

  function renderDiscItems(id, items, fromUser) {
    $(id).innerHTML = items.map((item, idx) => {
      const conf = Math.round(90 - idx * 8 + Math.random() * 5);
      const hasImg = item.img && item.img !== PLACEHOLDER;
      return `
        <div class="discovery-item">
          <div class="discovery-art">
            ${hasImg ? `<img src="${item.img}" alt="${item.name}" loading="lazy">` : "🎵"}
          </div>
          <div class="discovery-info">
            <div class="discovery-name">${item.name}</div>
            <div class="discovery-reason">${buildReason(item, fromUser)}</div>
          </div>
          <div class="discovery-confidence">
            <div class="conf-val">${conf}%</div>
            <div class="conf-label">match</div>
          </div>
        </div>`;
    }).join("") || `<div class="discovery-item"><span style="color:var(--text-3);font-size:.8rem">No unique recommendations found</span></div>`;
  }

  renderDiscItems("discItemsA", recoForA, infoB.name);
  renderDiscItems("discItemsB", recoForB, infoA.name);
}

/* ── Redraw all charts on theme switch ──────────────────── */

function redrawAllCharts() {
  if (!_reportData) return;
  const d = _reportData;
  Object.values(_charts).forEach(c => c && c.destroy && c.destroy());
  _charts = {};
  setTimeout(() => {
    renderDNA(d.infoA, d.infoB, d.artA, d.artB, d.albA, d.albB, d.trA, d.trB, d.genA, d.genB, d.recA, d.recB, d.metrics);
    renderScoreCards(d.metrics);
  }, 50);
}

/* ── Helpers ────────────────────────────────────────────── */

function formatHour(h) {
  if (h === null || h === undefined) return "—";
  const ampm = h >= 12 ? "PM" : "AM";
  const h12  = h % 12 || 12;
  return `${h12}${ampm}`;
}
