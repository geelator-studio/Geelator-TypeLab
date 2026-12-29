# Geelator TypeLab (Font Studio v4)

Ekosistem foundry font terpadu berbasis web (**100% client-side + Offline PWA**) dengan dua workspace utama dalam satu aplikasi:

1. **Type Creator** — Pemotong specimen sheet `.PNG`/`.JPG`/`.WebP` otomatis (*Sub-Pixel Marching Squares* + *Philip Schneider Cubic Bézier* + *Auto-Snap Sudut Italic*) maupun impor **Full-Sheet `.SVG` Lossless** dari Adobe Illustrator, editor node kurva Bézier, auto-rakit 109 karakter Multilingual & Simbol, *Optical Auto-Spacing* & *GPOS Kerning*, Envato Pre-Flight Check, serta kompilasi **`.OTF` / `.TTF` / `.WOFF`**.
2. **Mockup Deck** — Studio pembuat deck gambar preview & mockup marketplace (layer font & background terpisah, rasio `3:2 / 16:9 / 4:5 / 1:1`, 10 bundled Google Fonts pendamping, efek vektor `Skew / Wave / Arc / Foil / 3D Retro`, prompt builder, pemantau `Flow-Inbox`, dan ekspor `.ZIP`).

---

## Struktur Repositori

```text
.
├── README.md                          # Dokumentasi utama repositori
├── AGENTS.md                          # Panduan & aturan untuk AI coding agent
├── TECH_STACK.md                      # Ringkasan arsitektur & modul v4.0
├── scripts/
│   └── Export_Glyphs_From_Sheet.jsx   # Skrip pendamping Adobe Illustrator (ExtendScript)
├── studio-v4/                         # Aplikasi utama (TypeScript + React 19 + Vite 6 + Tailwind 4)
│   ├── src/
│   │   ├── engine/                    # Engine murni CV, Recognizer, Tracer, Kerning, & Font Compiler
│   │   ├── deck/                      # Engine Mockup Deck, efek vektor, brand kit, & ZIP codec
│   │   ├── components/                # Komponen UI (hub, slicer, glyphs, editor, kerning, multi, review, deck)
│   │   ├── types/                     # Definisi tipe TypeScript terpadu
│   │   └── __tests__/                 # Unit test Vitest (engine.test.ts, deck.test.ts)
│   ├── public/                        # Aset statis & bundled pairing fonts (.woff2)
│   ├── package.json
│   └── README.md
└── svg_to_font_studio_v3_8.html       # Arsip versi lama single-file (legacy)
```

---

## Cara Menjalankan di Lokal

> **Prasyarat:** [Node.js](https://nodejs.org/) (disarankan v20+) dan `npm`.

### macOS / Linux

```zsh
cd studio-v4
npm install
npm run dev
```

> **Catatan lintas OS:** Jika folder proyek dipindahkan dari Windows ke macOS (atau sebaliknya), hapus `studio-v4/node_modules` terlebih dahulu (`rm -rf node_modules`) lalu jalankan `npm install` agar binary native (Vite/Rollup) sesuai dengan sistem operasi yang dipakai.

### Windows (PowerShell)

```powershell
cd studio-v4
npm.cmd install
npm.cmd run dev
```

Buka alamat lokal yang muncul di terminal (biasanya `http://localhost:5173`).

---

## Build Produksi (Offline PWA) & Pengujian

```zsh
cd studio-v4

# Build produksi (termasuk Service Worker PWA untuk mode offline)
npm run build

# Preview hasil build produksi
npm run preview

# Menjalankan unit test (Vitest)
npm test
```

Karena 100% client-side tanpa server backend, folder hasil build (`studio-v4/dist/`) dapat langsung di-deploy ke **Vercel**, **Cloudflare Pages**, **Netlify**, atau **GitHub Pages**.

---

## Referensi Teknis

- Detail modul dan algoritma: [TECH_STACK.md](TECH_STACK.md)
- Panduan aplikasi `studio-v4`: [studio-v4/README.md](studio-v4/README.md)
