/**
 * Interaktiv SVG-associationsgraf med stort frågetecken (?) i mitten.
 *
 * - Avstånd från ? visar den totala numeriska associationen (0 % längst ut, >=90 % nära ?).
 * - Färgen på BÅDE noden och sträcket är en steglös RGB-gradient (Röd = Semantisk, Grön = Samförekomst,
 *   Blå = Relationell, Lika mycket av alla tre = Vit).
 * - Inga individuella delprocent visas numeriskt – färgen är den enda ledtråden till associationstypen!
 */

import { similarityToRadialFraction } from "./color.js";

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const STAGE_ANGLES_DEG = [-60, 55, 175, -125, 0, 115, -160, 25];

export function renderAssociationRadarSvg({
  clues = [],
  threshold = 90,
  revealedWord = null,
  centerSubtitle = "GÖMT ORD",
  isAnalyzing = false
} = {}) {
  const size = 760;
  const cx = size / 2;
  const cy = size / 2;
  const coreRadius = 66;
  const maxOrbitRadius = 318;

  const fracToRadius = (frac) =>
    coreRadius + frac * (maxOrbitRadius - coreRadius);

  const ring90R = fracToRadius(similarityToRadialFraction(threshold, threshold));
  const ring75R = fracToRadius(similarityToRadialFraction(75, threshold));
  const ring50R = fracToRadius(similarityToRadialFraction(50, threshold));
  const ring25R = fracToRadius(similarityToRadialFraction(25, threshold));
  const ring0R = fracToRadius(similarityToRadialFraction(0, threshold));

  const nodes = clues.map((clue, idx) => {
    const angleDeg =
      clue.angleDeg !== undefined
        ? clue.angleDeg
        : STAGE_ANGLES_DEG[idx % STAGE_ANGLES_DEG.length];
    const rad = (angleDeg * Math.PI) / 180;
    const frac = similarityToRadialFraction(clue.similarity, threshold);
    const distR = fracToRadius(frac);

    const x = cx + Math.cos(rad) * distR;
    const y = cy + Math.sin(rad) * distR;
    const x0 = cx + Math.cos(rad) * coreRadius;
    const y0 = cy + Math.sin(rad) * coreRadius;

    return {
      ...clue,
      idx,
      x,
      y,
      x0,
      y0,
      distR,
      hex: clue.color?.hex || "#94a3b8",
      textColor: clue.color?.textColor || "#ffffff"
    };
  });

  const defsMarkup = `
    <defs>
      <radialGradient id="radarBgGrad" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#172038" stop-opacity="0.95"/>
        <stop offset="55%" stop-color="#0d1324" stop-opacity="0.88"/>
        <stop offset="100%" stop-color="#070a14" stop-opacity="0.96"/>
      </radialGradient>
      <radialGradient id="coreCircleGrad" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stop-color="${revealedWord ? "#233863" : "#1e2946"}"/>
        <stop offset="100%" stop-color="#0b1020"/>
      </radialGradient>
      <filter id="neonGlow" x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="5.5" result="blur"/>
        <feMerge>
          <feMergeNode in="blur"/>
          <feMergeNode in="SourceGraphic"/>
        </feMerge>
      </filter>
      <filter id="softShadow" x="-30%" y="-30%" width="160%" height="160%">
        <feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="#000000" flood-opacity="0.55"/>
      </filter>
    </defs>
  `;

  const ringsMarkup = `
    <circle cx="${cx}" cy="${cy}" r="${maxOrbitRadius + 24}" fill="url(#radarBgGrad)" stroke="rgba(148,163,184,0.14)" stroke-width="1.5"/>

    <circle cx="${cx}" cy="${cy}" r="${ring0R.toFixed(1)}" fill="none" stroke="rgba(148,163,184,0.13)" stroke-width="1"/>
    <text x="${cx}" y="${(cy - ring0R + 15).toFixed(1)}" text-anchor="middle" class="radar-ring-label">0 %</text>

    <circle cx="${cx}" cy="${cy}" r="${ring25R.toFixed(1)}" fill="none" stroke="rgba(148,163,184,0.11)" stroke-width="1" stroke-dasharray="3 6"/>
    <text x="${cx}" y="${(cy - ring25R + 14).toFixed(1)}" text-anchor="middle" class="radar-ring-label">25 %</text>

    <circle cx="${cx}" cy="${cy}" r="${ring50R.toFixed(1)}" fill="none" stroke="rgba(148,163,184,0.14)" stroke-width="1" stroke-dasharray="4 6"/>
    <text x="${cx}" y="${(cy - ring50R + 14).toFixed(1)}" text-anchor="middle" class="radar-ring-label">50 %</text>

    <circle cx="${cx}" cy="${cy}" r="${ring75R.toFixed(1)}" fill="none" stroke="rgba(148,163,184,0.18)" stroke-width="1" stroke-dasharray="4 5"/>
    <text x="${cx}" y="${(cy - ring75R + 14).toFixed(1)}" text-anchor="middle" class="radar-ring-label">75 %</text>

    <circle cx="${cx}" cy="${cy}" r="${ring90R.toFixed(1)}"
      fill="rgba(250, 204, 21, 0.035)"
      stroke="rgba(250, 204, 21, 0.62)"
      stroke-width="2"
      stroke-dasharray="7 5"/>
    <g transform="translate(${cx}, ${(cy - ring90R - 10).toFixed(1)})">
      <rect x="-44" y="-11" width="88" height="19" rx="9.5" fill="#171f36" stroke="rgba(250,204,21,0.65)" stroke-width="1.2"/>
      <text x="0" y="3" text-anchor="middle" class="radar-threshold-pill">GRÄNS ${threshold} %</text>
    </g>
  `;

  const linesMarkup = nodes
    .map((node) => {
      const opacity = node.isGhost ? 0.45 : 0.96;
      const strokeW = node.isGhost ? 2.2 : 4.6;
      const dash = node.isGhost ? `stroke-dasharray="5 5"` : "";
      return `
        <g class="radar-beam-group" opacity="${opacity}">
          <line x1="${node.x0.toFixed(1)}" y1="${node.y0.toFixed(1)}"
                x2="${node.x.toFixed(1)}" y2="${node.y.toFixed(1)}"
                stroke="${node.hex}" stroke-width="${strokeW + 6}" stroke-linecap="round"
                opacity="0.3" filter="url(#neonGlow)"/>
          <line x1="${node.x0.toFixed(1)}" y1="${node.y0.toFixed(1)}"
                x2="${node.x.toFixed(1)}" y2="${node.y.toFixed(1)}"
                stroke="${node.hex}" stroke-width="${strokeW}" stroke-linecap="round" ${dash}/>
          <circle cx="${node.x0.toFixed(1)}" cy="${node.y0.toFixed(1)}" r="${node.isGhost ? 3.5 : 5.5}" fill="${node.hex}" filter="url(#neonGlow)"/>
        </g>
      `;
    })
    .join("");

  const bubblesMarkup = nodes
    .map((node) => {
      const wordText = escapeHtml(node.clueWord);
      const pctText = `${Number(node.similarity).toFixed(1)} %`;
      const stageTag = escapeHtml(
        node.labelPrefix || (node.stage ? `STEG ${node.stage}` : "NOD")
      );
      const bubbleR = node.isGhost ? 31 : 45;
      const fontSize = wordText.length > 11 ? 12.5 : wordText.length > 8 ? 14 : 16;

      return `
        <g class="radar-bubble-node ${node.isGhost ? "is-ghost" : ""}"
           transform="translate(${node.x.toFixed(1)}, ${node.y.toFixed(1)})">
          <title>${wordText} (${pctText})</title>
          <!-- Yttre färgad halo -->
          <circle r="${bubbleR + 8}" fill="${node.hex}" opacity="${node.isGhost ? 0.16 : 0.3}" filter="url(#neonGlow)"/>
          <!-- Fylld RGB-nod så att t.ex. Vit (#ffffff), Röd, Grön, Blå och alla mellantoner syns tydligt! -->
          <circle r="${bubbleR}" fill="${node.hex}" fill-opacity="${node.isGhost ? 0.55 : 0.88}" stroke="#ffffff" stroke-opacity="0.55" stroke-width="2" filter="url(#softShadow)"/>

          <!-- Steg-etikett ovanpå noden -->
          <rect x="-30" y="${-bubbleR - 12}" width="60" height="17" rx="8.5" fill="#0b1020" stroke="${node.hex}" stroke-width="1.5"/>
          <text x="0" y="${-bubbleR}" text-anchor="middle" fill="#f8fafc" font-size="9.5" font-weight="700" letter-spacing="0.06em">${stageTag}</text>

          <!-- Ledtrådsordet & total procent (inga delprocent!) -->
          <text x="0" y="-2" text-anchor="middle" fill="${node.textColor}" font-size="${fontSize}" font-weight="900">${wordText}</text>
          <text x="0" y="17" text-anchor="middle" fill="${node.textColor}" opacity="0.92" font-size="12.5" font-weight="800">${pctText}</text>
        </g>
      `;
    })
    .join("");

  const displayWord = revealedWord ? escapeHtml(revealedWord.toUpperCase()) : "?";
  const centerWordSize = !revealedWord
    ? 64
    : displayWord.length > 10
      ? 16
      : displayWord.length > 7
        ? 20
        : 25;

  const analyzingRing = isAnalyzing
    ? `<circle cx="${cx}" cy="${cy}" r="${coreRadius + 12}" fill="none" stroke="#38bdf8" stroke-width="3" stroke-dasharray="18 14" class="radar-spin-ring"/>`
    : "";

  const centerCoreMarkup = `
    <g class="radar-center-core">
      ${analyzingRing}
      <circle cx="${cx}" cy="${cy}" r="${coreRadius + 6}"
        fill="none"
        stroke="${revealedWord ? "rgba(52, 211, 153, 0.5)" : "rgba(248, 250, 252, 0.18)"}"
        stroke-width="2"/>
      <circle cx="${cx}" cy="${cy}" r="${coreRadius}"
        fill="url(#coreCircleGrad)"
        stroke="${revealedWord ? "#34d399" : "#e2e8f0"}"
        stroke-width="3.2"
        filter="url(#softShadow)"/>
      <text x="${cx}" y="${revealedWord ? cy + 2 : cy + 16}"
        text-anchor="middle"
        fill="#ffffff"
        font-size="${centerWordSize}"
        font-weight="900"
        letter-spacing="${revealedWord ? "0.05em" : "0"}">${displayWord}</text>
      <text x="${cx}" y="${cy + 42}"
        text-anchor="middle"
        fill="rgba(203, 213, 225, 0.78)"
        font-size="9.5"
        font-weight="700"
        letter-spacing="0.14em">${escapeHtml(centerSubtitle)}</text>
    </g>
  `;

  return `
    <svg class="association-radar-svg" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Associationsgraf runt det gömda ordet">
      ${defsMarkup}
      ${ringsMarkup}
      ${linesMarkup}
      ${centerCoreMarkup}
      ${bubblesMarkup}
    </svg>
  `;
}

/**
 * Visar enbart vad RGB-axlarna och vit färg betyder – inga siffror avslöjas per ord.
 */
export function renderColorLegendHtml() {
  return `
    <div class="rgb-legend-bar" aria-label="Färgnyckel för RGB-skalan">
      <div class="rgb-legend-item">
        <span class="rgb-dot dot-red"></span>
        <div>
          <strong>Röd · Semantisk</strong>
          <small>Definition &amp; motsats</small>
        </div>
      </div>
      <div class="rgb-legend-item">
        <span class="rgb-dot dot-green"></span>
        <div>
          <strong>Grön · Samförekomst</strong>
          <small>Vardag &amp; kontext</small>
        </div>
      </div>
      <div class="rgb-legend-item">
        <span class="rgb-dot dot-blue"></span>
        <div>
          <strong>Blå · Relationell</strong>
          <small>Kategori &amp; del–helhet</small>
        </div>
      </div>
      <div class="rgb-legend-item">
        <span class="rgb-dot" style="background:#ffffff; box-shadow:0 0 10px #ffffff"></span>
        <div>
          <strong>Vit · Lika av alla tre</strong>
          <small>Blandas steglöst i RGB</small>
        </div>
      </div>
    </div>
  `;
}
