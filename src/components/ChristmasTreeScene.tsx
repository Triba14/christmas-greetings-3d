import {
  Component,
  type ErrorInfo,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Html, Lightformer, OrbitControls, Sparkles } from "@react-three/drei";
import { Bloom, DepthOfField, EffectComposer, Vignette } from "@react-three/postprocessing";
import type { DepthOfFieldEffect } from "postprocessing";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { BigliettoFamiglia, ColoreSigillo } from "../biglietti";

export type IgnitionPhase = "prelude" | "igniting" | "lit";

interface ChristmasTreeSceneProps {
  cards: BigliettoFamiglia[];
  openedIds: Set<string>;
  isModalOpen: boolean;
  focusedCardId: string | null;
  macroCardId: string | null;
  ignitionPhase: IgnitionPhase;
  holdProgress: number;
  ignitionProgress: number;
  onSelectCard: (card: BigliettoFamiglia) => void;
}

const TREE_OFFSET_Y = -0.58;
const TREE_SCALE = 0.93;

// Profilo conico armonioso dell'abete (palco più basso a y = -1.78, cima a y = +2.36)
function getTreeRadiusAtY(y: number): number {
  const h = THREE.MathUtils.clamp((y + 1.78) / 4.14, 0, 1);
  return 1.82 * Math.pow(1 - h, 0.88) + 0.06;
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
// Texture Botanica Procedurale di Rametto d'Abete Nordmann + Quad Incrociati
// ============================================================================
function createPineSprigTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, size, size);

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
    ctx.restore();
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

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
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
      const n = new THREE.Vector3(rx * 1.3, 0.75, rz * 1.3 + 0.45).normalize();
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
// Illuminazione Dinamica: Penombra Lunare -> Luce Calda Natalizia
// ============================================================================
function SceneLighting({
  ignitionProgress,
  holdProgress,
}: {
  ignitionProgress: number;
  holdProgress: number;
}) {
  const warmth = THREE.MathUtils.clamp(ignitionProgress * 1.15, 0, 1);
  const preWarm = holdProgress * 0.22;
  const goldStrength = Math.max(warmth, preWarm);

  return (
    <>
      {/* Penombra lunare fredda di base che poi si fonde con il calore dell'albero */}
      <hemisphereLight
        args={[
          warmth > 0.35 ? "#cfe3d6" : "#7da4cc",
          warmth > 0.35 ? "#1a2a1e" : "#081318",
          THREE.MathUtils.lerp(0.32, 0.58, warmth),
        ]}
      />
      <ambientLight intensity={THREE.MathUtils.lerp(0.14, 0.34, warmth)} color="#dce8e0" />
      <directionalLight
        position={[-4, 7, -3]}
        intensity={THREE.MathUtils.lerp(0.95, 0.45, warmth)}
        color="#9ec3eb"
      />
      <directionalLight
        position={[4.5, 6, 5]}
        intensity={THREE.MathUtils.lerp(0.28, 1.0, warmth)}
        color="#fff2db"
      />

      {/* 4 luci calde attorno alla chioma che si accendono dal basso verso l'alto */}
      <pointLight
        position={[0, -1.6, 2.3]}
        intensity={2.2 * Math.max(preWarm * 1.6, THREE.MathUtils.smoothstep(ignitionProgress, 0.0, 0.35))}
        color="#ffd894"
        distance={6.0}
        decay={2}
      />
      <pointLight
        position={[0, -1.2, -2.4]}
        intensity={2.4 * THREE.MathUtils.smoothstep(ignitionProgress, 0.1, 0.5)}
        color="#ffca70"
        distance={6.5}
        decay={2}
      />
      <pointLight
        position={[-2.2, 0.2, 2.0]}
        intensity={2.6 * THREE.MathUtils.smoothstep(ignitionProgress, 0.35, 0.75)}
        color="#ffca70"
        distance={6.5}
        decay={2}
      />
      <pointLight
        position={[2.2, 0.8, 2.2]}
        intensity={3.0 * Math.max(goldStrength * 0.25, THREE.MathUtils.smoothstep(ignitionProgress, 0.5, 0.95))}
        color="#ffca70"
        distance={6.5}
        decay={2}
      />
    </>
  );
}

// ============================================================================
// 1. Tronco, Tappeto Sotto-Albero & 6 Pacchetti Regalo Visibili
// ============================================================================
function GiftBox({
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
  return (
    <group position={[position[0], position[1] + h / 2, position[2]]} rotation={[0, rotationY, 0]}>
      <mesh>
        <boxGeometry args={[w, h, d]} />
        <meshStandardMaterial color={boxColor} roughness={0.5} metalness={0.08} envMapIntensity={0.7} />
      </mesh>
      <mesh>
        <boxGeometry args={[w + 0.012, h + 0.012, d * 0.16]} />
        <meshStandardMaterial color={ribbonColor} roughness={0.25} metalness={0.86} envMapIntensity={1.6} />
      </mesh>
      <mesh>
        <boxGeometry args={[w * 0.16, h + 0.012, d + 0.012]} />
        <meshStandardMaterial color={ribbonColor} roughness={0.25} metalness={0.86} envMapIntensity={1.6} />
      </mesh>
      <mesh position={[-w * 0.1, h / 2 + 0.025, 0]} rotation={[0, 0, 0.35]}>
        <torusGeometry args={[w * 0.11, 0.014, 8, 16]} />
        <meshStandardMaterial color={ribbonColor} roughness={0.22} metalness={0.88} envMapIntensity={1.7} />
      </mesh>
      <mesh position={[w * 0.1, h / 2 + 0.025, 0]} rotation={[0, 0, -0.35]}>
        <torusGeometry args={[w * 0.11, 0.014, 8, 16]} />
        <meshStandardMaterial color={ribbonColor} roughness={0.22} metalness={0.88} envMapIntensity={1.7} />
      </mesh>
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
    <group position={[position[0], position[1] + height / 2, position[2]]}>
      <mesh>
        <cylinderGeometry args={[radius, radius, height, 28]} />
        <meshStandardMaterial color={boxColor} roughness={0.35} metalness={0.65} envMapIntensity={1.4} />
      </mesh>
      <mesh position={[0, height * 0.4, 0]}>
        <cylinderGeometry args={[radius + 0.012, radius + 0.012, height * 0.22, 28]} />
        <meshStandardMaterial color={boxColor} roughness={0.32} metalness={0.72} envMapIntensity={1.5} />
      </mesh>
      <mesh>
        <boxGeometry args={[radius * 2 + 0.02, height + 0.016, radius * 0.24]} />
        <meshStandardMaterial color={ribbonColor} roughness={0.28} metalness={0.6} envMapIntensity={1.3} />
      </mesh>
      <mesh position={[0, height / 2 + 0.025, 0]}>
        <torusGeometry args={[radius * 0.24, 0.015, 8, 18]} />
        <meshStandardMaterial color={ribbonColor} roughness={0.26} metalness={0.75} envMapIntensity={1.5} />
      </mesh>
    </group>
  );
}

function TreeTrunkAndGifts({
  ignitionProgress,
  holdProgress,
}: {
  ignitionProgress: number;
  holdProgress: number;
}) {
  const giftLightIntensity = 1.9 * Math.max(holdProgress * 0.45, THREE.MathUtils.smoothstep(ignitionProgress, 0, 0.35));

  return (
    <group>
      <mesh position={[0, -0.15, 0]}>
        <cylinderGeometry args={[0.036, 0.23, 4.54, 16]} />
        <meshStandardMaterial color="#422819" roughness={0.9} metalness={0.04} envMapIntensity={0.2} />
      </mesh>

      <group position={[0, -2.42, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
          <circleGeometry args={[2.02, 64]} />
          <meshStandardMaterial color="#2a0e13" roughness={0.88} metalness={0.05} envMapIntensity={0.25} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[2.36, 64]} />
          <meshStandardMaterial color="#081a13" roughness={0.65} metalness={0.2} transparent opacity={0.94} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, 0]}>
          <ringGeometry args={[1.99, 2.02, 96]} />
          <meshBasicMaterial color="#d8b467" transparent opacity={0.58} side={THREE.DoubleSide} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.008, 0]}>
          <ringGeometry args={[2.33, 2.35, 96]} />
          <meshBasicMaterial color="#c9a45c" transparent opacity={0.28} side={THREE.DoubleSide} />
        </mesh>

        <GiftBox
          position={[-0.78, 0, 0.92]}
          rotationY={0.42}
          size={[0.42, 0.28, 0.36]}
          boxColor="#881e2b"
          ribbonColor="#e7c67d"
        />
        <GiftBox
          position={[0.82, 0, 0.84]}
          rotationY={-0.38}
          size={[0.36, 0.34, 0.34]}
          boxColor="#f2e7d3"
          ribbonColor="#a32635"
        />
        <CylinderHatBox
          position={[0.14, 0, 1.15]}
          radius={0.21}
          height={0.24}
          boxColor="#c89f4e"
          ribbonColor="#faf3e3"
        />
        <GiftBox
          position={[0.68, 0, -0.94]}
          rotationY={0.72}
          size={[0.44, 0.26, 0.34]}
          boxColor="#174c35"
          ribbonColor="#e2c27a"
        />
        <GiftBox
          position={[-0.68, 0, -0.88]}
          rotationY={-0.55}
          size={[0.32, 0.3, 0.32]}
          boxColor="#b89143"
          ribbonColor="#faf3e3"
        />
        <GiftBox
          position={[-1.18, 0, 0.06]}
          rotationY={0.22}
          size={[0.3, 0.22, 0.36]}
          boxColor="#efe3ce"
          ribbonColor="#1b593e"
        />

        <pointLight position={[0, 0.37, 0.5]} color="#ffc978" intensity={giftLightIntensity} distance={3.5} decay={2} />
      </group>
    </group>
  );
}

// ============================================================================
// 2. Chioma Botanica Morbida di Abete Nordmann
// ============================================================================
function RealisticFirFoliage() {
  const foliageRef = useRef<THREE.InstancedMesh>(null);
  const woodRef = useRef<THREE.InstancedMesh>(null);

  const sprigTexture = useMemo(() => createPineSprigTexture(), []);
  const sprigGeo = useMemo(() => buildCrossedSprigGeometry(), []);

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

    const cInner = new THREE.Color("#123d27");
    const cMid = new THREE.Color("#216140");
    const cTip = new THREE.Color("#317d55");
    const cFrost = new THREE.Color("#578f70");

    let seed = 20261224;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    const whorls = 18;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    for (let w = 0; w < whorls; w++) {
      const h = w / (whorls - 1);
      const yBase = -1.78 + h * 4.14;
      const maxR = getTreeRadiusAtY(yBase);
      const branchCount = Math.round(THREE.MathUtils.lerp(18, 6, Math.pow(h, 0.88)));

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
        <meshStandardMaterial color="#4a2e1d" roughness={0.9} metalness={0.04} envMapIntensity={0.2} />
      </instancedMesh>

      <instancedMesh ref={foliageRef} args={[sprigGeo, undefined, foliageMatrices.length]}>
        <meshStandardMaterial
          map={sprigTexture}
          alphaTest={0.32}
          side={THREE.DoubleSide}
          color="#ffffff"
          roughness={0.64}
          metalness={0.04}
          envMapIntensity={0.3}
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
  attribute float aScale;
  attribute float aPhase;
  varying float vTwinkle;
  varying float vPosY;

  void main() {
    vPosY = position.y;
    vTwinkle = 0.68 + 0.32 * sin(uTime * 2.2 + aPhase);
    float lit = smoothstep(position.y - 0.28, position.y + 0.05, uIgnitionY);
    float flash = exp(-pow((uIgnitionY - position.y) * 3.2, 2.0));

    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aScale * uPixelRatio * (90.0 / -mvPosition.z) * (0.9 + 0.18 * vTwinkle + flash * 0.65) * max(0.01, lit);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FAIRY_FRAGMENT = /* glsl */ `
  uniform float uOpenedRatio;
  uniform float uIgnitionY;
  varying float vTwinkle;
  varying float vPosY;

  void main() {
    float lit = smoothstep(vPosY - 0.28, vPosY + 0.05, uIgnitionY);
    if (lit < 0.01) discard;

    float dist = length(gl_PointCoord - vec2(0.5));
    if (dist > 0.5) discard;

    float halo = pow(1.0 - dist * 2.0, 2.5);
    float core = smoothstep(0.22, 0.0, dist);
    float flash = exp(-pow((uIgnitionY - vPosY) * 3.2, 2.0)) * 0.85;

    vec3 warmAmber = vec3(1.5, 1.05, 0.42);
    vec3 warmWhite = vec3(2.4, 1.85, 1.05);

    float boost = 1.0 + uOpenedRatio * 0.38 + flash;
    vec3 col = (warmAmber * halo * 1.15 + warmWhite * core * 1.35) * (0.78 + 0.45 * vTwinkle) * boost;
    float alpha = clamp((halo * 0.9 + core) * lit, 0.0, 1.0);

    gl_FragColor = vec4(col, alpha);
  }
`;

function WarmFairyLightsAndGarland({
  openedRatio,
  ignitionY,
}: {
  openedRatio: number;
  ignitionY: number;
}) {
  const materialRef = useRef<THREE.ShaderMaterial>(null);
  const beadsRef = useRef<THREE.InstancedMesh>(null);

  const { pointsGeo, uniforms, beadMatrices } = useMemo(() => {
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

    return { pointsGeo: geo, uniforms: uni, beadMatrices: bMats };
  }, []);

  useLayoutEffect(() => {
    const mesh = beadsRef.current;
    if (!mesh) return;
    for (let i = 0; i < beadMatrices.length; i++) {
      mesh.setMatrixAt(i, beadMatrices[i]);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }, [beadMatrices]);

  useFrame((state) => {
    if (!materialRef.current) return;
    materialRef.current.uniforms.uTime.value = state.clock.elapsedTime;
    materialRef.current.uniforms.uIgnitionY.value = ignitionY;
    materialRef.current.uniforms.uOpenedRatio.value = THREE.MathUtils.lerp(
      materialRef.current.uniforms.uOpenedRatio.value,
      openedRatio,
      0.04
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
    </group>
  );
}

// ============================================================================
// Spirale 3D di Polvere d'Oro Ascendente ("Hold to Ignite")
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
    float soft = pow(1.0 - d * 2.0, 2.0);
    vec3 gold = vec3(2.3, 1.75, 0.78);
    gl_FragColor = vec4(gold * (0.8 + soft), soft * vAlpha);
  }
`;

function IgnitionSpiralWave({
  ignitionPhase,
  holdProgress,
  ignitionProgress,
}: {
  ignitionPhase: IgnitionPhase;
  holdProgress: number;
  ignitionProgress: number;
}) {
  const count = 140;
  const lightRef = useRef<THREE.PointLight>(null);
  const matRef = useRef<THREE.ShaderMaterial>(null);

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
    const active = ignitionPhase === "igniting" || (ignitionPhase === "prelude" && holdProgress > 0.01);

    if (!active) {
      if (lightRef.current) lightRef.current.intensity = 0;
      for (let i = 0; i < count; i++) alphas[i] = 0;
      geo.attributes.aAlpha.needsUpdate = true;
      return;
    }

    const headProgress = ignitionPhase === "igniting" ? ignitionProgress : holdProgress * 0.08;
    const turns = 3.5;

    for (let i = 0; i < count; i++) {
      const trailOffset = i / count;
      const p = headProgress - trailOffset * 0.24;
      if (p < 0 || p > 1.02) {
        alphas[i] = 0;
        continue;
      }
      const clampedP = THREE.MathUtils.clamp(p, 0, 1);
      const y = THREE.MathUtils.lerp(-1.85, 2.8, clampedP);
      const baseR = clampedP > 0.9 ? THREE.MathUtils.lerp(getTreeRadiusAtY(y) + 0.14, 0.04, (clampedP - 0.9) * 10) : getTreeRadiusAtY(y) + 0.14;
      const angle = clampedP * Math.PI * 2 * turns + t * 1.4;
      const jitter = Math.sin(i * 12.7 + t * 6) * 0.045 * trailOffset;

      positions[i * 3] = Math.cos(angle) * (baseR + jitter);
      positions[i * 3 + 1] = y + Math.cos(i * 7.3 + t * 5) * 0.04 * trailOffset;
      positions[i * 3 + 2] = Math.sin(angle) * (baseR + jitter);

      alphas[i] = (1 - trailOffset) * (ignitionPhase === "igniting" ? 0.95 : 0.75 * holdProgress);
      sizes[i] = (1 - trailOffset * 0.65) * 1.6;
    }

    geo.attributes.position.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;

    if (lightRef.current) {
      const hy = THREE.MathUtils.lerp(-1.85, 2.8, headProgress);
      const hr = getTreeRadiusAtY(hy) + 0.22;
      const ha = headProgress * Math.PI * 2 * turns + t * 1.4;
      lightRef.current.position.set(Math.cos(ha) * hr, hy, Math.sin(ha) * hr);
      lightRef.current.intensity = ignitionPhase === "igniting" ? 4.2 : 2.2 * holdProgress;
    }
  });

  return (
    <group>
      <pointLight ref={lightRef} color="#ffd982" distance={4.5} decay={2} intensity={0} />
      <points geometry={geo} frustumCulled={false}>
        <shaderMaterial
          ref={matRef}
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

function LayeredSecondaryBaubles({ placements }: { placements: OrnamentPlacement[] }) {
  const midRef = useRef<THREE.InstancedMesh>(null);
  const tipRef = useRef<THREE.InstancedMesh>(null);

  const { midMatrices, midColors, tipMatrices, tipColors } = useMemo(() => {
    const mMats: THREE.Matrix4[] = [];
    const mCols: THREE.Color[] = [];
    const tMats: THREE.Matrix4[] = [];
    const tCols: THREE.Color[] = [];

    const midPalette = [new THREE.Color("#c99d4b"), new THREE.Color("#7d1825")];
    const tipPalette = [
      new THREE.Color("#e0be74"),
      new THREE.Color("#9e1f2f"),
      new THREE.Color("#b07b46"),
      new THREE.Color("#efe3cd"),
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
      const r = getTreeRadiusAtY(y) * 0.58;
      const angle = i * goldenAngle + 0.9;
      p.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      if (!isClearOfFamily(p)) continue;

      s.set(1, 1, 1);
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

      const sc = 0.85 + (i % 3) * 0.1;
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

  return (
    <group>
      <instancedMesh ref={midRef} args={[undefined, undefined, Math.max(1, midMatrices.length)]}>
        <sphereGeometry args={[0.078, 16, 16]} />
        <meshStandardMaterial color="#ffffff" metalness={0.68} roughness={0.28} envMapIntensity={1.35} />
      </instancedMesh>
      <instancedMesh ref={tipRef} args={[undefined, undefined, Math.max(1, tipMatrices.length)]}>
        <sphereGeometry args={[0.048, 14, 14]} />
        <meshStandardMaterial color="#ffffff" metalness={0.85} roughness={0.14} envMapIntensity={1.9} />
      </instancedMesh>
    </group>
  );
}

// ============================================================================
// 5. Puntale Architettonico con Flare di Accensione
// ============================================================================
function ApexStar({ ignitionProgress }: { ignitionProgress: number }) {
  const starGroupRef = useRef<THREE.Group>(null);
  const coreMatRef = useRef<THREE.MeshStandardMaterial>(null);

  const spiralGeo = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    const steps = 64;
    const turns = 4.5;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const y = 2.24 + t * 0.2;
      const r = THREE.MathUtils.lerp(0.085, 0.032, t);
      const a = t * Math.PI * 2 * turns;
      pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 72, 0.006, 8, false);
  }, []);

  useFrame((state) => {
    if (starGroupRef.current) {
      starGroupRef.current.rotation.y = state.clock.elapsedTime * 0.34;
    }
    if (coreMatRef.current) {
      let targetIntensity = 0.05;
      if (ignitionProgress >= 0.86) {
        // Picco flare celeste a 0.92 che si assesta a 2.5
        const tAfter = (ignitionProgress - 0.86) / 0.14;
        const flare = Math.sin(Math.min(1, tAfter) * Math.PI) * 2.1;
        targetIntensity = 2.5 + flare;
      }
      coreMatRef.current.emissiveIntensity = THREE.MathUtils.lerp(
        coreMatRef.current.emissiveIntensity,
        targetIntensity,
        0.18
      );
    }
  });

  const gold24kProps = {
    color: "#f6d57e",
    metalness: 0.95,
    roughness: 0.14,
    clearcoat: 0.6,
    clearcoatRoughness: 0.1,
    envMapIntensity: 2.5,
    emissive: "#b88424",
    emissiveIntensity: ignitionProgress >= 0.86 ? 0.28 : 0.04,
  };

  const diagRotations: Array<[number, number, number]> = [
    [0, 0, Math.PI / 4],
    [0, 0, -Math.PI / 4],
    [0, 0, (3 * Math.PI) / 4],
    [0, 0, -(3 * Math.PI) / 4],
  ];

  const spatialRotations: Array<[number, number, number]> = [
    [Math.PI / 4, 0, 0],
    [-Math.PI / 4, 0, 0],
    [(3 * Math.PI) / 4, 0, 0],
    [-(3 * Math.PI) / 4, 0, 0],
  ];

  const starLightIntensity = 2.4 * THREE.MathUtils.smoothstep(ignitionProgress, 0.84, 1.0);

  return (
    <group>
      <mesh geometry={spiralGeo}>
        <meshStandardMaterial color="#d8b25e" metalness={0.92} roughness={0.2} envMapIntensity={2.1} />
      </mesh>

      <group position={[0, 2.51, 0]}>
        <mesh position={[0, -0.06, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.036, 0.008, 10, 24]} />
          <meshStandardMaterial color="#e6c373" metalness={0.92} roughness={0.18} envMapIntensity={2.2} />
        </mesh>
        <mesh scale={[1, 1.35, 1]}>
          <sphereGeometry args={[0.048, 24, 24]} />
          <meshPhysicalMaterial {...gold24kProps} />
        </mesh>
        <mesh position={[0, 0.065, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.032, 0.007, 10, 24]} />
          <meshStandardMaterial color="#e6c373" metalness={0.92} roughness={0.18} envMapIntensity={2.2} />
        </mesh>
      </group>

      <group ref={starGroupRef} position={[0, 2.8, 0]}>
        <mesh>
          <octahedronGeometry args={[0.068, 0]} />
          <meshStandardMaterial
            ref={coreMatRef}
            color="#fff8e0"
            emissive="#ffe08a"
            emissiveIntensity={0.05}
            roughness={0.12}
            metalness={0.4}
            toneMapped={false}
          />
        </mesh>

        <mesh>
          <torusGeometry args={[0.175, 0.006, 12, 64]} />
          <meshStandardMaterial color="#eed084" metalness={0.94} roughness={0.16} envMapIntensity={2.4} />
        </mesh>
        <mesh rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.145, 0.0045, 10, 48]} />
          <meshStandardMaterial color="#e2be6b" metalness={0.94} roughness={0.18} envMapIntensity={2.2} />
        </mesh>

        <mesh position={[0, 0.19, 0]} rotation={[0, Math.PI / 4, 0]}>
          <coneGeometry args={[0.052, 0.3, 4]} />
          <meshPhysicalMaterial {...gold24kProps} />
        </mesh>
        <mesh position={[0, -0.15, 0]} rotation={[Math.PI, Math.PI / 4, 0]}>
          <coneGeometry args={[0.044, 0.24, 4]} />
          <meshPhysicalMaterial {...gold24kProps} />
        </mesh>
        <mesh position={[0.165, 0, 0]} rotation={[Math.PI / 4, 0, -Math.PI / 2]}>
          <coneGeometry args={[0.046, 0.26, 4]} />
          <meshPhysicalMaterial {...gold24kProps} />
        </mesh>
        <mesh position={[-0.165, 0, 0]} rotation={[Math.PI / 4, 0, Math.PI / 2]}>
          <coneGeometry args={[0.046, 0.26, 4]} />
          <meshPhysicalMaterial {...gold24kProps} />
        </mesh>
        <mesh position={[0, 0, 0.12]} rotation={[Math.PI / 2, Math.PI / 4, 0]}>
          <coneGeometry args={[0.036, 0.18, 4]} />
          <meshPhysicalMaterial {...gold24kProps} />
        </mesh>
        <mesh position={[0, 0, -0.12]} rotation={[-Math.PI / 2, Math.PI / 4, 0]}>
          <coneGeometry args={[0.036, 0.18, 4]} />
          <meshPhysicalMaterial {...gold24kProps} />
        </mesh>

        {diagRotations.map((rot, idx) => (
          <group key={`d-${idx}`} rotation={rot}>
            <mesh position={[0, 0.12, 0]} rotation={[0, Math.PI / 4, 0]}>
              <coneGeometry args={[0.028, 0.18, 4]} />
              <meshPhysicalMaterial {...gold24kProps} />
            </mesh>
          </group>
        ))}

        {spatialRotations.map((rot, idx) => (
          <group key={`s-${idx}`} rotation={rot}>
            <mesh position={[0, 0.11, 0]} rotation={[0, Math.PI / 4, 0]}>
              <coneGeometry args={[0.024, 0.15, 4]} />
              <meshPhysicalMaterial {...gold24kProps} />
            </mesh>
          </group>
        ))}
      </group>

      <pointLight position={[0, 2.8, 0]} color="#ffd88a" intensity={starLightIntensity} distance={5.5} decay={2} />
    </group>
  );
}

// ============================================================================
// 6. Griglia Triangolare Equilibrata + Palline di Famiglia + Occultamento Retro
// ============================================================================
function computeOrnamentPlacements(cards: BigliettoFamiglia[]): OrnamentPlacement[] {
  const n = cards.length;
  if (n === 0) return [];

  const tierPattern = [0.16, 0.6, 0.34, 0.78, 0.24, 0.68];

  return cards.map((card, i) => {
    const t = n === 1 ? 0.45 : tierPattern[i % tierPattern.length];
    const ballY = -1.36 + t * 2.24;
    const hookY = ballY + 0.37;
    const radius = getTreeRadiusAtY(hookY) + 0.2;
    const angle = (i / n) * Math.PI * 2 + 0.32;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const scaleFactor = THREE.MathUtils.lerp(1.06, 0.88, t);

    const worldBallCenter = new THREE.Vector3(
      x * TREE_SCALE,
      TREE_OFFSET_Y + (hookY - 0.37 * scaleFactor) * TREE_SCALE,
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
  { base: string; emissive: string; dot: string }
> = {
  bordeaux: { base: "#d41c34", emissive: "#4a0710", dot: "bg-[#d41c34]" },
  oro: { base: "#f2c35a", emissive: "#593d0b", dot: "bg-[#f2c35a]" },
  bosco: { base: "#179e68", emissive: "#073b25", dot: "bg-[#179e68]" },
};

function SupportingBranch({ hookPosition }: { hookPosition: [number, number, number] }) {
  const [hx, hy, hz] = hookPosition;

  const { branchTransform, needleMatrices } = useMemo(() => {
    const len = 0.54;
    const radialAngle = Math.atan2(hz, hx);
    const cosA = Math.cos(radialAngle);
    const sinA = Math.sin(radialAngle);

    const end = new THREE.Vector3(hx, hy, hz);
    const start = new THREE.Vector3(hx - cosA * len, hy + 0.08, hz - sinA * len);
    const mid = start.clone().add(end).multiplyScalar(0.5);

    const dir = end.clone().sub(start).normalize();
    const up = new THREE.Vector3(0, 1, 0);
    const branchQuat = new THREE.Quaternion().setFromUnitVectors(up, dir);

    const needles: THREE.Matrix4[] = [];
    const nPos = new THREE.Vector3();
    const nDir = new THREE.Vector3();
    const nQuat = new THREE.Quaternion();
    const nScale = new THREE.Vector3();
    const m = new THREE.Matrix4();

    for (let i = 0; i < 8; i++) {
      const f = 0.18 + (i / 7) * 0.72;
      const basePt = start.clone().lerp(end, f);
      const side = i % 2 === 0 ? 1 : -1;
      nPos.copy(basePt);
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
      needles.push(m.clone());
    }

    return {
      branchTransform: { mid, branchQuat, len },
      needleMatrices: needles,
    };
  }, [hx, hy, hz]);

  return (
    <group>
      <mesh position={branchTransform.mid} quaternion={branchTransform.branchQuat}>
        <cylinderGeometry args={[0.012, 0.022, branchTransform.len, 8]} />
        <meshStandardMaterial color="#4a2e1d" roughness={0.9} metalness={0.04} envMapIntensity={0.2} />
      </mesh>

      {needleMatrices.map((mat, idx) => (
        <mesh key={idx} matrixAutoUpdate={false} matrix={mat}>
          <coneGeometry args={[0.055, 0.22, 5]} />
          <meshStandardMaterial
            color={idx % 2 === 0 ? "#1f5e3d" : "#28704a"}
            roughness={0.68}
            metalness={0.05}
            envMapIntensity={0.25}
          />
        </mesh>
      ))}
    </group>
  );
}

function OrnamentNode({
  placement,
  index,
  isOpened,
  hideHtml,
  textures,
  onSelect,
}: {
  placement: OrnamentPlacement;
  index: number;
  isOpened: boolean;
  hideHtml: boolean;
  textures: { bumpMap: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture };
  onSelect: (card: BigliettoFamiglia) => void;
}) {
  const pendulumRef = useRef<THREE.Group>(null);
  const labelWrapRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);

  const colors = SEAL_JEWEL_COLORS[placement.card.sigillo] || SEAL_JEWEL_COLORS.bordeaux;
  const [hx, , hz] = placement.hookPosition;

  const sHookGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.012, -0.022),
      new THREE.Vector3(0, 0.026, 0),
      new THREE.Vector3(0, 0.01, 0.022),
      new THREE.Vector3(0, -0.025, 0.012),
      new THREE.Vector3(0, -0.065, -0.01),
      new THREE.Vector3(0, -0.105, 0.004),
      new THREE.Vector3(0, -0.118, 0.018),
    ]);
    return new THREE.TubeGeometry(curve, 32, 0.0055, 8, false);
  }, []);

  useEffect(() => {
    document.body.style.cursor = hovered && !hideHtml ? "pointer" : "auto";
    return () => {
      document.body.style.cursor = "auto";
    };
  }, [hovered, hideHtml]);

  useFrame((state) => {
    if (pendulumRef.current) {
      const t = state.clock.elapsedTime;
      pendulumRef.current.rotation.z = Math.sin(t * 1.15 + index * 1.7) * 0.038;
      pendulumRef.current.rotation.x = Math.cos(t * 0.9 + index * 1.3) * 0.018;
      const baseS = placement.scaleFactor;
      const targetScale = hovered && !hideHtml ? baseS * 1.1 : baseS;
      pendulumRef.current.scale.lerp(new THREE.Vector3(targetScale, targetScale, targetScale), 0.12);
    }

    if (labelWrapRef.current) {
      if (hideHtml) {
        labelWrapRef.current.style.opacity = "0";
        labelWrapRef.current.style.pointerEvents = "none";
      } else {
        const cam = state.camera;
        const facing =
          (hx * cam.position.x + hz * cam.position.z) /
          (Math.hypot(hx, hz) * Math.hypot(cam.position.x, cam.position.z) || 1);
        const visibility = THREE.MathUtils.smoothstep(facing, -0.18, 0.12);
        labelWrapRef.current.style.opacity = String(visibility);
        labelWrapRef.current.style.pointerEvents = visibility > 0.35 ? "auto" : "none";
        labelWrapRef.current.style.transform = `scale(${0.88 + 0.12 * visibility})`;
      }
    }
  });

  const ballMaterialProps = {
    color: isOpened ? "#ffd980" : colors.base,
    emissive: isOpened ? "#ffc857" : hovered && !hideHtml ? "#c99a3b" : colors.emissive,
    emissiveIntensity: isOpened ? 1.25 : hovered && !hideHtml ? 0.65 : 0.18,
    metalness: 0.74,
    roughness: 0.08,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    envMapIntensity: 2.25,
    reflectivity: 1,
    bumpMap: textures.bumpMap,
    bumpScale: 0.006,
    roughnessMap: textures.roughnessMap,
    toneMapped: !isOpened,
  };

  const brassProps = {
    color: "#e6c373",
    metalness: 0.92,
    roughness: 0.18,
    envMapIntensity: 2.2,
  };

  return (
    <group>
      <SupportingBranch hookPosition={placement.hookPosition} />

      <group ref={pendulumRef} position={placement.hookPosition} scale={placement.scaleFactor}>
        <mesh geometry={sHookGeo}>
          <meshStandardMaterial {...brassProps} />
        </mesh>

        <mesh position={[0, -0.125, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.022, 0.0045, 10, 24]} />
          <meshStandardMaterial {...brassProps} />
        </mesh>

        <group position={[0, -0.145, 0.012]}>
          <mesh position={[-0.022, 0, 0]} rotation={[0, 0, 0.35]}>
            <torusGeometry args={[0.018, 0.004, 8, 16]} />
            <meshStandardMaterial color="#e0b861" metalness={0.85} roughness={0.25} envMapIntensity={1.8} />
          </mesh>
          <mesh position={[0.022, 0, 0]} rotation={[0, 0, -0.35]}>
            <torusGeometry args={[0.018, 0.004, 8, 16]} />
            <meshStandardMaterial color="#e0b861" metalness={0.85} roughness={0.25} envMapIntensity={1.8} />
          </mesh>
          <mesh>
            <sphereGeometry args={[0.009, 10, 10]} />
            <meshStandardMaterial {...brassProps} />
          </mesh>
        </group>

        <mesh position={[0, -0.165, 0]}>
          <cylinderGeometry args={[0.042, 0.054, 0.036, 12]} />
          <meshStandardMaterial {...brassProps} />
        </mesh>
        <mesh position={[0, -0.18, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.052, 0.006, 8, 24]} />
          <meshStandardMaterial {...brassProps} />
        </mesh>

        <mesh position={[0, -0.195, 0]}>
          <cylinderGeometry args={[0.044, 0.058, 0.035, 24]} />
          <meshPhysicalMaterial {...ballMaterialProps} />
        </mesh>

        <mesh
          position={[0, -0.37, 0]}
          onClick={(e) => {
            if (hideHtml) return;
            e.stopPropagation();
            onSelect(placement.card);
          }}
          onPointerOver={(e) => {
            if (hideHtml) return;
            e.stopPropagation();
            setHovered(true);
          }}
          onPointerOut={() => setHovered(false)}
        >
          <sphereGeometry args={[0.205, 64, 48]} />
          <meshPhysicalMaterial {...ballMaterialProps} />
        </mesh>

        <mesh position={[0, -0.37, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.206, 0.0045, 12, 64]} />
          <meshStandardMaterial {...brassProps} />
        </mesh>

        {isOpened && (
          <pointLight position={[0, -0.37, 0]} color="#ffd278" intensity={0.9} distance={1.6} decay={2} />
        )}

        <Html position={[0, -0.65, 0]} center distanceFactor={7.2} zIndexRange={[10, 0]}>
          <div ref={labelWrapRef} style={{ transition: "opacity 120ms linear" }}>
            <button
              type="button"
              onClick={() => onSelect(placement.card)}
              onMouseEnter={() => setHovered(true)}
              onMouseLeave={() => setHovered(false)}
              tabIndex={hideHtml ? -1 : 0}
              aria-hidden={hideHtml}
              className={`group flex items-center gap-1.5 px-3 py-1 rounded-full border backdrop-blur-md transition-all duration-300 whitespace-nowrap shadow-[0_8px_24px_rgba(0,0,0,0.65)] cursor-pointer ${
                isOpened
                  ? "bg-[#1a2e25]/90 border-[#f0d797]/85 text-[#fff6df] shadow-[0_0_20px_rgba(240,215,151,0.45)]"
                  : "bg-[#081611]/85 border-[#e2c278]/55 text-[#faf1de] hover:border-[#f5dc9b] hover:scale-105"
              }`}
            >
              {isOpened ? (
                <span className="text-[11px] text-[#f0d797]">✦</span>
              ) : (
                <span className={`w-2 h-2 rounded-full ${colors.dot} ring-1 ring-white/40`} />
              )}
              <span className="font-serif-luxury text-[14.5px] font-medium tracking-wide">
                {placement.card.nome}
              </span>
            </button>
          </div>
        </Html>
      </group>
    </group>
  );
}

// ============================================================================
// Feature #4: Scia Magica 3D di Polvere d'Oro al Tocco (MagicStardustTrail)
// ============================================================================
const TRAIL_VERTEX = /* glsl */ `
  uniform float uPixelRatio;
  attribute float aSize;
  attribute float aAlpha;
  varying float vAlpha;

  void main() {
    vAlpha = aAlpha;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uPixelRatio * (120.0 / max(0.5, -mvPos.z));
    gl_Position = projectionMatrix * mvPos;
  }
`;

const TRAIL_FRAGMENT = /* glsl */ `
  varying float vAlpha;

  void main() {
    if (vAlpha <= 0.01) discard;
    float d = length(gl_PointCoord - vec2(0.5));
    if (d > 0.5) discard;
    float soft = pow(1.0 - d * 2.0, 2.1);
    vec3 gold = vec3(2.1, 1.6, 0.72);
    gl_FragColor = vec4(gold, soft * vAlpha);
  }
`;

function MagicStardustTrail({ active }: { active: boolean }) {
  const count = 150;
  const { camera, gl } = useThree();
  const lightRef = useRef<THREE.PointLight>(null);

  const { geo, positions, alphas, sizes, velocities, lives, uniforms } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const alp = new Float32Array(count);
    const sz = new Float32Array(count);
    const vel = new Float32Array(count * 3);
    const lv = new Float32Array(count);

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
  const lastWorldPoint = useRef(new THREE.Vector3(0, 0, 2));
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  const ndc = useMemo(() => new THREE.Vector2(), []);
  const plane = useMemo(() => new THREE.Plane(), []);
  const planeNormal = useMemo(() => new THREE.Vector3(), []);
  const planePoint = useMemo(() => new THREE.Vector3(), []);
  const hitPoint = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    const domEl = gl.domElement;
    const onPointerMove = (e: PointerEvent) => {
      if (!active) return;
      const rect = domEl.getBoundingClientRect();
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      // Piano perpendicolare alla camera posto ~1.9 unità davanti al centro dell'albero
      camera.getWorldDirection(planeNormal);
      planePoint.copy(camera.position).addScaledVector(planeNormal, 7.8);
      plane.setFromNormalAndCoplanarPoint(planeNormal.negate(), planePoint);

      raycaster.setFromCamera(ndc, camera);
      if (raycaster.ray.intersectPlane(plane, hitPoint)) {
        lastWorldPoint.current.copy(hitPoint);
        lastMoveTime.current = performance.now();

        for (let k = 0; k < 3; k++) {
          const i = cursorIdx.current % count;
          cursorIdx.current++;
          positions[i * 3] = hitPoint.x + (Math.random() - 0.5) * 0.09;
          positions[i * 3 + 1] = hitPoint.y + (Math.random() - 0.5) * 0.09;
          positions[i * 3 + 2] = hitPoint.z + (Math.random() - 0.5) * 0.09;

          velocities[i * 3] = (Math.random() - 0.5) * 0.25;
          velocities[i * 3 + 1] = 0.06 + Math.random() * 0.14;
          velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.25;

          lives[i] = 1.0;
          alphas[i] = 0.95;
          sizes[i] = 0.85 + Math.random() * 0.8;
        }
      }
    };

    domEl.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => domEl.removeEventListener("pointermove", onPointerMove);
  }, [active, camera, gl, hitPoint, lives, ndc, plane, planeNormal, planePoint, positions, raycaster, sizes, velocities, alphas]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;

    for (let i = 0; i < count; i++) {
      if (lives[i] <= 0) {
        alphas[i] = 0;
        continue;
      }
      lives[i] -= dt * 0.78;
      positions[i * 3] += velocities[i * 3] * dt + Math.sin(t * 3 + i) * 0.002;
      positions[i * 3 + 1] += velocities[i * 3 + 1] * dt;
      positions[i * 3 + 2] += velocities[i * 3 + 2] * dt;
      velocities[i * 3 + 1] -= dt * 0.26; // leggera gravità
      alphas[i] = Math.max(0, lives[i] * 0.9);
    }

    geo.attributes.position.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;

    if (lightRef.current) {
      const recentlyMoved = active && performance.now() - lastMoveTime.current < 260;
      lightRef.current.position.lerp(lastWorldPoint.current, 0.25);
      lightRef.current.intensity = THREE.MathUtils.lerp(
        lightRef.current.intensity,
        recentlyMoved ? 1.35 : 0,
        0.14
      );
    }
  });

  return (
    <group>
      <pointLight ref={lightRef} color="#ffd982" distance={2.3} decay={2} intensity={0} />
      <points geometry={geo} frustumCulled={false}>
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
// Controllo Camera: Prelude Orbit, Dolly-In, Macro Flight 85mm & Return
// ============================================================================
const DEFAULT_TARGET = new THREE.Vector3(0, -0.18, 0);

function CameraRig({
  ignitionPhase,
  isModalOpen,
  macroPlacement,
}: {
  ignitionPhase: IgnitionPhase;
  isModalOpen: boolean;
  macroPlacement: OrnamentPlacement | null;
}) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();
  const desiredCamPos = useMemo(() => new THREE.Vector3(), []);
  const desiredTarget = useMemo(() => new THREE.Vector3(), []);
  const tangent = useMemo(() => new THREE.Vector3(), []);
  const wasMacro = useRef(false);

  useFrame(() => {
    const controls = controlsRef.current;
    if (!controls) return;

    if (macroPlacement) {
      wasMacro.current = true;
      const ball = macroPlacement.worldBallCenter;
      const rad = macroPlacement.radialDir;
      tangent.set(-rad.z, 0, rad.x);

      desiredTarget.copy(ball).add(new THREE.Vector3(0, 0.03, 0));
      desiredCamPos
        .copy(ball)
        .addScaledVector(rad, 1.68)
        .addScaledVector(tangent, 0.22)
        .add(new THREE.Vector3(0, 0.12, 0));

      controls.target.lerp(desiredTarget, 0.085);
      camera.position.lerp(desiredCamPos, 0.085);
      controls.update();
      return;
    }

    // Ritorno fluido dalla vista macro
    if (wasMacro.current) {
      controls.target.lerp(DEFAULT_TARGET, 0.085);
      const currentHoriz = Math.hypot(camera.position.x, camera.position.z) || 1;
      const angle = Math.atan2(camera.position.x, camera.position.z);
      desiredCamPos.set(Math.sin(angle) * 9.7, 0.28, Math.cos(angle) * 9.7);
      camera.position.lerp(desiredCamPos, 0.08);
      controls.update();

      if (Math.abs(currentHoriz - 9.7) < 0.08 && controls.target.distanceTo(DEFAULT_TARGET) < 0.04) {
        wasMacro.current = false;
      }
      return;
    }

    // Distanza in base alla fase d'accensione
    const targetR = ignitionPhase === "prelude" ? 10.8 : 9.7;
    const targetY = ignitionPhase === "prelude" ? -0.1 : 0.28;
    const curR = Math.hypot(camera.position.x, camera.position.z);
    if (Math.abs(curR - targetR) > 0.02 || Math.abs(camera.position.y - targetY) > 0.02) {
      const nextR = THREE.MathUtils.lerp(curR, targetR, 0.05);
      const scale = nextR / Math.max(0.01, curR);
      camera.position.x *= scale;
      camera.position.z *= scale;
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetY, 0.05);
      controls.update();
    }
  });

  const isMacro = Boolean(macroPlacement);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enabled={!isMacro && !isModalOpen}
      target={[0, -0.18, 0]}
      enablePan={false}
      enableZoom={false}
      enableDamping
      dampingFactor={0.05}
      minPolarAngle={Math.PI * 0.34}
      maxPolarAngle={Math.PI * 0.54}
      autoRotate={!isMacro && !isModalOpen}
      autoRotateSpeed={ignitionPhase === "prelude" ? 0.28 : 0.45}
    />
  );
}

// ============================================================================
// Post-Processing con Vero Bokeh Ottico (DepthOfField) in Macro
// ============================================================================
function PostEffects({ macroPlacement }: { macroPlacement: OrnamentPlacement | null }) {
  const dofRef = useRef<DepthOfFieldEffect>(null);

  useFrame(() => {
    const dof = dofRef.current;
    if (!dof) return;

    const targetBokeh = macroPlacement ? 5.2 : 0;
    dof.bokehScale = THREE.MathUtils.lerp(dof.bokehScale, targetBokeh, 0.1);

    if (macroPlacement && dof.target) {
      dof.target.lerp(macroPlacement.worldBallCenter, 0.15);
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
        resolutionScale={0.75}
      />
      <Bloom mipmapBlur luminanceThreshold={0.92} intensity={1.05} radius={0.64} />
      <Vignette eskil={false} offset={0.18} darkness={0.74} />
    </EffectComposer>
  );
}

// ============================================================================
// Scena Principale Esportata
// ============================================================================
export function ChristmasTreeScene({
  cards,
  openedIds,
  isModalOpen,
  focusedCardId,
  macroCardId,
  ignitionPhase,
  holdProgress,
  ignitionProgress,
  onSelectCard,
}: ChristmasTreeSceneProps) {
  const placements = useMemo(() => computeOrnamentPlacements(cards), [cards]);
  const baubleTextures = useMemo(() => createLuxuryBaubleTextures(), []);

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

  // Calcola l'altezza Y raggiunta dall'onda d'accensione
  const ignitionY =
    ignitionPhase === "lit"
      ? 3.2
      : ignitionPhase === "igniting"
        ? THREE.MathUtils.lerp(-2.1, 3.2, ignitionProgress)
        : THREE.MathUtils.lerp(-2.3, -1.55, holdProgress);

  const effectiveIgnitionProgress =
    ignitionPhase === "lit" ? 1 : ignitionPhase === "igniting" ? ignitionProgress : 0;

  return (
    <div className="absolute inset-0 w-full h-full">
      <WebGLErrorBoundary>
        <Canvas
          dpr={[1, 2]}
          camera={{ position: [0, -0.1, 10.8], fov: 42 }}
          gl={{
            antialias: true,
            powerPreference: "high-performance",
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.12,
          }}
        >
          <color attach="background" args={["#040c09"]} />
          <fog attach="fog" args={["#040c09", 10.5, 22]} />

          <Environment
            resolution={256}
            frames={1}
            environmentIntensity={THREE.MathUtils.lerp(0.35, 1.15, effectiveIgnitionProgress)}
          >
            <color attach="background" args={["#06130e"]} />
            <Lightformer
              form="rect"
              intensity={4.8}
              color="#fff2d4"
              position={[5, 3, 5]}
              scale={[4, 6, 1]}
              target={[0, 0, 0]}
            />
            <Lightformer
              form="rect"
              intensity={5.2}
              color="#ffb35c"
              position={[-5, 0, 3]}
              scale={[3.2, 5.5, 1]}
              target={[0, 0, 0]}
            />
            <Lightformer
              form="circle"
              intensity={2.6}
              color="#fff8e8"
              position={[0, 7, 0]}
              scale={[6, 6, 1]}
              rotation={[Math.PI / 2, 0, 0]}
            />
            <Lightformer
              form="ring"
              intensity={2.8}
              color="#ffd98e"
              position={[0, 2, -6]}
              scale={[5.5, 5.5, 1]}
              target={[0, 0, 0]}
            />
          </Environment>

          <SceneLighting ignitionProgress={effectiveIgnitionProgress} holdProgress={holdProgress} />

          <group position={[0, TREE_OFFSET_Y, 0]} scale={TREE_SCALE}>
            <TreeTrunkAndGifts ignitionProgress={effectiveIgnitionProgress} holdProgress={holdProgress} />
            <RealisticFirFoliage />
            <WarmFairyLightsAndGarland openedRatio={openedRatio} ignitionY={ignitionY} />
            <IgnitionSpiralWave
              ignitionPhase={ignitionPhase}
              holdProgress={holdProgress}
              ignitionProgress={ignitionProgress}
            />
            <LayeredSecondaryBaubles placements={placements} />
            <ApexStar ignitionProgress={effectiveIgnitionProgress} />

            {placements.map((placement, idx) => (
              <OrnamentNode
                key={placement.card.id}
                placement={placement}
                index={idx}
                isOpened={openedIds.has(placement.card.id)}
                hideHtml={ignitionPhase !== "lit" || isModalOpen || Boolean(macroCardId)}
                textures={baubleTextures}
                onSelect={onSelectCard}
              />
            ))}
          </group>

          <MagicStardustTrail active={ignitionPhase === "lit" && !isModalOpen && !macroCardId} />

          <Sparkles count={90} scale={[10, 7.5, 10]} size={1.55} speed={0.22} opacity={0.42} color="#fbf4e4" />
          <Sparkles
            count={50}
            scale={[5.5, 5.5, 5.5]}
            size={2.1}
            speed={0.3}
            opacity={0.6 * effectiveIgnitionProgress}
            color="#f2cf7e"
          />

          <CameraRig
            ignitionPhase={ignitionPhase}
            isModalOpen={isModalOpen}
            macroPlacement={macroPlacement}
          />

          <PostEffects macroPlacement={macroPlacement} />
        </Canvas>
      </WebGLErrorBoundary>
    </div>
  );
}
