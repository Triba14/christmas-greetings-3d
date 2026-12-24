# Come Funziona — Guida Tecnica Completa

Questa guida spiega nel dettaglio **come è costruito `christmas-greetings-3d`**, quali librerie usa, come sono progettati il motore 3D WebGL, le animazioni della busta, la sintesi audio procedurale, gli haptics cross-platform, l'export PNG e le ottimizzazioni per iOS Safari e mobile.

---

## 1. Panoramica dell'Architettura

L'applicazione è una **Single-Page Application (SPA) 100% client-side** senza backend né file multimediali esterni (niente MP3, niente texture pesanti, niente modelli `.glb` da scaricare):

- **Scena 3D**: interamente generata via codice con **Three.js** e shader GLSL personalizzati.
- **Audio & Carillon**: interamente sintetizzato in tempo reale tramite **Web Audio API**.
- **Busta e Biglietto**: animati sulla GPU con **Framer Motion** usando `MotionValue` (zero re-render React a 60–120 fps).
- **Persistenza**: stato delle luci già accese salvato in `localStorage` + supporto deep-link (`?per=mamma` o `#mamma`).
- **Esportazione ricordo**: renderizzata lato client su un `<canvas>` HTML5 ad alta risoluzione (`1200×1600`) con esportazione tramite Web Share API o download PNG.

---

## 2. Librerie Utilizzate e Perché

### Core & Build
| Libreria | Versione | Ruolo nel progetto |
| --- | --- | --- |
| **React & React DOM** | `19.3.1` | Gestione stato UI, ciclo di vita dei componenti e overlay HUD |
| **TypeScript** | `5.9.3` | Tipizzazione stretta di biglietti, colori sigillo, shader e stato di accensione |
| **Vite** | `8.4.5` | Dev server istantaneo (HMR) e bundler di produzione basato su **Rolldown** |
| **Tailwind CSS + `@tailwindcss/vite`** | `4.3.5` | Utility CSS per layout mobile-first, glassmorphism, safe-area iOS e tipografia |

### Motore 3D & Post-Processing
| Libreria | Versione | Ruolo nel progetto |
| --- | --- | --- |
| **Three.js** | `0.187.0` | Motore WebGL per geometrie procedurali, luci, materiali fisici PBR e shader GLSL |
| **`@react-three/fiber`** | `9.8.2` | Renderer React per Three.js: gestisce `<Canvas>`, loop `useFrame` e ciclo di vita degli oggetti 3D |
| **`@react-three/drei`** | `10.7.9` | Helper 3D: `OrbitControls` (rotazione/zoom), `Environment` + `Lightformer` (riflessi HDR sulle palline) e `Sparkles` |
| **`@react-three/postprocessing` + `postprocessing`** | `3.2.2` / `6.39.6` | Pipeline post-processing: **Unreal Bloom** (bagliore selettivo HDR), **Depth of Field** (sfocatura cinematografica quando si apre una busta) e **Vignette** |

### Animazioni, Icone & Font
| Libreria | Versione | Ruolo nel progetto |
| --- | --- | --- |
| **Framer Motion** | `15.0.3` | Timeline continua GPU della busta, fisica a molla (`useSpring`), flip 3D del biglietto, tilt giroscopico e reveal calligrafico della firma |
| **Lucide React** | `1.96.0` | Set di icone SVG leggere per HUD e pulsanti (`Sparkles`, `Music`, `Volume2`, `Download`, `RotateCw`, `RotateCcw`) |
| **Google Fonts** | — | `Cormorant Garamond` (titoli e dediche editoriali), `Great Vibes` (firma calligrafica e nome sulla busta), `Jost` (etichette uppercase minimali) |

---

## 3. Flusso dell'Esperienza e Gestione dello Stato (`src/App.tsx`)

Lo stato dell'esperienza segue una macchina a 3 fasi (`IgnitionPhase`):

1. **`prelude` (Rituale d'ingresso)**
   - L'albero è in penombra elegante con illuminazione argento-notturna.
   - Tenendo premuto il pulsante centrale per `900 ms`, un `requestAnimationFrame` aggiorna **senza re-render React** sia un `MotionValue` (`holdMV`, per l'anello SVG) sia una ref mutabile (`ignitionStateRef.current`, letta dal loop WebGL a 60–120 fps).
   - Se si rilascia prima del 100%, `animate(holdMV, 0)` esegue un decadimento fluido sincronizzato tra anello SVG e spirale 3D.
   - In alternativa, *"Salta intro"* porta istantaneamente alla fase `lit` sbloccando l'audio.
2. **`igniting` (Spirale di luce)**
   - Parte un'animazione di `1950 ms` con curva easing cubica che fa salire la spirale luminosa lungo il cono dell'albero, accendendo progressivamente rami, lucine e palline.
3. **`lit` (Albero acceso + Climax)**
   - Al raggiungimento della punta (`spiral = 1`), scatta il **climax sulla Stella di Betlemme** (`climax` da `0` a `1` in `3200 ms`): onda d'urto dorata, pioggia di stelle e cambio palette da freddo-argento a caldo oro-champagne.
   - Dopo `1350 ms` dal climax parte automaticamente il **Carillon di Vigilia** (se i suoni sono attivi).
   - Appaiono l'HUD superiore (controlli audio/carillon/replay + contatore luci) e la **dock inferiore** con i 9 nomi della famiglia.

### Selezione di un Biglietto (Coreografia a 2 tempi)
Quando tocchi un'etichetta 3D sull'albero oppure un nome nella dock in basso:
1. **Tempo 1 (`0–440 ms`) — Volo Macro 3D**: la camera di Three.js esegue uno zoom morbido verso la pallina scelta (`macroCardId`) accompagnato da uno swoosh audio.
2. **Tempo 2 (`440 ms+`) — Apertura Modale Busta**: si monta `InvitationModal`, la scena 3D attiva la sfocatura **Depth of Field** sullo sfondo e presenta la busta sigillata in ceralacca.

---

## 4. Scena 3D WebGL (`src/components/ChristmasTreeScene.tsx`)

È il cuore visivo del progetto, incapsulato in un `WebGLErrorBoundary` così che, anche su dispositivi senza WebGL, l'utente possa comunque aprire i biglietti dalla dock in basso.

### Componenti principali della scena
- **Albero procedurale**: tronco, strati conici di aghi/rami, ghirlande dorate a spirale, centinaia di lucine calde con pulsazione sfalsata e pacchi regalo alla base sul tappeto circolare.
- **Stella di Betlemme**: geometria cristallina multi-punta in cima all'albero con materiale emissivo HDR che attiva l'effetto Bloom.
- **9 Palline Gioiello (`OrnamentNode`)**:
  - Materiali fisici PBR riflettenti illuminati da un `<Environment>` procedurale con `Lightformer` (zero HDRI esterni da scaricare).
  - Palette dedicata per i 9 colori di sigillo (`bordeaux`, `blu`, `oro`, `platino`, `prugna`, `bosco`, `rame`, `ottanio`, `rosa`).
  - Quando un biglietto viene aperto, la pallina corrispondente e il suo pallino nella dock si accendono con glow dedicato.
- **Etichette 3D→2D (`OrnamentLabelProjector`)**:
  - Invece di usare `<Html>` di `@react-three/drei` (che con React 19 può creare conflitti sui portali multipli), le posizioni 3D delle palline vengono proiettate ogni frame in coordinate schermo 2D (`vector.project(camera)`) e applicate via `transform: translate3d(...)` su un overlay React nativo.
  - Gestisce automaticamente profondità (`z-index`), attenuazione delle etichette sul retro dell'albero e fade quando la modale è aperta.
- **Scia Stellata (`MagicStardustTrail`)**:
  - Un nastro 3D in seta oro-liquido affusolato (*tapered ribbon*) accompagnato da micro-particelle in foglia d'oro che seguono il cursore o il dito sullo schermo.
- **Climax Finale (`ApexClimaxBurst` e `ClimaxStardustShower`)**:
  - Shader GLSL personalizzati per onda luminosa radiale e cascata di 240 particelle dorate.
  - **Shader Warmup**: nei primi 2 frame all'avvio della pagina i materiali del climax vengono resi brevemente con scala microscopica così il driver GPU compila gli shader GLSL in anticipo, eliminando lo scatto al primo botto su iOS Safari.
- **Camera Responsive Mobile**:
  - Calcola dinamicamente un `portraitFactor` in base all'aspect ratio del viewport: sugli smartphone verticali arretra automaticamente la camera (`+3.1` unità circa) e regola `minDistance`/`maxDistance` di `OrbitControls` per inquadrare l'intero albero dalla stella al tappeto.
- **Ottimizzazioni Performance Mobile**:
  - `dpr={[1, 1.5]}` su dispositivi touch (anziché `2x/3x` Retina pieno) per dimezzare i pixel elaborati dalla GPU mobile.
  - `DepthOfField` a `resolutionScale={0.5}` e `Bloom` con `levels={5}` e `mipmapBlur`.

---

## 5. Busta Tattile 3D e Biglietto (`src/components/InvitationModal.tsx`)

Tutta l'animazione di apertura busta → estrazione biglietto avviene su **un'unica timeline continua `openT` (`0 → 1`)** gestita interamente da `MotionValue` e `useTransform`, senza montare/smontare due biglietti diversi:

- **Doppia interazione per aprire**:
  - **Tieni premuto sul sigillo in ceralacca** (`540 ms`, con anello di progresso circolare SVG, scatti sonori e aptici progressivi).
  - **Oppure scorri verso l'alto** sulla busta (`68 px`): il lembo triangolare si solleva in tempo reale seguendo il dito tramite `useSpring`.
- **Stratificazione 3D (Z-Index dinamico)**:
  1. Retro busta con fodera in foglia d'oro 24k (`z-10`).
  2. Il biglietto in carta cotone (`z-20`, poi promosso a `z-45` quando supera la tasca).
  3. Tasca frontale a V con nome calligrafico (`z-30`).
  4. Lembo triangolare 3D a doppia faccia (`rotateX: 0° → 180°`, passa da `z-35` a `z-15` esattamente a `90°`).
  5. Sigillo in ceralacca con iniziale incisa (`z-40`).
- **Curva di estrazione fluida**:
  - Usa una funzione quintica $C^2$ (`smootherstep`) e una **curva di Bézier quadratica** per far uscire il biglietto verso l'alto e poi adagiarlo al centro schermo mentre la busta scivola via verso il basso.
- **Carta Cotone, Riflesso Oro e Giroscopio**:
  - La texture carta cotone è generata in CSS puro tramite un filtro SVG `feTurbulence` inline (`src/index.css`).
  - Muovendo il mouse o inclinando il telefono (`DeviceOrientationEvent`), il biglietto si inclina in 3D (`rotateX`, `rotateY`) e un riflesso radiale oro-champagne (`mix-blend-multiply`) scorre sulla carta.
- **Flip 3D per il `P.S.`**:
  - Rotazione a molla `rotateY(180deg)` con `preserve-3d` e `backface-visibility: hidden` (con prefissi `-webkit-` per Safari iOS).
- **Firma Calligrafica Animata**:
  - Rivelata progressivamente con animazione `clipPath` da sinistra a destra + disegno SVG dello svolazzo dorato (`pathLength: 0 → 1`).

---

## 6. Motore Audio Procedurale (`src/lib/sound.ts`)

Nessun file `.mp3` o `.wav` esterno: ogni suono è sintetizzato live con la **Web Audio API**:

- **Sblocco Audio su iOS Safari (`unlockFromUserGesture`)**:
  - Su iOS Safari l'`AudioContext` parte sospeso e la sessione audio può restare silenziata se l'iPhone ha il selettore laterale su silenzioso.
  - Al primo gesto utente (`touchstart`, `pointerdown`, `click`, *"Salta intro"*, pressione sul sigillo), il motore riproduce un **mini WAV silenzioso da 44 byte** in base64 via `<audio playsinline>`, esegue `ctx.resume()` in modo sincrono e inietta un buffer silenzioso da 1 campione. In questo modo l'audio funziona subito anche su iOS Safari.
- **Bus Effetti**:
  - **Echo Bus**: linea di ritardo (`DelayNode` a `270 ms`) con feedback filtrato passa-basso per dare aria ai tintinnii.
  - **Reuge Reverb**: riverbero convoluto/multi-tap morbido dedicato al Carillon.
- **Voci Sintetizzate**:
  - `playIgnitionShimmer`: campanellini cristallini crescenti durante il *hold-to-ignite*.
  - `playIgnitionSpiralClimb`: arpeggio scintillante che sale con la spirale luminosa.
  - `playApexClimaxImpact`: sub-bass morbido + accordo luminoso all'accensione della stella.
  - `playCameraSwoosh`: fruscio filtrato durante il volo macro verso una pallina.
  - `playSealProgressTick` & `playEnvelopeSlidePulse`: micro-scatti tattili per ceralacca e carta cotone.
  - `playPaperRustle`: rumore bianco filtrato passa-banda che simula il fruscio della carta.
  - `playWarmCelestaChord`: accordo caldo di celesta all'apertura del biglietto.
  - `startCarillon` / `stopCarillon`: sequenziatore look-ahead del **Carillon di Vigilia** con note metalliche armoniche.

---

## 7. Feedback Aptico Cross-Platform (`src/lib/haptics.ts`)

- **Android (Chrome / Google)**: utilizza nativamente `navigator.vibrate()` con pattern coreografati per ogni azione (`tick`, `holdStep`, `sealHoldStep`, `envelopeSlideStep`, `spiralClimb` da 18 impulsi accelerati, `sealBreak` sincronizzato con rottura + sfilamento + assestamento, `cardFlip` e `apexBurst`).
- **iOS Safari**:
  - Su **iOS 17.4 – 26.4**: attiva un `<input type="checkbox" switch>` mantenuto nel viewport con `opacity: 0.001` per far scattare micro-tick del Taptic Engine.
  - Su **iOS 26.5+ / iOS 27**: Apple ha bloccato l'attivazione programmatica via `.click()` dello switch e non supporta `navigator.vibrate()` su WebKit; il codice gestisce tutto in modo silenzioso e sicuro (`try/catch`) lasciando audio e feedback visivo sempre fluidi.

---

## 8. Export PNG "Salva Ricordo" (`src/lib/exportCardPng.ts`)

Premendo **"Salva ricordo"** sul biglietto:
1. Attende `document.fonts.ready` affinché `Cormorant Garamond`, `Great Vibes` e `Jost` siano pronti sul canvas.
2. Crea un `<canvas>` off-screen da **`1200×1600` px** e disegna:
   - Sfondo sfumato carta cotone + 4.500 micro-granelli di grana carta.
   - Doppia cornice dorata con angoli decorativi (*corner flourishes*) e icona dell'ornamento vettoriale.
   - Data, saluto, testo del messaggio con word-wrap automatico, firma calligrafica con svolazzo dorato ed eventuale `P.S.` (fino a 5 righe con posizionamento dinamico anti-taglio).
3. Esporta il `Blob` PNG:
   - Se il dispositivo supporta **`navigator.canShare({ files })`** (iOS/Android), apre il foglio di condivisione nativo per salvare in Galleria o inoltrare su WhatsApp.
   - Su desktop avvia automaticamente il download di `auguri-<id>.png`.

---

## 9. Configurazione Build, Code-Splitting e SEO (`vite.config.ts`, `index.html`)

- **Vendor Code-Splitting** (`vite.config.ts`):
  - Vite 8 (Rolldown) divide il bundle in 4 chunk separati per migliorare caricamento parallelo e caching su rete mobile:
    - `index` (~40 kB gzip): logica dell'app e componenti UI.
    - `vendor-react` (~64 kB gzip): React & React DOM.
    - `vendor-motion` (~60 kB gzip): Framer Motion.
    - `vendor-three` (~313 kB gzip): Three.js, React Three Fiber, Drei e Postprocessing.
  - `base: "./"` garantisce compatibilità sia su domini root (Vercel/Netlify) sia su sottocartelle (GitHub Pages).
- **Condivisione WhatsApp / iMessage (`index.html`)**:
  - Meta tag `description`, `og:title`, `og:description`, `og:type`, `twitter:card`, `theme-color` (`#040c09`), `apple-mobile-web-app-capable` e favicon SVG inline con stella dorata (zero richieste 404).

---

## 10. Come Personalizzare i Contenuti (`src/biglietti.ts`)

Tutti i testi e i destinatari sono centralizzati in un solo file: `src/biglietti.ts`.

- Modifica `titolo`, `sottotitolo`, `data`, `firma` e `suoniAttiviDefault`.
- Aggiungi, rimuovi o modifica elementi nell'array `BIGLIETTI`:
  - `id`: usato per salvare lo stato e per i link diretti (`?per=id`).
  - `nome`, `iniziale`, `simbolo`, `sigillo`: personalizzano pallina 3D, etichetta, dock e sigillo in ceralacca.
  - `saluto`, `messaggio` (usa `\n\n` per andare a capo) e `ps` (retro del biglietto).

Ogni modifica è immediatamente tipizzata da TypeScript e visibile in tempo reale con `npm run dev`.
