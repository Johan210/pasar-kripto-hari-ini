# Pasar Kripto Hari Ini

Aplikasi web berbahasa Indonesia yang menjawab: **kripto hari ini lagi apa?**

Satu halaman live dengan tiga bagian:

1. **Pasar Hari Ini** — total market cap, dominasi Bitcoin, top gainers & losers 24 jam, koin trending, dan top 10 berdasarkan market cap (dengan grafik mini 7 hari di tiap baris). Ada juga **pencarian token**: cari koin berdasarkan nama atau simbol, klik hasil untuk melihat detail.
2. **Solana Hari Ini** — pool Solana lagi trending, pool terbesar berdasarkan volume 24 jam, dan token baru di Solana (data onchain).
3. **Detail Token** — klik koin/pool mana pun untuk melihat harga, perubahan 24 jam, market cap, volume, dan grafik harga.

Dibuat untuk hackathon **Long Tail — CoinGecko × Superteam Earn**, track **Analytics, Data & Media**.

## Cara menjalankan

Buka `index.html` di browser, atau jalankan server statis apa pun, contoh:

```bash
python3 -m http.server 8000
# lalu buka http://localhost:8000
```

Tidak perlu build step, tidak perlu kunci API untuk development.

Salin `.env.example` ke `.env` bila deploy memakai kunci API (opsional,
hanya lewat proxy server-side — lihat bagian "Kunci API (saat deploy)").

Proyek ini dibangun baru selama hackathon (3–8 Des 2026) untuk track
Analytics, Data & Media. Video demo (1:21) yang memperlihatkan seluruh
bagian aplikasi: https://youtu.be/oVcEHOYdadk

## How CoinGecko API is used

Semua angka di aplikasi ini datang dari CoinGecko API (dan GeckoTerminal
untuk dua endpoint di bawah). Tidak ada data contoh — kalau sebuah endpoint
gagal, bagiannya menampilkan pesan error yang jujur, bukan angka palsu.

| Bagian aplikasi | Endpoint | Keterangan |
|---|---|---|
| Total market cap, dominasi BTC, aset aktif | `GET /api/v3/global` | Publik, tanpa kunci |
| Top 10 market cap + gainers/losers 24 jam | `GET /api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&price_change_percentage=24h&sparkline=true` | Publik, tanpa kunci. Gainers/losers dihitung di sisi klien dari 250 koin teratas. Parameter `sparkline=true` mengembalikan harga 7 hari per koin — dipakai untuk grafik mini di tabel top 10 (digambar sebagai SVG inline, tanpa library) |
| Pencarian token | — (tanpa panggilan tambahan) lalu `GET /api/v3/search?query={kata}` bila perlu | Pencarian pertama menyaring 250 koin yang sudah dimuat (instan, tanpa API). Hanya kalau tidak ketemu, aplikasi memanggil `/search` sekali per kata kunci (hasil di-cache, debounce 400 ms). Klik hasil membuka detail koin yang sama seperti klik di tabel |
| Koin trending | `GET /api/v3/search/trending` | Publik, tanpa kunci |
| Pool Solana trending | `GET /api/v3/onchain/networks/solana/trending_pools` | Publik, tanpa kunci — **tanpa parameter `include`**: `include` di endpoint onchain CoinGecko mengembalikan 401 tanpa kunci (diverifikasi 3 Des 2026). Nama DEX dipetakan dari id di `relationships.dex` |
| Token baru di Solana | `GET /api/v3/onchain/networks/solana/new_pools` | Publik, tanpa kunci — sama, tanpa parameter `include` (401 bila dipakai tanpa kunci) |
| Detail token onchain (harga, FDV) | `GET /api/v3/onchain/networks/solana/tokens/{address}` | Publik, tanpa kunci. Kalau gagal (mis. batas rate limit), aplikasi mencoba `GET api.geckoterminal.com/api/v2/networks/solana/tokens/{address}` (bentuk respons sama) |
| Detail koin + grafik 7 hari | `GET /api/v3/coins/{id}` dan `GET /api/v3/coins/{id}/market_chart?vs_currency=usd&days=7` | Publik, tanpa kunci |
| Pool terbesar berdasarkan volume | `GET api.geckoterminal.com/api/v2/networks/solana/pools` | GeckoTerminal (gratis, tanpa kunci). Dipakai karena `GET /api/v3/onchain/networks/solana/pools` mengembalikan **401 tanpa kunci API** (diverifikasi 3 Des 2026). Diurutkan di sisi klien berdasarkan volume 24 jam |
| Pool teratas sebuah token + grafik OHLCV | `GET api.geckoterminal.com/api/v2/networks/solana/tokens/{address}/pools` dan `.../pools/{address}/ohlcv/day` | GeckoTerminal (gratis, tanpa kunci). Dipakai karena `GET /api/v3/onchain/networks/solana/tokens/{address}/pools` mengembalikan **401 tanpa kunci API** (diverifikasi 3 Des 2026) |

### Kunci API (saat deploy)

Kunci API Analyst **tidak pernah ditulis di repo ini dan tidak pernah
diminta di chat**. Saat deploy, kunci ditempel oleh pemiliknya ke pengaturan
hosting (environment variable) dan dipakai lewat proxy server-side — bukan
dari kode klien. `config.js` menyediakan placeholder kosong
(`COINGECKO_API_KEY: ""`) untuk keperluan itu; file `config.local.js`
(apabila dibuat) sudah masuk `.gitignore`.

### Batas rate limit (catatan development)

Paket Demo gratis CoinGecko dibatasi sekitar 5–15 panggilan/menit. Aplikasi
ini memuat 5 panggilan CoinGecko + 2 panggilan GeckoTerminal saat dibuka,
dijeda bertahap (~0,6 detik) supaya tidak menabrak batas. Pencarian token
tidak menambah panggilan kalau koinnya ada di 250 koin teratas yang sudah
dimuat; pencarian ke CoinGecko (`/search`) hanya terjadi kalau tidak ketemu
di cache, satu panggilan per kata kunci, dengan debounce dan cache hasil.
Detail token yang dibuka dari pencarian memakai panggilan yang sama seperti
klik di tabel (`/coins/{id}` + `/market_chart`). Grafik 7 hari di detail
tidak menambah panggilan untuk 250 koin teratas: harga 7 hari sudah ikut
dimuat bersama `/coins/markets` (sparkline) dan dipakai langsung; hanya
koin di luar 250 teratas yang memanggil `/market_chart`. Kalau batas tertabrak
(misalnya IP bersama sudah padat — umum di jaringan HP), tiap panggilan
yang kena 429 dicoba ulang 2x (jeda 4 lalu 8 detik), dan data terakhir yang
berhasil dimuat disimpan di localStorage lalu ditampilkan sebagai pengganti
dengan catatan "data terakhir yang tersimpan", supaya halaman tidak kosong.
Kunci Analyst saat deploy menaikkan batas ini secara signifikan.

## Atribusi

Data oleh [CoinGecko](https://www.coingecko.com) & GeckoTerminal.

## Bukan saran investasi

Aplikasi ini hanya menampilkan data pasar. Bukan saran investasi.
