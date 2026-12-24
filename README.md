# Christmas Greetings 3D (`christmas-greetings-3d`)

An interactive, mobile-first **3D Christmas greeting card web experience** built with React 19, Three.js (`@react-three/fiber`), Framer Motion, Tailwind CSS v4, and procedural Web Audio.

Designed to be shared with family on Christmas Eve: open the page, hold to ignite the 3D tree with a golden spiral and starlight climax, rotate or zoom around the ornaments, tap a name to fly into a macro close-up, break the wax seal on the cotton-paper envelope, flip the card for a personal P.S., and save a high-resolution letterpress PNG keepsake.

> **Documentazione tecnica dettagliata in italiano**: leggi [`COME_FUNZIONA.md`](COME_FUNZIONA.md) per la spiegazione approfondita di architettura, librerie, shader 3D, audio procedurale, haptics ed export PNG.

---

## Features

### 3D Scene & Visual Polish
- **Sculpted 3D Christmas Tree**: Procedural pine foliage, warm fairy lights, golden garlands, gifts under the tree, and a crystalline Bethlehem Star topper with **Unreal Bloom** and **Depth of Field** post-processing.
- **Hold-to-Ignite Opening Ritual**: Press and hold the golden emblem to build tension, launching a spiral of light up the tree culminating in a pre-warmed GLSL starlight climax burst.
- **Interactive Ornaments & 3D→2D Labels**: Jewel-toned glass baubles (`bordeaux`, `blu`, `oro`, `platino`, `prugna`, `bosco`, `rame`, `ottanio`, `rosa`) with native projected labels and a quick-select bottom dock.
- **Liquid-Gold Stardust Trail**: Subtle tapered 3D silk ribbon and gold-leaf motes following pointer/touch movement.
- **Responsive Mobile Framing**: Automatic portrait-viewport camera pull-back so the entire tree and star fit comfortably on vertical phones, with a dedicated safe-area mobile HUD.

### Tactile Envelope & Letterpress Card
- **Continuous GPU Envelope Choreography**: Smooth 3D fly-in to the selected ornament, wax seal hold-or-swipe-up gesture, 3D double-sided gold-foil flap, and continuous Bézier slide-out of the cotton-paper card.
- **Interactive 3D Tilt & Flip**: Pointer and mobile gyroscope parallax sheen on both the envelope and the card, plus a 3D spring flip to reveal each person's custom `P.S.` on the back.
- **Animated Calligraphic Signature**: Smooth ink-reveal signature and golden flourish when reading the card.
- **High-Res PNG Keepsake Export**: One-tap `1200×1600` letterpress PNG generation (using native Web Share on mobile or direct download on desktop).

### Audio, Haptics & Persistence
- **Procedural Web Audio Engine**: Zero external audio files — synthesized chime shimmers, ignition spiral crescendo, apex impact, paper rustle, warm celesta chords, and a toggleable Christmas Eve music box (*Carillon*). Includes synchronous iOS Safari HTML5 audio unlock.
- **Cross-Platform Haptics**: Full `navigator.vibrate()` choreography on Android Chrome and Taptic switch feedback on supported iOS Safari versions.
- **Progress Tracking & Deep Links**: Tracks opened lights in `localStorage` and supports personalized direct links (`?per=<id>` or `#<id>`).

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | React 19, TypeScript 5.9, Vite 8 |
| 3D & Shaders | Three.js, `@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing`, `postprocessing` |
| Motion & UI | Framer Motion 15, Tailwind CSS v4, Lucide Icons |
| Audio & Export | Procedural Web Audio API, HTML5 Canvas (`1200×1600` PNG export) |

---

## Project Structure

```text
.
├── index.html                        # Entry HTML, Google Fonts, Open Graph meta, SVG favicon
├── vite.config.ts                    # Vite 8 config with vendor code-splitting
├── package.json
└── src/
    ├── main.tsx                      # React root mount
    ├── index.css                     # Luxury typography, cotton-paper texture, 3D flip utilities
    ├── App.tsx                       # App state, ignition timeline, HUD, dock, deep-link routing
    ├── biglietti.ts                  # Family greeting cards, seal colors, symbols, and copy config
    ├── components/
    │   ├── ChristmasTreeScene.tsx    # WebGL tree, ornaments, lighting, climax shaders, stardust ribbon
    │   ├── InvitationModal.tsx       # 3D envelope, wax seal gesture, cotton card, gyroscope tilt & flip
    │   └── OrnamentIcon.tsx          # Minimal line-art ornament SVG icons
    └── lib/
        ├── sound.ts                  # Procedural Web Audio synth + iOS Safari audio unlock
        ├── haptics.ts                # Cross-platform vibration / Taptic helper
        └── exportCardPng.ts          # High-resolution letterpress PNG renderer & Web Share helper
```

---

## Customization

All text, family members, ornaments, and wax seal colors live in [`src/biglietti.ts`](src/biglietti.ts):

- `titolo`, `sottotitolo`, `data`, `firma`: Header copy, date label, and calligraphic signature.
- `suoniAttiviDefault`: Enable or disable sound effects by default.
- `BIGLIETTI`: Array of family cards, each supporting:
  - `id`: Unique slug used for `localStorage` and direct links (e.g. `?per=mamma`).
  - `nome`: Display name on the 3D ornament tag, bottom dock, and envelope.
  - `iniziale`: Letter embossed on the wax seal.
  - `simbolo`: `"stella" | "pino" | "fiocco" | "luna"`.
  - `sigillo`: `"bordeaux" | "blu" | "oro" | "platino" | "prugna" | "bosco" | "rame" | "ottanio" | "rosa"`.
  - `saluto`, `messaggio` (use `\n\n` for paragraph breaks), and optional `ps` for the back of the card.

### Direct Personalized Links
You can send each recipient a link that automatically flies to and opens their card right after the tree ignites:

```text
https://your-deployment-url.vercel.app/?per=mamma
```

---

## Local Development

```bash
npm install
npm run dev
```

To preview on a phone over the same Wi-Fi network:

```bash
npm run dev -- --host
```

Then open the Network URL printed by Vite (e.g. `http://192.168.1.x:5173`) on your phone.

---

## Production Build & Deployment

```bash
npm run build
npm run preview
```

`npm run build` runs TypeScript type-checking (`tsc -b`) and builds a code-split static bundle into `dist/` (separate `vendor-three`, `vendor-motion`, `vendor-react`, and app chunks).

### Recommended Hosting
- **Vercel (recommended)**: Import this GitHub repository on [vercel.com/new](https://vercel.com/new) — Vite is auto-detected with zero configuration and every push to `main` deploys automatically.
- **GitHub Pages / Netlify**: Fully compatible out of the box thanks to `base: "./"` in `vite.config.ts`; deploy the generated `dist/` folder directly.
