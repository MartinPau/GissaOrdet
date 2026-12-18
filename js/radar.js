/**
 * Interaktiv SVG-associationsgraf med stort frågetecken (?) i mitten.
 *
 * Visualiserar varje ledtråd med:
 *  1. Radiellt avstånd från ?-cirkeln utifrån numerisk association (0 % = längst ut, >=90 % = nära ? innanför 90 %-ringen).
 *  2. Steglös RGB-primärfärgsblandning på BÅDE bubblan och sträcket in till frågetecknet:
 *     - Röd  = Semantisk närhet (definition, synonym, motsatsord)
 *     - Grön = Kontextuell samförekomst (vardag, uttryck, plats)
 *     - Blå  = Relationell struktur (kategori/exempel, del/helhet, orsak/verkan)
 *     Blandningar som Röd+Blå -> Lila, mer Blå än Röd -> Blålila, Röd+Grön -> Bärnsten, Grön+Blå -> Turkos sker automatiskt!
 */

import { similarityToRadialFraction } from "./color.js";

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// Fasta harmoniska vinklar runt ?-cirkeln så att upp till 8 bubblor aldrig krockar
const STAGE_ANGLES_DEG = [-60, 55, 175, -125, 0, 115, -160, 25];

/**
 * Renderar hela SVG-konstellationen som en sträng.
 *
 * @param {object} opts
 * @param {Array}  opts.clues - [{ stage, clueWord, similarity, criteria, color, isGhost, labelPrefix }]
 * @param {number} opts.threshold - t.ex. 90
 * @param {string|null} opts.revealedWord - null under spel (visar "?"), eller det gömda ordet vid TURN_REVEAL
 * @param {string} opts.centerSubtitle - valfri liten etikett under ? / ordet
 * @param {boolean} opts.isAnalyzing - om AI-domaren just nu utvärderar ett ord
 */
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
  const coreRadius = 66;     // Frågetecknets cirkel i mitten
  const maxOrbitRadius = 318; // Yttersta 0%-ringen

  const fracToRadius = (frac) =>
    coreRadius + frac * (maxOrbitRadius - coreRadius);

  const ring90R = fracToRadius(similarityToRadialFraction(threshold, threshold));
  const ring75R = fracToRadius(similarityToRadialFraction(75, threshold));
  const ring50R = fracToRadius(similarityToRadialFraction(50, threshold));
  const ring25R = fracToRadius(similarityToRadialFraction(25, threshold));
  const ring0R = fracToRadius(similarityToRadialFraction(0, threshold));

  // Beräkna position för varje bubbla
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

    // Startpunkt på ?-cirkelns ytterkant så att sträcket går rent från cirkelns kant till bubblan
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
      hex: clue.color?.hex || "#64748b",
      glow: clue.color?.glow || "rgba(100,116,139,0.45)"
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
    <!-- Bakgrundsskiva -->
    <circle cx="${cx}" cy="${cy}" r="${maxOrbitRadius + 24}" fill="url(#radarBgGrad)" stroke="rgba(148,163,184,0.14)" stroke-width="1.5"/>

    <!-- Avståndsringar: 0%, 25%, 50%, 75% -->
    <circle cx="${cx}" cy="${cy}" r="${ring0R.toFixed(1)}" fill="none" stroke="rgba(148,163,184,0.13)" stroke-width="1"/>
    <text x="${cx}" y="${(cy - ring0R + 15).toFixed(1)}" text-anchor="middle" class="radar-ring-label">0 %</text>

    <circle cx="${cx}" cy="${cy}" r="${ring25R.toFixed(1)}" fill="none" stroke="rgba(148,163,184,0.11)" stroke-width="1" stroke-dasharray="3 6"/>
    <text x="${cx}" y="${(cy - ring25R + 14).toFixed(1)}" text-anchor="middle" class="radar-ring-label">25 %</text>

    <circle cx="${cx}" cy="${cy}" r="${ring50R.toFixed(1)}" fill="none" stroke="rgba(148,163,184,0.14)" stroke-width="1" stroke-dasharray="4 6"/>
    <text x="${cx}" y="${(cy - ring50R + 14).toFixed(1)}" text-anchor="middle" class="radar-ring-label">50 %</text>

    <circle cx="${cx}" cy="${cy}" r="${ring75R.toFixed(1)}" fill="none" stroke="rgba(148,163,184,0.18)" stroke-width="1" stroke-dasharray="4 5"/>
    <text x="${cx}" y="${(cy - ring75R + 14).toFixed(1)}" text-anchor="middle" class="radar-ring-label">75 %</text>

    <!-- Tröskelring (${threshold} %) nära frågetecknet -->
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

  // Sträcken in till frågetecknet (renderas under bubblorna)
  const linesMarkup = nodes
    .map((node) => {
      const opacity = node.isGhost ? 0.42 : 0.95;
      const strokeW = node.isGhost ? 2 : 4.5;
      const dash = node.isGhost ? `stroke-dasharray="5 5"` : "";
      return `
        <g class="radar-beam-group" opacity="${opacity}">
          <!-- Yttre färgglöd på sträcket -->
          <line x1="${node.x0.toFixed(1)}" y1="${node.y0.toFixed(1)}"
                x2="${node.x.toFixed(1)}" y2="${node.y.toFixed(1)}"
                stroke="${node.hex}" stroke-width="${strokeW + 6}" stroke-linecap="round"
                opacity="0.26" filter="url(#neonGlow)"/>
          <!-- Huvudsträcket i exakt blandad primärfärg -->
          <line x1="${node.x0.toFixed(1)}" y1="${node.y0.toFixed(1)}"
                x2="${node.x.toFixed(1)}" y2="${node.y.toFixed(1)}"
                stroke="${node.hex}" stroke-width="${strokeW}" stroke-linecap="round" ${dash}/>
          <!-- Liten fästpunkt på frågetecknets cirkelkant -->
          <circle cx="${node.x0.toFixed(1)}" cy="${node.y0.toFixed(1)}" r="${node.isGhost ? 3.5 : 5.5}" fill="${node.hex}" filter="url(#neonGlow)"/>
        </g>
      `;
    })
    .join("");

  // Bubblorna
  const bubblesMarkup = nodes
    .map((node) => {
      const wordText = escapeHtml(node.clueWord);
      const pctText = `${Number(node.similarity).toFixed(1)} %`;
      const stageTag = escapeHtml(
        node.labelPrefix || (node.stage ? `STEG ${node.stage}` : "TEST")
      );
      const bubbleR = node.isGhost ? 30 : 44;
      const fontSize = wordText.length > 11 ? 12.5 : wordText.length > 8 ? 14 : 16;
      const c = node.criteria || { semantic: 0, contextual: 0, relational: 0 };

      return `
        <g class="radar-bubble-node ${node.isGhost ? "is-ghost" : ""}"
           transform="translate(${node.x.toFixed(1)}, ${node.y.toFixed(1)})">
          <title>${wordText} (${pctText}) — Röd/Semantisk: ${c.semantic}% | Grön/Samförekomst: ${c.contextual}% | Blå/Relationell: ${c.relational}%</title>
          <!-- Yttre färgad halo -->
          <circle r="${bubbleR + 7}" fill="${node.hex}" opacity="${node.isGhost ? 0.14 : 0.24}" filter="url(#neonGlow)"/>
          <!-- Bubblans kropp i den blandade RGB-färgen -->
          <circle r="${bubbleR}" fill="#0d1426" stroke="${node.hex}" stroke-width="${node.isGhost ? 2.2 : 3.8}" filter="url(#softShadow)"/>
          <circle r="${bubbleR - 2}" fill="${node.hex}" opacity="${node.isGhost ? 0.18 : 0.28}"/>

          <!-- Steg-etikett ovanpå bubblan -->
          <rect x="-30" y="${-bubbleR - 11}" width="60" height="17" rx="8.5" fill="#0c1222" stroke="${node.hex}" stroke-width="1.4"/>
          <text x="0" y="${-bubbleR + 1}" text-anchor="middle" fill="#f8fafc" font-size="9.5" font-weight="700" letter-spacing="0.06em">${stageTag}</text>

          <!-- Ledtrådsordet -->
          <text x="0" y="-2" text-anchor="middle" fill="#ffffff" font-size="${fontSize}" font-weight="800">${wordText}</text>

          <!-- Numerisk procent -->
          <text x="0" y="17" text-anchor="middle" fill="#f8fafc" opacity="0.95" font-size="12.5" font-weight="700">${pctText}</text>
        </g>
      `;
    })
    .join("");

  // Centrala frågetecknet (?) eller avslöjat ord i mitten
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
 * Renderar den tydliga färgnyckeln för primärfärgerna (Röd, Grön, Blå + blandfärger).
 */
export function renderColorLegendHtml() {
  return `
    <div class="rgb-legend-bar" aria-label="Färgnyckel för AI-kriterierna">
      <div class="rgb-legend-item">
        <span class="rgb-dot dot-red"></span>
        <div>
          <strong>Röd · Semantisk närhet</strong>
          <small>Definition, synonym &amp; motsatsord</small>
        </div>
      </div>
      <div class="rgb-legend-item">
        <span class="rgb-dot dot-green"></span>
        <div>
          <strong>Grön · Samförekomst</strong>
          <small>Vardagsmeningar, uttryck &amp; plats</small>
        </div>
      </div>
      <div class="rgb-legend-item">
        <span class="rgb-dot dot-blue"></span>
        <div>
          <strong>Blå · Relationell struktur</strong>
          <small>Kategori, del–helhet &amp; orsak–verkan</small>
        </div>
      </div>
      <div class="rgb-legend-mixes">
        <span class="mix-chip mix-purple" title="Lika hög Röd + Blå">Lila = Röd + Blå</span>
        <span class="mix-chip mix-amber" title="Lika hög Röd + Grön">Guld = Röd + Grön</span>
        <span class="mix-chip mix-cyan" title="Lika hög Grön + Blå">Turkos = Grön + Blå</span>
      </div>
    </div>
  `;
}
