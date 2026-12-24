# Sotto l'Albero — Biglietti di Natale 3D (2026)

Esperienza web **3D cinematografica e mobile-first** costruita con:
- **React 19 + TypeScript + Vite 8 + Tailwind CSS v4**
- **Three.js (`@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing`)** con albero scultoreo di particelle HDR, nastri d'oro, stella cristallina, ornamenti interattivi e post-processing **Unreal Bloom**
- **Framer Motion** per busta tattile 3D con sigillo in ceralacca, fisica a molla, flip 3D per il P.S. e lamina d'oro dinamica
- **Web Audio API** procedurale + export PNG letterpress (`1200×1600`)

---

## 1. Come personalizzare nomi, firma e dediche

Apri [src/biglietti.ts](src/biglietti.ts):
1. Cambia `firma` (es. `"Con affetto, Matteo"`).
2. Modifica l'array `BIGLIETTI`:
   - `id`: identificativo univoco (es. `"mamma"`, `"papa"`), usato anche per i link diretti `?per=mamma`.
   - `nome`: nome sull'ornamento 3D, sulla dock in basso e sulla busta.
   - `iniziale`: lettera impressa nel sigillo in ceralacca.
   - `simbolo`: `"stella"` | `"pino"` | `"fiocco"` | `"luna"`.
   - `sigillo`: `"bordeaux"` | `"oro"` | `"bosco"`.
   - `saluto`, `messaggio` (`\n\n` per andare a capo) e `ps` (opzionale, sul retro del biglietto).

---

## 2. Avvio in locale

```bash
cd auguri-natale-2026
npm install
npm run dev
```

Apri l'URL mostrato da Vite (aggiungi `-- --host` se vuoi aprirlo dal telefono sulla stessa Wi-Fi).

---

## 3. Build statica e pubblicazione (gratis in 1 minuto)

```bash
npm run build
```

Genera la cartella `dist/` pronta per essere trascinata su **Netlify Drop**, oppure collegata a **Vercel** / **GitHub Pages**.

### Link diretto per una persona specifica
```text
https://tuo-sito.vercel.app/?per=mamma
```
