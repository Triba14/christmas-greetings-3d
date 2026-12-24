import type { BigliettoFamiglia, SimboloOrnamento } from "../biglietti";

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = String(text || "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const lines: string[] = [];
  paragraphs.forEach((para, pIdx) => {
    const words = para.split(/\s+/);
    let current = "";
    words.forEach((word) => {
      const test = current ? `${current} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = test;
      }
    });
    if (current) lines.push(current);
    if (pIdx < paragraphs.length - 1) lines.push("");
  });
  return lines;
}

function drawOrnament(ctx: CanvasRenderingContext2D, symbol: SimboloOrnamento, cx: number, cy: number) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = "#967231";
  ctx.fillStyle = "#967231";
  ctx.lineWidth = 2.4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (symbol === "pino") {
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(-14, -2);
    ctx.lineTo(-6, -2);
    ctx.lineTo(-18, 16);
    ctx.lineTo(18, 16);
    ctx.lineTo(6, -2);
    ctx.lineTo(14, -2);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, 16);
    ctx.lineTo(0, 26);
    ctx.stroke();
  } else if (symbol === "fiocco") {
    ctx.beginPath();
    ctx.moveTo(0, -24);
    ctx.lineTo(0, 24);
    ctx.moveTo(-21, -12);
    ctx.lineTo(21, 12);
    ctx.moveTo(21, -12);
    ctx.lineTo(-21, 12);
    ctx.stroke();
  } else if (symbol === "luna") {
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0.35 * Math.PI, 1.75 * Math.PI, false);
    ctx.quadraticCurveTo(3, -4, 14, 9);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.lineTo(6, -6);
    ctx.lineTo(26, 0);
    ctx.lineTo(6, 6);
    ctx.lineTo(0, 26);
    ctx.lineTo(-6, 6);
    ctx.lineTo(-26, 0);
    ctx.lineTo(-6, -6);
    ctx.closePath();
    ctx.stroke();
  }

  ctx.restore();
}

function drawCornerFlourishes(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const pad = 74;
  const len = 26;
  ctx.save();
  ctx.strokeStyle = "rgba(186, 147, 74, 0.7)";
  ctx.lineWidth = 2;

  const corners: Array<[number, number, number, number]> = [
    [pad, pad, 1, 1],
    [W - pad, pad, -1, 1],
    [pad, H - pad, 1, -1],
    [W - pad, H - pad, -1, -1],
  ];

  corners.forEach(([x, y, dx, dy]) => {
    ctx.beginPath();
    ctx.moveTo(x, y + dy * len);
    ctx.lineTo(x, y);
    ctx.lineTo(x + dx * len, y);
    ctx.stroke();
  });

  ctx.restore();
}

export async function exportCardPng(
  card: BigliettoFamiglia,
  meta: { data: string; firma: string }
): Promise<"shared" | "downloaded" | "aborted"> {
  try {
    if (document.fonts && document.fonts.ready) {
      await document.fonts.ready;
    }
  } catch {
    // Prosegue comunque
  }

  const W = 1200;
  const H = 1600;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "aborted";

  // Sfondo carta cotone avorio
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#FCF8F0");
  bg.addColorStop(1, "#EFE3CE");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Micro-grana carta (batched in un singolo path)
  ctx.fillStyle = "rgba(120, 95, 65, 0.025)";
  ctx.beginPath();
  for (let i = 0; i < 4500; i++) {
    const gx = Math.random() * W;
    const gy = Math.random() * H;
    ctx.rect(gx, gy, 1.5, 1.5);
  }
  ctx.fill();

  // Doppia cornice oro
  ctx.strokeStyle = "rgba(186, 147, 74, 0.82)";
  ctx.lineWidth = 3;
  ctx.strokeRect(58, 58, W - 116, H - 116);

  ctx.strokeStyle = "rgba(186, 147, 74, 0.34)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(74, 74, W - 148, H - 148);

  drawCornerFlourishes(ctx, W, H);
  drawOrnament(ctx, card.simbolo, W / 2, 152);

  // Data
  ctx.fillStyle = "#7A6B5D";
  ctx.font = '400 24px "Jost", sans-serif';
  ctx.textAlign = "center";
  ctx.fillText((meta.data || "VIGILIA DI NATALE · 2026").toUpperCase(), W / 2, 230);

  // Saluto
  ctx.fillStyle = "#241D18";
  ctx.font = 'italic 500 60px "Cormorant Garamond", Georgia, serif';
  ctx.fillText(card.saluto || `Per ${card.nome},`, W / 2, 326);

  // Messaggio
  ctx.fillStyle = "#463A30";
  ctx.font = '400 39px "Cormorant Garamond", Georgia, serif';
  ctx.textAlign = "left";
  const bodyLeft = 152;
  const bodyMaxWidth = W - 304;
  const lines = wrapCanvasText(ctx, card.messaggio, bodyMaxWidth);

  let y = 422;
  const lineHeight = 60;
  lines.forEach((line) => {
    if (line === "") {
      y += 28;
    } else {
      ctx.fillText(line, bodyLeft, y);
      y += lineHeight;
    }
  });

  // Firma calligrafica
  const sigY = Math.max(y + 100, 1185);
  ctx.textAlign = "center";
  ctx.fillStyle = "#241D18";
  ctx.font = '400 76px "Great Vibes", Georgia, cursive';
  ctx.fillText(meta.firma || "Con affetto", W / 2, sigY);

  // Svolazzo dorato sotto la firma
  ctx.strokeStyle = "#C9A45C";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 155, sigY + 28);
  ctx.bezierCurveTo(W / 2 - 42, sigY + 6, W / 2 + 42, sigY + 42, W / 2 + 155, sigY + 20);
  ctx.stroke();

  // Eventuale P.S.
  if (card.ps && card.ps.trim()) {
    ctx.fillStyle = "#7A6B5D";
    ctx.font = 'italic 400 26px "Cormorant Garamond", Georgia, serif';
    const psLines = wrapCanvasText(ctx, `P.S. ${card.ps}`, W - 260);
    const maxPsLines = Math.min(psLines.length, 5);
    const lineStep = 36;
    const psStart = Math.max(sigY + 92, 1468 - (maxPsLines - 1) * lineStep);
    let psY = Math.min(psStart, 1475 - (maxPsLines - 1) * lineStep);
    psLines.slice(0, maxPsLines).forEach((l) => {
      ctx.fillText(l, W / 2, psY);
      psY += lineStep;
    });
  }

  return new Promise((resolve) => {
    canvas.toBlob(async (blob) => {
      if (!blob) {
        resolve("aborted");
        return;
      }
      const fileName = `auguri-${card.id || "natale"}.png`;
      const file = new File([blob], fileName, { type: "image/png" });

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({
            files: [file],
            title: `Biglietto di Natale per ${card.nome}`,
          });
          resolve("shared");
          return;
        } catch (err) {
          if (err && (err as Error).name === "AbortError") {
            resolve("aborted");
            return;
          }
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      resolve("downloaded");
    }, "image/png");
  });
}
