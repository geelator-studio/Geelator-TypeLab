# Tech Stack — SVG-to-Font Studio (v4.0 Modular & v3.8 Legacy)

Dokumen ini merangkum arsitektur, teknologi, pustaka, algoritma inti, dan struktur modul **SVG-to-Font Studio v4.0** di folder [studio-v4/](studio-v4/README.md) (serta kompatibilitas penuh dengan arsip file tunggal [svg_to_font_studio_v3_8.html](svg_to_font_studio_v3_8.html)).

---

## 1. Arsitektur Umum (v4.0 — Jalur A)

| Aspek | Implementasi |
|---|---|
| **Model Aplikasi** | Modular Client-Side Web App + **Offline PWA** (100% tanpa backend, siap deploy static web & siap dibungkus **Tauri** `.exe`) |
| **Bahasa & Build** | **TypeScript 5.7 (strict)**, **Vite 6**, **React 19**, **Tailwind CSS 4** (`@tailwindcss/vite`) |
| **Offline & Installable** | **`vite-plugin-pwa`** (Workbox precache + Web App Manifest + `beforeinstallprompt`) — seluruh library (`opentype.js`, `pako`) di-bundle lokal tanpa CDN |
| **Pemisahan Layer** | Engine CV, Recognizer, Tracer, dan Compiler ditulis murni di `src/engine/` (terpisah dari React agar Canvas 60fps, mudah diuji Vitest, dan siap di-upgrade ke Rust/WASM) |
| **Pengujian** | **Vitest** (`src/__tests__/engine.test.ts`) + **Shuffle QA Harness** bawaan di UI |

---

## 2. Struktur Modul (`studio-v4/src/`)

| Direktori / File | Tanggung Jawab |
|---|---|
| `types/studio.ts` | Data model terpadu siap **Kurva Bézier** (`ContourPoint` dengan `type: 'corner' \| 'smooth' \| 'asymmetric'`, `hIn`, `hOut`), `RowRole`, `CropRect`, `BatchSheetItem`, **`KerningGroup` / `KerningState`**, `ProjectJSON` |
| `engine/presets.ts` | **Preset Modular** 6 chip (`A-Z`, `a-z`, `0-9`, `Simbol (32)`, **`Simbol Pro (19)`**, `Ligatures`) + tombol `✦ Full Sheet (94)` + pecahan cepat |
| `engine/cca.ts` | Binarisasi, **Crop ROI**, 4-connected CCA hingga 2200 px (untuk baris simbol rapat), multi-row clustering, *orphan-row rescue*, penggabungan multi-part & ligature bimodal |
| `engine/rowRoles.ts` | **Auto-Role per Baris** (`ignore` judul specimen otomatis seperti `GRANITE RIOT`, `upper`, `lower`, `numbers`, `punct`, `punctPro`, `ligatures`, `mixed`) + deteksi otomatis sheet 26 huruf (`A-Z` / `a-z`) & koreksi simetri pasangan |
| `engine/recognizer.ts` | **Group-Scoped `GlyphRecognizer`**: normalisasi 32×32, zoning 8×8, profil 4 sisi, Chamfer 3–4 DT, topologi (lubang + komponen), kemiringan, posisi relatif baris, bank template 3 tingkat, Hungarian $O(n^2 m)$ per peran baris + dummy adaptif + *overflow pass* |
| `engine/metrics.ts` | Skala seragam global & **Skala Per Grup Baris** (`perGroup` agar baris simbol kecil di Full Specimen tetap proporsional) |
| `engine/tracer.ts` | **Sub-Pixel Grayscale Marching Squares** (kontur anti-aliased anti-tangga), **Auto-Snap Sudut Italic** (deteksi & pelurusan sudut kemiringan seragam font italic/racing), **Philip Schneider Least-Squares Cubic Bézier Fitter** (kurva halus untuk comic/script/serif), & fallback boundary tracer |
| `engine/sheetPipeline.ts` | Orkestrator deteksi, role, pengenalan, dan metrik untuk single upload, Full Specimen, **Full-Sheet `.SVG`**, dan **Batch Multi-Upload Queue** |
| `engine/svgParser.ts` | Parser `.SVG` kelas Adobe Illustrator (`M/L/H/V/C/S/Q/T/A/Z`, `<circle>`, `<ellipse>`, `<g transform>`, CSS `<style>` fill classes, pembuangan background Artboard putih + penyelamatan lubang putih non-Ignore-White, penamaan `upper_A.svg` / `uppercase_B.svg`) & normalisasi winding CFF |
| `engine/svgSheet.ts` | **Lossless Full-Sheet `.SVG` Importer**: memetakan satu file `.SVG` utuh (`uppercase.svg`, `lowercase.svg`, Full Specimen `.svg`) ke Tab 1 Smart Slicer dengan ekstraksi kurva Bézier asli 100% tanpa re-trace piksel |
| `engine/illustratorScript.ts` | Ekspor 1-klik skrip pendamping **Adobe Illustrator ExtendScript (`Export_Glyphs_From_Sheet.jsx`)** yang juga tersimpan di `scripts/Export_Glyphs_From_Sheet.jsx` |
| `engine/multilingual.ts` | Synthesizer **109 karakter komersial Envato Extended** (`À–Å Æ æ Œ œ ß ª º`, Barat, Tengah, Nordik, Turki `Ğ İ ı Ş`, Polandia `Ą Ę`, Ceko/Hungaria/Rumania) & auto-rakit ligature |
| `engine/symbolSynth.ts` | **Smart Auto-Rakit Simbol** berbasis bentuk asli glyph font (`– — \` ´ ‘ ’ “ ” „ ‚ ‹ › « » … • ¡ ¿ ‰ ± × ÷ ≠ ≤ ≥ ® © ™ ¢ € ¥ ° ¹ ² ³ ½ ¼ ¾`) + utilitas transformasi Bézier (`Flip H/V`, `Rotate`, `Slant`, `Merge`) |
| `engine/kerning.ts` | **Optical Auto-Spacing** (pemindai siluet 36 pita horizontal untuk merapatkan huruf miring `v w x y V W X Y A T`), **Kerning Groups** bergaya Fontself + pewarisan aksen otomatis + override satuan, dan **Smart Auto-Kern** anti-bentrok |
| `engine/sfntKerning.ts` | Encoder biner **OpenType `GPOS`** (v1.0, `DFLT`/`latn`, fitur `kern`, `PairPosFormat1` auto-chunked < 64KB) + tabel legacy Windows **`kern`** (Format 0) + patch `hhea.lineGap` & SFNT table injector |
| `engine/ttfCompiler.ts` | Compiler **TrueType `.TTF` asli** (`sfntVersion = 0x00010000`, `glyf` winding CW/CCW + konversi Bézier kubik→kuadratik adaptif, `loca` 32-bit, `maxp` v1.0, `post` v2.0, tetap membawa `GPOS`, `GSUB`, `kern`, & `OS/2` v4) |
| `engine/envatoPreflight.ts` | **Envato Elements Pre-Flight Checker**: audit skor 0–100 (Minimum 73, Recommended 27, Extended 53, kesehatan kontur, kerning, spasi kata, metrik vertikal & metadata) |
| `engine/specimenExporter.ts` | **High-Res Character Map & Envato 16:9 Specimen PNG Exporter** hingga 4K dengan **Background Transparan RGBA (`alpha=0`)**, Putih, Gelap, & warna teks custom |
| `engine/fontCompiler.ts` | Normalisasi winding CFF, kompilasi **`.OTF` (CFF asli)**, **`.TTF` (TrueType asli)**, **`.WOFF` 1.0**, `GSUB liga`, `GPOS` + `kern`, `Space Width`, `Line Gap` (`hhea` + `OS/2` v4 `USE_TYPO_METRICS`), dan Web `FontFace` live preview |
| `engine/projectIO.ts` | Simpan/buka `.JSON` v4.1 (menyimpan kontur Bézier, `spaceWidth`, `lineGap`, `recognitionTemplates`, & `kerning`) dengan kompatibilitas mundur penuh ke proyek v3.x (`NeoCondensed.json`) |
| `components/*` | 6 Tab Workspace + Modal **`PromptBuilderModal`** (5 prompt AI 1-klik copy): `SlicerTab`, `GlyphsTab` (**`+ Add` / `Copy` / `Paste`** + `Simbol Pro`), `NodeEditorTab` (Bézier + `Flip`/`Rotate`/`Slant`/`Merge`), `KerningTab`, `MultiLigaTab`, `ReviewExportTab` (Envato Pre-Flight + Specimen PNG Transparan) |

---

## 3. Dependensi Runtime & Pengembangan

| Paket | Versi | Peran |
|---|---|---|
| `react`, `react-dom` | `^19.0.0` | UI komponen 6 tab workspace |
| `opentype.js` | `^1.3.4` | Kompilasi OpenType CFF + tabel `GSUB liga` + kurva kubik Bézier |
| `pako` | `^2.1.0` | Kompresi zlib untuk encoder biner WOFF 1.0 |
| `vite` | `^6.2.0` | Dev server & bundler produksi |
| `tailwindcss`, `@tailwindcss/vite` | `^4.0.0` | Utility-first styling dark mode |
| `vite-plugin-pwa` | `^0.21.1` | Service worker Workbox & manifest PWA offline |
| `typescript` | `^5.7.2` | Pemeriksaan tipe statis (*strict mode*) |
| `vitest` | `^3.0.8` | Unit test suite engine |

---

## 4. Format Input, Penyimpanan & Output

| Kategori | Format | Keterangan |
|---|---|---|
| **Input Gambar** | `.PNG`, `.JPG`, `.WebP` | Single sheet, **Full Specimen** 1 halaman penuh, **Batch Multi-Upload** banyak file sekaligus, & sheet khusus Ligatures |
| **Input Vektor** | `.SVG` (Full-Sheet, bulk, & tunggal) | **Full-Sheet `.SVG` Lossless** (`uppercase.svg` langsung di Tab 1 atau auto-route dari Tab 2), bulk satuan (`upper_A.svg`, `uppercase_B.svg`, `lower_a.svg`, `period.svg`, `lig_fi.svg`, `emdash.svg`), plus skrip **Adobe Illustrator `Export_Glyphs_From_Sheet.jsx`** |
| **Penyimpanan Proyek** | `.JSON` + `localStorage` | Metadata font, kontur Bézier, `customLigatures`, `kerning` (grup + override), & `recognitionTemplates` |
| **Output Font & Vektor** | `.OTF`, `.TTF`, `.WOFF`, `.SVG` | Lengkap dengan tabel OpenType **`GPOS` (`kern`)**, legacy **`kern`**, & **`GSUB liga`** aktif |
