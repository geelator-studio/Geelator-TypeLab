# Geelator TypeLab — Type Creator & Mockup Deck (Offline + Web Ready)

Ekosistem foundry terpadu berbasis **TypeScript + Vite + React + Tailwind CSS + Offline PWA** dengan Homepage 2 Pintu:
1. **Type Creator**: Potong otomatis specimen sheet **PNG/JPG** (dengan **Sub-Pixel Marching Squares + Philip Schneider Cubic Bézier + Auto-Snap Sudut Italic**) atau unggah langsung **Full-Sheet `.SVG` Lossless** dari Adobe Illustrator (plus skrip pendamping `Export_Glyphs_From_Sheet.jsx` & bulk SVG `upper_A.svg`/`uppercase_B.svg`), edit node kurva Bézier, auto-rakit 109 karakter Multilingual & Simbol, Optical Auto-Spacing & GPOS Kerning, Envato Pre-Flight Check, serta kompilasi **`.OTF` / `.TTF` / `.WOFF`**.
2. **Mockup Deck**: Studio pembuat deck gambar preview & mockup jualan marketplace (layer font & background 100% terpisah, switch rasio otomatis `3:2 / 16:9 / 4:5 / 1:1`, 10 bundled Google Fonts pendamping, rekomendasi konteks mockup & *smart color swatch* otomatis dari background, efek vektor `Skew / Wave / Arc / Foil / 3D Retro`, **1-Click Master Prompt Google Flow**, pemantau folder otomatis **`Flow-Inbox`** + pengarsip `namafont_preview_1.zip`, serta ekspor paket `.ZIP` siap marketplace).

## Menjalankan Secara Offline (Lokal)

> Di Windows PowerShell, gunakan `npm.cmd` jika eksekusi skrip `.ps1` dibatasi.

```powershell
cd "F:\Website\Font Studio\studio-v4"
npm.cmd install
npm.cmd run dev
```

Atau jalankan versi produksi (dengan **Service Worker PWA** aktif penuh untuk mode offline & tombol **Install App** di Chrome/Edge):

```powershell
npm.cmd run build
npm.cmd run preview
```

Buka alamat yang muncul (mis. `http://localhost:4173`), lalu klik ikon **Install App** di bilah alamat Chrome/Edge atau tombol **⬇ Install App** di header aplikasi agar terpasang layaknya aplikasi desktop.

## Menjalankan Unit Test

```powershell
npm.cmd test
```

## Unggah ke Website (Hosting Gratis)

Karena 100% client-side (tanpa server backend), folder hasil `npm.cmd run build` (`dist/`) dapat langsung diunggah ke:
- **Vercel** (`Build Command: npm run build`, `Output Directory: dist`)
- **Cloudflare Pages** (`Build Command: npm run build`, `Output Directory: dist`)
- **Netlify / GitHub Pages**

## Langkah Lanjutan (Skill Tree Masa Depan)
- **Desktop Installer (`.exe` / `.dmg`)**: cukup bungkus folder `studio-v4` dengan **Tauri**.
- **Engine Kurva & TrueType Lanjutan**: arsitektur `src/engine/` terpisah dari UI sehingga `tracer.ts` atau `fontCompiler.ts` dapat di-upgrade ke modul **Rust/WASM (`VTracer` / `Fontations`)** tanpa mengubah komponen React.
