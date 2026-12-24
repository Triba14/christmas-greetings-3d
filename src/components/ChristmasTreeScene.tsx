import {
  Component,
  type ErrorInfo,
  memo,
  type MutableRefObject,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, Sparkles } from "@react-three/drei";
import { Bloom, DepthOfField, EffectComposer, Vignette } from "@react-three/postprocessing";
import type { DepthOfFieldEffect } from "postprocessing";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { BigliettoFamiglia, ColoreSigillo } from "../biglietti";

export type IgnitionPhase = "prelude" | "igniting" | "lit";

export interface IgnitionLiveState {
  phase: IgnitionPhase;
  hold: number;
  spiral: number;
  climax: number;
}

interface ChristmasTreeSceneProps {
  cards: BigliettoFamiglia[];
  openedIds: Set<string>;
  isModalOpen: boolean;
  focusedCardId: string | null;
  macroCardId: string | null;
  ignitionPhase: IgnitionPhase;
  ignitionStateRef: MutableRefObject<IgnitionLiveState>;
  onSelectCard: (card: BigliettoFamiglia) => void;
}

const TREE_OFFSET_Y = -0.58;
const TREE_SCALE = 0.93;

const damp = (speed: number, dt: number) => 1 - Math.exp(-speed * Math.min(dt, 0.05));

/** Pulizia WebGL differita compatibile con React StrictMode */
function useDisposeOnUnmount(disposables: Array<{ dispose: () => void }>) {
  const cancelRef = useRef<number | null>(null);
  useEffect(() => {
    if (cancelRef.current !== null) {
      window.clearTimeout(cancelRef.current);
      cancelRef.current = null;
    }
    return () => {
      cancelRef.current = window.setTimeout(() => {
        disposables.forEach((d) => d.dispose());
      }, 0);
    };
  }, [disposables]);
}

/** Unisce geometrie rigide senza texture (position + normal) in un unico draw call */
function mergeUntexturedGeometries(
  parts: Array<{ geo: THREE.BufferGeometry; matrix?: THREE.Matrix4 }>
): THREE.BufferGeometry {
  const prepared = parts.map(({ geo, matrix }) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    return g;
  });

  let totalVerts = 0;
  for (const g of prepared) {
    totalVerts += g.getAttribute("position").count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  let offset = 0;

  for (const g of prepared) {
    const posAttr = g.getAttribute("position");
    const normAttr = g.getAttribute("normal");
    for (let i = 0; i < posAttr.count; i++) {
      const base = (offset + i) * 3;
      positions[base] = posAttr.getX(i);
      positions[base + 1] = posAttr.getY(i);
      positions[base + 2] = posAttr.getZ(i);
      normals[base] = normAttr.getX(i);
      normals[base + 1] = normAttr.getY(i);
      normals[base + 2] = normAttr.getZ(i);
    }
    offset += posAttr.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  return merged;
}

function getTreeRadiusAtY(y: number): number {
  const h = THREE.MathUtils.clamp((y + 1.78) / 4.14, 0, 1);
  return 1.82 * Math.pow(1 - h, 0.88) + 0.06;
}

function getEffectiveSpiral(state: IgnitionLiveState): number {
  if (state.phase === "lit") return 1;
  return state.spiral;
}

// ============================================================================
// ErrorBoundary per fallback elegante se WebGL non è supportato
// ============================================================================
interface ErrorBoundaryState {
  hasError: boolean;
}

class WebGLErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Fallback silenzioso
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="absolute inset-0 flex items-center justify-center bg-[radial-gradient(ellipse_at_center,#102a20_0%,#040c09_75%)]">
          <div className="text-center px-6">
            <p className="font-sans-luxury text-xs uppercase tracking-[0.28em] text-[#e7ca87]/75">
              Vigilia di Natale
            </p>
            <p className="mt-2 font-serif-luxury italic text-xl text-[#f4ebd8]/80">
              Seleziona un nome in basso per aprire il tuo biglietto
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// ============================================================================
// Texture Botanica Procedurale di Rametto d'Abete Nordmann (Color + Bump 3D)
// ============================================================================
function createPineSprigTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, size, size);

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext("2d")!;
  bctx.fillStyle = "#101010";
  bctx.fillRect(0, 0, size, size);

  const drawNeedle = (
    x: number,
    y: number,
    angle: number,
    length: number,
    width: number,
    colorA: string,
    colorB: string
  ) => {
    const ex = x + Math.cos(angle) * length;
    const ey = y + Math.sin(angle) * length;
    const grad = ctx.createLinearGradient(x, y, ex, ey);
    grad.addColorStop(0, colorA);
    grad.addColorStop(1, colorB);

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -width * 0.5);
    ctx.quadraticCurveTo(length * 0.55, -width * 0.65, length, 0);
    ctx.quadraticCurveTo(length * 0.55, width * 0.65, 0, width * 0.5);
    ctx.closePath();
    ctx.fill();

    // Nervatura cerosa centrale dell'ago
    ctx.strokeStyle = "rgba(220, 250, 232, 0.28)";
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(1, 0);
    ctx.lineTo(length * 0.88, 0);
    ctx.stroke();
    ctx.restore();

    // Rilievo cilindrico corrispondente su bumpMap
    bctx.save();
    bctx.translate(x, y);
    bctx.rotate(angle);
    bctx.fillStyle = "#c8c8c8";
    bctx.beginPath();
    bctx.moveTo(0, -width * 0.45);
    bctx.quadraticCurveTo(length * 0.55, -width * 0.6, length, 0);
    bctx.quadraticCurveTo(length * 0.55, width * 0.6, 0, width * 0.45);
    bctx.closePath();
    bctx.fill();
    bctx.strokeStyle = "#ffffff";
    bctx.lineWidth = 1.4;
    bctx.beginPath();
    bctx.moveTo(1, 0);
    bctx.lineTo(length * 0.9, 0);
    bctx.stroke();
    bctx.restore();
  };

  const drawStemAndNeedles = (
    sx: number,
    sy: number,
    ex: number,
    ey: number,
    needleCount: number,
    maxLen: number
  ) => {
    const dx = ex - sx;
    const dy = ey - sy;
    const baseAngle = Math.atan2(dy, dx);

    ctx.strokeStyle = "#523522";
    ctx.lineWidth = 4.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.stroke();

    bctx.strokeStyle = "#9e9e9e";
    bctx.lineWidth = 4.5;
    bctx.lineCap = "round";
    bctx.beginPath();
    bctx.moveTo(sx, sy);
    bctx.lineTo(ex, ey);
    bctx.stroke();

    for (let i = 0; i < needleCount; i++) {
      const t = 0.08 + (i / needleCount) * 0.92;
      const px = sx + dx * t;
      const py = sy + dy * t;
      const len = maxLen * (1 - t * 0.42) * (0.85 + (i % 3) * 0.08);
      const spread = 0.62 - t * 0.2;

      drawNeedle(px, py, baseAngle + spread, len, 6.2, "#6ab384", "#9be0b2");
      drawNeedle(px, py, baseAngle - spread, len, 6.2, "#6ab384", "#9be0b2");
      if (i % 2 === 0) {
        drawNeedle(px, py, baseAngle + (i % 4 === 0 ? 0.14 : -0.14), len * 0.85, 5.2, "#75bd8f", "#a6e8bc");
      }
    }

    drawNeedle(ex, ey, baseAngle, maxLen * 0.68, 5.5, "#78c292", "#b0f0c6");
  };

  drawStemAndNeedles(256, 492, 256, 52, 42, 74);
  drawStemAndNeedles(256, 410, 128, 258, 22, 62);
  drawStemAndNeedles(256, 410, 384, 258, 22, 62);
  drawStemAndNeedles(256, 290, 152, 148, 18, 54);
  drawStemAndNeedles(256, 290, 360, 148, 18, 54);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.needsUpdate = true;

  return { map, bumpMap };
}

function buildCrossedSprigGeometry(): THREE.BufferGeometry {
  const width = 0.34;
  const height = 0.44;
  const hw = width / 2;
  const angles = [THREE.MathUtils.degToRad(32), THREE.MathUtils.degToRad(-32)];

  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  angles.forEach((ang, planeIdx) => {
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    const baseVert = planeIdx * 4;

    const corners: Array<[number, number, number, number]> = [
      [-hw, 0, 0, 0],
      [hw, 0, 1, 0],
      [hw, height, 1, 1],
      [-hw, height, 0, 1],
    ];

    corners.forEach(([lx, ly, u, v]) => {
      const rx = lx * cos;
      const rz = lx * sin;
      positions.push(rx, ly, rz);
      // Curvatura 3D cilindrica del rametto: punte superiori rivolte verso l'alto, lati esterni arrotondati
      const vertBias = v > 0.5 ? 0.88 : 0.42;
      const n = new THREE.Vector3(rx * 1.45, vertBias, rz * 1.45 + 0.35).normalize();
      normals.push(n.x, n.y, n.z);
      uvs.push(u, v);
    });

    indices.push(baseVert, baseVert + 1, baseVert + 2, baseVert, baseVert + 2, baseVert + 3);
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

// ============================================================================
// Texture procedurale per fascia equatoriale in rilievo su palline
// ============================================================================
function createLuxuryBaubleTextures(): { bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const w = 512;
  const h = 256;

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bctx = bumpCanvas.getContext("2d")!;

  bctx.fillStyle = "#141414";
  bctx.fillRect(0, 0, w, h);

  const midY = h / 2;
  bctx.fillStyle = "#d8d8d8";
  bctx.fillRect(0, midY - 18, w, 3);
  bctx.fillRect(0, midY + 15, w, 3);

  const repeats = 16;
  const step = w / repeats;
  for (let i = 0; i < repeats; i++) {
    const cx = i * step + step / 2;
    bctx.fillStyle = "#ffffff";
    bctx.beginPath();
    bctx.moveTo(cx, midY - 11);
    bctx.lineTo(cx + 7, midY);
    bctx.lineTo(cx, midY + 11);
    bctx.lineTo(cx - 7, midY);
    bctx.closePath();
    bctx.fill();

    bctx.beginPath();
    bctx.arc(cx - step / 2, midY, 2.2, 0, Math.PI * 2);
    bctx.fill();
  }

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rctx = roughCanvas.getContext("2d")!;
  rctx.fillStyle = "#121212";
  rctx.fillRect(0, 0, w, h);
  rctx.fillStyle = "#484848";
  rctx.fillRect(0, midY - 18, w, 36);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.needsUpdate = true;

  return { bumpMap, roughnessMap };
}

// ============================================================================
// Illuminazione Dinamica via Refs in useFrame (Zero Re-Render React!)
// ============================================================================
function SceneLighting({
  ignitionStateRef,
}: {
  ignitionStateRef: MutableRefObject<IgnitionLiveState>;
}) {
  const { scene } = useThree();
  const hemiRef = useRef<THREE.HemisphereLight>(null);
  const ambientRef = useRef<THREE.AmbientLight>(null);
  const moonDirRef = useRef<THREE.DirectionalLight>(null);
  const warmDirRef = useRef<THREE.DirectionalLight>(null);
  const p0Ref = useRef<THREE.PointLight>(null);
  const p1Ref = useRef<THREE.PointLight>(null);
  const p2Ref = useRef<THREE.PointLight>(null);
  const p3Ref = useRef<THREE.PointLight>(null);

  const cMoonSky = useMemo(() => new THREE.Color("#7da4cc"), []);
  const cWarmSky = useMemo(() => new THREE.Color("#cfe3d6"), []);
  const cMoonGnd = useMemo(() => new THREE.Color("#081318"), []);
  const cWarmGnd = useMemo(() => new THREE.Color("#1a2a1e"), []);

  useFrame((_, dt) => {
    const st = ignitionStateRef.current;
    const eff = getEffectiveSpiral(st);
    const warmth = THREE.MathUtils.clamp(eff * 1.15, 0, 1);
    const preWarm = st.hold * 0.22;
    const factor = damp(10, dt);

    scene.environmentIntensity = THREE.MathUtils.lerp(
      scene.environmentIntensity,
      THREE.MathUtils.lerp(0.35, 1.15, warmth),
      factor
    );

    if (hemiRef.current) {
      hemiRef.current.color.lerpColors(cMoonSky, cWarmSky, warmth);
      hemiRef.current.groundColor.lerpColors(cMoonGnd, cWarmGnd, warmth);
      hemiRef.current.intensity = THREE.MathUtils.lerp(0.32, 0.58, warmth);
    }
    if (ambientRef.current) {
      ambientRef.current.intensity = THREE.MathUtils.lerp(0.14, 0.34, warmth);
    }
    if (moonDirRef.current) {
      moonDirRef.current.intensity = THREE.MathUtils.lerp(0.95, 0.45, warmth);
    }
    if (warmDirRef.current) {
      warmDirRef.current.intensity = THREE.MathUtils.lerp(0.28, 1.0, warmth);
    }

    if (p0Ref.current) {
      p0Ref.current.intensity = 1.9 * Math.max(preWarm * 1.6, THREE.MathUtils.smoothstep(eff, 0.0, 0.35));
    }
    if (p1Ref.current) {
      p1Ref.current.intensity = 1.85 * THREE.MathUtils.smoothstep(eff, 0.14, 0.52);
    }
    if (p2Ref.current) {
      p2Ref.current.intensity = 2.0 * THREE.MathUtils.smoothstep(eff, 0.36, 0.76);
    }
    if (p3Ref.current) {
      p3Ref.current.intensity = 2.2 * THREE.MathUtils.smoothstep(eff, 0.55, 0.96);
    }
  });

  return (
    <>
      <hemisphereLight ref={hemiRef} args={["#7da4cc", "#081318", 0.32]} />
      <ambientLight ref={ambientRef} intensity={0.14} color="#dce8e0" />
      <directionalLight ref={moonDirRef} position={[-4, 7, -3]} intensity={0.95} color="#9ec3eb" />
      <directionalLight ref={warmDirRef} position={[4.5, 6, 5]} intensity={0.28} color="#fff2db" />

      <pointLight ref={p0Ref} position={[0, -1.5, 3.0]} intensity={0} color="#ffd894" distance={7.2} decay={2} />
      <pointLight ref={p1Ref} position={[0, -1.1, -3.0]} intensity={0} color="#ffca70" distance={7.2} decay={2} />
      <pointLight ref={p2Ref} position={[-2.8, 0.4, 2.4]} intensity={0} color="#ffca70" distance={7.2} decay={2} />
      <pointLight ref={p3Ref} position={[2.8, 0.9, 2.5]} intensity={0} color="#ffca70" distance={7.2} decay={2} />
    </>
  );
}

// ============================================================================
// 1. Tronco, Tappeto Imperiale in Velluto Ricamato & 17 Regali Boutique 360°
// ============================================================================
const SKIRT_BASE_RADIUS = 2.28;

function getSkirtOuterRadius(theta: number, baseRadius = SKIRT_BASE_RADIUS): number {
  return baseRadius * (1 + 0.014 * Math.cos(theta * 24));
}

function getSkirtSurfaceY(u: number, theta: number): number {
  const cushion =
    0.015 *
    Math.sin(Math.min(1, u / 0.96) * Math.PI * 0.5) *
    (1 - THREE.MathUtils.smoothstep(u, 0.92, 1.0));
  const folds =
    (Math.sin(theta * 14 + Math.sin(theta * 3) * 0.35) * 0.012 +
      Math.sin(theta * 28 + 0.7) * 0.004) *
    THREE.MathUtils.smoothstep(u, 0.16, 0.75) *
    (1 - THREE.MathUtils.smoothstep(u, 0.9, 1.0));
  return 0.003 + cushion + folds;
}

function getSkirtSurfaceYAtXZ(x: number, z: number): number {
  const theta = Math.atan2(z, x);
  const u = Math.min(1, Math.hypot(x, z) / getSkirtOuterRadius(theta));
  return getSkirtSurfaceY(u, theta);
}

function buildDrapedTreeSkirtGeometry(radialSegs = 44, angularSegs = 144): THREE.BufferGeometry {
  const cols = angularSegs + 1;
  const vertCount = (radialSegs + 1) * cols;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);

  for (let i = 0; i <= radialSegs; i++) {
    const u = i / radialSegs;
    for (let j = 0; j <= angularSegs; j++) {
      const theta = (j / angularSegs) * Math.PI * 2;
      const r = u * getSkirtOuterRadius(theta);
      const y = getSkirtSurfaceY(u, theta);
      const idx = i * cols + j;

      positions[idx * 3] = Math.cos(theta) * r;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = Math.sin(theta) * r;

      uvs[idx * 2] = 0.5 + 0.485 * u * Math.cos(theta);
      uvs[idx * 2 + 1] = 0.5 - 0.485 * u * Math.sin(theta);
    }
  }

  const indices: number[] = [];
  for (let i = 0; i < radialSegs; i++) {
    for (let j = 0; j < angularSegs; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = (i + 1) * cols + j;
      const d = c + 1;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createLuxuryTreeSkirtTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  shadowMap: THREE.CanvasTexture;
  plinthMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const cx = size / 2;
  const cy = size / 2;
  const R = size * 0.485;

  const mapCanvas = document.createElement("canvas");
  mapCanvas.width = size;
  mapCanvas.height = size;
  const ctx = mapCanvas.getContext("2d")!;

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext("2d")!;

  // Base velluto cremisi reale
  const bgGrad = ctx.createRadialGradient(cx, cy, R * 0.12, cx, cy, R * 1.02);
  bgGrad.addColorStop(0, "#691222");
  bgGrad.addColorStop(0.55, "#4a0b17");
  bgGrad.addColorStop(0.88, "#32060f");
  bgGrad.addColorStop(1, "#22040a");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = "#585858";
  bCtx.fillRect(0, 0, size, size);

  // Micro-trama deterministica del velluto tramite tile 128x128 (50x più veloce)
  const tileSize = 128;
  const tileMap = document.createElement("canvas");
  tileMap.width = tileSize;
  tileMap.height = tileSize;
  const tmCtx = tileMap.getContext("2d")!;

  const tileBump = document.createElement("canvas");
  tileBump.width = tileSize;
  tileBump.height = tileSize;
  const tbCtx = tileBump.getContext("2d")!;

  let seed = 135792468;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < 450; i++) {
    const x = rand() * tileSize;
    const y = rand() * tileSize;
    const light = rand() > 0.5;
    tmCtx.fillStyle = light ? "rgba(255, 220, 210, 0.032)" : "rgba(0, 0, 0, 0.06)";
    tmCtx.fillRect(x, y, 1.5, 1.5);
    tbCtx.fillStyle = light ? "#686868" : "#484848";
    tbCtx.fillRect(x, y, 1.5, 1.5);
  }

  const mapPattern = ctx.createPattern(tileMap, "repeat");
  if (mapPattern) {
    ctx.fillStyle = mapPattern;
    ctx.fillRect(0, 0, size, size);
  }
  const bumpPattern = bCtx.createPattern(tileBump, "repeat");
  if (bumpPattern) {
    bCtx.fillStyle = bumpPattern;
    bCtx.fillRect(0, 0, size, size);
  }

  // Anello damasco jacquard tono su tono (u = 0.40..0.54)
  for (let k = 0; k < 16; k++) {
    const angle = (k / 16) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.fillStyle = "rgba(128, 28, 44, 0.26)";
    ctx.beginPath();
    ctx.moveTo(R * 0.39, 0);
    ctx.quadraticCurveTo(R * 0.47, -22, R * 0.54, 0);
    ctx.quadraticCurveTo(R * 0.47, 22, R * 0.39, 0);
    ctx.fill();
    ctx.restore();
  }

  // Doppia filigrana oro antico + 24 rombi (u = 0.56 & 0.585)
  [0.56, 0.585].forEach((u) => {
    ctx.strokeStyle = "rgba(226, 189, 110, 0.52)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, R * u, 0, Math.PI * 2);
    ctx.stroke();
  });
  for (let k = 0; k < 24; k++) {
    const angle = (k / 24) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx + Math.cos(angle) * R * 0.5725, cy + Math.sin(angle) * R * 0.5725);
    ctx.rotate(angle);
    ctx.fillStyle = "rgba(235, 200, 122, 0.65)";
    ctx.beginPath();
    ctx.moveTo(5, 0);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-5, 0);
    ctx.lineTo(0, -3.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Medaglione stella interno attorno al collare (u = 0.14..0.25)
  [0.16, 0.23].forEach((u) => {
    ctx.strokeStyle = "#e7c578";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx, cy, R * u, 0, Math.PI * 2);
    ctx.stroke();

    bCtx.strokeStyle = "#d0d0d0";
    bCtx.lineWidth = 2.8;
    bCtx.beginPath();
    bCtx.arc(cx, cy, R * u, 0, Math.PI * 2);
    bCtx.stroke();
  });
  for (let k = 0; k < 16; k++) {
    const angle = (k / 16) * Math.PI * 2;
    ctx.strokeStyle = "rgba(231, 197, 120, 0.78)";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * R * 0.16, cy + Math.sin(angle) * R * 0.16);
    ctx.lineTo(cx + Math.cos(angle) * R * 0.23, cy + Math.sin(angle) * R * 0.23);
    ctx.stroke();
  }

  // Grande Bordo Barocco in Oro Zecchino (u = 0.77..0.97)
  const pipingRings = [
    { u: 0.775, w: 3.0, col: "#f2d690" },
    { u: 0.795, w: 1.8, col: "#c2933c" },
    { u: 0.948, w: 1.8, col: "#c2933c" },
    { u: 0.968, w: 3.2, col: "#f2d690" },
  ];
  pipingRings.forEach(({ u, w, col }) => {
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.arc(cx, cy, R * u, 0, Math.PI * 2);
    ctx.stroke();

    bCtx.strokeStyle = "#e8e8e8";
    bCtx.lineWidth = w + 0.8;
    bCtx.beginPath();
    bCtx.arc(cx, cy, R * u, 0, Math.PI * 2);
    bCtx.stroke();
  });

  // 144 perline dorate lungo u = 0.958
  for (let p = 0; p < 144; p++) {
    const a = (p / 144) * Math.PI * 2;
    const px = cx + Math.cos(a) * R * 0.958;
    const py = cy + Math.sin(a) * R * 0.958;
    ctx.fillStyle = "#f7df9d";
    ctx.beginPath();
    ctx.arc(px, py, 2.2, 0, Math.PI * 2);
    ctx.fill();
    bCtx.fillStyle = "#f0f0f0";
    bCtx.beginPath();
    bCtx.arc(px, py, 2.4, 0, Math.PI * 2);
    bCtx.fill();
  }

  // 24 Motivi Barocchi Acanto / Fleur-de-Lis allineati alle 24 smerlature
  for (let k = 0; k < 24; k++) {
    const theta = (k / 24) * Math.PI * 2;

    const drawScroll = (targetCtx: CanvasRenderingContext2D, stroke: string, width: number, fill: string) => {
      targetCtx.save();
      targetCtx.translate(cx, cy);
      targetCtx.rotate(theta);
      targetCtx.strokeStyle = stroke;
      targetCtx.fillStyle = fill;
      targetCtx.lineWidth = width;
      targetCtx.lineCap = "round";

      // Volute a S simmetriche
      [-1, 1].forEach((side) => {
        targetCtx.beginPath();
        targetCtx.moveTo(R * 0.805, 0);
        targetCtx.bezierCurveTo(R * 0.83, side * 26, R * 0.91, side * 12, R * 0.92, side * 42);
        targetCtx.stroke();

        // Foglia d'alloro laterale
        targetCtx.beginPath();
        targetCtx.ellipse(R * 0.855, side * 22, 9, 4, side * 0.55, 0, Math.PI * 2);
        targetCtx.fill();
      });

      // Palmetta / Giglio centrale a 3 petali
      targetCtx.beginPath();
      targetCtx.moveTo(R * 0.835, 0);
      targetCtx.quadraticCurveTo(R * 0.885, -11, R * 0.93, 0);
      targetCtx.quadraticCurveTo(R * 0.885, 11, R * 0.835, 0);
      targetCtx.fill();

      targetCtx.restore();
    };

    drawScroll(ctx, "#7a5318", 5.2, "#a87a2a");
    drawScroll(ctx, "#efd28a", 3.0, "#f5dc99");
    drawScroll(bCtx, "#f4f4f4", 3.6, "#f4f4f4");

    // Bacca gioiello rubino/smeraldo alla giunzione tra due volute
    const midTheta = ((k + 0.5) / 24) * Math.PI * 2;
    const jx = cx + Math.cos(midTheta) * R * 0.875;
    const jy = cy + Math.sin(midTheta) * R * 0.875;
    ctx.fillStyle = k % 2 === 0 ? "#b51f32" : "#1b6e49";
    ctx.beginPath();
    ctx.arc(jx, jy, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#f2d690";
    ctx.lineWidth = 1.3;
    ctx.stroke();

    bCtx.fillStyle = "#ffffff";
    bCtx.beginPath();
    bCtx.arc(jx, jy, 4.2, 0, Math.PI * 2);
    bCtx.fill();
  }

  const map = new THREE.CanvasTexture(mapCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.anisotropy = 8;

  // Ombra morbida di contatto sotto i pacchi
  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const sCtx = shadowCanvas.getContext("2d")!;
  const sGrad = sCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  sGrad.addColorStop(0, "rgba(8, 3, 5, 0.65)");
  sGrad.addColorStop(0.55, "rgba(8, 3, 5, 0.34)");
  sGrad.addColorStop(1, "rgba(8, 3, 5, 0)");
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 128, 128);
  const shadowMap = new THREE.CanvasTexture(shadowCanvas);
  shadowMap.colorSpace = THREE.SRGBColorSpace;

  // Plinto sfumato a pavimento senza bordi netti
  const plinthCanvas = document.createElement("canvas");
  plinthCanvas.width = 256;
  plinthCanvas.height = 256;
  const pCtx = plinthCanvas.getContext("2d")!;
  const pGrad = pCtx.createRadialGradient(128, 128, 10, 128, 128, 126);
  pGrad.addColorStop(0, "rgba(10, 22, 16, 0.94)");
  pGrad.addColorStop(0.84, "rgba(8, 18, 13, 0.86)");
  pGrad.addColorStop(1, "rgba(5, 11, 8, 0)");
  pCtx.fillStyle = pGrad;
  pCtx.fillRect(0, 0, 256, 256);
  const plinthMap = new THREE.CanvasTexture(plinthCanvas);
  plinthMap.colorSpace = THREE.SRGBColorSpace;

  return { map, bumpMap, shadowMap, plinthMap };
}

const FLOOR_HALO_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FLOOR_HALO_FRAGMENT = /* glsl */ `
  uniform float uWarmth;
  uniform float uOpenedRatio;
  varying vec2 vUv;

  void main() {
    float r = length(vUv);
    if (r > 1.0) discard;

    // Ombra di contatto profonda direttamente sotto il tappeto (r < 0.57)
    float contactShadow = (1.0 - smoothstep(0.45, 0.58, r)) * 0.86;

    // Riflesso caldo satinato sul pavimento attorno al tappeto (r: 0.50 .. 0.98)
    float haloBand = smoothstep(0.49, 0.62, r) * (1.0 - smoothstep(0.68, 0.99, r));
    float warmthGain = (0.18 + 0.82 * uWarmth) * (1.0 + uOpenedRatio * 0.35);
    float haloAlpha = haloBand * 0.3 * warmthGain;

    vec3 shadowCol = vec3(0.015, 0.035, 0.028);
    vec3 warmFloorCol = mix(vec3(0.05, 0.11, 0.08), vec3(0.24, 0.145, 0.052), uWarmth);
    float alpha = clamp(contactShadow + haloAlpha, 0.0, 0.92);
    vec3 col = mix(warmFloorCol, shadowCol, contactShadow / max(alpha, 0.001));

    gl_FragColor = vec4(col, alpha);
  }
`;

function LuxuryTreeSkirt({
  textures,
  ignitionStateRef,
  openedRatio,
}: {
  textures: ReturnType<typeof createLuxuryTreeSkirtTextures>;
  ignitionStateRef: MutableRefObject<IgnitionLiveState>;
  openedRatio: number;
}) {
  const tasselsRef = useRef<THREE.InstancedMesh>(null);
  const floorMatRef = useRef<THREE.ShaderMaterial>(null);

  const floorUniforms = useMemo(
    () => ({
      uWarmth: { value: 0 },
      uOpenedRatio: { value: 0 },
    }),
    []
  );

  const { drapedGeo, cordGeo, tasselMatrices } = useMemo(() => {
    const skirt = buildDrapedTreeSkirtGeometry(44, 144);

    const cordPts: THREE.Vector3[] = [];
    const cordSteps = 192;
    for (let i = 0; i < cordSteps; i++) {
      const t = (i / cordSteps) * Math.PI * 2;
      const r = getSkirtOuterRadius(t);
      const y = getSkirtSurfaceY(1, t) + 0.006;
      cordPts.push(new THREE.Vector3(Math.cos(t) * r, y, Math.sin(t) * r));
    }
    const cord = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cordPts, true), 192, 0.012, 8, true);

    const tMats: THREE.Matrix4[] = [];
    const tasselCount = 48;
    const up = new THREE.Vector3(0, 1, 0);
    const radialDir = new THREE.Vector3();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3(1, 1, 1);
    const m = new THREE.Matrix4();

    for (let k = 0; k < tasselCount; k++) {
      const theta = (k / tasselCount) * Math.PI * 2;
      const r = getSkirtOuterRadius(theta) + 0.048;
      const y = getSkirtSurfaceY(1, theta) + 0.007;
      pos.set(Math.cos(theta) * r, y, Math.sin(theta) * r);
      // Punta del cono verso il cordone interno, frangia svasata verso l'esterno
      radialDir.set(-Math.cos(theta), 0.04, -Math.sin(theta)).normalize();
      quat.setFromUnitVectors(up, radialDir);
      m.compose(pos, quat, scale);
      tMats.push(m.clone());
    }

    return { drapedGeo: skirt, cordGeo: cord, tasselMatrices: tMats };
  }, []);

  useLayoutEffect(() => {
    const mesh = tasselsRef.current;
    if (!mesh) return;
    for (let i = 0; i < tasselMatrices.length; i++) {
      mesh.setMatrixAt(i, tasselMatrices[i]);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [tasselMatrices]);

  useFrame((_, dt) => {
    if (!floorMatRef.current) return;
    const st = ignitionStateRef.current;
    const eff = getEffectiveSpiral(st);
    const targetWarmth = THREE.MathUtils.clamp(eff * 1.1 + st.hold * 0.18, 0, 1);
    floorMatRef.current.uniforms.uWarmth.value = THREE.MathUtils.lerp(
      floorMatRef.current.uniforms.uWarmth.value,
      targetWarmth,
      damp(8, dt)
    );
    floorMatRef.current.uniforms.uOpenedRatio.value = THREE.MathUtils.lerp(
      floorMatRef.current.uniforms.uOpenedRatio.value,
      openedRatio,
      damp(4, dt)
    );
  });

  return (
    <group>
      {/* Ombra di contatto + riflesso caldo satinato sul pavimento attorno al tappeto */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.002, 0]}>
        <circleGeometry args={[4.35, 72]} />
        <shaderMaterial
          ref={floorMatRef}
          vertexShader={FLOOR_HALO_VERTEX}
          fragmentShader={FLOOR_HALO_FRAGMENT}
          uniforms={floorUniforms}
          transparent
          depthWrite={false}
        />
      </mesh>

      {/* Tappeto drappeggiato in velluto cremisi ricamato */}
      <mesh geometry={drapedGeo}>
        <meshPhysicalMaterial
          map={textures.map}
          bumpMap={textures.bumpMap}
          bumpScale={0.024}
          roughness={0.88}
          metalness={0.04}
          sheen={0.55}
          sheenRoughness={0.62}
          sheenColor="#9e2a3b"
          envMapIntensity={0.42}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Cordone intrecciato in oro zecchino lungo il bordo smerlato */}
      <mesh geometry={cordGeo}>
        <meshStandardMaterial color="#e5c06b" metalness={0.88} roughness={0.24} envMapIntensity={1.8} />
      </mesh>

      {/* 48 nappe dorate in passamaneria 3D */}
      <instancedMesh ref={tasselsRef} args={[undefined, undefined, tasselMatrices.length]}>
        <coneGeometry args={[0.015, 0.095, 10]} />
        <meshStandardMaterial color="#dfb962" metalness={0.84} roughness={0.3} envMapIntensity={1.6} />
      </instancedMesh>
    </group>
  );
}

function TreeBaseCollar() {
  return (
    <group position={[0, 0.01, 0]}>
      <mesh position={[0, 0.072, 0]}>
        <cylinderGeometry args={[0.24, 0.34, 0.135, 32]} />
        <meshStandardMaterial color="#5c401c" metalness={0.86} roughness={0.28} envMapIntensity={1.7} />
      </mesh>
      <mesh position={[0, 0.135, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.242, 0.013, 10, 36]} />
        <meshStandardMaterial color="#e6c373" metalness={0.92} roughness={0.18} envMapIntensity={2.0} />
      </mesh>
      <mesh position={[0, 0.012, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.338, 0.015, 10, 36]} />
        <meshStandardMaterial color="#e6c373" metalness={0.92} roughness={0.18} envMapIntensity={2.0} />
      </mesh>
    </group>
  );
}

function GiftContactShadows({
  shadows,
  map,
}: {
  shadows: Array<{ x: number; z: number; radiusX: number; radiusZ: number; rotationY?: number }>;
  map: THREE.CanvasTexture;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const euler = new THREE.Euler();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();

    for (let i = 0; i < shadows.length; i++) {
      const s = shadows[i];
      const y = getSkirtSurfaceYAtXZ(s.x, s.z) + 0.0025;
      pos.set(s.x, y, s.z);
      euler.set(-Math.PI / 2, 0, s.rotationY ?? 0, "XYZ");
      quat.setFromEuler(euler);
      scale.set(s.radiusX * 2.5, s.radiusZ * 2.5, 1);
      m.compose(pos, quat, scale);
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [shadows]);

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, shadows.length]}>
      <planeGeometry args={[1, 1]} />
      <meshBasicMaterial
        map={map}
        transparent
        depthWrite={false}
        opacity={0.58}
        polygonOffset
        polygonOffsetFactor={-1}
      />
    </instancedMesh>
  );
}

function BoutiqueEnvelopeBox({
  position,
  rotationY,
  size,
  boxColor,
  ribbonColor,
}: {
  position: [number, number, number];
  rotationY: number;
  size: [number, number, number];
  boxColor: string;
  ribbonColor: string;
}) {
  const [w, h, d] = size;
  const lidH = Math.min(0.036, h * 0.34);
  const ribbonX = -w * 0.14;
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, (h - lidH * 0.35) / 2, 0]}>
        <boxGeometry args={[w, h - lidH * 0.35, d]} />
        <meshStandardMaterial color={boxColor} roughness={0.44} metalness={0.1} envMapIntensity={0.8} />
      </mesh>
      <mesh position={[0, h - lidH / 2, 0]}>
        <boxGeometry args={[w + 0.018, lidH, d + 0.018]} />
        <meshStandardMaterial color={boxColor} roughness={0.38} metalness={0.14} envMapIntensity={0.9} />
      </mesh>
      {/* Fascia nastro asimmetrica */}
      <mesh position={[ribbonX, h / 2, 0]}>
        <boxGeometry args={[w * 0.15, h + 0.008, d + 0.026]} />
        <meshStandardMaterial color={ribbonColor} roughness={0.24} metalness={0.85} envMapIntensity={1.6} />
      </mesh>
      <group position={[ribbonX, h + 0.004, 0]}>
        <RosetteBow y={0} scale={0.76} ribbonColor={ribbonColor} />
      </group>
      {/* Sigillo dorato in rilievo */}
      <mesh position={[w * 0.18, h + 0.004, d * 0.14]}>
        <cylinderGeometry args={[0.022, 0.022, 0.008, 16]} />
        <meshStandardMaterial color="#e6c373" roughness={0.22} metalness={0.9} envMapIntensity={1.9} />
      </mesh>
    </group>
  );
}

function CylindricalBolsterGift({
  position,
  rotationY,
  radius,
  length,
  boxColor,
  ribbonColor,
}: {
  position: [number, number, number];
  rotationY: number;
  radius: number;
  length: number;
  boxColor: string;
  ribbonColor: string;
}) {
  return (
    <group position={[position[0], position[1] + radius, position[2]]} rotation={[0, rotationY, 0]}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[radius, radius, length, 24]} />
        <meshStandardMaterial color={boxColor} roughness={0.44} metalness={0.12} envMapIntensity={0.85} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[0, 0, side * length * 0.34]}>
            <torusGeometry args={[radius + 0.003, 0.009, 8, 24]} />
            <meshStandardMaterial color={ribbonColor} roughness={0.24} metalness={0.86} envMapIntensity={1.65} />
          </mesh>
          <mesh
            position={[0, 0, side * (length / 2 + 0.025)]}
            rotation={[side * (Math.PI / 2), 0, 0]}
          >
            <coneGeometry args={[radius * 1.12, 0.065, 16]} />
            <meshStandardMaterial color={boxColor} roughness={0.4} metalness={0.16} envMapIntensity={0.9} />
          </mesh>
        </group>
      ))}
      <RosetteBow y={radius + 0.004} scale={0.72} ribbonColor={ribbonColor} />
    </group>
  );
}
let cachedRosetteBowGeo: THREE.BufferGeometry | null = null;
function getRosetteBowGeometry(): THREE.BufferGeometry {
  if (cachedRosetteBowGeo) return cachedRosetteBowGeo;
  const loopGeo = new THREE.TorusGeometry(0.028, 0.0085, 8, 16);
  const knotGeo = new THREE.SphereGeometry(0.016, 10, 10);
  const parts: Array<{ geo: THREE.BufferGeometry; matrix: THREE.Matrix4 }> = [];

  const rotY = new THREE.Matrix4();
  const trans = new THREE.Matrix4().makeTranslation(0.032, 0.015, 0);
  const tilt = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.25, 0, -0.38));
  const localLoop = trans.clone().multiply(tilt);

  for (let i = 0; i < 4; i++) {
    rotY.makeRotationY((i * Math.PI) / 2);
    parts.push({ geo: loopGeo, matrix: rotY.clone().multiply(localLoop) });
  }
  parts.push({ geo: knotGeo, matrix: new THREE.Matrix4().makeTranslation(0, 0.018, 0) });

  cachedRosetteBowGeo = mergeUntexturedGeometries(parts);
  loopGeo.dispose();
  knotGeo.dispose();
  return cachedRosetteBowGeo;
}

function RosetteBow({
  y,
  scale = 1,
  ribbonColor,
}: {
  y: number;
  scale?: number;
  ribbonColor: string;
}) {
  return (
    <mesh position={[0, y, 0]} scale={scale} geometry={getRosetteBowGeometry()}>
      <meshStandardMaterial color={ribbonColor} roughness={0.22} metalness={0.86} envMapIntensity={1.65} />
    </mesh>
  );
}

function SteppedGiftBox({
  position,
  rotationY,
  size,
  boxColor,
  ribbonColor,
}: {
  position: [number, number, number];
  rotationY: number;
  size: [number, number, number];
  boxColor: string;
  ribbonColor: string;
}) {
  const [w, h, d] = size;
  const lidH = Math.min(0.055, h * 0.22);
  return (
    <group position={[position[0], position[1], position[2]]} rotation={[0, rotationY, 0]}>
      {/* Corpo scatola */}
      <mesh position={[0, (h - lidH * 0.4) / 2, 0]}>
        <boxGeometry args={[w, h - lidH * 0.4, d]} />
        <meshStandardMaterial color={boxColor} roughness={0.48} metalness={0.08} envMapIntensity={0.75} />
      </mesh>
      {/* Coperchio leggermente sporgente */}
      <mesh position={[0, h - lidH / 2, 0]}>
        <boxGeometry args={[w + 0.022, lidH, d + 0.022]} />
        <meshStandardMaterial color={boxColor} roughness={0.42} metalness={0.12} envMapIntensity={0.85} />
      </mesh>
      {/* Nastri incrociati */}
      <mesh position={[0, h / 2, 0]}>
        <boxGeometry args={[w + 0.032, h + 0.01, d * 0.14]} />
        <meshStandardMaterial color={ribbonColor} roughness={0.24} metalness={0.86} envMapIntensity={1.6} />
      </mesh>
      <mesh position={[0, h / 2, 0]}>
        <boxGeometry args={[w * 0.14, h + 0.01, d + 0.032]} />
        <meshStandardMaterial color={ribbonColor} roughness={0.24} metalness={0.86} envMapIntensity={1.6} />
      </mesh>
      <RosetteBow y={h + 0.004} scale={Math.min(1.1, w * 2.5)} ribbonColor={ribbonColor} />
    </group>
  );
}

function CylinderHatBox({
  position,
  radius,
  height,
  boxColor,
  ribbonColor,
}: {
  position: [number, number, number];
  radius: number;
  height: number;
  boxColor: string;
  ribbonColor: string;
}) {
  return (
    <group position={[position[0], position[1], position[2]]}>
      <mesh position={[0, height / 2, 0]}>
        <cylinderGeometry args={[radius, radius, height, 28]} />
        <meshStandardMaterial color={boxColor} roughness={0.35} metalness={0.62} envMapIntensity={1.4} />
      </mesh>
      <mesh position={[0, height - 0.022, 0]}>
        <cylinderGeometry args={[radius + 0.015, radius + 0.015, 0.05, 28]} />
        <meshStandardMaterial color={boxColor} roughness={0.3} metalness={0.7} envMapIntensity={1.5} />
      </mesh>
      <mesh position={[0, height / 2, 0]}>
        <boxGeometry args={[radius * 2 + 0.034, height + 0.01, radius * 0.2]} />
        <meshStandardMaterial color={ribbonColor} roughness={0.26} metalness={0.72} envMapIntensity={1.45} />
      </mesh>
      <RosetteBow y={height + 0.004} scale={0.95} ribbonColor={ribbonColor} />
    </group>
  );
}

function OctagonalGiftBox({
  position,
  rotationY,
  radius,
  height,
  boxColor,
  ribbonColor,
}: {
  position: [number, number, number];
  rotationY: number;
  radius: number;
  height: number;
  boxColor: string;
  ribbonColor: string;
}) {
  return (
    <group position={[position[0], position[1], position[2]]} rotation={[0, rotationY, 0]}>
      <mesh position={[0, height / 2, 0]}>
        <cylinderGeometry args={[radius, radius, height, 8]} />
        <meshStandardMaterial color={boxColor} roughness={0.44} metalness={0.14} envMapIntensity={0.85} />
      </mesh>
      <mesh position={[0, height - 0.022, 0]}>
        <cylinderGeometry args={[radius + 0.016, radius + 0.016, 0.048, 8]} />
        <meshStandardMaterial color={boxColor} roughness={0.38} metalness={0.18} envMapIntensity={0.95} />
      </mesh>
      <mesh position={[0, height / 2, 0]}>
        <boxGeometry args={[radius * 1.9 + 0.02, height + 0.01, radius * 0.22]} />
        <meshStandardMaterial color={ribbonColor} roughness={0.24} metalness={0.85} envMapIntensity={1.6} />
      </mesh>
      <RosetteBow y={height + 0.004} scale={0.9} ribbonColor={ribbonColor} />
    </group>
  );
}

function TallTowerGiftBox({
  position,
  rotationY,
  width,
  height,
  boxColor,
  ribbonColor,
}: {
  position: [number, number, number];
  rotationY: number;
  width: number;
  height: number;
  boxColor: string;
  ribbonColor: string;
}) {
  return (
    <group position={[position[0], position[1], position[2]]} rotation={[0, rotationY, 0]}>
      <mesh position={[0, height / 2, 0]}>
        <boxGeometry args={[width, height, width]} />
        <meshStandardMaterial color={boxColor} roughness={0.42} metalness={0.12} envMapIntensity={0.85} />
      </mesh>
      {/* Fascia orizzontale sul collo superiore */}
      <mesh position={[0, height * 0.78, 0]}>
        <boxGeometry args={[width + 0.014, 0.032, width + 0.014]} />
        <meshStandardMaterial color={ribbonColor} roughness={0.24} metalness={0.86} envMapIntensity={1.6} />
      </mesh>
      <mesh position={[0, height / 2, 0]}>
        <boxGeometry args={[width + 0.01, height + 0.008, width * 0.18]} />
        <meshStandardMaterial color={ribbonColor} roughness={0.24} metalness={0.86} envMapIntensity={1.6} />
      </mesh>
      <RosetteBow y={height + 0.003} scale={0.78} ribbonColor={ribbonColor} />
    </group>
  );
}

function StackedGiftPair({
  position,
  rotationY,
  bottomColor,
  topColor,
  ribbonColor,
}: {
  position: [number, number, number];
  rotationY: number;
  bottomColor: string;
  topColor: string;
  ribbonColor: string;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <SteppedGiftBox
        position={[0, 0, 0]}
        rotationY={0}
        size={[0.48, 0.15, 0.36]}
        boxColor={bottomColor}
        ribbonColor={ribbonColor}
      />
      <SteppedGiftBox
        position={[0.02, 0.15, 0.01]}
        rotationY={0.34}
        size={[0.24, 0.14, 0.22]}
        boxColor={topColor}
        ribbonColor={ribbonColor}
      />
    </group>
  );
}

function TreeTrunkAndGifts({
  ignitionStateRef,
  openedRatio,
}: {
  ignitionStateRef: MutableRefObject<IgnitionLiveState>;
  openedRatio: number;
}) {
  const skirtTextures = useMemo(() => createLuxuryTreeSkirtTextures(), []);
  const skirtDisposables = useMemo(
    () => [skirtTextures.map, skirtTextures.bumpMap, skirtTextures.shadowMap, skirtTextures.plinthMap],
    [skirtTextures]
  );
  useDisposeOnUnmount(skirtDisposables);

  const giftShadows = useMemo(
    () => [
      { x: 0.46, z: 0.96, radiusX: 0.14, radiusZ: 0.14, rotationY: -0.24 },
      { x: 0.14, z: 1.25, radiusX: 0.21, radiusZ: 0.21 },
      { x: 0.88, z: 0.86, radiusX: 0.26, radiusZ: 0.21, rotationY: -0.36 },
      { x: 0.58, z: 1.38, radiusX: 0.23, radiusZ: 0.17, rotationY: 0.28 },
      { x: -0.38, z: 1.16, radiusX: 0.2, radiusZ: 0.2, rotationY: 0.28 },
      { x: -0.9, z: 0.86, radiusX: 0.24, radiusZ: 0.21, rotationY: 0.44 },
      { x: -0.52, z: 0.72, radiusX: 0.13, radiusZ: 0.13, rotationY: 0.32 },
      { x: -1.24, z: 0.1, radiusX: 0.2, radiusZ: 0.21, rotationY: 0.26 },
      { x: -1.12, z: -0.46, radiusX: 0.2, radiusZ: 0.2 },
      { x: -1.48, z: -0.22, radiusX: 0.12, radiusZ: 0.22, rotationY: 0.18 },
      { x: -0.74, z: -0.92, radiusX: 0.22, radiusZ: 0.19, rotationY: -0.52 },
      { x: -0.32, z: -0.94, radiusX: 0.13, radiusZ: 0.13, rotationY: 0.18 },
      { x: 0.16, z: -1.26, radiusX: 0.26, radiusZ: 0.21, rotationY: 2.75 },
      { x: 0.74, z: -0.96, radiusX: 0.22, radiusZ: 0.22, rotationY: 0.5 },
      { x: 0.58, z: -1.38, radiusX: 0.21, radiusZ: 0.16, rotationY: -0.42 },
      { x: 1.26, z: 0.08, radiusX: 0.19, radiusZ: 0.19, rotationY: -0.68 },
      { x: 1.08, z: -0.44, radiusX: 0.19, radiusZ: 0.19 },
    ],
    []
  );

  const yAt = getSkirtSurfaceYAtXZ;

  return (
    <group>
      <mesh position={[0, -0.15, 0]}>
        <cylinderGeometry args={[0.036, 0.23, 4.54, 16]} />
        <meshStandardMaterial color="#22140b" roughness={0.96} metalness={0.02} envMapIntensity={0.06} />
      </mesh>

      <group position={[0, -2.42, 0]}>
        <LuxuryTreeSkirt
          textures={skirtTextures}
          ignitionStateRef={ignitionStateRef}
          openedRatio={openedRatio}
        />
        <TreeBaseCollar />

        {/* 17 ombre di contatto in 1 solo draw call */}
        <GiftContactShadows shadows={giftShadows} map={skirtTextures.shadowMap} />

        {/* === 17 Pacchi Boutique distribuiti a 360° (6 cluster editoriali) === */}

        {/* Cluster Front-Destra */}
        <TallTowerGiftBox
          position={[0.46, yAt(0.46, 0.96), 0.96]}
          rotationY={-0.24}
          width={0.18}
          height={0.39}
          boxColor="#f3e8d4"
          ribbonColor="#9e2230"
        />
        <CylinderHatBox
          position={[0.14, yAt(0.14, 1.25), 1.25]}
          radius={0.2}
          height={0.23}
          boxColor="#c79d4c"
          ribbonColor="#164f37"
        />
        <StackedGiftPair
          position={[0.88, yAt(0.88, 0.86), 0.86]}
          rotationY={-0.36}
          bottomColor="#182d52"
          topColor="#382218"
          ribbonColor="#e6c373"
        />
        <BoutiqueEnvelopeBox
          position={[0.58, yAt(0.58, 1.38), 1.38]}
          rotationY={0.28}
          size={[0.42, 0.11, 0.28]}
          boxColor="#134630"
          ribbonColor="#ebd08d"
        />

        {/* Cluster Front-Sinistra */}
        <OctagonalGiftBox
          position={[-0.38, yAt(-0.38, 1.16), 1.16]}
          rotationY={0.28}
          radius={0.18}
          height={0.21}
          boxColor="#522040"
          ribbonColor="#ebc49f"
        />
        <SteppedGiftBox
          position={[-0.9, yAt(-0.9, 0.86), 0.86]}
          rotationY={0.44}
          size={[0.42, 0.28, 0.36]}
          boxColor="#8c1d2b"
          ribbonColor="#faf0da"
        />
        <TallTowerGiftBox
          position={[-0.52, yAt(-0.52, 0.72), 0.72]}
          rotationY={0.32}
          width={0.16}
          height={0.35}
          boxColor="#184a34"
          ribbonColor="#e5c172"
        />

        {/* Cluster Fianco Ovest (Sinistra) */}
        <SteppedGiftBox
          position={[-1.24, yAt(-1.24, 0.1), 0.1]}
          rotationY={0.26}
          size={[0.34, 0.22, 0.36]}
          boxColor="#9c5834"
          ribbonColor="#faf0dc"
        />
        <CylinderHatBox
          position={[-1.12, yAt(-1.12, -0.46), -0.46]}
          radius={0.19}
          height={0.25}
          boxColor="#1b3159"
          ribbonColor="#f2dfb3"
        />
        <CylindricalBolsterGift
          position={[-1.48, yAt(-1.48, -0.22), -0.22]}
          rotationY={0.18}
          radius={0.082}
          length={0.36}
          boxColor="#f4ead7"
          ribbonColor="#8c1d2b"
        />

        {/* Cluster Retro-Sinistra */}
        <SteppedGiftBox
          position={[-0.74, yAt(-0.74, -0.92), -0.92]}
          rotationY={-0.52}
          size={[0.38, 0.26, 0.32]}
          boxColor="#f3e8d4"
          ribbonColor="#8c1d2b"
        />
        <TallTowerGiftBox
          position={[-0.32, yAt(-0.32, -0.94), -0.94]}
          rotationY={0.18}
          width={0.17}
          height={0.37}
          boxColor="#6e1523"
          ribbonColor="#e6c373"
        />

        {/* Cluster Retro / Nord-Est */}
        <StackedGiftPair
          position={[0.16, yAt(0.16, -1.26), -1.26]}
          rotationY={2.75}
          bottomColor="#841b28"
          topColor="#f5ebd6"
          ribbonColor="#e5c170"
        />
        <OctagonalGiftBox
          position={[0.74, yAt(0.74, -0.96), -0.96]}
          rotationY={0.5}
          radius={0.21}
          height={0.24}
          boxColor="#557564"
          ribbonColor="#f0d592"
        />
        <BoutiqueEnvelopeBox
          position={[0.58, yAt(0.58, -1.38), -1.38]}
          rotationY={-0.42}
          size={[0.38, 0.11, 0.26]}
          boxColor="#c79d4c"
          ribbonColor="#fbf3e2"
        />

        {/* Cluster Fianco Est (Destra) */}
        <SteppedGiftBox
          position={[1.26, yAt(1.26, 0.08), 0.08]}
          rotationY={-0.68}
          size={[0.32, 0.24, 0.32]}
          boxColor="#164f37"
          ribbonColor="#e2c27a"
        />
        <CylinderHatBox
          position={[1.08, yAt(1.08, -0.44), -0.44]}
          radius={0.175}
          height={0.21}
          boxColor="#4d1d3b"
          ribbonColor="#f0d399"
        />
      </group>
    </group>
  );
}

// ============================================================================
// 2. Chioma Botanica Morbida di Abete Nordmann
// ============================================================================
function RealisticFirFoliage({
  ignitionStateRef,
}: {
  ignitionStateRef: MutableRefObject<IgnitionLiveState>;
}) {
  const foliageRef = useRef<THREE.InstancedMesh>(null);
  const woodRef = useRef<THREE.InstancedMesh>(null);

  const sprigTextures = useMemo(() => createPineSprigTextures(), []);
  const sprigGeo = useMemo(() => buildCrossedSprigGeometry(), []);
  const foliageDisposables = useMemo(
    () => [sprigTextures.map, sprigTextures.bumpMap, sprigGeo],
    [sprigTextures, sprigGeo]
  );
  useDisposeOnUnmount(foliageDisposables);

  const prefersReducedMotion = useMemo(
    () =>
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches),
    []
  );

  const foliageWarmthUniform = useMemo(() => ({ value: 0 }), []);
  const foliageTimeUniform = useMemo(() => ({ value: 0 }), []);
  const foliageIgnitionYUniform = useMemo(() => ({ value: -2.3 }), []);

  useFrame((state, dt) => {
    const st = ignitionStateRef.current;
    const eff = getEffectiveSpiral(st);
    const targetWarmth = THREE.MathUtils.clamp(eff * 1.1 + st.hold * 0.2, 0, 1);
    foliageWarmthUniform.value = THREE.MathUtils.lerp(
      foliageWarmthUniform.value,
      targetWarmth,
      damp(8, dt)
    );
    foliageTimeUniform.value = prefersReducedMotion ? 0 : state.clock.elapsedTime;
    foliageIgnitionYUniform.value =
      st.phase === "lit" ? 3.2 : THREE.MathUtils.lerp(-2.3, 3.2, eff);
  });

  const { foliageMatrices, foliageColors, woodMatrices } = useMemo(() => {
    const fMats: THREE.Matrix4[] = [];
    const fCols: THREE.Color[] = [];
    const wMats: THREE.Matrix4[] = [];

    const up = new THREE.Vector3(0, 1, 0);
    const dir = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scaleVec = new THREE.Vector3();
    const matrix = new THREE.Matrix4();

    const cInner = new THREE.Color("#071e12");
    const cMid = new THREE.Color("#174f32");
    const cTip = new THREE.Color("#2d7a51");
    const cFrost = new THREE.Color("#5c9676");

    let seed = 20261224;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    const whorls = 22;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    for (let w = 0; w < whorls; w++) {
      const h = w / (whorls - 1);
      const yBase = -1.78 + h * 4.14;
      const maxR = getTreeRadiusAtY(yBase);
      const branchCount = Math.round(THREE.MathUtils.lerp(20, 7, Math.pow(h, 0.88)));

      // Collare di rametti interni per avvolgere naturalmente il tronco centrale
      const collarCount = h < 0.85 ? 4 : 3;
      for (let c = 0; c < collarCount; c++) {
        const ca = (c / collarCount) * Math.PI * 2 + w * 1.1 + rand() * 0.4;
        const cr = 0.06 + rand() * Math.min(0.14, maxR * 0.28);
        pos.set(Math.cos(ca) * cr, yBase + (rand() - 0.5) * 0.08, Math.sin(ca) * cr);
        dir.set(Math.cos(ca) * 0.72, 0.62, Math.sin(ca) * 0.72).normalize();
        quat.setFromUnitVectors(up, dir);
        const cs = THREE.MathUtils.lerp(0.92, 0.48, h);
        scaleVec.set(cs, cs * 0.95, cs);
        matrix.compose(pos, quat, scaleVec);
        fMats.push(matrix.clone());
        fCols.push(c % 2 === 0 ? cInner : cMid);
      }

      for (let b = 0; b < branchCount; b++) {
        const angle = (b / branchCount) * Math.PI * 2 + w * goldenAngle * 0.5 + (rand() - 0.5) * 0.1;
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        const branchLen = maxR * (0.94 + rand() * 0.09);
        const droop = THREE.MathUtils.lerp(-0.16, 0.14, Math.pow(h, 1.1));

        const startPos = new THREE.Vector3(cosA * 0.04, yBase + 0.03, sinA * 0.04);
        const endPos = new THREE.Vector3(cosA * branchLen * 0.78, yBase + droop * 0.7, sinA * branchLen * 0.78);
        const branchMid = startPos.clone().add(endPos).multiplyScalar(0.5);
        const branchDir = endPos.clone().sub(startPos);
        const bLen = branchDir.length();
        quat.setFromUnitVectors(up, branchDir.normalize());
        scaleVec.set(1 - h * 0.45, bLen, 1 - h * 0.45);
        matrix.compose(branchMid, quat, scaleVec);
        wMats.push(matrix.clone());

        const sprigsPerBranch = Math.max(4, Math.round(THREE.MathUtils.lerp(12, 4, h)));
        const baseScale = THREE.MathUtils.lerp(1.22, 0.56, h);

        for (let t = 0; t < sprigsPerBranch; t++) {
          const frac = (t + 0.25) / sprigsPerBranch;
          const rDist = frac * branchLen;
          const yCurve = yBase + droop * Math.pow(frac, 1.2) * (1 - h * 0.4);

          const sideSign = t % 2 === 0 ? 1 : -1;
          const latSpread = frac > 0.2 && frac < 0.92 ? sideSign * (0.04 + rand() * 0.06) * (1 - h * 0.4) : 0;

          pos.set(
            cosA * rDist - sinA * latSpread,
            yCurve + (rand() - 0.5) * 0.035,
            sinA * rDist + cosA * latSpread
          );

          const lateralTilt = latSpread !== 0 ? sideSign * 0.42 : (rand() - 0.5) * 0.16;
          dir
            .set(
              cosA - sinA * lateralTilt,
              droop * 0.35 + (rand() - 0.3) * 0.28 + (frac > 0.85 ? 0.18 : 0),
              sinA + cosA * lateralTilt
            )
            .normalize();

          quat.setFromUnitVectors(up, dir);
          const s = baseScale * (0.78 + frac * 0.35) * (0.9 + rand() * 0.2);
          scaleVec.set(s, s * (0.95 + rand() * 0.22), s);

          matrix.compose(pos, quat, scaleVec);
          fMats.push(matrix.clone());

          let col: THREE.Color;
          if (frac < 0.35) col = cInner;
          else if (frac < 0.78) col = cMid;
          else col = rand() < 0.14 ? cFrost : cTip;
          fCols.push(col);

          // Ventagli laterali a V sui palchi esterni per chioma folta da abete Nordmann
          if (frac > 0.44 && frac < 0.9 && t % 2 === 0 && h < 0.88) {
            const fanSign = (t + b) % 2 === 0 ? 1 : -1;
            const fanTilt = fanSign * 0.48;
            pos.set(
              cosA * rDist - sinA * fanSign * 0.065,
              yCurve + 0.015,
              sinA * rDist + cosA * fanSign * 0.065
            );
            dir.set(cosA - sinA * fanTilt, droop * 0.28 + 0.12, sinA + cosA * fanTilt).normalize();
            quat.setFromUnitVectors(up, dir);
            const fs = s * 0.82;
            scaleVec.set(fs, fs, fs);
            matrix.compose(pos, quat, scaleVec);
            fMats.push(matrix.clone());
            fCols.push(frac > 0.76 ? cTip : cMid);
          }
        }
      }
    }

    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      pos.set(Math.cos(a) * 0.02, 2.24, Math.sin(a) * 0.02);
      dir.set(Math.cos(a) * 0.28, 1, Math.sin(a) * 0.28).normalize();
      quat.setFromUnitVectors(up, dir);
      scaleVec.set(0.55, 0.72, 0.55);
      matrix.compose(pos, quat, scaleVec);
      fMats.push(matrix.clone());
      fCols.push(k % 4 === 0 ? cFrost : cTip);
    }

    return { foliageMatrices: fMats, foliageColors: fCols, woodMatrices: wMats };
  }, []);

  useLayoutEffect(() => {
    const fMesh = foliageRef.current;
    if (fMesh) {
      for (let i = 0; i < foliageMatrices.length; i++) {
        fMesh.setMatrixAt(i, foliageMatrices[i]);
        fMesh.setColorAt(i, foliageColors[i]);
      }
      fMesh.instanceMatrix.needsUpdate = true;
      if (fMesh.instanceColor) fMesh.instanceColor.needsUpdate = true;
    }

    const wMesh = woodRef.current;
    if (wMesh) {
      for (let i = 0; i < woodMatrices.length; i++) {
        wMesh.setMatrixAt(i, woodMatrices[i]);
      }
      wMesh.instanceMatrix.needsUpdate = true;
    }
  }, [foliageMatrices, foliageColors, woodMatrices]);

  return (
    <group>
      <instancedMesh ref={woodRef} args={[undefined, undefined, woodMatrices.length]}>
        <cylinderGeometry args={[0.01, 0.022, 1, 6]} />
        <meshStandardMaterial color="#29180e" roughness={0.95} metalness={0.02} envMapIntensity={0.06} />
      </instancedMesh>

      <instancedMesh ref={foliageRef} args={[sprigGeo, undefined, foliageMatrices.length]}>
        <meshStandardMaterial
          map={sprigTextures.map}
          bumpMap={sprigTextures.bumpMap}
          bumpScale={0.02}
          alphaTest={0.32}
          side={THREE.DoubleSide}
          color="#ffffff"
          roughness={0.52}
          metalness={0.05}
          envMapIntensity={0.42}
          customProgramCacheKey={() => "cinematic-pine-rim-v4"}
          onBeforeCompile={(shader) => {
            shader.uniforms.uWarmth = foliageWarmthUniform;
            shader.uniforms.uTime = foliageTimeUniform;
            shader.uniforms.uIgnitionY = foliageIgnitionYUniform;
            shader.vertexShader = shader.vertexShader
              .replace(
                "#include <common>",
                "#include <common>\nuniform float uTime;\nvarying vec3 vTreePos;\nvarying float vRadialRatio;"
              )
              .replace(
                "#include <begin_vertex>",
                `
                #include <begin_vertex>
                #ifdef USE_INSTANCING
                  vec4 treeWorld = instanceMatrix * vec4(transformed, 1.0);
                  vTreePos = treeWorld.xyz;
                  float hTree = clamp((vTreePos.y + 1.78) / 4.14, 0.0, 1.0);
                  float treeR = 1.82 * pow(max(0.0001, 1.0 - hTree), 0.88) + 0.06;
                  vRadialRatio = clamp(length(vTreePos.xz) / max(0.18, treeR), 0.0, 1.2);
                  float tipMask = smoothstep(0.35, 1.4, length(instanceMatrix[3].xz));
                  float sway = sin(uTime * 1.15 + instanceMatrix[3].y * 2.4 + instanceMatrix[3].x * 1.9) * 0.007 * tipMask;
                  transformed.x += sway;
                  transformed.z += sway * 0.8;
                #else
                  vTreePos = transformed;
                  vRadialRatio = 1.0;
                #endif
                `
              );
            shader.fragmentShader = shader.fragmentShader
              .replace(
                "#include <common>",
                "#include <common>\nuniform float uWarmth;\nuniform float uIgnitionY;\nvarying vec3 vTreePos;\nvarying float vRadialRatio;"
              )
              .replace(
                "#include <opaque_fragment>",
                `
                // Ombreggiatura profonda della chioma interna
                float canopyAO = mix(0.22, 1.0, smoothstep(0.12, 0.88, vRadialRatio));
                outgoingLight *= canopyAO;

                // Luce calda fisica riflessa sugli aghi verdi strettamente vicini alle lucine
                float litMask = smoothstep(vTreePos.y - 0.28, vTreePos.y + 0.05, uIgnitionY);
                float ang = atan(vTreePos.z, vTreePos.x);
                float turns9 = 9.0;
                float tBase = clamp((2.28 - vTreePos.y) / 4.02, 0.0, 1.0);
                float kTurn = floor(tBase * turns9 - ang / 6.2831853 + 0.5);
                float tNearest = (kTurn + ang / 6.2831853) / turns9;
                float yStrand = 2.28 - clamp(tNearest, 0.0, 1.0) * 4.02 - 0.035;
                float dyS = vTreePos.y - yStrand;
                float drS = vRadialRatio - 1.02;
                float dBulbSq = dyS * dyS + drS * drS * 0.45;
                float fairyProximity = exp(-dBulbSq * 190.0) * litMask;

                vec3 viewDirV = normalize(vViewPosition);
                vec3 normV = normalize(normal);
                float ndotv = clamp(abs(dot(normV, viewDirV)), 0.0, 0.9999);
                float waxySpec = pow(max(0.0001, 1.0 - ndotv), 2.1) * 0.7 + 0.3;
                outgoingLight += diffuseColor.rgb * vec3(1.15, 0.72, 0.22) * fairyProximity * (0.55 + 0.65 * waxySpec);
                outgoingLight += vec3(0.14, 0.09, 0.03) * fairyProximity * waxySpec;

                // Braci calde soffuse nel cuore interno
                float innerEmber = (1.0 - smoothstep(0.2, 0.72, vRadialRatio)) * litMask * uWarmth;
                outgoingLight += vec3(0.08, 0.048, 0.015) * innerEmber;

                // Rim light dorata Fresnel sulle punte
                float pineRim = pow(max(0.0001, 1.0 - ndotv), 3.0);
                outgoingLight += vec3(0.1, 0.085, 0.03) * pineRim * (0.2 + 0.8 * uWarmth);
                #include <opaque_fragment>
                `
              );
          }}
        />
      </instancedMesh>
    </group>
  );
}

// ============================================================================
// 3. Lucine Sincronizzate con l'Onda d'Accensione + Ghirlanda di Perle
// ============================================================================
const FAIRY_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uIgnitionY;
  uniform float uClimax;
  attribute float aScale;
  attribute float aPhase;
  varying float vTwinkle;
  varying float vPosY;

  void main() {
    vPosY = position.y;
    vTwinkle = 0.68 + 0.32 * sin(uTime * 2.2 + aPhase);
    float lit = smoothstep(position.y - 0.28, position.y + 0.05, uIgnitionY);
    float flash = exp(-pow((uIgnitionY - position.y) * 3.2, 2.0));
    float crownY = mix(2.85, -2.15, smoothstep(0.0, 0.65, uClimax));
    float crownFlash = (uClimax > 0.001 && uClimax < 0.99)
      ? exp(-pow((position.y - crownY) * 2.2, 2.0)) * sin(min(1.0, uClimax / 0.78) * 3.14159)
      : 0.0;

    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aScale * uPixelRatio * (90.0 / -mvPosition.z) * (0.9 + 0.18 * vTwinkle + flash * 0.65 + crownFlash * 0.95) * max(0.01, lit);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FAIRY_FRAGMENT = /* glsl */ `
  uniform float uOpenedRatio;
  uniform float uIgnitionY;
  uniform float uClimax;
  varying float vTwinkle;
  varying float vPosY;

  void main() {
    float lit = smoothstep(vPosY - 0.28, vPosY + 0.05, uIgnitionY);
    if (lit < 0.01) discard;

    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;

    float halo = pow(max(0.0001, 1.0 - dist * 2.0), 2.5);
    float core = smoothstep(0.22, 0.0, dist);
    float flash = exp(-pow((uIgnitionY - vPosY) * 3.2, 2.0)) * 0.85;
    float crownY = mix(2.85, -2.15, smoothstep(0.0, 0.65, uClimax));
    float crownFlash = (uClimax > 0.001 && uClimax < 0.99)
      ? exp(-pow((vPosY - crownY) * 2.2, 2.0)) * sin(min(1.0, uClimax / 0.78) * 3.14159) * 1.45
      : 0.0;

    vec3 warmAmber = vec3(1.5, 1.05, 0.42);
    vec3 warmWhite = vec3(2.4, 1.85, 1.05);

    float boost = 1.0 + uOpenedRatio * 0.38 + flash + crownFlash;
    vec3 col = (warmAmber * halo * 1.15 + warmWhite * core * 1.35) * (0.78 + 0.45 * vTwinkle) * boost;
    float alpha = clamp((halo * 0.9 + core) * lit, 0.0, 1.0);

    gl_FragColor = vec4(col, alpha);
  }
`;

function buildDrapedRibbonGarlandGeometry(): THREE.BufferGeometry {
  const steps = 320;
  const turns = 5.5;
  const halfW = 0.026;
  const positions = new Float32Array((steps + 1) * 2 * 3);
  const uvs = new Float32Array((steps + 1) * 2 * 2);
  const indices: number[] = [];

  const pt = new THREE.Vector3();
  const nextPt = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const radial = new THREE.Vector3();
  const binormal = new THREE.Vector3();

  const evalPoint = (t: number, out: THREE.Vector3) => {
    const angle = t * Math.PI * 2 * turns + 0.25;
    const wave = 0.5 - 0.5 * Math.cos(angle * 4.0);
    const swag = -0.13 * wave;
    const y = 2.02 - t * 3.68 + swag;
    const r = getTreeRadiusAtY(y) - 0.055 + 0.092 * wave;
    out.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
  };

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    evalPoint(t, pt);
    evalPoint(Math.min(1, t + 1 / steps), nextPt);

    tangent.subVectors(nextPt, pt);
    if (tangent.lengthSq() < 1e-6) tangent.set(1, 0, 0);
    else tangent.normalize();

    radial.set(pt.x, 0.22, pt.z).normalize();
    binormal.crossVectors(tangent, radial).normalize();
    const taper = Math.sin(t * Math.PI);
    const w = halfW * (0.38 + 0.62 * Math.pow(taper, 0.35));

    const vi = i * 6;
    positions[vi] = pt.x + binormal.x * w;
    positions[vi + 1] = pt.y + binormal.y * w;
    positions[vi + 2] = pt.z + binormal.z * w;
    positions[vi + 3] = pt.x - binormal.x * w;
    positions[vi + 4] = pt.y - binormal.y * w;
    positions[vi + 5] = pt.z - binormal.z * w;

    uvs[i * 4] = t;
    uvs[i * 4 + 1] = 0;
    uvs[i * 4 + 2] = t;
    uvs[i * 4 + 3] = 1;

    if (i < steps) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function WarmFairyLightsAndGarland({
  openedRatio,
  ignitionStateRef,
}: {
  openedRatio: number;
  ignitionStateRef: MutableRefObject<IgnitionLiveState>;
}) {
  const materialRef = useRef<THREE.ShaderMaterial>(null);
  const beadsRef = useRef<THREE.InstancedMesh>(null);

  const { pointsGeo, uniforms, beadMatrices, ribbonGarlandGeo } = useMemo(() => {
    const outerCount = 290;
    const innerCount = 95;
    const total = outerCount + innerCount;

    const positions = new Float32Array(total * 3);
    const scales = new Float32Array(total);
    const phases = new Float32Array(total);

    let seed = 98765;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    const turns = 9.0;
    for (let i = 0; i < outerCount; i++) {
      const t = i / (outerCount - 1);
      const angle = t * Math.PI * 2 * turns;
      const arch = Math.abs(Math.sin(angle * 5.0));
      const swag = -0.075 * (1 - arch);
      const y = 2.28 - t * 4.02 + swag;
      const r = getTreeRadiusAtY(y) + 0.035;

      positions[i * 3] = Math.cos(angle) * r;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = Math.sin(angle) * r;

      scales[i] = 0.95 + rand() * 0.4;
      phases[i] = rand() * Math.PI * 2;
    }

    for (let j = 0; j < innerCount; j++) {
      const idx = outerCount + j;
      const h = (j + 0.5) / innerCount;
      const y = -1.7 + h * 3.85;
      const r = getTreeRadiusAtY(y) * (0.28 + rand() * 0.24);
      const angle = j * 2.39996 + rand() * 0.3;

      positions[idx * 3] = Math.cos(angle) * r;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = Math.sin(angle) * r;

      scales[idx] = 0.8 + rand() * 0.38;
      phases[idx] = rand() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aScale", new THREE.BufferAttribute(scales, 1));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));

    const uni = {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uOpenedRatio: { value: 0 },
      uIgnitionY: { value: -2.3 },
      uClimax: { value: 0 },
    };

    const beadCount = 240;
    const bMats: THREE.Matrix4[] = [];
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3(1, 1, 1);
    const beadTurns = 7.0;

    for (let k = 0; k < beadCount; k++) {
      const t = k / (beadCount - 1);
      const angle = t * Math.PI * 2 * beadTurns + 0.6;
      const arch = Math.abs(Math.sin(angle * 5.0));
      const swag = -0.09 * (1 - arch);
      const y = 2.15 - t * 3.88 + swag;
      const r = getTreeRadiusAtY(y) + 0.05;
      p.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      m.compose(p, q, s);
      bMats.push(m.clone());
    }

    return {
      pointsGeo: geo,
      uniforms: uni,
      beadMatrices: bMats,
      ribbonGarlandGeo: buildDrapedRibbonGarlandGeometry(),
    };
  }, []);

  const garlandDisposables = useMemo(
    () => [pointsGeo, ribbonGarlandGeo],
    [pointsGeo, ribbonGarlandGeo]
  );
  useDisposeOnUnmount(garlandDisposables);

  useLayoutEffect(() => {
    const mesh = beadsRef.current;
    if (!mesh) return;
    for (let i = 0; i < beadMatrices.length; i++) {
      mesh.setMatrixAt(i, beadMatrices[i]);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [beadMatrices]);

  useFrame((state, dt) => {
    if (!materialRef.current) return;
    const st = ignitionStateRef.current;
    const eff = getEffectiveSpiral(st);
    const targetY = st.phase === "lit" ? 3.2 : THREE.MathUtils.lerp(-2.3, 3.2, eff);

    materialRef.current.uniforms.uTime.value = state.clock.elapsedTime;
    materialRef.current.uniforms.uIgnitionY.value = targetY;
    materialRef.current.uniforms.uClimax.value = st.climax;
    materialRef.current.uniforms.uOpenedRatio.value = THREE.MathUtils.lerp(
      materialRef.current.uniforms.uOpenedRatio.value,
      openedRatio,
      damp(4, dt)
    );
  });

  return (
    <group>
      <points geometry={pointsGeo}>
        <shaderMaterial
          ref={materialRef}
          vertexShader={FAIRY_VERTEX}
          fragmentShader={FAIRY_FRAGMENT}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>

      <instancedMesh ref={beadsRef} args={[undefined, undefined, beadMatrices.length]}>
        <sphereGeometry args={[0.021, 10, 10]} />
        <meshStandardMaterial
          color="#e5c377"
          metalness={0.92}
          roughness={0.18}
          emissive="#7d5c20"
          emissiveIntensity={0.25}
          envMapIntensity={1.9}
        />
      </instancedMesh>

      {/* Nastro drappeggiato in raso seta champagne-bronzo a festoni C² */}
      <mesh geometry={ribbonGarlandGeo}>
        <meshPhysicalMaterial
          color="#cfa556"
          metalness={0.62}
          roughness={0.34}
          clearcoat={0.3}
          sheen={0.8}
          sheenRoughness={0.32}
          sheenColor="#ffe9b3"
          side={THREE.DoubleSide}
          envMapIntensity={1.35}
        />
      </mesh>
    </group>
  );
}

// ============================================================================
// Spirale 3D di Polvere d'Oro Ascendente Continua ("Hold to Ignite")
// ============================================================================
const SPIRAL_VERTEX = /* glsl */ `
  uniform float uPixelRatio;
  attribute float aSize;
  attribute float aAlpha;
  varying float vAlpha;

  void main() {
    vAlpha = aAlpha;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPixelRatio * (135.0 / -mvPos.z);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const SPIRAL_FRAGMENT = /* glsl */ `
  varying float vAlpha;

  void main() {
    if (vAlpha <= 0.01) discard;
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float soft = pow(max(0.0001, 1.0 - d * 2.0), 2.0);
    vec3 gold = vec3(2.3, 1.75, 0.78);
    gl_FragColor = vec4(gold * (0.8 + soft), soft * vAlpha);
  }
`;

function IgnitionSpiralWave({
  ignitionStateRef,
}: {
  ignitionStateRef: MutableRefObject<IgnitionLiveState>;
}) {
  const count = 140;
  const lightRef = useRef<THREE.PointLight>(null);
  const pointsRef = useRef<THREE.Points>(null);

  const { geo, positions, alphas, sizes, uniforms } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const alp = new Float32Array(count);
    const sz = new Float32Array(count);
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aAlpha", new THREE.BufferAttribute(alp, 1));
    g.setAttribute("aSize", new THREE.BufferAttribute(sz, 1));

    return {
      geo: g,
      positions: pos,
      alphas: alp,
      sizes: sz,
      uniforms: {
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
    };
  }, []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const st = ignitionStateRef.current;
    const tailDrain = st.phase === "lit" && st.climax > 0.001 && st.climax < 0.24;
    const active =
      st.phase === "igniting" ||
      (st.phase === "prelude" && st.spiral > 0.005) ||
      tailDrain;

    if (pointsRef.current) {
      pointsRef.current.visible = active;
    }

    if (!active) {
      if (lightRef.current) lightRef.current.intensity = 0;
      return;
    }

    const headProgress = tailDrain ? 1.0 + (st.climax / 0.24) * 0.26 : st.spiral;
    const turns = 3.5;

    for (let i = 0; i < count; i++) {
      const trailOffset = i / count;
      const p = headProgress - trailOffset * 0.24;
      if (p < 0 || p > 1.02) {
        alphas[i] = 0;
        continue;
      }
      const clampedP = THREE.MathUtils.clamp(p, 0, 1);
      const y = THREE.MathUtils.lerp(-1.85, 2.86, clampedP);
      const baseR =
        clampedP > 0.9
          ? THREE.MathUtils.lerp(getTreeRadiusAtY(y) + 0.14, 0.03, (clampedP - 0.9) * 10)
          : getTreeRadiusAtY(y) + 0.14;
      const angle = clampedP * Math.PI * 2 * turns + t * 1.4;
      const jitter = Math.sin(i * 12.7 + t * 6) * 0.045 * trailOffset;

      positions[i * 3] = Math.cos(angle) * (baseR + jitter);
      positions[i * 3 + 1] = y + Math.cos(i * 7.3 + t * 5) * 0.04 * trailOffset;
      positions[i * 3 + 2] = Math.sin(angle) * (baseR + jitter);

      const phaseFade = tailDrain
        ? 0.95 * (1 - st.climax / 0.24)
        : st.phase === "igniting"
          ? 0.95
          : 0.8 * Math.min(1, st.hold * 1.4);
      alphas[i] = (1 - trailOffset) * phaseFade;
      sizes[i] = (1 - trailOffset * 0.65) * 1.65;
    }

    geo.attributes.position.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;

    if (lightRef.current) {
      const clampedHead = Math.min(1, headProgress);
      const hy = THREE.MathUtils.lerp(-1.85, 2.86, clampedHead);
      const hr = getTreeRadiusAtY(hy) + 0.22;
      const ha = clampedHead * Math.PI * 2 * turns + t * 1.4;
      lightRef.current.position.set(Math.cos(ha) * hr, hy, Math.sin(ha) * hr);
      lightRef.current.intensity = tailDrain
        ? 4.2 * (1 - st.climax / 0.24)
        : st.phase === "igniting"
          ? 4.2
          : 2.6 * st.hold;
    }
  });

  return (
    <group>
      <pointLight ref={lightRef} color="#ffd982" distance={4.5} decay={2} intensity={0} />
      <points ref={pointsRef} geometry={geo} frustumCulled={false} visible={false}>
        <shaderMaterial
          vertexShader={SPIRAL_VERTEX}
          fragmentShader={SPIRAL_FRAGMENT}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
}

// ============================================================================
// 4. Ornamenti Secondari a 2 Profondità (Anti-Collisione con Palline Famiglia)
// ============================================================================
interface OrnamentPlacement {
  card: BigliettoFamiglia;
  hookPosition: [number, number, number];
  ballCenterLocal: THREE.Vector3;
  worldBallCenter: THREE.Vector3;
  radialDir: THREE.Vector3;
  scaleFactor: number;
  azimuth: number;
}

function buildCappedSecondaryBaubleGeometry(radius: number): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -radius),
    new THREE.Vector2(radius * 0.52, -radius * 0.85),
    new THREE.Vector2(radius * 0.92, -radius * 0.4),
    new THREE.Vector2(radius, 0),
    new THREE.Vector2(radius * 0.92, radius * 0.4),
    new THREE.Vector2(radius * 0.48, radius * 0.88),
    new THREE.Vector2(radius * 0.24, radius * 0.98),
    new THREE.Vector2(radius * 0.28, radius * 1.18),
    new THREE.Vector2(0.0, radius * 1.22),
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  const posAttr = geo.getAttribute("position");
  const capMask = new Float32Array(posAttr.count);
  const capThreshold = radius * 0.95;
  for (let i = 0; i < posAttr.count; i++) {
    capMask[i] = posAttr.getY(i) >= capThreshold ? 1.0 : 0.0;
  }
  geo.setAttribute("aCapMask", new THREE.BufferAttribute(capMask, 1));
  return geo;
}

function LayeredSecondaryBaubles({ placements }: { placements: OrnamentPlacement[] }) {
  const midRef = useRef<THREE.InstancedMesh>(null);
  const tipRef = useRef<THREE.InstancedMesh>(null);

  const midGeo = useMemo(() => buildCappedSecondaryBaubleGeometry(0.076), []);
  const tipGeo = useMemo(() => buildCappedSecondaryBaubleGeometry(0.048), []);
  const disposables = useMemo(() => [midGeo, tipGeo], [midGeo, tipGeo]);
  useDisposeOnUnmount(disposables);

  const { midMatrices, midColors, tipMatrices, tipColors } = useMemo(() => {
    const mMats: THREE.Matrix4[] = [];
    const mCols: THREE.Color[] = [];
    const tMats: THREE.Matrix4[] = [];
    const tCols: THREE.Color[] = [];

    const midPalette = [
      new THREE.Color("#c99d4b"),
      new THREE.Color("#8f1826"),
      new THREE.Color("#184a34"),
      new THREE.Color("#1a3d7c"),
    ];
    const tipPalette = [
      new THREE.Color("#e0be74"),
      new THREE.Color("#8f1826"),
      new THREE.Color("#184a34"),
      new THREE.Color("#1a3d7c"),
      new THREE.Color("#e6d5b3"),
    ];

    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();

    const isClearOfFamily = (pos: THREE.Vector3) =>
      placements.every((pl) => pl.ballCenterLocal.distanceTo(pos) >= 0.42);

    for (let i = 0; i < 22; i++) {
      const t = 0.08 + (i / 21) * 0.82;
      const y = -1.65 + t * 3.55;
      const r = getTreeRadiusAtY(y) * 0.6;
      const angle = i * goldenAngle + 0.9;
      p.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      if (!isClearOfFamily(p)) continue;

      const sc = THREE.MathUtils.lerp(1.12, 0.64, t);
      s.set(sc, sc, sc);
      m.compose(p, q, s);
      mMats.push(m.clone());
      mCols.push(midPalette[i % midPalette.length]);
    }

    for (let i = 0; i < 42 && tMats.length < 34; i++) {
      const t = 0.06 + (i / 41) * 0.86;
      const y = -1.68 + t * 3.7;
      const r = getTreeRadiusAtY(y) * 0.9;
      const angle = i * goldenAngle + 2.35;
      p.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      if (!isClearOfFamily(p)) continue;

      const sc = THREE.MathUtils.lerp(1.1, 0.66, t) * (0.9 + (i % 3) * 0.08);
      s.set(sc, sc, sc);
      m.compose(p, q, s);
      tMats.push(m.clone());
      tCols.push(tipPalette[i % tipPalette.length]);
    }

    return { midMatrices: mMats, midColors: mCols, tipMatrices: tMats, tipColors: tCols };
  }, [placements]);

  useLayoutEffect(() => {
    const midMesh = midRef.current;
    if (midMesh) {
      for (let i = 0; i < midMatrices.length; i++) {
        midMesh.setMatrixAt(i, midMatrices[i]);
        midMesh.setColorAt(i, midColors[i]);
      }
      midMesh.instanceMatrix.needsUpdate = true;
      if (midMesh.instanceColor) midMesh.instanceColor.needsUpdate = true;
    }

    const tipMesh = tipRef.current;
    if (tipMesh) {
      for (let i = 0; i < tipMatrices.length; i++) {
        tipMesh.setMatrixAt(i, tipMatrices[i]);
        tipMesh.setColorAt(i, tipColors[i]);
      }
      tipMesh.instanceMatrix.needsUpdate = true;
      if (tipMesh.instanceColor) tipMesh.instanceColor.needsUpdate = true;
    }
  }, [midMatrices, midColors, tipMatrices, tipColors]);

  const applyGoldCapShader = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aCapMask;\nvarying float vCapMask;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCapMask = aCapMask;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vCapMask;")
      .replace(
        "#include <color_fragment>",
        "#include <color_fragment>\nif (vCapMask > 0.5) { diffuseColor.rgb = vec3(0.88, 0.71, 0.36); }"
      );
  };

  return (
    <group>
      <instancedMesh ref={midRef} args={[midGeo, undefined, Math.max(1, midMatrices.length)]}>
        <meshPhysicalMaterial
          color="#ffffff"
          metalness={0.32}
          roughness={0.07}
          clearcoat={1}
          clearcoatRoughness={0.04}
          envMapIntensity={2.2}
          customProgramCacheKey={() => "capped-secondary-bauble-v1"}
          onBeforeCompile={applyGoldCapShader}
        />
      </instancedMesh>
      <instancedMesh ref={tipRef} args={[tipGeo, undefined, Math.max(1, tipMatrices.length)]}>
        <meshPhysicalMaterial
          color="#ffffff"
          metalness={0.36}
          roughness={0.06}
          clearcoat={1}
          clearcoatRoughness={0.03}
          envMapIntensity={2.3}
          customProgramCacheKey={() => "capped-secondary-bauble-v1"}
          onBeforeCompile={applyGoldCapShader}
        />
      </instancedMesh>
    </group>
  );
}

// ============================================================================
// 5. Stella Polare "Alta Gioielleria" (Swarovski × Cartier)
// ============================================================================
const STAR_CENTER_Y = 2.86;

function buildFacetedStarRayGeometry(
  length: number,
  halfW: number,
  halfD: number,
  waistFrac = 0.22
): THREE.BufferGeometry {
  const yW = length * waistFrac;
  const B: [number, number, number] = [0, 0.018, 0];
  const T: [number, number, number] = [0, length, 0];
  const E: [number, number, number] = [halfW, yW, 0];
  const F: [number, number, number] = [0, yW, halfD];
  const W: [number, number, number] = [-halfW, yW, 0];
  const K: [number, number, number] = [0, yW, -halfD];

  const verts = new Float32Array([
    // Upper 4 diamond bevels
    ...T, ...F, ...E,
    ...T, ...W, ...F,
    ...T, ...K, ...W,
    ...T, ...E, ...K,
    // Lower 4 diamond bevels
    ...B, ...E, ...F,
    ...B, ...F, ...W,
    ...B, ...W, ...K,
    ...B, ...K, ...E,
  ]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(verts, 3));
  geo.computeVertexNormals();
  return geo;
}

const STAR_CORONA_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const STAR_CORONA_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  varying vec2 vUv;

  void main() {
    if (uIntensity <= 0.01) discard;
    float r = length(vUv);
    if (r > 1.0) discard;

    float breath = 0.88 + 0.12 * sin(uTime * 2.1);
    float radial = exp(-r * 5.2) * 0.36;
    float vNeedle = exp(-abs(vUv.x) * 46.0) * exp(-abs(vUv.y) * 3.1) * 0.52;
    float hNeedle = exp(-abs(vUv.y) * 46.0) * exp(-abs(vUv.x) * 3.6) * 0.42;

    vec2 p45 = vec2(vUv.x - vUv.y, vUv.x + vUv.y) * 0.7071;
    float diag = (
      exp(-abs(p45.x) * 58.0) * exp(-abs(p45.y) * 5.4) +
      exp(-abs(p45.y) * 58.0) * exp(-abs(p45.x) * 5.4)
    ) * 0.24;

    float edgeFade = smoothstep(1.0, 0.7, r);
    float val = (radial + vNeedle + hNeedle + diag) * breath * uIntensity * edgeFade;
    vec3 col = mix(vec3(2.2, 1.65, 0.78), vec3(3.1, 2.7, 2.05), clamp(radial * 1.4, 0.0, 1.0)) * val;

    gl_FragColor = vec4(col, clamp(val, 0.0, 1.0));
  }
`;

function ApexStar({
  ignitionStateRef,
}: {
  ignitionStateRef: MutableRefObject<IgnitionLiveState>;
}) {
  const starGroupRef = useRef<THREE.Group>(null);
  const filamentMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const coronaMeshRef = useRef<THREE.Mesh>(null);
  const coronaMatRef = useRef<THREE.ShaderMaterial>(null);
  const starLightRef = useRef<THREE.PointLight>(null);

  const {
    spiralGeo,
    starGoldMergedGeo,
    crystalGeo,
    prongAngles,
    coronaUniforms,
  } = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const steps = 64;
    const turns = 4.5;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = 2.24 + t * 0.22;
      const r = THREE.MathUtils.lerp(0.084, 0.028, t);
      const a = t * Math.PI * 2 * turns;
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    const coil = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 72, 0.0055, 8, false);

    const crystal = new THREE.IcosahedronGeometry(0.082, 0).toNonIndexed();
    crystal.computeVertexNormals();

    const northGeo = buildFacetedStarRayGeometry(0.44, 0.048, 0.028);
    const southGeo = buildFacetedStarRayGeometry(0.46, 0.045, 0.027);
    const cardinalXYGeo = buildFacetedStarRayGeometry(0.36, 0.043, 0.026);
    const cardinalYZGeo = buildFacetedStarRayGeometry(0.33, 0.04, 0.024);
    const diagXYGeo = buildFacetedStarRayGeometry(0.23, 0.028, 0.018);
    const diagYZGeo = buildFacetedStarRayGeometry(0.21, 0.025, 0.016);
    const spatialGeo = buildFacetedStarRayGeometry(0.18, 0.021, 0.015);
    const dropletGeo = new THREE.OctahedronGeometry(0.013, 0);

    const parts: Array<{ geo: THREE.BufferGeometry; matrix?: THREE.Matrix4 }> = [
      { geo: northGeo },
      { geo: southGeo, matrix: new THREE.Matrix4().makeRotationZ(Math.PI) },
      { geo: cardinalXYGeo, matrix: new THREE.Matrix4().makeRotationZ(-Math.PI / 2) },
      { geo: cardinalXYGeo, matrix: new THREE.Matrix4().makeRotationZ(Math.PI / 2) },
    ];

    const diagAngles = [Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, -(3 * Math.PI) / 4];
    for (const a of diagAngles) {
      parts.push({ geo: diagXYGeo, matrix: new THREE.Matrix4().makeRotationZ(a) });
    }

    const rotY90 = new THREE.Matrix4().makeRotationY(Math.PI / 2);
    parts.push({
      geo: cardinalYZGeo,
      matrix: rotY90.clone().multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2)),
    });
    parts.push({
      geo: cardinalYZGeo,
      matrix: rotY90.clone().multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)),
    });
    for (const a of diagAngles) {
      parts.push({
        geo: diagYZGeo,
        matrix: rotY90.clone().multiply(new THREE.Matrix4().makeRotationZ(a)),
      });
    }

    const rotY45 = new THREE.Matrix4().makeRotationY(Math.PI / 4);
    for (const a of diagAngles) {
      parts.push({
        geo: spatialGeo,
        matrix: rotY45.clone().multiply(new THREE.Matrix4().makeRotationX(a)),
      });
    }

    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 + Math.PI / 8;
      const m = new THREE.Matrix4().makeTranslation(Math.cos(a) * 0.152, Math.sin(a) * 0.152, 0);
      m.multiply(new THREE.Matrix4().makeRotationZ(a));
      parts.push({ geo: dropletGeo, matrix: m });
    }

    const mergedGold = mergeUntexturedGeometries(parts);
    [northGeo, southGeo, cardinalXYGeo, cardinalYZGeo, diagXYGeo, diagYZGeo, spatialGeo, dropletGeo].forEach(
      (g) => g.dispose()
    );

    return {
      spiralGeo: coil,
      starGoldMergedGeo: mergedGold,
      crystalGeo: crystal,
      prongAngles: Array.from({ length: 8 }, (_, k) => (k * Math.PI) / 4),
      coronaUniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0 },
      },
    };
  }, []);

  const starDisposables = useMemo(
    () => [spiralGeo, starGoldMergedGeo, crystalGeo],
    [spiralGeo, starGoldMergedGeo, crystalGeo]
  );
  useDisposeOnUnmount(starDisposables);

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    if (starGroupRef.current) {
      starGroupRef.current.rotation.y = t * 0.26;
    }

    const eff = getEffectiveSpiral(ignitionStateRef.current);
    const litRatio = THREE.MathUtils.smoothstep(eff, 0.84, 1.0);

    if (filamentMatRef.current) {
      let targetIntensity = 0.08;
      if (eff >= 0.85) {
        const tAfter = (eff - 0.85) / 0.15;
        const flare = Math.sin(Math.min(1, tAfter) * Math.PI) * 1.9;
        targetIntensity = 2.8 + 0.35 * Math.sin(t * 2.2) + flare;
      }
      filamentMatRef.current.emissiveIntensity = THREE.MathUtils.lerp(
        filamentMatRef.current.emissiveIntensity,
        targetIntensity,
        damp(10, dt)
      );
    }

    if (coronaMeshRef.current && coronaMatRef.current) {
      coronaMeshRef.current.quaternion.copy(state.camera.quaternion);
      coronaMatRef.current.uniforms.uTime.value = t;
      coronaMatRef.current.uniforms.uIntensity.value = THREE.MathUtils.lerp(
        coronaMatRef.current.uniforms.uIntensity.value,
        litRatio,
        damp(5, dt)
      );
    }

    if (starLightRef.current) {
      starLightRef.current.intensity = 2.6 * litRatio;
    }
  });

  const gold24kProps = {
    color: "#f6d57e",
    metalness: 0.96,
    roughness: 0.12,
    clearcoat: 0.75,
    clearcoatRoughness: 0.08,
    envMapIntensity: 2.7,
    emissive: "#a8741e",
    emissiveIntensity: 0.18,
  };

  return (
    <group>
      {/* Spirale dorata d'innesto */}
      <mesh geometry={spiralGeo}>
        <meshStandardMaterial color="#d8b25e" metalness={0.92} roughness={0.2} envMapIntensity={2.1} />
      </mesh>

      {/* Stelo a calice scanalato */}
      <group position={[0, 2.52, 0]}>
        <mesh>
          <cylinderGeometry args={[0.016, 0.034, 0.18, 16]} />
          <meshPhysicalMaterial {...gold24kProps} />
        </mesh>
        <mesh position={[0, -0.075, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.034, 0.007, 10, 24]} />
          <meshStandardMaterial color="#e6c373" metalness={0.92} roughness={0.18} envMapIntensity={2.2} />
        </mesh>
        <mesh position={[0, 0.075, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.024, 0.006, 10, 24]} />
          <meshStandardMaterial color="#e6c373" metalness={0.92} roughness={0.18} envMapIntensity={2.2} />
        </mesh>
      </group>

      {/* Stella Polare multi-piano a 18 lame sfaccettate */}
      <group ref={starGroupRef} position={[0, STAR_CENTER_Y, 0]}>
        {/* Filamento incandescente interno */}
        <mesh>
          <icosahedronGeometry args={[0.046, 1]} />
          <meshStandardMaterial
            ref={filamentMatRef}
            color="#fff9e6"
            emissive="#ffdc85"
            emissiveIntensity={0.08}
            roughness={0.12}
            metalness={0.2}
            toneMapped={false}
          />
        </mesh>

        {/* Cristallo Swarovski sfaccettato esterno */}
        <mesh geometry={crystalGeo}>
          <meshPhysicalMaterial
            color="#fffaf0"
            transmission={0.82}
            ior={2.15}
            thickness={0.35}
            roughness={0.06}
            metalness={0.06}
            clearcoat={1.0}
            envMapIntensity={3.0}
          />
        </mesh>

        {/* 8 griffe in oro attorno al cristallo */}
        {prongAngles.map((a, idx) => (
          <mesh key={`p-${idx}`} position={[Math.cos(a) * 0.082, Math.sin(a) * 0.082, 0]}>
            <sphereGeometry args={[0.0085, 8, 8]} />
            <meshStandardMaterial color="#f5d47a" metalness={0.95} roughness={0.14} envMapIntensity={2.5} />
          </mesh>
        ))}

        {/* Micro-aureola interna in filigrana */}
        <mesh>
          <torusGeometry args={[0.132, 0.0038, 10, 64]} />
          <meshStandardMaterial color="#eed084" metalness={0.94} roughness={0.16} envMapIntensity={2.4} />
        </mesh>
        <mesh rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.128, 0.0032, 10, 64]} />
          <meshStandardMaterial color="#e2be6b" metalness={0.94} roughness={0.18} envMapIntensity={2.2} />
        </mesh>

        {/* 18 lame sfaccettate + 8 gocce di diamante unite in un singolo draw call */}
        <mesh geometry={starGoldMergedGeo}>
          <meshPhysicalMaterial {...gold24kProps} />
        </mesh>
      </group>

      {/* Corona ottica vivente permanente quando accesa */}
      <mesh ref={coronaMeshRef} position={[0, STAR_CENTER_Y, 0]}>
        <planeGeometry args={[1.55, 1.55]} />
        <shaderMaterial
          ref={coronaMatRef}
          vertexShader={STAR_CORONA_VERTEX}
          fragmentShader={STAR_CORONA_FRAGMENT}
          uniforms={coronaUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      <pointLight ref={starLightRef} position={[0, STAR_CENTER_Y, 0]} color="#ffd88a" intensity={0} distance={6.0} decay={2} />
    </group>
  );
}

// ============================================================================
// 5b. Botto Finale Haute-Cinéma (Cross-Flare Anamorfico + Halo + Velo Eliocoidale)
// ============================================================================
const CLIMAX_STARBURST_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CLIMAX_STARBURST_FRAGMENT = /* glsl */ `
  uniform float uProgress;
  varying vec2 vUv;

  void main() {
    if (uProgress <= 0.001 || uProgress >= 0.995) discard;

    float r = length(vUv);
    if (r > 1.0) discard;

    float env = smoothstep(0.0, 0.05, uProgress) * pow(max(0.0001, 1.0 - uProgress), 1.95);

    // Rotazione lentissima da cristallo (nessun effetto elica)
    float rot = uProgress * 0.16;
    float cs = cos(rot);
    float sn = sin(rot);
    vec2 p = vec2(vUv.x * cs - vUv.y * sn, vUv.x * sn + vUv.y * cs);

    float anamorphic = exp(-abs(vUv.y) * 34.0) * exp(-abs(vUv.x) * 2.0) * 1.15;
    float verticalBeam = exp(-abs(vUv.x) * 32.0) * exp(-abs(vUv.y) * 2.3) * 0.95;

    vec2 p45 = vec2(p.x - p.y, p.x + p.y) * 0.7071;
    float diagGlint = (
      exp(-abs(p45.x) * 54.0) * exp(-abs(p45.y) * 3.8) +
      exp(-abs(p45.y) * 54.0) * exp(-abs(p45.x) * 3.8)
    ) * 0.65;

    float core = exp(-r * 7.2) * 1.35;
    float halo = exp(-r * 2.6) * 0.42;

    // Doppia onda iris gaussiana (morbida, senza bordi geometrici netti)
    float r1 = 0.06 + pow(max(0.0001, uProgress), 0.52) * 0.86;
    float r2 = 0.03 + (uProgress > 0.06 ? pow(max(0.0001, uProgress - 0.06), 0.58) : 0.0) * 0.68;
    float iris1 = exp(-pow((r - r1) * 18.0, 2.0)) * pow(max(0.0001, 1.0 - uProgress), 1.7) * 0.75;
    float iris2 = exp(-pow((r - r2) * 24.0, 2.0)) * pow(max(0.0001, 1.0 - uProgress), 2.1) * 0.45;

    float edgeFade = smoothstep(1.0, 0.78, r);
    float flareEnergy = (core + halo + anamorphic + verticalBeam + diagGlint) * env;
    float totalEnergy = (flareEnergy + iris1 + iris2) * edgeFade;

    vec3 gold = vec3(2.9, 2.25, 1.25);
    vec3 ivory = vec3(3.6, 3.2, 2.5);
    vec3 col = mix(gold, ivory, clamp(core + anamorphic * 0.45, 0.0, 1.0)) * totalEnergy;

    gl_FragColor = vec4(col, clamp(totalEnergy * 0.92, 0.0, 1.0));
  }
`;

const CLIMAX_HALO_FRAGMENT = /* glsl */ `
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    if (uOpacity <= 0.005) discard;
    float r = length(vUv);
    if (r > 1.0) discard;

    float ring = exp(-pow((r - 0.78) * 7.5, 2.0)) * uOpacity * smoothstep(1.0, 0.9, r);
    vec3 col = vec3(2.3, 1.7, 0.78) * ring;
    gl_FragColor = vec4(col, clamp(ring, 0.0, 1.0));
  }
`;

function ApexClimaxBurst({
  ignitionStateRef,
}: {
  ignitionStateRef: MutableRefObject<IgnitionLiveState>;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const starburstRef = useRef<THREE.Mesh>(null);
  const starburstMatRef = useRef<THREE.ShaderMaterial>(null);
  const descendingHaloRef = useRef<THREE.Mesh>(null);
  const haloMatRef = useRef<THREE.ShaderMaterial>(null);
  const flashLightRef = useRef<THREE.PointLight>(null);
  const warmupFramesRef = useRef(2);

  const { starburstUniforms, haloUniforms } = useMemo(
    () => ({
      starburstUniforms: { uProgress: { value: 0 } },
      haloUniforms: { uOpacity: { value: 0 } },
    }),
    []
  );

  useFrame(({ camera }) => {
    // Pre-compila gli shader GPU nei primi 2 frame (a opacità 0) per zero lag al primo botto
    if (warmupFramesRef.current > 0) {
      warmupFramesRef.current--;
      if (groupRef.current) groupRef.current.visible = true;
      if (descendingHaloRef.current) descendingHaloRef.current.visible = true;
      if (starburstMatRef.current) starburstMatRef.current.uniforms.uProgress.value = 0;
      if (haloMatRef.current) haloMatRef.current.uniforms.uOpacity.value = 0;
      if (flashLightRef.current) flashLightRef.current.intensity = 0;
      return;
    }

    const c = ignitionStateRef.current.climax;
    const active = c > 0.001 && c < 0.995;

    if (groupRef.current) {
      groupRef.current.visible = active;
    }
    if (!active) {
      if (flashLightRef.current) flashLightRef.current.intensity = 0;
      return;
    }

    if (starburstRef.current && starburstMatRef.current) {
      starburstRef.current.quaternion.copy(camera.quaternion);
      const scale = 0.72 + Math.pow(c, 0.48) * 1.05;
      starburstRef.current.scale.setScalar(scale);
      starburstMatRef.current.uniforms.uProgress.value = c;
    }

    if (descendingHaloRef.current && haloMatRef.current) {
      const waveT = Math.min(1, c / 0.78);
      const activeWave = c < 0.78;
      descendingHaloRef.current.visible = activeWave;
      if (activeWave) {
        const y = THREE.MathUtils.lerp(STAR_CENTER_Y, -2.15, Math.pow(waveT, 0.82));
        const radScale = (getTreeRadiusAtY(y) + 0.34) / 0.78;
        descendingHaloRef.current.position.y = y;
        descendingHaloRef.current.scale.set(radScale, radScale, 1);
        haloMatRef.current.uniforms.uOpacity.value = Math.sin(waveT * Math.PI) * 0.4;
      }
    }

    if (flashLightRef.current) {
      const rise = THREE.MathUtils.smoothstep(c, 0, 0.12);
      const decay = Math.pow(1 - c, 2.2);
      flashLightRef.current.intensity = rise * decay * 6.2;
    }
  });

  return (
    <>
      <group ref={groupRef} visible={true}>
        <mesh ref={starburstRef} position={[0, STAR_CENTER_Y, 0]}>
          <planeGeometry args={[4.6, 4.6]} />
          <shaderMaterial
            ref={starburstMatRef}
            vertexShader={CLIMAX_STARBURST_VERTEX}
            fragmentShader={CLIMAX_STARBURST_FRAGMENT}
            uniforms={starburstUniforms}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>

        {/* Anello aureo discendente lungo la silhouette conica dell'albero */}
        <mesh ref={descendingHaloRef} position={[0, STAR_CENTER_Y, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[2.0, 2.0]} />
          <shaderMaterial
            ref={haloMatRef}
            vertexShader={CLIMAX_STARBURST_VERTEX}
            fragmentShader={CLIMAX_HALO_FRAGMENT}
            uniforms={haloUniforms}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      {/* Luce sempre montata (intensity = 0 quando inattiva) per evitare ricompilazioni shader PBR */}
      <pointLight
        ref={flashLightRef}
        position={[0, STAR_CENTER_Y, 0]}
        color="#ffe6ad"
        intensity={0}
        distance={12}
        decay={1.8}
      />
    </>
  );
}

const CLIMAX_SPARK_VERTEX = /* glsl */ `
  uniform float uProgress;
  uniform float uPixelRatio;
  attribute float aKind;
  attribute vec4 aParams;
  attribute float aPhase;
  attribute float aColorMix;
  varying float vAlpha;
  varying float vColorMix;
  varying float vTwinkle;

  void main() {
    vColorMix = aColorMix;
    float t = uProgress * 3.2;
    vec3 pos = vec3(0.0);

    if (aKind < 0.5) {
      // 60%: Velo elicoidale che scende avvolgendo la chioma
      float drop = aParams.y * pow(max(0.0001, uProgress), 0.82) * 4.55;
      float y = 2.86 - drop;
      float coneR = (0.10 + clamp(drop / 4.6, 0.0, 1.0) * 1.88) * aParams.z;
      float dir = aPhase > 3.14159 ? 1.0 : -1.0;
      float ang = aParams.x + drop * 1.85 * dir;
      pos = vec3(cos(ang) * coneR, y, sin(ang) * coneR);
    } else if (aKind < 1.5) {
      // 25%: Fontana leggera ad alto attrito dalla cima
      float drag = (1.0 - exp(-t * 2.7)) / 2.7;
      float theta = aParams.x;
      float phi = aPhase * 0.48;
      vec3 vel = vec3(sin(phi) * cos(theta), cos(phi) * 0.9 + 0.35, sin(phi) * sin(theta)) * aParams.y;
      pos = vec3(0.0, 2.86, 0.0) + vel * drag;
      pos.y -= (0.44 * t * t) / (1.0 + t * 0.85);
    } else {
      // 15%: Faville celesti ascendenti sopra la Stella
      float y = 2.75 + aParams.y * t * 0.55;
      float r = 0.08 + aParams.z * 0.45 * sin(uProgress * 3.14159);
      float ang = aParams.x + t * 0.8;
      pos = vec3(cos(ang) * r, y, sin(ang) * r);
    }

    float fadeIn = smoothstep(0.0, 0.06, uProgress);
    float fadeOut = 1.0 - smoothstep(0.58, 0.99, uProgress);
    vAlpha = fadeIn * fadeOut;
    vTwinkle = 0.65 + 0.35 * sin(uProgress * 22.0 + aPhase * 3.0);

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_PointSize = aParams.w * uPixelRatio * (120.0 / -mvPos.z) * (0.72 + 0.28 * vTwinkle) * (1.0 - uProgress * 0.38);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const CLIMAX_SPARK_FRAGMENT = /* glsl */ `
  varying float vAlpha;
  varying float vColorMix;
  varying float vTwinkle;

  void main() {
    if (vAlpha <= 0.01) discard;
    vec2 p = gl_PointCoord - vec2(0.5);
    float d = length(p);
    if (d > 0.5) discard;

    float glow = pow(max(0.0001, 1.0 - d * 2.0), 2.3);
    float core = smoothstep(0.18, 0.0, d);
    float cross = (
      exp(-abs(p.x) * 28.0) * exp(-abs(p.y) * 5.5) +
      exp(-abs(p.y) * 28.0) * exp(-abs(p.x) * 5.5)
    ) * 0.85;

    vec3 warmGold = vec3(2.5, 1.78, 0.68);
    vec3 champagne = vec3(3.2, 2.75, 2.05);
    vec3 roseGold = vec3(2.8, 1.95, 1.55);
    vec3 baseCol = vColorMix < 0.72
      ? mix(warmGold, champagne, vColorMix / 0.72)
      : mix(champagne, roseGold, (vColorMix - 0.72) / 0.28);

    vec3 col = baseCol * (glow * 0.85 + core * 1.15 + cross) * vTwinkle;
    gl_FragColor = vec4(col, clamp((glow + core + cross * 0.6) * vAlpha, 0.0, 1.0));
  }
`;

function ClimaxStardustShower({
  ignitionStateRef,
}: {
  ignitionStateRef: MutableRefObject<IgnitionLiveState>;
}) {
  const pointsRef = useRef<THREE.Points>(null);
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const warmupFramesRef = useRef(2);

  const { geometry, uniforms } = useMemo(() => {
    const count = 240;
    const positions = new Float32Array(count * 3);
    const kinds = new Float32Array(count);
    const params = new Float32Array(count * 4);
    const phases = new Float32Array(count);
    const colorMix = new Float32Array(count);

    let seed = 424242;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    for (let i = 0; i < count; i++) {
      const frac = i / count;
      const kind = frac < 0.6 ? 0 : frac < 0.85 ? 1 : 2;
      kinds[i] = kind;

      const theta = rand() * Math.PI * 2;
      const speed =
        kind === 0 ? 0.55 + rand() * 0.58 : kind === 1 ? 1.5 + rand() * 2.2 : 0.45 + rand() * 0.65;
      const spinOrRad = kind === 0 ? 0.88 + rand() * 0.34 : 0.5 + rand() * 0.8;
      const size = kind === 0 ? 0.8 + rand() * 1.35 : 0.75 + rand() * 1.25;

      params[i * 4] = theta;
      params[i * 4 + 1] = speed;
      params[i * 4 + 2] = spinOrRad;
      params[i * 4 + 3] = size;

      phases[i] = rand() * Math.PI * 2;
      colorMix[i] = rand();
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geo.setAttribute("aKind", new THREE.BufferAttribute(kinds, 1));
    geo.setAttribute("aParams", new THREE.BufferAttribute(params, 4));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
    geo.setAttribute("aColorMix", new THREE.BufferAttribute(colorMix, 1));

    const uni = {
      uProgress: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    };

    return { geometry: geo, uniforms: uni };
  }, []);

  useFrame(() => {
    if (warmupFramesRef.current > 0) {
      warmupFramesRef.current--;
      if (pointsRef.current) pointsRef.current.visible = true;
      if (matRef.current) matRef.current.uniforms.uProgress.value = 0;
      return;
    }
    const c = ignitionStateRef.current.climax;
    const active = c > 0.001 && c < 0.995;
    if (pointsRef.current) {
      pointsRef.current.visible = active;
    }
    if (active && matRef.current) {
      matRef.current.uniforms.uProgress.value = c;
    }
  });

  return (
    <points ref={pointsRef} position={[0, 0, 0]} geometry={geometry} visible={true}>
      <shaderMaterial
        ref={matRef}
        vertexShader={CLIMAX_SPARK_VERTEX}
        fragmentShader={CLIMAX_SPARK_FRAGMENT}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

// ============================================================================
// 6. Griglia Triangolare + Palline Colorate (Rubino, Smeraldo, Oro)
// ============================================================================
function computeOrnamentPlacements(cards: BigliettoFamiglia[]): OrnamentPlacement[] {
  const n = cards.length;
  if (n === 0) return [];

  const tierPattern = [0.14, 0.52, 0.28, 0.74, 0.18, 0.62, 0.38, 0.84, 0.46];

  return cards.map((card, i) => {
    const t = n === 1 ? 0.45 : tierPattern[i % tierPattern.length];
    const scaleFactor = THREE.MathUtils.lerp(1.06, 0.82, t);
    const ballY = -1.32 + t * 2.52;
    const hookY = ballY + 0.37 * scaleFactor;
    const radius = getTreeRadiusAtY(ballY) * 0.94 + 0.07;
    const angle = (i / n) * Math.PI * 2 + 0.32;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;

    const worldBallCenter = new THREE.Vector3(
      x * TREE_SCALE,
      TREE_OFFSET_Y + ballY * TREE_SCALE,
      z * TREE_SCALE
    );
    const radialDir = new THREE.Vector3(x, 0, z).normalize();

    return {
      card,
      hookPosition: [x, hookY, z],
      ballCenterLocal: new THREE.Vector3(x, ballY, z),
      worldBallCenter,
      radialDir,
      scaleFactor,
      azimuth: Math.atan2(x, z),
    };
  });
}

const SEAL_JEWEL_COLORS: Record<
  ColoreSigillo,
  {
    base: string;
    emissive: string;
    litBase: string;
    litEmissive: string;
    lightColor: string;
    badgeBorder: string;
    badgeShadow: string;
    starColor: string;
    dot: string;
  }
> = {
  bordeaux: {
    base: "#d41c34",
    emissive: "#4a0710",
    litBase: "#ff2e4c",
    litEmissive: "#ff1c3d",
    lightColor: "#ff3b5c",
    badgeBorder: "border-[#ff6b84]/85",
    badgeShadow: "shadow-[0_0_20px_rgba(255,59,92,0.5)]",
    starColor: "text-[#ff7a90]",
    dot: "bg-[#d41c34]",
  },
  blu: {
    base: "#1e5ec9",
    emissive: "#09214f",
    litBase: "#3b8eff",
    litEmissive: "#2476f5",
    lightColor: "#4da0ff",
    badgeBorder: "border-[#78b3ff]/85",
    badgeShadow: "shadow-[0_0_20px_rgba(59,142,255,0.5)]",
    starColor: "text-[#85bcff]",
    dot: "bg-[#256ee0]",
  },
  oro: {
    base: "#f2c35a",
    emissive: "#593d0b",
    litBase: "#ffe184",
    litEmissive: "#ffbf3f",
    lightColor: "#ffd166",
    badgeBorder: "border-[#f0d797]/85",
    badgeShadow: "shadow-[0_0_20px_rgba(240,215,151,0.48)]",
    starColor: "text-[#f0d797]",
    dot: "bg-[#f2c35a]",
  },
  platino: {
    base: "#d8dee8",
    emissive: "#3b4352",
    litBase: "#f5f8ff",
    litEmissive: "#c8d6eb",
    lightColor: "#e8f0ff",
    badgeBorder: "border-[#dbe5f5]/85",
    badgeShadow: "shadow-[0_0_20px_rgba(219,229,245,0.55)]",
    starColor: "text-[#eef4ff]",
    dot: "bg-[#d8dee8]",
  },
  prugna: {
    base: "#942fa3",
    emissive: "#380c40",
    litBase: "#d85ce8",
    litEmissive: "#b838cc",
    lightColor: "#e072f0",
    badgeBorder: "border-[#e28ceb]/85",
    badgeShadow: "shadow-[0_0_20px_rgba(212,92,224,0.5)]",
    starColor: "text-[#ea9ef2]",
    dot: "bg-[#a33ab3]",
  },
  bosco: {
    base: "#179e68",
    emissive: "#073b25",
    litBase: "#22eb98",
    litEmissive: "#10d986",
    lightColor: "#28f5a2",
    badgeBorder: "border-[#5ef5b8]/85",
    badgeShadow: "shadow-[0_0_20px_rgba(40,245,162,0.48)]",
    starColor: "text-[#6ff7c0]",
    dot: "bg-[#179e68]",
  },
  rame: {
    base: "#d46b28",
    emissive: "#4f2107",
    litBase: "#ff9345",
    litEmissive: "#eb7221",
    lightColor: "#ffa057",
    badgeBorder: "border-[#ffb173]/85",
    badgeShadow: "shadow-[0_0_20px_rgba(255,147,69,0.5)]",
    starColor: "text-[#ffba82]",
    dot: "bg-[#de7431]",
  },
  ottanio: {
    base: "#148c9c",
    emissive: "#06363d",
    litBase: "#28dced",
    litEmissive: "#14bdd1",
    lightColor: "#3be3f5",
    badgeBorder: "border-[#6ee8f5]/85",
    badgeShadow: "shadow-[0_0_20px_rgba(38,217,235,0.5)]",
    starColor: "text-[#7cedfa]",
    dot: "bg-[#189aab]",
  },
  rosa: {
    base: "#d6588c",
    emissive: "#4d142c",
    litBase: "#ff80b5",
    litEmissive: "#eb5796",
    lightColor: "#ff8fc0",
    badgeBorder: "border-[#ffa6cb]/85",
    badgeShadow: "shadow-[0_0_20px_rgba(255,126,179,0.5)]",
    starColor: "text-[#ffb0d2]",
    dot: "bg-[#e06397]",
  },
};

function InstancedSupportingBranches({ placements }: { placements: OrnamentPlacement[] }) {
  const branchesRef = useRef<THREE.InstancedMesh>(null);
  const needlesRef = useRef<THREE.InstancedMesh>(null);

  const { branchMatrices, needleMatrices, needleColors } = useMemo(() => {
    const bMats: THREE.Matrix4[] = [];
    const nMats: THREE.Matrix4[] = [];
    const nCols: THREE.Color[] = [];
    const up = new THREE.Vector3(0, 1, 0);
    const len = 0.54;
    const cEven = new THREE.Color("#1f5e3d");
    const cOdd = new THREE.Color("#28704a");

    const nPos = new THREE.Vector3();
    const nDir = new THREE.Vector3();
    const nQuat = new THREE.Quaternion();
    const nScale = new THREE.Vector3();
    const bScale = new THREE.Vector3(1, len, 1);
    const m = new THREE.Matrix4();

    placements.forEach((pl) => {
      const [hx, hy, hz] = pl.hookPosition;
      const radialAngle = Math.atan2(hz, hx);
      const cosA = Math.cos(radialAngle);
      const sinA = Math.sin(radialAngle);

      const end = new THREE.Vector3(hx, hy, hz);
      const start = new THREE.Vector3(hx - cosA * len, hy + 0.08, hz - sinA * len);
      const mid = start.clone().add(end).multiplyScalar(0.5);
      const dir = end.clone().sub(start).normalize();
      const branchQuat = new THREE.Quaternion().setFromUnitVectors(up, dir);
      m.compose(mid, branchQuat, bScale);
      bMats.push(m.clone());

      for (let i = 0; i < 8; i++) {
        const f = 0.18 + (i / 7) * 0.72;
        nPos.copy(start).lerp(end, f);
        const side = i % 2 === 0 ? 1 : -1;
        nDir
          .set(
            dir.x + side * -sinA * 0.55,
            dir.y + (i % 3 === 0 ? 0.35 : -0.1),
            dir.z + side * cosA * 0.55
          )
          .normalize();
        nQuat.setFromUnitVectors(up, nDir);
        const sc = 0.55 + (1 - f) * 0.2;
        nScale.set(sc, sc * 1.1, sc);
        m.compose(nPos, nQuat, nScale);
        nMats.push(m.clone());
        nCols.push(i % 2 === 0 ? cEven : cOdd);
      }
    });

    return { branchMatrices: bMats, needleMatrices: nMats, needleColors: nCols };
  }, [placements]);

  useLayoutEffect(() => {
    const bMesh = branchesRef.current;
    if (bMesh) {
      for (let i = 0; i < branchMatrices.length; i++) {
        bMesh.setMatrixAt(i, branchMatrices[i]);
      }
      bMesh.instanceMatrix.needsUpdate = true;
    }

    const nMesh = needlesRef.current;
    if (nMesh) {
      for (let i = 0; i < needleMatrices.length; i++) {
        nMesh.setMatrixAt(i, needleMatrices[i]);
        nMesh.setColorAt(i, needleColors[i]);
      }
      nMesh.instanceMatrix.needsUpdate = true;
      if (nMesh.instanceColor) nMesh.instanceColor.needsUpdate = true;
    }
  }, [branchMatrices, needleMatrices, needleColors]);

  return (
    <group>
      <instancedMesh ref={branchesRef} args={[undefined, undefined, Math.max(1, branchMatrices.length)]}>
        <cylinderGeometry args={[0.012, 0.022, 1, 8]} />
        <meshStandardMaterial color="#4a2e1d" roughness={0.9} metalness={0.04} envMapIntensity={0.2} />
      </instancedMesh>
      <instancedMesh ref={needlesRef} args={[undefined, undefined, Math.max(1, needleMatrices.length)]}>
        <coneGeometry args={[0.055, 0.22, 5]} />
        <meshStandardMaterial color="#ffffff" roughness={0.68} metalness={0.05} envMapIntensity={0.25} />
      </instancedMesh>
    </group>
  );
}

interface SharedBaubleGeometries {
  brassMergedGeo: THREE.BufferGeometry;
  neckGeo: THREE.BufferGeometry;
  sphereGeo: THREE.BufferGeometry;
}

function createSharedBaubleGeometries(): SharedBaubleGeometries {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.012, -0.022),
    new THREE.Vector3(0, 0.026, 0),
    new THREE.Vector3(0, 0.01, 0.022),
    new THREE.Vector3(0, -0.025, 0.012),
    new THREE.Vector3(0, -0.065, -0.01),
    new THREE.Vector3(0, -0.105, 0.004),
    new THREE.Vector3(0, -0.118, 0.018),
  ]);
  const sHookGeo = new THREE.TubeGeometry(curve, 24, 0.0055, 8, false);
  const hookRingGeo = new THREE.TorusGeometry(0.022, 0.0045, 8, 20);
  const bowLoopGeo = new THREE.TorusGeometry(0.018, 0.004, 8, 14);
  const bowKnotGeo = new THREE.SphereGeometry(0.009, 8, 8);
  const capGeo = new THREE.CylinderGeometry(0.042, 0.054, 0.036, 12);
  const capRingGeo = new THREE.TorusGeometry(0.052, 0.006, 8, 20);
  const equatorGeo = new THREE.TorusGeometry(0.206, 0.0045, 10, 48);

  const bowLeftM = new THREE.Matrix4().makeTranslation(-0.022, -0.145, 0.012);
  bowLeftM.multiply(new THREE.Matrix4().makeRotationZ(0.35));
  const bowRightM = new THREE.Matrix4().makeTranslation(0.022, -0.145, 0.012);
  bowRightM.multiply(new THREE.Matrix4().makeRotationZ(-0.35));

  const brassMergedGeo = mergeUntexturedGeometries([
    { geo: sHookGeo },
    {
      geo: hookRingGeo,
      matrix: new THREE.Matrix4().makeTranslation(0, -0.125, 0).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)),
    },
    { geo: bowLoopGeo, matrix: bowLeftM },
    { geo: bowLoopGeo, matrix: bowRightM },
    { geo: bowKnotGeo, matrix: new THREE.Matrix4().makeTranslation(0, -0.145, 0.012) },
    { geo: capGeo, matrix: new THREE.Matrix4().makeTranslation(0, -0.165, 0) },
    {
      geo: capRingGeo,
      matrix: new THREE.Matrix4().makeTranslation(0, -0.18, 0).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)),
    },
    {
      geo: equatorGeo,
      matrix: new THREE.Matrix4().makeTranslation(0, -0.37, 0).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)),
    },
  ]);

  [sHookGeo, hookRingGeo, bowLoopGeo, bowKnotGeo, capGeo, capRingGeo, equatorGeo].forEach((g) => g.dispose());

  return {
    brassMergedGeo,
    neckGeo: new THREE.CylinderGeometry(0.044, 0.058, 0.035, 20),
    sphereGeo: new THREE.SphereGeometry(0.205, 36, 28),
  };
}

function buildPineconeGeometry(): THREE.BufferGeometry {
  const parts: Array<{ geo: THREE.BufferGeometry; matrix?: THREE.Matrix4 }> = [];
  const coreGeo = new THREE.ConeGeometry(0.024, 0.11, 8);
  const scaleGeo = new THREE.ConeGeometry(0.014, 0.03, 5);
  parts.push({ geo: coreGeo, matrix: new THREE.Matrix4().makeRotationX(Math.PI) });

  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const pos = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const quat = new THREE.Quaternion();
  const sc = new THREE.Vector3();

  for (let i = 0; i < 24; i++) {
    const t = i / 23;
    const y = 0.042 - t * 0.095;
    const r = Math.sin(t * Math.PI * 0.9 + 0.2) * 0.024 + 0.008;
    const a = i * goldenAngle;
    pos.set(Math.cos(a) * r, y, Math.sin(a) * r);
    dir.set(Math.cos(a) * 0.85, -0.52, Math.sin(a) * 0.85).normalize();
    quat.setFromUnitVectors(up, dir);
    const s = 0.72 + Math.sin(t * Math.PI) * 0.42;
    sc.set(s, s, s);
    parts.push({ geo: scaleGeo, matrix: new THREE.Matrix4().compose(pos, quat, sc) });
  }

  const merged = mergeUntexturedGeometries(parts);
  coreGeo.dispose();
  scaleGeo.dispose();
  return merged;
}

function buildTeardropFinialGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.03),
    new THREE.Vector2(0.012, 0.022),
    new THREE.Vector2(0.006, 0.008),
    new THREE.Vector2(0.032, -0.022),
    new THREE.Vector2(0.042, -0.058),
    new THREE.Vector2(0.025, -0.105),
    new THREE.Vector2(0.008, -0.16),
    new THREE.Vector2(0.0, -0.21),
  ];
  return new THREE.LatheGeometry(pts, 16);
}

function BotanicalAndCoutureAccents({ placements }: { placements: OrnamentPlacement[] }) {
  const pineconesRef = useRef<THREE.InstancedMesh>(null);
  const finialsRef = useRef<THREE.InstancedMesh>(null);
  const berriesRef = useRef<THREE.InstancedMesh>(null);

  const pineconeGeo = useMemo(() => buildPineconeGeometry(), []);
  const finialGeo = useMemo(() => buildTeardropFinialGeometry(), []);
  const disposables = useMemo(() => [pineconeGeo, finialGeo], [pineconeGeo, finialGeo]);
  useDisposeOnUnmount(disposables);

  const { pineconeMatrices, finialMatrices, finialColors, berryMatrices } = useMemo(() => {
    const pMats: THREE.Matrix4[] = [];
    const fMats: THREE.Matrix4[] = [];
    const fCols: THREE.Color[] = [];
    const bMats: THREE.Matrix4[] = [];

    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const s = new THREE.Vector3();
    const m = new THREE.Matrix4();

    const isClear = (pos: THREE.Vector3, minDist = 0.36) =>
      placements.every((pl) => pl.ballCenterLocal.distanceTo(pos) >= minDist);

    // 26 pigne naturali incastonate nei palchi intermedi
    for (let i = 0; i < 42 && pMats.length < 26; i++) {
      const t = 0.1 + (i / 41) * 0.78;
      const y = -1.62 + t * 3.35;
      const r = getTreeRadiusAtY(y) * (0.66 + (i % 3) * 0.08);
      const angle = i * goldenAngle + 1.4;
      p.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      if (!isClear(p, 0.36)) continue;

      euler.set(0.28 + (i % 3) * 0.08, angle, 0.18);
      q.setFromEuler(euler);
      const sc = THREE.MathUtils.lerp(1.18, 0.74, t);
      s.set(sc, sc, sc);
      m.compose(p, q, s);
      pMats.push(m.clone());
    }

    // 16 pinnacoli a goccia in vetro soffiato appesi alle punte
    const finialPalette = [
      new THREE.Color("#f0cf82"),
      new THREE.Color("#b81d33"),
      new THREE.Color("#e3dfd5"),
    ];
    for (let i = 0; i < 32 && fMats.length < 16; i++) {
      const t = 0.14 + (i / 31) * 0.74;
      const y = -1.55 + t * 3.15;
      const r = getTreeRadiusAtY(y) * 0.97;
      const angle = i * goldenAngle + 0.55;
      p.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      if (!isClear(p, 0.38)) continue;

      q.identity();
      const sc = THREE.MathUtils.lerp(1.05, 0.68, t);
      s.set(sc, sc, sc);
      m.compose(p, q, s);
      fMats.push(m.clone());
      fCols.push(finialPalette[i % finialPalette.length]);
    }

    // 22 grappoli di bacche invernali scarlatte (66 micro-sfere lucide)
    for (let i = 0; i < 36 && bMats.length < 66; i++) {
      const t = 0.08 + (i / 35) * 0.82;
      const y = -1.66 + t * 3.45;
      const r = getTreeRadiusAtY(y) * 0.92;
      const angle = i * goldenAngle + 2.85;
      p.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      if (!isClear(p, 0.34)) continue;

      q.identity();
      s.set(1, 1, 1);
      const offsets: Array<[number, number, number]> = [
        [0, 0, 0],
        [0.022, -0.015, 0.014],
        [-0.018, -0.018, 0.018],
      ];
      for (const [ox, oy, oz] of offsets) {
        m.compose(new THREE.Vector3(p.x + ox, p.y + oy, p.z + oz), q, s);
        bMats.push(m.clone());
      }
    }

    return { pineconeMatrices: pMats, finialMatrices: fMats, finialColors: fCols, berryMatrices: bMats };
  }, [placements]);

  useLayoutEffect(() => {
    const pm = pineconesRef.current;
    if (pm) {
      pineconeMatrices.forEach((mat, i) => pm.setMatrixAt(i, mat));
      pm.instanceMatrix.needsUpdate = true;
    }
    const fm = finialsRef.current;
    if (fm) {
      finialMatrices.forEach((mat, i) => {
        fm.setMatrixAt(i, mat);
        fm.setColorAt(i, finialColors[i]);
      });
      fm.instanceMatrix.needsUpdate = true;
      if (fm.instanceColor) fm.instanceColor.needsUpdate = true;
    }
    const bm = berriesRef.current;
    if (bm) {
      berryMatrices.forEach((mat, i) => bm.setMatrixAt(i, mat));
      bm.instanceMatrix.needsUpdate = true;
    }
  }, [pineconeMatrices, finialMatrices, finialColors, berryMatrices]);

  return (
    <group>
      <instancedMesh ref={pineconesRef} args={[pineconeGeo, undefined, Math.max(1, pineconeMatrices.length)]}>
        <meshStandardMaterial
          color="#6b4326"
          roughness={0.42}
          metalness={0.32}
          emissive="#291507"
          emissiveIntensity={0.18}
          envMapIntensity={1.45}
        />
      </instancedMesh>

      <instancedMesh ref={finialsRef} args={[finialGeo, undefined, Math.max(1, finialMatrices.length)]}>
        <meshPhysicalMaterial
          color="#ffffff"
          metalness={0.42}
          roughness={0.07}
          clearcoat={1}
          clearcoatRoughness={0.04}
          iridescence={0.22}
          envMapIntensity={2.4}
        />
      </instancedMesh>

      <instancedMesh ref={berriesRef} args={[undefined, undefined, Math.max(1, berryMatrices.length)]}>
        <sphereGeometry args={[0.02, 10, 10]} />
        <meshPhysicalMaterial
          color="#b51629"
          roughness={0.12}
          metalness={0.12}
          clearcoat={1}
          clearcoatRoughness={0.06}
          envMapIntensity={1.8}
        />
      </instancedMesh>
    </group>
  );
}

function OrnamentNode({
  placement,
  index,
  isOpened,
  isHovered,
  hideHtml,
  ignitionStateRef,
  textures,
  geometries,
  onSelect,
  onHoverChange,
}: {
  placement: OrnamentPlacement;
  index: number;
  isOpened: boolean;
  isHovered: boolean;
  hideHtml: boolean;
  ignitionStateRef: MutableRefObject<IgnitionLiveState>;
  textures: { bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture };
  geometries: SharedBaubleGeometries;
  onSelect: (card: BigliettoFamiglia) => void;
  onHoverChange: (id: string | null) => void;
}) {
  const pendulumRef = useRef<THREE.Group>(null);
  const ballMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const neckMatRef = useRef<THREE.MeshPhysicalMaterial>(null);

  const colors = SEAL_JEWEL_COLORS[placement.card.sigillo] || SEAL_JEWEL_COLORS.bordeaux;
  const [, hy] = placement.hookPosition;
  const normTreeY = THREE.MathUtils.clamp((hy - 0.37 + 1.85) / 4.7, 0.05, 0.95);
  const cBase = useMemo(() => new THREE.Color(colors.base), [colors.base]);
  const cLitBase = useMemo(() => new THREE.Color(colors.litBase), [colors.litBase]);
  const cEmissive = useMemo(() => new THREE.Color(colors.emissive), [colors.emissive]);
  const cLitEmissive = useMemo(() => new THREE.Color(colors.litEmissive), [colors.litEmissive]);
  const cHoverEmissive = useMemo(() => new THREE.Color("#c99a3b"), []);
  const litUniforms = useMemo(
    () => ({
      uLitGlow: { value: 0 },
      uGlowColor: { value: new THREE.Color(colors.litEmissive) },
    }),
    [colors.litEmissive]
  );

  useEffect(() => {
    if (isHovered && !hideHtml) {
      document.body.style.cursor = "pointer";
      return () => {
        document.body.style.cursor = "auto";
      };
    }
  }, [isHovered, hideHtml]);

  useFrame((state, dt) => {
    if (pendulumRef.current) {
      const t = state.clock.elapsedTime;
      pendulumRef.current.rotation.z = Math.sin(t * 1.15 + index * 1.7) * 0.038;
      pendulumRef.current.rotation.x = Math.cos(t * 0.9 + index * 1.3) * 0.018;
      const baseS = placement.scaleFactor;
      const targetScale = isHovered && !hideHtml ? baseS * 1.1 : baseS;
      const nextS = THREE.MathUtils.lerp(pendulumRef.current.scale.x, targetScale, damp(12, dt));
      pendulumRef.current.scale.setScalar(nextS);
    }

    const eff = getEffectiveSpiral(ignitionStateRef.current);
    const waveReach = isOpened
      ? THREE.MathUtils.smoothstep(eff, normTreeY - 0.1, normTreeY + 0.06)
      : 0;

    litUniforms.uLitGlow.value = waveReach;

    const updateBaubleMat = (mat: THREE.MeshPhysicalMaterial | null) => {
      if (!mat) return;
      mat.color.lerpColors(cBase, cLitBase, waveReach * 0.38);
      mat.toneMapped = true;
      if (waveReach > 0.01) {
        mat.emissive.lerpColors(cEmissive, cLitEmissive, waveReach);
        mat.emissiveIntensity = THREE.MathUtils.lerp(0.14, 0.28, waveReach);
      } else {
        mat.emissive.copy(isHovered && !hideHtml ? cHoverEmissive : cEmissive);
        mat.emissiveIntensity = isHovered && !hideHtml ? 0.65 : 0.18;
      }
    };
    updateBaubleMat(ballMatRef.current);
    updateBaubleMat(neckMatRef.current);
  });

  const isMetallicFinish =
    placement.card.sigillo === "oro" || placement.card.sigillo === "platino";

  const ballMaterialProps = isMetallicFinish
    ? {
        color: colors.base,
        emissive: colors.emissive,
        emissiveIntensity: 0.18,
        metalness: 0.88,
        roughness: 0.1,
        clearcoat: 1,
        clearcoatRoughness: 0.04,
        iridescence: 0.1,
        iridescenceIOR: 1.3,
        envMapIntensity: 2.5,
        reflectivity: 1,
        bumpMap: textures.bumpMap,
        bumpScale: 0.006,
        roughnessMap: textures.roughnessMap,
      }
    : {
        color: colors.base,
        emissive: colors.emissive,
        emissiveIntensity: 0.18,
        metalness: 0.28,
        roughness: 0.055,
        ior: 1.62,
        clearcoat: 1,
        clearcoatRoughness: 0.03,
        iridescence: 0.26,
        iridescenceIOR: 1.34,
        sheen: 0.32,
        sheenRoughness: 0.26,
        sheenColor: colors.litBase,
        envMapIntensity: 2.65,
        reflectivity: 1,
        bumpMap: textures.bumpMap,
        bumpScale: 0.006,
        roughnessMap: textures.roughnessMap,
      };

  const brassProps = {
    color: "#e6c373",
    metalness: 0.92,
    roughness: 0.18,
    envMapIntensity: 2.2,
  };

  return (
    <group ref={pendulumRef} position={placement.hookPosition} scale={placement.scaleFactor}>
      <mesh geometry={geometries.brassMergedGeo}>
        <meshStandardMaterial {...brassProps} />
      </mesh>

      <mesh geometry={geometries.neckGeo} position={[0, -0.195, 0]}>
        <meshPhysicalMaterial ref={neckMatRef} {...ballMaterialProps} />
      </mesh>

      <mesh
        geometry={geometries.sphereGeo}
        position={[0, -0.37, 0]}
        onClick={(e) => {
          if (hideHtml) return;
          e.stopPropagation();
          onSelect(placement.card);
        }}
        onPointerOver={(e) => {
          if (hideHtml) return;
          e.stopPropagation();
          onHoverChange(placement.card.id);
        }}
        onPointerOut={() => onHoverChange(null)}
      >
        <meshPhysicalMaterial
          ref={ballMatRef}
          {...ballMaterialProps}
          customProgramCacheKey={() => "murano-lantern-bauble-v2"}
          onBeforeCompile={(shader) => {
            shader.uniforms.uLitGlow = litUniforms.uLitGlow;
            shader.uniforms.uGlowColor = litUniforms.uGlowColor;
            shader.fragmentShader = shader.fragmentShader
              .replace(
                "#include <common>",
                "#include <common>\nuniform float uLitGlow;\nuniform vec3 uGlowColor;"
              )
              .replace(
                "#include <opaque_fragment>",
                `
                float bNdotV = clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0);
                float filamentCore = pow(max(0.0001, bNdotV), 4.2) * uLitGlow;
                float jewelSubsurface = pow(max(0.0001, bNdotV), 1.7) * uLitGlow * 0.42;
                float glassRim = pow(max(0.0001, 1.0 - bNdotV), 3.0) * uLitGlow * 0.32;
                vec3 warmFilament = mix(uGlowColor, vec3(1.0, 0.9, 0.68), 0.42);
                outgoingLight += warmFilament * filamentCore * 2.1 + uGlowColor * (jewelSubsurface + glassRim);
                #include <opaque_fragment>
                `
              );
          }}
        />
      </mesh>
    </group>
  );
}

function OrnamentLabelProjector({
  placements,
  hideHtml,
  labelRefs,
}: {
  placements: OrnamentPlacement[];
  hideHtml: boolean;
  labelRefs: MutableRefObject<Record<string, HTMLDivElement | null>>;
}) {
  const projVec = useMemo(() => new THREE.Vector3(), []);
  const wasHiddenRef = useRef<boolean | null>(null);
  const lastPeRef = useRef<Record<string, string>>({});
  const lastZRef = useRef<Record<string, string>>({});

  useFrame((state) => {
    if (hideHtml) {
      if (wasHiddenRef.current === true) return;
      wasHiddenRef.current = true;
      for (let i = 0; i < placements.length; i++) {
        const id = placements[i].card.id;
        const el = labelRefs.current[id];
        if (!el) continue;
        el.style.opacity = "0";
        el.style.pointerEvents = "none";
        lastPeRef.current[id] = "none";
      }
      return;
    }
    wasHiddenRef.current = false;

    const cam = state.camera;
    const { width, height } = state.size;
    const camDistXZ = Math.hypot(cam.position.x, cam.position.z) || 1;

    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      const id = p.card.id;
      const el = labelRefs.current[id];
      if (!el) continue;

      const [hx, hy, hz] = p.hookPosition;
      const wx = hx * TREE_SCALE;
      const wy = TREE_OFFSET_Y + (hy - 0.64 * p.scaleFactor) * TREE_SCALE;
      const wz = hz * TREE_SCALE;

      projVec.set(wx, wy, wz);
      const dist = projVec.distanceTo(cam.position);
      projVec.project(cam);

      if (projVec.z > 1) {
        el.style.opacity = "0";
        if (lastPeRef.current[id] !== "none") {
          el.style.pointerEvents = "none";
          lastPeRef.current[id] = "none";
        }
        continue;
      }

      const facing = (hx * cam.position.x + hz * cam.position.z) / ((Math.hypot(hx, hz) || 1) * camDistXZ);
      const visibility = THREE.MathUtils.smoothstep(facing, -0.35, 0.02);

      const px = (projVec.x * 0.5 + 0.5) * width;
      const py = (-projVec.y * 0.5 + 0.5) * height;
      const depthScale = THREE.MathUtils.clamp(9.2 / Math.max(dist, 3.5), 0.78, 1.12);
      const scale = depthScale * (0.88 + 0.12 * visibility);

      el.style.transform = `translate3d(${px}px, ${py}px, 0) translate(-50%, -50%) scale(${scale})`;
      el.style.opacity = String(visibility);

      const nextPe = visibility > 0.35 ? "auto" : "none";
      if (lastPeRef.current[id] !== nextPe) {
        el.style.pointerEvents = nextPe;
        lastPeRef.current[id] = nextPe;
      }
      const nextZ = String(Math.max(1, Math.round(30 - dist)));
      if (lastZRef.current[id] !== nextZ) {
        el.style.zIndex = nextZ;
        lastZRef.current[id] = nextZ;
      }
    }
  });

  return null;
}

// ============================================================================
// Feature #4: Scia Cinema Nastro di Seta d'Oro + Pulviscolo (MagicStardustTrail)
// ============================================================================
const RIBBON_VERTEX = /* glsl */ `
  attribute float aLife;
  varying vec2 vUv;
  varying float vLife;

  void main() {
    vUv = uv;
    vLife = aLife;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RIBBON_FRAGMENT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying float vLife;

  void main() {
    if (vLife <= 0.005) discard;
    // Sezione trasversale setosa: filo centrale luminoso + alone champagne soffuso
    float crossDist = abs(vUv.y - 0.5) * 2.0;
    float core = exp(-crossDist * crossDist * 14.0);
    float silkHalo = pow(max(0.0001, 1.0 - crossDist), 2.6) * 0.42;

    // Rastremazione elegante testa e coda lungo il nastro
    float headFade = smoothstep(0.0, 0.1, vUv.x);
    float tailFade = pow(max(0.0001, 1.0 - vUv.x), 1.65);

    // Leggero respiro luminoso lungo la seta (come filo d'oro a lume di candela)
    float shimmer = 0.84 + 0.16 * sin(vUv.x * 16.0 - uTime * 6.5);

    vec3 ivoryCore = vec3(1.48, 1.32, 0.96);
    vec3 champagneGold = vec3(1.18, 0.9, 0.44);
    vec3 deepAmber = vec3(0.78, 0.48, 0.16);
    vec3 col = mix(deepAmber, champagneGold, smoothstep(0.0, 0.55, vLife));
    col = mix(col, ivoryCore, core * 0.72);

    float alpha = (core * 0.78 + silkHalo) * headFade * tailFade * pow(max(0.0001, vLife), 1.25) * shimmer * 0.78;
    if (alpha <= 0.004) discard;
    gl_FragColor = vec4(col, alpha);
  }
`;

const TRAIL_VERTEX = /* glsl */ `
  uniform float uPixelRatio;
  attribute float aSize;
  attribute float aAlpha;
  varying float vAlpha;

  void main() {
    vAlpha = aAlpha;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPixelRatio * (108.0 / max(0.5, -mvPos.z));
    gl_Position = projectionMatrix * mvPos;
  }
`;

const TRAIL_FRAGMENT = /* glsl */ `
  varying float vAlpha;

  void main() {
    if (vAlpha <= 0.008) discard;
    vec2 p = gl_PointCoord - vec2(0.5);
    float d = length(p);
    if (d > 0.5) discard;
    float core = exp(-d * 10.0);
    float ray = (exp(-abs(p.y) * 24.0) * exp(-abs(p.x) * 5.0) + exp(-abs(p.x) * 24.0) * exp(-abs(p.y) * 5.0)) * 0.35;
    vec3 gold = vec3(1.22, 0.96, 0.52);
    gl_FragColor = vec4(gold, (core * 0.75 + ray) * vAlpha);
  }
`;

function MagicStardustTrail({ active }: { active: boolean }) {
  const ribbonSegments = 38;
  const ribbonMaxAge = 0.58;
  const moteCount = 64;
  const { camera, gl } = useThree();
  const lightRef = useRef<THREE.PointLight>(null);
  const ribbonMeshRef = useRef<THREE.Mesh>(null);
  const motesPointsRef = useRef<THREE.Points>(null);
  const wasIdleRef = useRef(true);

  // Geometria dinamica del nastro calligrafico 3D (single draw call)
  const {
    ribbonGeo,
    ribbonPositions,
    ribbonLives,
    ribbonUniforms,
    spinePoints,
    spineAges,
    spineWidths,
  } = useMemo(() => {
    const vertCount = ribbonSegments * 2;
    const pos = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const lvs = new Float32Array(vertCount);
    const indices: number[] = [];

    for (let i = 0; i < ribbonSegments; i++) {
      const u = i / (ribbonSegments - 1);
      uvs[i * 4] = u;
      uvs[i * 4 + 1] = 0;
      uvs[i * 4 + 2] = u;
      uvs[i * 4 + 3] = 1;
      if (i < ribbonSegments - 1) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    g.setAttribute("aLife", new THREE.BufferAttribute(lvs, 1));
    g.setIndex(indices);

    const pts = Array.from({ length: ribbonSegments }, () => new THREE.Vector3());
    const ages = new Float32Array(ribbonSegments).fill(ribbonMaxAge + 1);
    const widths = new Float32Array(ribbonSegments).fill(0.03);

    return {
      ribbonGeo: g,
      ribbonPositions: pos,
      ribbonLives: lvs,
      ribbonUniforms: { uTime: { value: 0 } },
      spinePoints: pts,
      spineAges: ages,
      spineWidths: widths,
    };
  }, []);

  // Pulviscolo finissimo in foglia d'oro che si stacca dal nastro
  const { geo, positions, alphas, sizes, velocities, lives, uniforms } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(moteCount * 3);
    const alp = new Float32Array(moteCount);
    const sz = new Float32Array(moteCount);
    const vel = new Float32Array(moteCount * 3);
    const lv = new Float32Array(moteCount);

    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aAlpha", new THREE.BufferAttribute(alp, 1));
    g.setAttribute("aSize", new THREE.BufferAttribute(sz, 1));

    return {
      geo: g,
      positions: pos,
      alphas: alp,
      sizes: sz,
      velocities: vel,
      lives: lv,
      uniforms: {
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
    };
  }, []);

  const cursorIdx = useRef(0);
  const lastMoveTime = useRef(0);
  const lastMoteSpawn = useRef(0);
  const pointerActive = useRef(false);
  const hasPointerPos = useRef(false);
  const targetPoint = useRef(new THREE.Vector3(0, 0, 2));
  const smoothHead = useRef(new THREE.Vector3(0, 0, 2));

  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const ndc = useMemo(() => new THREE.Vector2(), []);
  const plane = useMemo(() => new THREE.Plane(), []);
  const planeNormal = useMemo(() => new THREE.Vector3(), []);
  const planePoint = useMemo(() => new THREE.Vector3(), []);
  const hitPoint = useMemo(() => new THREE.Vector3(), []);
  const tmpTangent = useMemo(() => new THREE.Vector3(), []);
  const tmpView = useMemo(() => new THREE.Vector3(), []);
  const tmpSide = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    const domEl = gl.domElement;

    const projectPointer = (e: PointerEvent): boolean => {
      const rect = domEl.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      camera.getWorldDirection(planeNormal);
      const trailDist = Math.max(2.5, camera.position.length() - 1.8);
      planePoint.copy(camera.position).addScaledVector(planeNormal, trailDist);
      plane.setFromNormalAndCoplanarPoint(planeNormal.negate(), planePoint);

      raycaster.setFromCamera(ndc, camera);
      return Boolean(raycaster.ray.intersectPlane(plane, hitPoint));
    };

    const resetRibbonAt = (pt: THREE.Vector3) => {
      smoothHead.current.copy(pt);
      targetPoint.current.copy(pt);
      for (let i = 0; i < ribbonSegments; i++) {
        spinePoints[i].copy(pt);
        spineAges[i] = ribbonMaxAge + 1;
        spineWidths[i] = 0.028;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!active || !projectPointer(e)) return;
      const now = performance.now();
      const stale = !hasPointerPos.current || now - lastMoveTime.current > 240;

      if (stale) {
        resetRibbonAt(hitPoint);
      } else {
        targetPoint.current.copy(hitPoint);
      }

      hasPointerPos.current = true;
      pointerActive.current = true;
      lastMoveTime.current = now;
    };

    const onPointerLeave = () => {
      pointerActive.current = false;
    };

    domEl.addEventListener("pointermove", onPointerMove, { passive: true });
    domEl.addEventListener("pointerleave", onPointerLeave, { passive: true });
    return () => {
      domEl.removeEventListener("pointermove", onPointerMove);
      domEl.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [
    active,
    camera,
    gl,
    hitPoint,
    ndc,
    plane,
    planeNormal,
    planePoint,
    raycaster,
    spineAges,
    spinePoints,
    spineWidths,
  ]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const now = performance.now();
    ribbonUniforms.uTime.value = t;

    const recentlyMoved = active && pointerActive.current && now - lastMoveTime.current < 160;

    let anyAlive = recentlyMoved;
    if (!anyAlive) {
      for (let i = 0; i < ribbonSegments; i++) {
        if (spineAges[i] < ribbonMaxAge) {
          anyAlive = true;
          break;
        }
      }
      if (!anyAlive) {
        for (let i = 0; i < moteCount; i++) {
          if (lives[i] > 0) {
            anyAlive = true;
            break;
          }
        }
      }
    }

    if (!anyAlive) {
      if (!wasIdleRef.current) {
        wasIdleRef.current = true;
        ribbonLives.fill(0);
        alphas.fill(0);
        ribbonGeo.attributes.aLife.needsUpdate = true;
        geo.attributes.aAlpha.needsUpdate = true;
        if (ribbonMeshRef.current) ribbonMeshRef.current.visible = false;
        if (motesPointsRef.current) motesPointsRef.current.visible = false;
        if (lightRef.current) lightRef.current.intensity = 0;
      }
      return;
    }

    if (wasIdleRef.current) {
      wasIdleRef.current = false;
      if (ribbonMeshRef.current) ribbonMeshRef.current.visible = true;
      if (motesPointsRef.current) motesPointsRef.current.visible = true;
    }

    // Invecchia tutti i nodi del nastro e aggiungi un leggero respiro ascendente
    for (let i = 0; i < ribbonSegments; i++) {
      spineAges[i] += dt;
      if (spineAges[i] < ribbonMaxAge) {
        spinePoints[i].y += dt * 0.045;
      }
    }

    if (recentlyMoved) {
      const prevX = smoothHead.current.x;
      const prevY = smoothHead.current.y;
      const prevZ = smoothHead.current.z;
      smoothHead.current.lerp(targetPoint.current, damp(26, delta));
      const moveDist = Math.hypot(
        smoothHead.current.x - prevX,
        smoothHead.current.y - prevY,
        smoothHead.current.z - prevZ
      );

      if (moveDist > 0.008) {
        // Fai scorrere la spina del nastro come seta fluida
        for (let i = ribbonSegments - 1; i > 0; i--) {
          spinePoints[i].copy(spinePoints[i - 1]);
          spineAges[i] = spineAges[i - 1];
          spineWidths[i] = spineWidths[i - 1];
        }
        spinePoints[0].copy(smoothHead.current);
        spineAges[0] = 0;
        // Larghezza calligrafica sottilissima sensibile alla velocità
        spineWidths[0] = THREE.MathUtils.clamp(0.022 + moveDist * 0.14, 0.022, 0.056);

        // Stacca un solo micro-pulviscolo dorato ogni ~32ms (elegante, mai rumoroso)
        if (now - lastMoteSpawn.current > 32) {
          lastMoteSpawn.current = now;
          const i = cursorIdx.current % moteCount;
          cursorIdx.current++;
          positions[i * 3] = smoothHead.current.x + (Math.random() - 0.5) * 0.06;
          positions[i * 3 + 1] = smoothHead.current.y + (Math.random() - 0.5) * 0.06;
          positions[i * 3 + 2] = smoothHead.current.z + (Math.random() - 0.5) * 0.04;

          velocities[i * 3] = (Math.random() - 0.5) * 0.14;
          velocities[i * 3 + 1] = 0.05 + Math.random() * 0.09;
          velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.12;

          lives[i] = 1.0;
          alphas[i] = 0.56;
          sizes[i] = 0.55 + Math.random() * 0.55;
        }
      }
    }

    // Ricostruisci i vertici del nastro orientati verso la camera (billboarded silk strip)
    for (let i = 0; i < ribbonSegments; i++) {
      const pt = spinePoints[i];
      const life = active ? THREE.MathUtils.clamp(1 - spineAges[i] / ribbonMaxAge, 0, 1) : 0;

      if (i === 0) {
        tmpTangent.subVectors(spinePoints[0], spinePoints[1]);
      } else if (i === ribbonSegments - 1) {
        tmpTangent.subVectors(spinePoints[i - 1], spinePoints[i]);
      } else {
        tmpTangent.subVectors(spinePoints[i - 1], spinePoints[i + 1]);
      }
      if (tmpTangent.lengthSq() < 1e-6) {
        tmpTangent.set(1, 0, 0);
      } else {
        tmpTangent.normalize();
      }

      tmpView.subVectors(camera.position, pt).normalize();
      tmpSide.crossVectors(tmpTangent, tmpView);
      if (tmpSide.lengthSq() < 1e-6) {
        tmpSide.set(0, 1, 0);
      } else {
        tmpSide.normalize();
      }

      const u = i / (ribbonSegments - 1);
      const taper = Math.sin(u * Math.PI);
      const halfW = spineWidths[i] * (0.28 + 0.72 * taper) * Math.pow(life, 0.75);

      const vi = i * 6;
      ribbonPositions[vi] = pt.x + tmpSide.x * halfW;
      ribbonPositions[vi + 1] = pt.y + tmpSide.y * halfW;
      ribbonPositions[vi + 2] = pt.z + tmpSide.z * halfW;
      ribbonPositions[vi + 3] = pt.x - tmpSide.x * halfW;
      ribbonPositions[vi + 4] = pt.y - tmpSide.y * halfW;
      ribbonPositions[vi + 5] = pt.z - tmpSide.z * halfW;

      ribbonLives[i * 2] = life;
      ribbonLives[i * 2 + 1] = life;
    }

    ribbonGeo.attributes.position.needsUpdate = true;
    ribbonGeo.attributes.aLife.needsUpdate = true;

    // Aggiorna pulviscolo in foglia d'oro
    const drag = Math.exp(-dt * 2.1);
    for (let i = 0; i < moteCount; i++) {
      if (lives[i] <= 0) {
        alphas[i] = 0;
        continue;
      }
      lives[i] = Math.max(0, lives[i] - dt * 0.72);
      velocities[i * 3] *= drag;
      velocities[i * 3 + 1] = velocities[i * 3 + 1] * drag - dt * 0.04;
      velocities[i * 3 + 2] *= drag;
      positions[i * 3] += velocities[i * 3] * dt + Math.sin(t * 2.4 + i) * 0.0012;
      positions[i * 3 + 1] += velocities[i * 3 + 1] * dt;
      positions[i * 3 + 2] += velocities[i * 3 + 2] * dt;
      alphas[i] = Math.pow(lives[i], 1.45) * 0.56;
    }

    geo.attributes.position.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;

    if (lightRef.current) {
      lightRef.current.position.lerp(smoothHead.current, damp(16, delta));
      lightRef.current.intensity = THREE.MathUtils.lerp(
        lightRef.current.intensity,
        recentlyMoved ? 0.72 : 0,
        damp(9, delta)
      );
    }
  });

  return (
    <group>
      <pointLight ref={lightRef} color="#ffe4a3" distance={2.4} decay={2} intensity={0} />
      <mesh ref={ribbonMeshRef} geometry={ribbonGeo} frustumCulled={false} visible={false}>
        <shaderMaterial
          vertexShader={RIBBON_VERTEX}
          fragmentShader={RIBBON_FRAGMENT}
          uniforms={ribbonUniforms}
          transparent
          depthWrite={false}
          side={THREE.DoubleSide}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      <points ref={motesPointsRef} geometry={geo} frustumCulled={false} visible={false}>
        <shaderMaterial
          vertexShader={TRAIL_VERTEX}
          fragmentShader={TRAIL_FRAGMENT}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
}

// ============================================================================
// Controllo Camera: Damping Esponenziale 120fps + Dolly-In + Macro Flight
// ============================================================================
function CameraRig({
  ignitionPhase,
  ignitionStateRef,
  isModalOpen,
  macroPlacement,
}: {
  ignitionPhase: IgnitionPhase;
  ignitionStateRef: MutableRefObject<IgnitionLiveState>;
  isModalOpen: boolean;
  macroPlacement: OrnamentPlacement | null;
}) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const { camera, size } = useThree();
  const aspect = size.width / Math.max(1, size.height);
  const portraitFactor = THREE.MathUtils.clamp((0.85 - aspect) / 0.4, 0, 1);
  const restTargetY = -0.18 + portraitFactor * 0.26;
  const preludeR = 10.8 + portraitFactor * 3.35;
  const litR = 9.7 + portraitFactor * 3.35;
  const maxZoomDist = 13.8 + portraitFactor * 4.0;

  const restTarget = useMemo(() => new THREE.Vector3(0, restTargetY, 0), [restTargetY]);
  const desiredCamPos = useMemo(() => new THREE.Vector3(), []);
  const desiredTarget = useMemo(() => new THREE.Vector3(), []);
  const tangent = useMemo(() => new THREE.Vector3(), []);
  const wasMacro = useRef(false);
  const savedHorizRadiusRef = useRef(litR);
  const savedCamYRef = useRef(0.28);
  const prevPhaseRef = useRef<IgnitionPhase>(ignitionPhase);
  const transitionGoalRef = useRef<{ r: number; y: number } | null>(null);
  const lastRecoilRef = useRef(0);
  const didInitMobileDistRef = useRef(false);

  // Su telefono verticale (portrait) posiziona subito la camera piu indietro per inquadrare tutto l'albero
  useEffect(() => {
    if (didInitMobileDistRef.current || size.width < 10 || size.height < 10) return;
    didInitMobileDistRef.current = true;
    const initR = ignitionPhase === "prelude" ? preludeR : litR;
    const curR = Math.hypot(camera.position.x, camera.position.z) || 1;
    const scale = initR / curR;
    camera.position.x *= scale;
    camera.position.z *= scale;
    savedHorizRadiusRef.current = litR;
  }, [camera, ignitionPhase, litR, preludeR, size.height, size.width]);

  useFrame((_, dt) => {
    const controls = controlsRef.current;
    if (!controls) return;
    const f = damp(5.8, dt);

    if (macroPlacement) {
      if (!wasMacro.current) {
        savedHorizRadiusRef.current = THREE.MathUtils.clamp(
          Math.hypot(camera.position.x, camera.position.z) || litR,
          4.2,
          maxZoomDist
        );
        savedCamYRef.current = camera.position.y;
      }
      wasMacro.current = true;
      transitionGoalRef.current = null;
      const ball = macroPlacement.worldBallCenter;
      const rad = macroPlacement.radialDir;
      tangent.set(-rad.z, 0, rad.x);

      desiredTarget.copy(ball).add(new THREE.Vector3(0, 0.03, 0));
      desiredCamPos
        .copy(ball)
        .addScaledVector(rad, 1.68)
        .addScaledVector(tangent, 0.22)
        .add(new THREE.Vector3(0, 0.12, 0));

      controls.target.lerp(desiredTarget, damp(6.5, dt));
      camera.position.lerp(desiredCamPos, damp(6.5, dt));
      controls.update();
      return;
    }

    if (wasMacro.current) {
      const restoreR = savedHorizRadiusRef.current;
      const restoreY = savedCamYRef.current;
      controls.target.lerp(restTarget, f);
      const currentHoriz = Math.hypot(camera.position.x, camera.position.z) || 1;
      const angle = Math.atan2(camera.position.x, camera.position.z);
      desiredCamPos.set(Math.sin(angle) * restoreR, restoreY, Math.cos(angle) * restoreR);
      camera.position.lerp(desiredCamPos, f);
      controls.update();

      if (
        Math.abs(currentHoriz - restoreR) < 0.08 &&
        Math.abs(camera.position.y - restoreY) < 0.08 &&
        controls.target.distanceTo(restTarget) < 0.04
      ) {
        wasMacro.current = false;
      }
      return;
    }

    const st = ignitionStateRef.current;
    if (st.phase !== prevPhaseRef.current) {
      if (st.phase === "prelude") {
        transitionGoalRef.current = { r: preludeR, y: -0.1 };
      } else if (st.phase === "lit" && prevPhaseRef.current === "prelude") {
        transitionGoalRef.current = { r: litR, y: 0.28 };
      } else {
        transitionGoalRef.current = null;
      }
      prevPhaseRef.current = st.phase;
    }

    const curR = Math.hypot(camera.position.x, camera.position.z) || 1;

    if (st.phase === "igniting") {
      // Leggera rotazione azimutale fluida e dolly-in durante la salita della spirale
      const angle = Math.atan2(camera.position.x, camera.position.z) + dt * 0.18;
      const nextR = THREE.MathUtils.lerp(curR, litR, damp(2.4, dt));
      camera.position.x = Math.sin(angle) * nextR;
      camera.position.z = Math.cos(angle) * nextR;
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, 0.28, damp(2.4, dt));
      controls.update();
      return;
    }

    // Respiro morbido incrementale durante il climax (senza sovrascrivere lo zoom utente)
    const climaxRecoil =
      st.climax > 0.001 && st.climax < 0.99
        ? Math.pow(Math.sin(st.climax * Math.PI), 1.35) * 0.17
        : 0;
    const recoilDelta = climaxRecoil - lastRecoilRef.current;
    lastRecoilRef.current = climaxRecoil;
    if (Math.abs(recoilDelta) > 0.0001) {
      const nextR = Math.max(4.2, curR + recoilDelta);
      const scale = nextR / curR;
      camera.position.x *= scale;
      camera.position.z *= scale;
      controls.update();
    }

    if (transitionGoalRef.current) {
      const { r: goalR, y: goalY } = transitionGoalRef.current;
      const nextR = THREE.MathUtils.lerp(curR, goalR, damp(3.2, dt));
      const scale = nextR / curR;
      camera.position.x *= scale;
      camera.position.z *= scale;
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, goalY, damp(3.2, dt));
      controls.update();

      if (Math.abs(nextR - goalR) < 0.05 && Math.abs(camera.position.y - goalY) < 0.04) {
        transitionGoalRef.current = null;
      }
    }
  });

  const isMacro = Boolean(macroPlacement);
  const prefersReducedMotion = useMemo(
    () =>
      typeof window !== "undefined" &&
      Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches),
    []
  );

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={!isMacro && !isModalOpen}
      onStart={() => {
        transitionGoalRef.current = null;
      }}
      target={[0, restTargetY, 0]}
      enablePan={false}
      enableZoom={true}
      zoomSpeed={0.85}
      minDistance={4.2}
      maxDistance={maxZoomDist}
      enableDamping
      dampingFactor={0.05}
      minPolarAngle={Math.PI * 0.28}
      maxPolarAngle={Math.PI * 0.56}
      autoRotate={!prefersReducedMotion && !isMacro && !isModalOpen && ignitionPhase !== "igniting"}
      autoRotateSpeed={ignitionPhase === "prelude" ? 0.28 : 0.45}
    />
  );
}

// ============================================================================
// Post-Processing con Vero Bokeh Ottico (DepthOfField) Damping 120fps
// ============================================================================
function PostEffects({ macroPlacement }: { macroPlacement: OrnamentPlacement | null }) {
  const dofRef = useRef<DepthOfFieldEffect>(null);

  useLayoutEffect(() => {
    const dof = dofRef.current as (DepthOfFieldEffect & { __patchedUpdate?: boolean }) | null;
    if (!dof || dof.__patchedUpdate) return;
    dof.__patchedUpdate = true;
    dof.blendMode.opacity.value = 0;

    const origUpdate = dof.update.bind(dof);
    dof.update = ((...args: Parameters<DepthOfFieldEffect["update"]>) => {
      if (dof.blendMode.opacity.value <= 0.005) return;
      origUpdate(...args);
    }) as DepthOfFieldEffect["update"];
  }, []);

  useFrame((_, dt) => {
    const dof = dofRef.current;
    if (!dof) return;

    const targetBokeh = macroPlacement ? 5.2 : 0;
    const targetOpacity = macroPlacement ? 1 : 0;
    dof.bokehScale = THREE.MathUtils.lerp(dof.bokehScale, targetBokeh, damp(7.5, dt));
    dof.blendMode.opacity.value = THREE.MathUtils.lerp(
      dof.blendMode.opacity.value,
      targetOpacity,
      damp(8.5, dt)
    );

    if (macroPlacement && dof.target) {
      dof.target.lerp(macroPlacement.worldBallCenter, damp(10, dt));
    }
  });

  return (
    <EffectComposer multisampling={0}>
      <DepthOfField
        ref={dofRef}
        target={[0, -0.3, 0]}
        worldFocusRange={0.9}
        focalLength={0.055}
        bokehScale={0}
        resolutionScale={0.5}
      />
      <Bloom mipmapBlur levels={5} luminanceThreshold={0.94} intensity={0.98} radius={0.62} />
      <Vignette eskil={false} offset={0.18} darkness={0.74} />
    </EffectComposer>
  );
}

// ============================================================================
// Atmosfera Chiaroscuro & Raggi Volumetrici della Stella (Single-Pass)
// ============================================================================
const BACKLIGHT_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv * 2.0 - 1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BACKLIGHT_FRAGMENT = /* glsl */ `
  uniform float uWarmth;
  varying vec2 vUv;

  void main() {
    vec2 p = vec2(vUv.x * 1.08, vUv.y * 0.94 + 0.08);
    float r = length(p);
    if (r > 1.0) discard;

    float core = exp(-r * r * 4.4);
    float outer = exp(-r * r * 1.85);

    vec3 nightCol = vec3(0.02, 0.07, 0.065) * outer;
    vec3 warmCore = vec3(0.21, 0.125, 0.042) * core;
    vec3 pineOuter = vec3(0.028, 0.085, 0.065) * outer;
    vec3 col = mix(nightCol, warmCore + pineOuter, uWarmth);

    float edge = smoothstep(1.0, 0.72, r);
    gl_FragColor = vec4(col * edge, clamp(outer * edge * 0.85, 0.0, 1.0));
  }
`;

const GODRAYS_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uStarLit;
  varying vec2 vUv;

  void main() {
    if (uStarLit <= 0.01) discard;
    // vUv.y: +1 alla Stella in alto, -1 verso il basso
    float topDist = clamp((1.0 - vUv.y) * 0.5, 0.0, 1.0);
    if (topDist < 0.01 || topDist > 0.99) discard;

    float coneWidth = mix(0.04, 0.82, pow(max(0.0001, topDist), 0.92));
    float sideFade = exp(-pow(vUv.x / max(coneWidth, 0.001), 2.0) * 1.9);
    float angle = atan(vUv.x, topDist * 1.35 + 0.05);

    float shafts =
      pow(max(0.0001, 0.5 + 0.5 * cos(angle * 11.0 + uTime * 0.22)), 2.2) * 0.65 +
      pow(max(0.0001, 0.5 + 0.5 * cos(angle * 19.0 - uTime * 0.16 + 1.4)), 3.0) * 0.35;

    float vertEnv = smoothstep(0.0, 0.08, topDist) * pow(max(0.0001, 1.0 - topDist), 1.75);
    float edgeX = smoothstep(1.0, 0.72, abs(vUv.x));
    float energy = (0.28 + 0.72 * shafts) * sideFade * vertEnv * edgeX * uStarLit * 0.14;

    vec3 col = vec3(1.05, 0.82, 0.42) * energy;
    gl_FragColor = vec4(col, clamp(energy, 0.0, 1.0));
  }
`;

function CinematicAtmosphere({
  ignitionStateRef,
}: {
  ignitionStateRef: MutableRefObject<IgnitionLiveState>;
}) {
  const auraMeshRef = useRef<THREE.Mesh>(null);
  const auraMatRef = useRef<THREE.ShaderMaterial>(null);
  const raysMeshRef = useRef<THREE.Mesh>(null);
  const raysMatRef = useRef<THREE.ShaderMaterial>(null);

  const treeAnchor = useMemo(() => new THREE.Vector3(0, -0.22, 0), []);
  const camDir = useMemo(() => new THREE.Vector3(), []);

  const auraUniforms = useMemo(() => ({ uWarmth: { value: 0 } }), []);
  const raysUniforms = useMemo(() => ({ uTime: { value: 0 }, uStarLit: { value: 0 } }), []);

  useFrame((state, dt) => {
    const st = ignitionStateRef.current;
    const eff = getEffectiveSpiral(st);
    const targetWarmth = THREE.MathUtils.clamp(eff * 1.1 + st.hold * 0.18, 0, 1);

    if (auraMeshRef.current && auraMatRef.current) {
      camDir.copy(state.camera.position).sub(treeAnchor).normalize();
      auraMeshRef.current.position.copy(treeAnchor).addScaledVector(camDir, -2.7);
      auraMeshRef.current.quaternion.copy(state.camera.quaternion);
      auraMatRef.current.uniforms.uWarmth.value = THREE.MathUtils.lerp(
        auraMatRef.current.uniforms.uWarmth.value,
        targetWarmth,
        damp(6, dt)
      );
    }

    if (raysMeshRef.current && raysMatRef.current) {
      const starLit = THREE.MathUtils.smoothstep(eff, 0.85, 1.0);
      raysMeshRef.current.visible = starLit > 0.01;
      if (raysMeshRef.current.visible) {
        raysMeshRef.current.rotation.y = Math.atan2(
          state.camera.position.x,
          state.camera.position.z
        );
        raysMatRef.current.uniforms.uTime.value = state.clock.elapsedTime;
        raysMatRef.current.uniforms.uStarLit.value = THREE.MathUtils.lerp(
          raysMatRef.current.uniforms.uStarLit.value,
          starLit,
          damp(5, dt)
        );
      }
    }
  });

  return (
    <group>
      {/* Alone volumetrico chiaroscuro dietro la silhouette dell'albero */}
      <mesh ref={auraMeshRef} frustumCulled={false}>
        <planeGeometry args={[8.8, 9.6]} />
        <shaderMaterial
          ref={auraMatRef}
          vertexShader={BACKLIGHT_VERTEX}
          fragmentShader={BACKLIGHT_FRAGMENT}
          uniforms={auraUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Fasci di luce soffusi dalla Stella Polare */}
      <mesh
        ref={raysMeshRef}
        position={[0, TREE_OFFSET_Y + (STAR_CENTER_Y - 1.62) * TREE_SCALE, 0]}
        visible={false}
        frustumCulled={false}
      >
        <planeGeometry args={[3.8, 3.5]} />
        <shaderMaterial
          ref={raysMatRef}
          vertexShader={BACKLIGHT_VERTEX}
          fragmentShader={GODRAYS_FRAGMENT}
          uniforms={raysUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

// ============================================================================
// Particelle Ambientali Oro a 2 Piani di Parallasse Ottica
// ============================================================================
function GoldAmbientSparkles({
  ignitionStateRef,
}: {
  ignitionStateRef: MutableRefObject<IgnitionLiveState>;
}) {
  const groupRef = useRef<THREE.Group>(null);

  useFrame(() => {
    if (groupRef.current) {
      groupRef.current.visible = getEffectiveSpiral(ignitionStateRef.current) > 0.25;
    }
  });

  return (
    <group ref={groupRef} visible={false}>
      <Sparkles count={36} scale={[4.8, 5.2, 4.8]} size={2.0} speed={0.25} opacity={0.54} color="#f5d284" />
      <Sparkles count={16} scale={[8.6, 6.6, 8.6]} size={4.8} speed={0.16} opacity={0.2} color="#ffe3a3" />
    </group>
  );
}

/**
 * HDRI equirectangular procedurale da salone natalizio (finestra ad arco, camino,
 * lampadario e ~85 riflessi bokeh delle lucine) pre-filtrata una sola volta via PMREM.
 */
function CinemaSalonEnvironment() {
  const { gl, scene } = useThree();

  useLayoutEffect(() => {
    const w = 1024;
    const h = 512;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // 1. Gradiente notturno di fondo (soffitto inverno -> orizzonte pino -> parquet scuro)
    const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
    baseGrad.addColorStop(0, "#071310");
    baseGrad.addColorStop(0.45, "#0b1d15");
    baseGrad.addColorStop(0.7, "#0f1c14");
    baseGrad.addColorStop(1, "#1a1008");
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, w, h);

    const drawSoftGlow = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      stops: Array<[number, string]>
    ) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
      for (const [offset, col] of stops) g.addColorStop(offset, col);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    // 2. Finestra ad arco con montanti (Key light morbida e architettonica)
    const winX = w * 0.64;
    const winY = h * 0.36;
    drawSoftGlow(winX, winY, 155, 220, [
      [0, "rgba(255, 246, 224, 0.95)"],
      [0.42, "rgba(255, 234, 194, 0.55)"],
      [0.75, "rgba(235, 200, 140, 0.16)"],
      [1, "rgba(0, 0, 0, 0)"],
    ]);
    // Montanti scuri morbidi attraverso la finestra
    ctx.fillStyle = "rgba(18, 26, 22, 0.38)";
    ctx.fillRect(winX - 4, winY - 140, 8, 280);
    ctx.fillRect(winX - 100, winY - 4, 200, 8);

    // 3. Bagliore caldo del camino (Fill light ambra)
    drawSoftGlow(w * 0.28, h * 0.62, 180, 145, [
      [0, "rgba(255, 168, 76, 0.72)"],
      [0.48, "rgba(235, 125, 42, 0.34)"],
      [1, "rgba(0, 0, 0, 0)"],
    ]);

    // 4. Lampadario superiore caldo
    drawSoftGlow(w * 0.5, h * 0.12, 340, 95, [
      [0, "rgba(255, 238, 198, 0.55)"],
      [0.55, "rgba(245, 214, 156, 0.22)"],
      [1, "rgba(0, 0, 0, 0)"],
    ]);

    // 5. Rimbalzo lunare freddo sul lato opposto
    drawSoftGlow(w * 0.88, h * 0.3, 140, 170, [
      [0, "rgba(155, 196, 240, 0.42)"],
      [0.6, "rgba(115, 160, 210, 0.14)"],
      [1, "rgba(0, 0, 0, 0)"],
    ]);

    // 6. ~85 riflessi bokeh delle lucine dell'albero e sagome scure di pino all'orizzonte
    let seed = 771224;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let i = 0; i < 85; i++) {
      const bx = rand() * w;
      const by = h * (0.34 + rand() * 0.38);
      const br = 4 + rand() * 12;
      const alpha = 0.45 + rand() * 0.4;
      drawSoftGlow(bx, by, br, br, [
        [0, `rgba(255, 228, 168, ${alpha})`],
        [0.45, `rgba(255, 200, 110, ${alpha * 0.55})`],
        [1, "rgba(0, 0, 0, 0)"],
      ]);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;

    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();
    const envRT = pmrem.fromEquirectangular(tex);
    scene.environment = envRT.texture;

    tex.dispose();
    pmrem.dispose();

    return () => {
      if (scene.environment === envRT.texture) {
        scene.environment = null;
      }
      envRT.dispose();
    };
  }, [gl, scene]);

  return null;
}

// ============================================================================
// Scena Principale Esportata
// ============================================================================
export const ChristmasTreeScene = memo(function ChristmasTreeScene({
  cards,
  openedIds,
  isModalOpen,
  focusedCardId,
  macroCardId,
  ignitionPhase,
  ignitionStateRef,
  onSelectCard,
}: ChristmasTreeSceneProps) {
  const placements = useMemo(() => computeOrnamentPlacements(cards), [cards]);
  const baubleTextures = useMemo(() => createLuxuryBaubleTextures(), []);
  const sharedBaubleGeometries = useMemo(() => createSharedBaubleGeometries(), []);
  const sceneDisposables = useMemo(
    () => [
      baubleTextures.bumpMap,
      baubleTextures.roughnessMap,
      ...Object.values(sharedBaubleGeometries),
    ],
    [baubleTextures, sharedBaubleGeometries]
  );
  useDisposeOnUnmount(sceneDisposables);

  const labelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const contextCleanupRef = useRef<(() => void) | null>(null);
  const [hoveredCardId, setHoveredCardId] = useState<string | null>(null);
  const [modalSettled, setModalSettled] = useState(false);
  const [isDocumentHidden, setIsDocumentHidden] = useState(
    () => typeof document !== "undefined" && document.hidden
  );
  const [canvasReady, setCanvasReady] = useState(false);
  const [canvasKey, setCanvasKey] = useState(0);
  const hideHtml = ignitionPhase !== "lit" || isModalOpen || Boolean(macroCardId);

  useEffect(() => {
    const onVisibility = () => {
      setIsDocumentHidden(document.hidden);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      contextCleanupRef.current?.();
      contextCleanupRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!isModalOpen) {
      setModalSettled(false);
      return;
    }
    const timer = window.setTimeout(() => setModalSettled(true), 400);
    return () => window.clearTimeout(timer);
  }, [isModalOpen]);

  const pauseCanvas = isDocumentHidden || (isModalOpen && modalSettled);

  const openedCount = useMemo(
    () => cards.filter((c) => openedIds.has(c.id)).length,
    [cards, openedIds]
  );
  const openedRatio = cards.length > 0 ? openedCount / cards.length : 0;

  const macroPlacement = useMemo(() => {
    const id = macroCardId || (isModalOpen ? focusedCardId : null);
    if (!id) return null;
    return placements.find((p) => p.card.id === id) || null;
  }, [macroCardId, isModalOpen, focusedCardId, placements]);

  const isCoarsePointer = useMemo(
    () => typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches,
    []
  );

  return (
    <div className="absolute inset-0 w-full h-full bg-[radial-gradient(ellipse_at_center,#0b2018_0%,#040c09_74%)]">
      <div
        className={`absolute inset-0 w-full h-full transition-opacity duration-700 ${
          canvasReady ? "opacity-100" : "opacity-0"
        }`}
      >
        <WebGLErrorBoundary>
          <Canvas
            key={canvasKey}
            frameloop={pauseCanvas ? "demand" : "always"}
            dpr={isCoarsePointer ? [1, 1.5] : [1, 2]}
            camera={{ position: [0, -0.1, 10.8], fov: 42 }}
            onCreated={({ gl }) => {
              setCanvasReady(true);
              contextCleanupRef.current?.();
              const dom = gl.domElement;
              const onLost = (e: Event) => {
                e.preventDefault();
                setCanvasReady(false);
              };
              const onRestored = () => {
                setCanvasKey((k) => k + 1);
              };
              dom.addEventListener("webglcontextlost", onLost);
              dom.addEventListener("webglcontextrestored", onRestored);
              contextCleanupRef.current = () => {
                dom.removeEventListener("webglcontextlost", onLost);
                dom.removeEventListener("webglcontextrestored", onRestored);
              };
            }}
            gl={{
              antialias: true,
              powerPreference: "high-performance",
              toneMapping: THREE.ACESFilmicToneMapping,
              toneMappingExposure: 1.12,
            }}
          >
          <color attach="background" args={["#040c09"]} />
          <fog attach="fog" args={["#040c09", 17.5, 30]} />

          <CinemaSalonEnvironment />

          <SceneLighting ignitionStateRef={ignitionStateRef} />
          <CinematicAtmosphere ignitionStateRef={ignitionStateRef} />

          <group position={[0, TREE_OFFSET_Y, 0]} scale={TREE_SCALE}>
            <TreeTrunkAndGifts ignitionStateRef={ignitionStateRef} openedRatio={openedRatio} />
            <RealisticFirFoliage ignitionStateRef={ignitionStateRef} />
            <WarmFairyLightsAndGarland openedRatio={openedRatio} ignitionStateRef={ignitionStateRef} />
            <IgnitionSpiralWave ignitionStateRef={ignitionStateRef} />
            <LayeredSecondaryBaubles placements={placements} />
            <BotanicalAndCoutureAccents placements={placements} />
            <ApexStar ignitionStateRef={ignitionStateRef} />
            <ApexClimaxBurst ignitionStateRef={ignitionStateRef} />
            <ClimaxStardustShower ignitionStateRef={ignitionStateRef} />

            <InstancedSupportingBranches placements={placements} />

            {placements.map((placement, idx) => (
              <OrnamentNode
                key={placement.card.id}
                placement={placement}
                index={idx}
                isOpened={openedIds.has(placement.card.id)}
                isHovered={hoveredCardId === placement.card.id}
                hideHtml={hideHtml}
                ignitionStateRef={ignitionStateRef}
                textures={baubleTextures}
                geometries={sharedBaubleGeometries}
                onSelect={onSelectCard}
                onHoverChange={setHoveredCardId}
              />
            ))}
          </group>

          <OrnamentLabelProjector
            placements={placements}
            hideHtml={hideHtml}
            labelRefs={labelRefs}
          />

          <MagicStardustTrail active={!hideHtml} />

          <Sparkles count={65} scale={[12, 9, 12]} size={1.2} speed={0.14} opacity={0.34} color="#fff6e5" />
          <GoldAmbientSparkles ignitionStateRef={ignitionStateRef} />

          <CameraRig
            ignitionPhase={ignitionPhase}
            ignitionStateRef={ignitionStateRef}
            isModalOpen={isModalOpen}
            macroPlacement={macroPlacement}
          />

          <PostEffects macroPlacement={macroPlacement} />
          </Canvas>
        </WebGLErrorBoundary>
      </div>

      {/* Tag 3D proiettati nativamente in React (zero portali createRoot) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden z-10">
        {placements.map((placement) => {
          const isOpened = openedIds.has(placement.card.id);
          const colors = SEAL_JEWEL_COLORS[placement.card.sigillo] || SEAL_JEWEL_COLORS.bordeaux;
          return (
            <div
              key={placement.card.id}
              ref={(el) => {
                labelRefs.current[placement.card.id] = el;
              }}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                opacity: 0,
                pointerEvents: "none",
                willChange: "transform, opacity",
              }}
            >
              <button
                type="button"
                onClick={() => onSelectCard(placement.card)}
                onMouseEnter={() => setHoveredCardId(placement.card.id)}
                onMouseLeave={() => setHoveredCardId(null)}
                tabIndex={hideHtml ? -1 : 0}
                aria-hidden={hideHtml}
                className={`group flex items-center gap-1.5 px-2.5 py-0.5 sm:px-3 sm:py-1 rounded-full border sm:backdrop-blur-md transition-all duration-300 whitespace-nowrap cursor-pointer ${
                  isOpened
                    ? `bg-[#162821]/95 sm:bg-[#162821]/90 ${colors.badgeBorder} text-[#fff8eb] ${colors.badgeShadow}`
                    : "bg-[#081611]/92 sm:bg-[#081611]/85 border-[#e2c278]/55 text-[#faf1de] shadow-[0_8px_24px_rgba(0,0,0,0.65)] hover:border-[#f5dc9b] hover:scale-105"
                }`}
              >
                {isOpened ? (
                  <span className={`text-[11px] ${colors.starColor}`}>✦</span>
                ) : (
                  <span className={`w-2 h-2 rounded-full ${colors.dot} ring-1 ring-white/40`} />
                )}
                <span className="font-serif-luxury text-[13px] sm:text-[14.5px] font-medium tracking-wide">
                  {placement.card.nome}
                </span>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
});

export default ChristmasTreeScene;
