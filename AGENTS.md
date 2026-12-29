# AGENTS.md — Geelator TypeLab

Panduan kerja dan aturan arsitektur untuk AI coding agent yang bekerja pada repositori **Geelator TypeLab**.

---

## 1. Ringkasan Proyek

- **Aplikasi utama** berada di `studio-v4/` (TypeScript 5.7 strict, React 19, Vite 6, Tailwind CSS 4, `vite-plugin-pwa`).
- **Arsitektur 100% client-side**: tidak ada backend server; seluruh pemrosesan gambar, kurva Bézier, kompilasi font, dan rendering mockup berjalan di browser.
- **Versi legacy**: `svg_to_font_studio_v3_8.html` adalah arsip single-file lama; perubahan fitur baru harus dilakukan di `studio-v4/`, bukan di file legacy kecuali diminta secara eksplisit.

---

## 2. Batasan Arsitektur & Kode

1. **Pisahkan Engine dari React UI**
   - Logika inti Type Creator (`studio-v4/src/engine/`) dan Mockup Deck (`studio-v4/src/deck/`) harus tetap murni TypeScript tanpa ketergantungan pada komponen React atau DOM UI, agar mudah diuji dengan Vitest dan siap jika suatu saat diporting ke Rust/WASM.
   - Komponen UI berada di `studio-v4/src/components/`.

2. **Integritas Pipeline Font (`src/engine/`)**
   - **Winding direction**:
     - CFF / `.OTF` (`fontCompiler.ts`, `svgParser.ts`) dan TrueType `.TTF` (`ttfCompiler.ts`) memiliki aturan arah kontur (CW/CCW) yang ketat agar lubang huruf (*counter*) tidak tertutup. Jangan mengubah logika normalisasi winding tanpa memverifikasi unit test.
   - **OpenType Tables**:
     - Perubahan pada `sfntKerning.ts`, `ttfCompiler.ts`, atau `fontCompiler.ts` harus menjaga kompatibilitas tabel `GPOS` (`kern`), `GSUB` (`liga`), legacy `kern`, `hhea`, dan `OS/2` v4.
   - **Kompatibilitas Proyek `.JSON`**:
     - `projectIO.ts` mendukung penyimpanan v4.1 serta kompatibilitas mundur dengan file proyek v3.x. Jangan mematahkan parsing skema lama.

3. **TypeScript Strict Mode**
   - `studio-v4/tsconfig.json` menggunakan mode `strict`. Pastikan tidak ada error tipe (`tsc -b`) sebelum menyelesaikan perubahan.

4. **Offline-First (Tanpa CDN Runtime)**
   - Semua dependensi (`opentype.js`, `pako`, `polygon-clipping`, `lucide-react`) dan pairing fonts (`studio-v4/public/fonts/pairing/`) di-bundle secara lokal agar PWA berfungsi penuh saat offline. Jangan menambahkan dependensi runtime yang bergantung pada CDN eksternal.

---

## 3. Perintah Verifikasi

Setiap perubahan kode di `studio-v4/` harus diverifikasi dari direktori `studio-v4/`:

```zsh
# Jalankan unit test
npm test

# Typecheck + build produksi
npm run build
```

---

## 4. Aturan Git & Lintas OS

- **Jangan commit** `node_modules/`, `dist/`, `*.tsbuildinfo`, `.DS_Store`, atau file metadata macOS `._*`.
- Proyek ini dikerjakan lintas **Windows** dan **macOS**. Jika berpindah OS dan muncul error binary native (mis. `node.exe: not found` pada `vite`), bersihkan `studio-v4/node_modules` dan jalankan `npm install` ulang di OS aktif.
