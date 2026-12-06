/* Konfigurasi "Pasar Kripto Hari Ini".
 *
 * Aplikasi ini bekerja SEPENUHNYA dengan endpoint publik CoinGecko tanpa kunci
 * API — cocok untuk development dan untuk demo.
 *
 * Dua endpoint CoinGecko onchain (/onchain/networks/solana/pools dan
 * /onchain/networks/solana/tokens/{address}/pools) mengembalikan 401 tanpa
 * kunci, jadi aplikasi memakai GeckoTerminal (api.geckoterminal.com, gratis,
 * tanpa kunci) sebagai pengganti untuk dua bagian itu. Lihat README.md bagian
 * "How CoinGecko API is used".
 *
 * KUNCI API ANALYST: jangan pernah menulis kunci di file ini atau di repo.
 * Saat deploy nanti, kunci ditempel oleh pemiliknya ke pengaturan hosting
 * (environment variable) dan dipakai lewat proxy server-side. Kalau suatu
 * saat proxy itu ada, isi COINGECKO_API_KEY di bawah lewat file
 * config.local.js (sudah masuk .gitignore) — JANGAN commit file itu.
 */
const CONFIG = {
  COINGECKO_BASE: "https://api.coingecko.com/api/v3",
  GECKOTERMINAL_BASE: "https://api.geckoterminal.com/api/v2",
  // Dibiarkan kosong selama development. Lihat komentar di atas.
  COINGECKO_API_KEY: "",
  // Kunci Analyst adalah kunci Pro (header x-cg-pro-api-key, host
  // pro-api.coingecko.com) — hanya dipakai lewat proxy saat deploy.
  COINGECKO_PRO_BASE: "https://pro-api.coingecko.com/api/v3",
  REFRESH_MS: 5 * 60 * 1000, // muat ulang otomatis tiap 5 menit
};
