"use strict";
/* Pasar Kripto Hari Ini — semua angka dari CoinGecko API (publik, tanpa kunci)
 * dan GeckoTerminal sebagai pengganti untuk dua endpoint onchain yang butuh
 * kunci. Lihat README.md bagian "How CoinGecko API is used". */

const $ = (s) => document.querySelector(s);
const CG_BASE = () => (CONFIG.COINGECKO_API_KEY ? CONFIG.COINGECKO_PRO_BASE : CONFIG.COINGECKO_BASE);
const CG_HEADERS = () => (CONFIG.COINGECKO_API_KEY ? { "x-cg-pro-api-key": CONFIG.COINGECKO_API_KEY } : {});
const GT = CONFIG.GECKOTERMINAL_BASE;

/* ---------- util ---------- */
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function fmtNum(n, digits = 0) {
  if (n === null || n === undefined || isNaN(n)) return "—";
  return Number(n).toLocaleString("id-ID", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}
function fmtUSD(n) {
  if (n === null || n === undefined || isNaN(n)) return "—";
  const v = Number(n);
  const d = v >= 1000 ? 2 : v >= 1 ? 2 : v >= 0.01 ? 4 : 6;
  return "$" + v.toLocaleString("id-ID", { minimumFractionDigits: d, maximumFractionDigits: d });
}
function fmtUSDCompact(n) {
  if (n === null || n === undefined || isNaN(n)) return "—";
  const v = Number(n);
  if (v >= 1e12) return "US$" + (v / 1e12).toLocaleString("id-ID", { maximumFractionDigits: 2 }) + " T";
  if (v >= 1e9) return "US$" + (v / 1e9).toLocaleString("id-ID", { maximumFractionDigits: 2 }) + " M";
  if (v >= 1e6) return "US$" + (v / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 2 }) + " jt";
  return "US$" + fmtNum(v);
}
function fmtPct(n) {
  if (n === null || n === undefined || isNaN(n)) return "—";
  const v = Number(n);
  const cls = v > 0 ? "up" : v < 0 ? "down" : "";
  const sign = v > 0 ? "+" : "";
  return `<span class="pct ${cls}">${sign}${v.toLocaleString("id-ID", { maximumFractionDigits: 2 })}%</span>`;
}
function timeAgo(iso) {
  if (!iso) return "—";
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "baru saja";
  if (m < 60) return m + " menit lalu";
  const h = Math.floor(m / 60);
  if (h < 24) return h + " jam lalu";
  const d = Math.floor(h / 24);
  return d + " hari lalu";
}
function jakartaTime(d = new Date()) {
  return d.toLocaleString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit", second: "2-digit" }) + " WIB";
}

/* ---------- cache data terakhir (localStorage) + retry saat 429 ---------- */
/* Paket Demo CoinGecko dibatasi 5–15 panggilan/menit, dan IP HP (CGNAT)
 * dipakai bersama banyak pengguna lain — jadi 429 bisa kena walau baru
 * membuka sekali. Dua pertahanan: (1) tiap 429 dicoba ulang 2x dengan
 * jeda 4 lalu 8 detik; (2) data terakhir yang berhasil dimuat disimpan
 * di localStorage, dan dipakai sebagai pengganti saat semua percobaan
 * gagal — jadi halaman tetap menampilkan data, bukan kosong. Setelah
 * satu 429, panggilan lain tidak menembak jaringan selama 1 menit
 * (langsung pakai cache) supaya kuota tidak makin habis. */
const PKHI_CACHE_PREFIX = "pkhi:cache:";
let servedStale = false;
let rateLimitedUntil = 0;
function cacheGet(url) {
  try {
    const raw = localStorage.getItem(PKHI_CACHE_PREFIX + url);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) { return null; }
}
function cachePut(url, data) {
  try { localStorage.setItem(PKHI_CACHE_PREFIX + url, JSON.stringify({ t: Date.now(), data })); } catch (e) { /* penyimpanan penuh / mode privat: abaikan */ }
}

async function fetchJSON(url, headers = {}) {
  const isCG = url.startsWith(CG_BASE()); // jendela 429 hanya untuk CoinGecko, bukan GeckoTerminal
  if (isCG && Date.now() < rateLimitedUntil) {
    const cached = cacheGet(url);
    if (cached && cached.data !== undefined) { servedStale = true; return cached.data; }
    const err = new Error("HTTP 429");
    err.status = 429;
    throw err;
  }
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await sleep(4000 * attempt); // jeda 4 dtk, lalu 8 dtk
    try {
      const res = await fetch(url, { headers });
      if (!res.ok) {
        const err = new Error("HTTP " + res.status);
        err.status = res.status;
        throw err;
      }
      const data = await res.json();
      if (isCG) rateLimitedUntil = 0; // kuota pulih — endpoint berikut boleh menembak lagi
      cachePut(url, data);
      return data;
    } catch (e) {
      lastErr = e;
      if (!e || e.status !== 429) break; // hanya 429 yang dicoba ulang
      if (isCG) rateLimitedUntil = Date.now() + 60000;
    }
  }
  const cached = cacheGet(url);
  if (cached && cached.data !== undefined) {
    servedStale = true;
    return cached.data;
  }
  throw lastErr;
}
function rateLimitMessage(err) {
  if (err && err.status === 429) return "CoinGecko membatasi permintaan (terlalu sering). Tunggu sebentar lalu tekan Muat Ulang.";
  if (err && err.status === 401) return "Endpoint ini butuh kunci API — akan aktif setelah deploy dengan kunci.";
  return "Gagal memuat data. Periksa koneksi lalu tekan Muat Ulang.";
}
function setListLoading(el, text = "Memuat…") { el.innerHTML = `<li class="loading">${esc(text)}</li>`; }
function setBoxLoading(el, text = "Memuat…") { el.innerHTML = `<p class="loading">${esc(text)}</p>`; }

/* ---------- grafik (canvas, tanpa library) ---------- */
function drawChart(canvas, points) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth || 600, h = 180;
  canvas.width = w * dpr; canvas.height = h * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);
  if (!points || points.length < 2) {
    ctx.fillStyle = "#9aa7b8"; ctx.font = "13px sans-serif";
    ctx.fillText("Data grafik belum cukup.", 12, h / 2);
    return;
  }
  const vals = points.map((p) => p[1]);
  let min = Math.min(...vals), max = Math.max(...vals);
  if (min === max) { min -= 1; max += 1; }
  const pad = (max - min) * 0.08; min -= pad; max += pad;
  const X = (i) => 8 + (i * (w - 16)) / (points.length - 1);
  const Y = (v) => h - 14 - ((v - min) / (max - min)) * (h - 28);
  // area
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "rgba(88,166,255,0.35)");
  grad.addColorStop(1, "rgba(88,166,255,0)");
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(X(i), Y(p[1])) : ctx.lineTo(X(i), Y(p[1]))));
  ctx.lineTo(X(points.length - 1), h - 8); ctx.lineTo(X(0), h - 8); ctx.closePath();
  ctx.fillStyle = grad; ctx.fill();
  // garis
  ctx.beginPath();
  points.forEach((p, i) => (i === 0 ? ctx.moveTo(X(i), Y(p[1])) : ctx.lineTo(X(i), Y(p[1]))));
  ctx.strokeStyle = "#58a6ff"; ctx.lineWidth = 2; ctx.stroke();
  // titik akhir
  const last = points[points.length - 1];
  ctx.beginPath(); ctx.arc(X(points.length - 1), Y(last[1]), 3.5, 0, Math.PI * 2);
  ctx.fillStyle = "#ffc93c"; ctx.fill();
  ctx.fillStyle = "#9aa7b8"; ctx.font = "11px sans-serif";
  ctx.fillText(fmtUSD(max), 8, 12);
  ctx.fillText(fmtUSD(min), 8, h - 4);
}

/* ---------- (a) Pasar hari ini ---------- */
async function loadGlobal() {
  try {
    const j = await fetchJSON(CG_BASE() + "/global", CG_HEADERS());
    const d = j.data;
    $("#statMcap").textContent = fmtUSDCompact(d.total_market_cap.usd);
    const chg = d.market_cap_change_percentage_24h_usd;
    $("#statMcapChange").innerHTML = chg === undefined ? "perubahan 24 jam tidak tersedia" : "24 jam: " + fmtPct(chg);
    $("#statBtcDom").textContent = Number(d.market_cap_percentage.btc).toLocaleString("id-ID", { maximumFractionDigits: 2 }) + "%";
    $("#statActive").textContent = fmtNum(d.active_cryptocurrencies);
    $("#statMarkets").textContent = fmtNum(d.markets) + " bursa terdaftar";
  } catch (e) {
    $("#statMcap").textContent = "—";
    showGlobalError(rateLimitMessage(e));
  }
}

/* Cache 250 koin teratas dari /coins/markets — dipakai pencarian token
 * tanpa panggilan API tambahan. */
let marketsCache = [];

async function loadMarkets() {
  try {
    const arr = await fetchJSON(
      CG_BASE() + "/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=1&price_change_percentage=24h&sparkline=true",
      CG_HEADERS()
    );
    marketsCache = arr;
    const withChange = arr.filter((c) => typeof c.price_change_percentage_24h === "number");
    const gainers = [...withChange].sort((a, b) => b.price_change_percentage_24h - a.price_change_percentage_24h).slice(0, 5);
    const losers = [...withChange].sort((a, b) => a.price_change_percentage_24h - b.price_change_percentage_24h).slice(0, 5);
    renderCoinList($("#gainers"), gainers);
    renderCoinList($("#losers"), losers);
    renderTop10(arr.slice(0, 10));
  } catch (e) {
    $("#gainers").innerHTML = `<li class="loading">${esc(rateLimitMessage(e))}</li>`;
    $("#losers").innerHTML = `<li class="loading">${esc(rateLimitMessage(e))}</li>`;
    $("#top10").innerHTML = `<tr><td colspan="7" class="loading">${esc(rateLimitMessage(e))}</td></tr>`;
  }
}

function renderCoinList(el, coins) {
  el.innerHTML = coins.map((c) => `
    <li data-coin="${esc(c.id)}">
      <img src="${esc(c.image)}" alt="" loading="lazy">
      <span class="coin-name"><b>${esc(c.name)}</b><small>${esc(c.symbol.toUpperCase())} · Rank #${c.market_cap_rank ?? "—"}</small></span>
      <span class="coin-price"><b>${fmtUSD(c.current_price)}</b>${fmtPct(c.price_change_percentage_24h)}</span>
    </li>`).join("");
}

/* ---------- sparkline 7 hari (SVG inline, tanpa library) ---------- */
function sparklineSVG(prices, change24h) {
  if (!prices || prices.length < 2) return `<span class="spark-empty">—</span>`;
  const vals = prices.filter((v) => typeof v === "number" && isFinite(v));
  if (vals.length < 2) return `<span class="spark-empty">—</span>`;
  const W = 90, H = 28, PAD = 2;
  let min = Math.min(...vals), max = Math.max(...vals);
  if (min === max) { min -= 1; max += 1; }
  const X = (i) => (PAD + (i * (W - PAD * 2)) / (vals.length - 1)).toFixed(1);
  const Y = (v) => (H - PAD - ((v - min) / (max - min)) * (H - PAD * 2)).toFixed(1);
  const points = vals.map((v, i) => X(i) + "," + Y(v)).join(" ");
  const up = typeof change24h === "number" ? change24h >= 0 : vals[vals.length - 1] >= vals[0];
  const color = up ? "#3fb950" : "#f85149";
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Grafik harga 7 hari"><polyline points="${points}" fill="none" stroke="${color}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

function renderTop10(coins) {
  $("#top10").innerHTML = coins.map((c) => `
    <tr data-coin="${esc(c.id)}">
      <td>${c.market_cap_rank ?? "—"}</td>
      <td><img src="${esc(c.image)}" alt="" loading="lazy">${esc(c.name)} <small style="color:var(--muted)">${esc(c.symbol.toUpperCase())}</small></td>
      <td>${fmtUSD(c.current_price)}</td>
      <td>${fmtPct(c.price_change_percentage_24h)}</td>
      <td class="spark-cell">${sparklineSVG(c.sparkline_in_7d && c.sparkline_in_7d.price, c.price_change_percentage_24h)}</td>
      <td>${fmtUSDCompact(c.market_cap)}</td>
      <td>${fmtUSDCompact(c.total_volume)}</td>
    </tr>`).join("");
}

async function loadTrending() {
  try {
    const j = await fetchJSON(CG_BASE() + "/search/trending", CG_HEADERS());
    const coins = j.coins.slice(0, 7).map((c) => c.item);
    $("#trending").innerHTML = coins.map((c, i) => {
      const pct = c.data && c.data.price_change_percentage_24h ? c.data.price_change_percentage_24h.usd : null;
      const price = c.data ? c.data.price : null;
      return `
      <li data-coin="${esc(c.id)}">
        <span class="rank-badge">${i + 1}</span>
        <img src="${esc(c.small)}" alt="" loading="lazy">
        <span class="coin-name"><b>${esc(c.name)}</b><small>${esc(c.symbol)} · Rank #${c.market_cap_rank ?? "—"}</small></span>
        <span class="coin-price"><b>${price ? fmtUSD(price) : "—"}</b>${fmtPct(pct)}</span>
      </li>`;
    }).join("");
  } catch (e) {
    $("#trending").innerHTML = `<li class="loading">${esc(rateLimitMessage(e))}</li>`;
  }
}

/* ---------- pencarian token ---------- */
/* Urutan hemat kuota: (1) saring 250 koin teratas yang sudah dimuat — tanpa
 * panggilan API; (2) baru kalau tidak ketemu, satu panggilan ke /search
 * (endpoint publik, tanpa kunci), hasil per kata kunci di-cache. Klik hasil
 * membuka modal detail yang sama (harga, 24 jam, market cap, volume,
 * grafik 7 hari). */
const searchCache = new Map();
let searchSeq = 0;
let searchTimer = null;

function renderSearchRows(el, coins) {
  el.innerHTML = coins.map((c) => `
    <li data-coin="${esc(c.id)}">
      <img src="${esc(c.image || c.thumb || "")}" alt="" loading="lazy">
      <span class="coin-name"><b>${esc(c.name)}</b><small>${esc((c.symbol || "").toUpperCase())} · Rank #${c.market_cap_rank ?? "—"}</small></span>
      <span class="coin-price"><b>${c.current_price !== undefined ? fmtUSD(c.current_price) : "—"}</b>${c.price_change_percentage_24h !== undefined ? fmtPct(c.price_change_percentage_24h) : ""}</span>
    </li>`).join("");
}

async function runSearch(query, seq) {
  const statusEl = $("#searchStatus");
  const resultsEl = $("#searchResults");
  if (searchCache.has(query)) {
    const cached = searchCache.get(query);
    if (seq !== searchSeq) return;
    if (cached.length) {
      renderSearchRows(resultsEl, cached);
      statusEl.textContent = cached.length + " hasil pencarian CoinGecko — klik untuk detail.";
    } else {
      resultsEl.innerHTML = "";
      statusEl.textContent = "Tidak ditemukan. Coba nama atau simbol lain.";
    }
    return;
  }
  statusEl.textContent = "Mencari di CoinGecko…";
  try {
    const j = await fetchJSON(CG_BASE() + "/search?query=" + encodeURIComponent(query), CG_HEADERS());
    if (seq !== searchSeq) return; // hasil basi — user sudah mengetik lain
    const coins = (j.coins || []).slice(0, 8);
    searchCache.set(query, coins);
    if (coins.length) {
      renderSearchRows(resultsEl, coins);
      statusEl.textContent = coins.length + " hasil pencarian CoinGecko — klik untuk detail.";
    } else {
      resultsEl.innerHTML = "";
      statusEl.textContent = "Tidak ditemukan. Coba nama atau simbol lain.";
    }
  } catch (e) {
    if (seq !== searchSeq) return;
    resultsEl.innerHTML = "";
    statusEl.textContent = rateLimitMessage(e);
  }
}

function onSearchInput() {
  const input = $("#searchInput");
  const q = input.value.trim().toLowerCase();
  const clearBtn = $("#searchClear");
  clearBtn.classList.toggle("hidden", !input.value);
  clearTimeout(searchTimer);
  const seq = ++searchSeq;
  const resultsEl = $("#searchResults");
  const statusEl = $("#searchStatus");
  if (q.length < 2) {
    resultsEl.innerHTML = "";
    statusEl.textContent = q.length === 1 ? "Ketik minimal 2 huruf." : "";
    return;
  }
  // 1) Saring cache lokal dulu — instan, tanpa panggilan API.
  const local = marketsCache.filter((c) =>
    c.name.toLowerCase().includes(q) || c.symbol.toLowerCase().includes(q)
  ).slice(0, 8);
  if (local.length) {
    renderSearchRows(resultsEl, local);
    statusEl.textContent = local.length + " hasil dari 250 koin teratas — klik untuk detail.";
    return;
  }
  // Cache pasar belum dimuat (mis. /coins/markets gagal): jangan tebak,
  // langsung cari ke CoinGecko. Kalau cache ada tapi kosong hasil, sama.
  resultsEl.innerHTML = "";
  searchTimer = setTimeout(() => runSearch(q, seq), 400);
}

$("#searchInput").addEventListener("input", onSearchInput);
$("#searchClear").addEventListener("click", () => {
  $("#searchInput").value = "";
  $("#searchResults").innerHTML = "";
  $("#searchStatus").textContent = "";
  $("#searchClear").classList.add("hidden");
  $("#searchInput").focus();
});

/* ---------- (b) Solana hari ini ---------- */
function dexMaps(included = []) {
  const dex = {}, tok = {};
  for (const it of included) {
    if (it.type === "dex") dex[it.id] = it.attributes.name;
    if (it.type === "token") tok[it.id] = it.attributes;
  }
  return { dex, tok };
}
/* Nama DEX dari id (dipakai saat respons CoinGecko tanpa `include`,
 * karena parameter `include` di endpoint onchain CoinGecko butuh kunci API). */
const DEX_NAMES = {
  raydium: "Raydium", orca: "Orca", meteora: "Meteora",
  pumpswap: "PumpSwap", pumpfun: "Pump.fun", jupiter: "Jupiter",
  lifinity: "Lifinity", aldrin: "Aldrin", saber: "Saber",
  fluxbeam: "FluxBeam", openbook: "OpenBook", raydium_clmm: "Raydium CLMM",
  orca_whirlpools: "Orca Whirlpools", meteora_dlmm: "Meteora DLMM",
};
function poolDexName(pool, maps) {
  const rel = pool.relationships && pool.relationships.dex && pool.relationships.dex.data;
  const id = rel ? rel.id : "";
  if (id && maps.dex[id]) return maps.dex[id];
  if (id && DEX_NAMES[id]) return DEX_NAMES[id];
  if (id) return id.charAt(0).toUpperCase() + id.slice(1);
  return "DEX";
}
function poolRowHTML(pool, maps, extra = "") {
  const a = pool.attributes;
  const baseId = pool.relationships?.base_token?.data?.id || "";
  const addr = baseId.replace(/^solana_/, "");
  const change = a.price_change_percentage ? a.price_change_percentage.h24 : null;
  const vol = a.volume_usd ? a.volume_usd.h24 : null;
  return `
  <div class="pool-row" data-token-addr="${esc(addr)}" data-token-name="${esc(a.name)}">
    <div class="pool-main">
      <b>${esc(a.name)}</b>
      <small>${esc(poolDexName(pool, maps))}${extra}</small>
    </div>
    <div class="pool-nums">
      <b>${fmtUSD(a.base_token_price_usd)}</b>
      <small>Vol 24 jam: ${vol ? fmtUSDCompact(vol) : "—"}</small>
    </div>
    <div class="pool-nums">${fmtPct(change)}</div>
  </div>`;
}

async function loadSolTrending() {
  try {
    // Tanpa `include`: parameter include di endpoint onchain CoinGecko butuh kunci API (401).
    const j = await fetchJSON(CG_BASE() + "/onchain/networks/solana/trending_pools", CG_HEADERS());
    const maps = dexMaps(j.included);
    $("#solTrending").innerHTML = j.data.slice(0, 5).map((p) => poolRowHTML(p, maps)).join("");
  } catch (e) {
    setBoxLoading($("#solTrending"), rateLimitMessage(e));
  }
}

async function loadSolBiggest() {
  try {
    const [p1, p2] = await Promise.all([
      fetchJSON(GT + "/networks/solana/pools?page=1&include=dex,base_token,quote_token"),
      fetchJSON(GT + "/networks/solana/pools?page=2&include=dex,base_token,quote_token"),
    ]);
    const maps = dexMaps([...(p1.included || []), ...(p2.included || [])]);
    const all = [...p1.data, ...p2.data];
    all.sort((a, b) => (parseFloat(b.attributes.volume_usd?.h24 || 0) - parseFloat(a.attributes.volume_usd?.h24 || 0)));
    $("#solBiggest").innerHTML = all.slice(0, 5).map((p) => poolRowHTML(p, maps)).join("");
  } catch (e) {
    setBoxLoading($("#solBiggest"), rateLimitMessage(e));
  }
}

async function loadSolNew() {
  try {
    // Tanpa `include`: parameter include di endpoint onchain CoinGecko butuh kunci API (401).
    const j = await fetchJSON(CG_BASE() + "/onchain/networks/solana/new_pools", CG_HEADERS());
    const maps = dexMaps(j.included);
    const pools = [...j.data].sort((a, b) => new Date(b.attributes.pool_created_at) - new Date(a.attributes.pool_created_at)).slice(0, 5);
    $("#solNew").innerHTML = pools.map((p) => poolRowHTML(p, maps, " · dibuat " + timeAgo(p.attributes.pool_created_at))).join("");
  } catch (e) {
    setBoxLoading($("#solNew"), rateLimitMessage(e));
  }
}

/* ---------- (c) Detail token ---------- */
function openModal() { $("#modal").classList.remove("hidden"); document.body.style.overflow = "hidden"; }
function closeModal() { $("#modal").classList.add("hidden"); document.body.style.overflow = ""; }
$("#modalClose").addEventListener("click", closeModal);
$("#modal").addEventListener("click", (e) => { if (e.target === $("#modal")) closeModal(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });

/* Grafik 7 hari dari data sparkline yang sudah dimuat (tanpa panggilan API).
 * Modal detail butuh grafik 7 hari; market_chart adalah panggilan CoinGecko
 * ke-6/7 tepat setelah halaman dimuat — sering kena 429 sehingga grafik
 * kosong ("Data grafik belum cukup"). Untuk 250 koin teratas, harga 7 hari
 * sudah ada di marketsCache (sparkline_in_7d), jadi pakai itu dulu.
 * drawChart hanya memakai harga (p[1]), jadi stempel waktu disintesis. */
function cachedSparkPoints(id) {
  const c = marketsCache.find((x) => x.id === id);
  const prices = c && c.sparkline_in_7d && c.sparkline_in_7d.price;
  if (!prices || prices.length < 2) return [];
  const vals = prices.filter((v) => typeof v === "number" && isFinite(v));
  if (vals.length < 2) return [];
  return vals.map((v, i) => [i, v]);
}

async function showMarketCoin(id) {
  openModal();
  $("#modalBody").innerHTML = `<p class="loading">Memuat detail…</p>`;
  try {
    const sparkPts = cachedSparkPoints(id);
    const [coin, chart] = await Promise.all([
      fetchJSON(CG_BASE() + "/coins/" + encodeURIComponent(id) + "?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false", CG_HEADERS()),
      sparkPts.length >= 2 ? Promise.resolve(null) : fetchJSON(CG_BASE() + "/coins/" + encodeURIComponent(id) + "/market_chart?vs_currency=usd&days=7", CG_HEADERS()).catch(() => null),
    ]);
    const md = coin.market_data;
    const pts = sparkPts.length >= 2 ? sparkPts : (chart && chart.prices ? chart.prices : []);
    $("#modalBody").innerHTML = `
      <div class="modal-head">
        <img src="${esc(coin.image.large || coin.image.small)}" alt="">
        <div><h2 id="modalTitle">${esc(coin.name)}</h2><small>${esc(coin.symbol.toUpperCase())} · Rank #${coin.market_cap_rank ?? "—"} · ${esc((coin.categories || []).slice(0, 2).join(", "))}</small></div>
      </div>
      <div class="detail-grid">
        <div class="detail-cell"><span>Harga</span><strong>${fmtUSD(md.current_price.usd)}</strong><small> ${fmtPct(md.price_change_percentage_24h)}</small></div>
        <div class="detail-cell"><span>Market Cap</span><strong>${fmtUSDCompact(md.market_cap.usd)}</strong></div>
        <div class="detail-cell"><span>Volume 24 jam</span><strong>${fmtUSDCompact(md.total_volume.usd)}</strong></div>
        <div class="detail-cell"><span>Tertinggi 24 jam</span><strong>${fmtUSD(md.high_24h.usd)}</strong></div>
        <div class="detail-cell"><span>Terendah 24 jam</span><strong>${fmtUSD(md.low_24h.usd)}</strong></div>
        <div class="detail-cell"><span>Suplai Beredar</span><strong>${fmtNum(md.circulating_supply)}</strong><small> ${esc(coin.symbol.toUpperCase())}</small></div>
      </div>
      <div class="chart-wrap"><canvas id="detailChart"></canvas><p class="chart-caption">Grafik harga 7 hari terakhir (USD) — CoinGecko</p></div>
      <p><a href="https://www.coingecko.com/en/coins/${esc(coin.id)}" target="_blank" rel="noopener">Lihat ${esc(coin.name)} di CoinGecko →</a></p>`;
    drawChart($("#detailChart"), pts);
  } catch (e) {
    $("#modalBody").innerHTML = `<p>${esc(rateLimitMessage(e))}</p>`;
  }
}

async function showOnchainToken(address, fallbackName) {
  openModal();
  $("#modalBody").innerHTML = `<p class="loading">Memuat detail…</p>`;
  try {
    // Coba CoinGecko dulu; kalau gagal (mis. batas rate limit), pakai GeckoTerminal.
    let j;
    try {
      j = await fetchJSON(CG_BASE() + "/onchain/networks/solana/tokens/" + encodeURIComponent(address), CG_HEADERS());
    } catch (e) {
      j = await fetchJSON(GT + "/networks/solana/tokens/" + encodeURIComponent(address));
    }
    const t = j.data.attributes;
    const name = t.name || fallbackName || "Token Solana";
    const symbol = t.symbol || "";
    // Pool teratas token ini (GeckoTerminal — endpoint CoinGecko-nya butuh kunci)
    let pools = [];
    try {
      const pj = await fetchJSON(GT + "/networks/solana/tokens/" + encodeURIComponent(address) + "/pools?page=1&include=dex,base_token,quote_token");
      pools = [...pj.data].sort((a, b) => parseFloat(b.attributes.volume_usd?.h24 || 0) - parseFloat(a.attributes.volume_usd?.h24 || 0)).slice(0, 5);
      var poolMaps = dexMaps(pj.included);
    } catch (e) { pools = []; }
    // Grafik: pakai sparkline yang sudah dimuat dulu (tanpa panggilan API),
    // lalu market_chart kalau token ini terdaftar di CoinGecko,
    // kalau tidak pakai OHLCV harian dari pool terbesarnya.
    let pts = [], chartNote = "";
    if (t.coingecko_coin_id) {
      const sparkPts = cachedSparkPoints(t.coingecko_coin_id);
      if (sparkPts.length >= 2) {
        pts = sparkPts;
        chartNote = "Grafik harga 7 hari terakhir (USD) — CoinGecko";
      } else {
        try {
          const ch = await fetchJSON(CG_BASE() + "/coins/" + encodeURIComponent(t.coingecko_coin_id) + "/market_chart?vs_currency=usd&days=7", CG_HEADERS());
          pts = ch.prices || [];
          chartNote = "Grafik harga 7 hari terakhir (USD) — CoinGecko";
        } catch (e) { /* jatuh ke OHLCV di bawah */ }
      }
    }
    if (!pts.length && pools.length) {
      try {
        const topAddr = pools[0].attributes.address;
        const oh = await fetchJSON(GT + "/networks/solana/pools/" + encodeURIComponent(topAddr) + "/ohlcv/day?aggregate=1&limit=30");
        pts = (oh.data.attributes.ohlcv_list || []).map((r) => [r[0] * 1000, r[4]]);
        chartNote = "Grafik harga penutupan harian, 30 hari terakhir (USD) — GeckoTerminal";
      } catch (e) { /* grafik kosong */ }
    }
    $("#modalBody").innerHTML = `
      <div class="modal-head">
        ${t.image_url ? `<img src="${esc(t.image_url)}" alt="">` : ""}
        <div><h2 id="modalTitle">${esc(name)}</h2><small>${esc(symbol)} · Token Solana · ${esc(address.slice(0, 6))}…${esc(address.slice(-4))}</small></div>
      </div>
      <div class="detail-grid">
        <div class="detail-cell"><span>Harga</span><strong>${fmtUSD(t.price_usd)}</strong></div>
        <div class="detail-cell"><span>FDV</span><strong>${fmtUSDCompact(t.fdv_usd)}</strong></div>
        <div class="detail-cell"><span>Reserve (USD)</span><strong>${fmtUSDCompact(t.total_reserve_in_usd)}</strong></div>
        <div class="detail-cell"><span>Desimal</span><strong>${t.decimals ?? "—"}</strong></div>
      </div>
      <div class="chart-wrap"><canvas id="detailChart"></canvas><p class="chart-caption">${esc(chartNote || "Grafik tidak tersedia untuk token ini.")}</p></div>
      <h3>Pool Teratas Token Ini</h3>
      ${pools.length ? pools.map((p) => {
        const a = p.attributes;
        return `<div class="mini-pool"><span>${esc(a.name)} <small>· ${esc(poolDexName(p, poolMaps))}</small></span><span><b>${fmtUSD(a.base_token_price_usd)}</b> <small>· Vol 24 jam ${a.volume_usd?.h24 ? fmtUSDCompact(a.volume_usd.h24) : "—"}</small></span></div>`;
      }).join("") : `<p class="loading">Pool token ini belum bisa dimuat.</p>`}
      <p><a href="https://www.geckoterminal.com/solana/tokens/${esc(address)}" target="_blank" rel="noopener">Lihat token di GeckoTerminal →</a></p>`;
    drawChart($("#detailChart"), pts);
  } catch (e) {
    $("#modalBody").innerHTML = `<p>${esc(rateLimitMessage(e))}</p>`;
  }
}

/* ---------- klik ---------- */
document.addEventListener("click", (e) => {
  const coinRow = e.target.closest("[data-coin]");
  if (coinRow) { showMarketCoin(coinRow.dataset.coin); return; }
  const poolRow = e.target.closest("[data-token-addr]");
  if (poolRow && poolRow.dataset.tokenAddr) {
    showOnchainToken(poolRow.dataset.tokenAddr, poolRow.dataset.tokenName);
  }
});

function showGlobalError(msg) {
  const el = $("#globalError");
  el.textContent = msg;
  el.classList.remove("hidden");
}

/* ---------- muat semua ---------- */
/* Panggilan ke api.coingecko.com dijeda bertahap: paket Demo gratis dibatasi
 * 5–15 panggilan/menit, dan IP bersama bisa membuat batas itu lebih ketat.
 * GeckoTerminal (host berbeda) boleh jalan paralel. */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function loadAll() {
  servedStale = false;
  $("#globalError").classList.add("hidden");
  const btn = $("#refreshBtn");
  btn.disabled = true; btn.textContent = "Memuat…";
  await loadGlobal();
  await sleep(600);
  await loadMarkets();
  await sleep(600);
  await loadTrending();
  await sleep(600);
  await loadSolTrending();
  await sleep(600);
  await loadSolNew();
  loadSolBiggest(); // GeckoTerminal, host berbeda — paralel, tanpa jeda
  $("#updatedAt").textContent = "Terakhir diperbarui " + jakartaTime();
  if (servedStale && $("#globalError").classList.contains("hidden")) {
    showGlobalError("Menampilkan data terakhir yang tersimpan — CoinGecko sedang membatasi permintaan. Tunggu sebentar lalu tekan Muat Ulang.");
  }
  btn.disabled = false; btn.textContent = "Muat Ulang";
}
$("#refreshBtn").addEventListener("click", loadAll);
loadAll();
setInterval(loadAll, CONFIG.REFRESH_MS);
