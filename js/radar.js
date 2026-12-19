/**
 * Färgglad, lekfull och animerad SVG-associationsgraf med stort frågetecken (?) i mitten!
 *
 * - Visar ALLA inskickade ord (<90 % såväl som >=90 %) live runt frågetecknet!
 * - Använder gyllene vinkeln (137.5°) så att många ord får plats runt ? utan att krocka.
 * - Både bubblan och strålen in till ? färgas i ordets steglösa RGB-färg (Röd/Grön/Blå/Vit).
 */

import { similarityToRadialFraction } from "./color.js";

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderAssociationRadarSvg({
  clues = [],
  threshold = 90,
  revealedWord = null,
  centerSubtitle = "HEMLIGT ORD",
  isAnalyzing = false,
  animateNewest = true
} = {}) {
  const size = 760;
  const cx = size / 2;
  const cy = size / 2;
  const coreRadius = 72;
  const maxOrbitRadius = 320;

  const fracToRadius = (frac) =>
    coreRadius + frac * (maxOrbitRadius - coreRadius);

  const ring90R = fracToRadius(similarityToRadialFraction(threshold, threshold));
  const ring60R = fracToRadius(similarityToRadialFraction(60, threshold));
  const ring30R = fracToRadius(similarityToRadialFraction(30, threshold));
  const ring0R = fracToRadius(similarityToRadialFraction(0, threshold));

  // Gyllene vinkeln (~137.5°) sprider automatiskt 1..15+ bubblor jämnt runt hela cirkeln!
  const nodes = clues.map((clue, idx) => {
    const angleDeg =
      clue.angleDeg !== undefined
        ? clue.angleDeg
        : -75 + idx * 137.508;
    const rad = (angleDeg * Math.PI) / 180;
    const frac = similarityToRadialFraction(clue.similarity, threshold);
    const distR = fracToRadius(frac);

    const x = cx + Math.cos(rad) * distR;
    const y = cy + Math.sin(rad) * distR;
    const x0 = cx + Math.cos(rad) * coreRadius;
    const y0 = cy + Math.sin(rad) * coreRadius;

    const isGoal =
      clue.passedThreshold !== undefined
        ? Boolean(clue.passedThreshold)
        : Number(clue.similarity) >= threshold;

    return {
      ...clue,
      idx,
      isGoal,
      isNewest: animateNewest && idx === clues.length - 1,
      x,
      y,
      x0,
      y0,
      distR,
      hex: clue.color?.hex || "#ffffff",
      textColor: clue.color?.textColor || "#ffffff"
    };
  });

  const defsMarkup = `
    <defs>
      <radialGradient id="radarPlayBg" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#3b2178" stop-opacity="0.92"/>
        <stop offset="55%" stop-color="#221a52" stop-opacity="0.92"/>
        <stop offset="100%" stop-color="#17133a" stop-opacity="0.96"/>
      </radialGradient>
      <radialGradient id="coreCandyGrad" cx="35%" cy="28%" r="72%">
        <stop offset="0%" stop-color="${revealedWord ? "#34d399" : "#a855f7"}"/>
        <stop offset="55%" stop-color="${revealedWord ? "#059669" : "#6d28d9"}"/>
        <stop offset="100%" stop-color="${revealedWord ? "#065f46" : "#4c1d95"}"/>
      </radialGradient>
      <filter id="neonGlow" x="-45%" y="-45%" width="190%" height="190%">
        <feGaussianBlur stdDeviation="6" result="blur"/>
        <feMerge>
          <feMergeNode in="blur"/>
          <feMergeNode in="SourceGraphic"/>
        </feMerge>
      </filter>
      <filter id="candyShadow" x="-30%" y="-30%" width="160%" height="160%">
        <feDropShadow dx="0" dy="7" stdDeviation="6" flood-color="#090520" flood-opacity="0.55"/>
      </filter>
    </defs>
  `;

  const ringsMarkup = `
    <!-- Stora runda spelplanen -->
    <circle cx="${cx}" cy="${cy}" r="${maxOrbitRadius + 24}"
      fill="url(#radarPlayBg)"
      stroke="rgba(255, 255, 255, 0.24)"
      stroke-width="3"/>

    <!-- Yttre ringar: 0 %, 30 %, 60 % -->
    <circle cx="${cx}" cy="${cy}" r="${ring0R.toFixed(1)}" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"/>
    <text x="${cx}" y="${(cy - ring0R + 16).toFixed(1)}" text-anchor="middle" class="radar-ring-label">ISKALLT · 0 %</text>

    <circle cx="${cx}" cy="${cy}" r="${ring30R.toFixed(1)}" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="1.5" stroke-dasharray="6 8"/>
    <text x="${cx}" y="${(cy - ring30R + 15).toFixed(1)}" text-anchor="middle" class="radar-ring-label">30 %</text>

    <circle cx="${cx}" cy="${cy}" r="${ring60R.toFixed(1)}" fill="none" stroke="rgba(255,255,255,0.18)" stroke-width="1.5" stroke-dasharray="6 7"/>
    <text x="${cx}" y="${(cy - ring60R + 15).toFixed(1)}" text-anchor="middle" class="radar-ring-label">VARMT · 60 %</text>

    <!-- Gyllene 90 %-målzonen! -->
    <circle cx="${cx}" cy="${cy}" r="${ring90R.toFixed(1)}"
      fill="rgba(253, 224, 71, 0.09)"
      stroke="#fde047"
      stroke-width="3.2"
      stroke-dasharray="9 6"
      class="goal-ring-breathe"/>
    <g transform="translate(${cx}, ${(cy - ring90R - 11).toFixed(1)})">
      <rect x="-56" y="-13" width="112" height="24" rx="12" fill="#facc15" filter="url(#candyShadow)"/>
      <text x="0" y="3" text-anchor="middle" class="radar-threshold-pill">⭐ GRÄNS ${threshold} %</text>
    </g>
  `;

  const linesMarkup = nodes
    .map((node) => {
      const strokeW = node.isGoal ? 6 : 4;
      return `
        <g class="radar-beam-group">
          <!-- Mjuk glöd runt linjen -->
          <line x1="${node.x0.toFixed(1)}" y1="${node.y0.toFixed(1)}"
                x2="${node.x.toFixed(1)}" y2="${node.y.toFixed(1)}"
                stroke="${node.hex}" stroke-width="${strokeW + 7}" stroke-linecap="round"
                opacity="0.32" filter="url(#neonGlow)"/>
          <!-- Huvudstrålen i ordets RGB-färg -->
          <line x1="${node.x0.toFixed(1)}" y1="${node.y0.toFixed(1)}"
                x2="${node.x.toFixed(1)}" y2="${node.y.toFixed(1)}"
                stroke="${node.hex}" stroke-width="${strokeW}" stroke-linecap="round"/>
          <!-- Animerad gnista längs linjen -->
          <line x1="${node.x.toFixed(1)}" y1="${node.y.toFixed(1)}"
                x2="${node.x0.toFixed(1)}" y2="${node.y0.toFixed(1)}"
                stroke="#ffffff" stroke-opacity="0.65" stroke-width="2"
                stroke-dasharray="6 22" stroke-linecap="round" class="beam-sparkle-flow"/>
          <circle cx="${node.x0.toFixed(1)}" cy="${node.y0.toFixed(1)}" r="${node.isGoal ? 6.5 : 4.5}" fill="${node.hex}"/>
        </g>
      `;
    })
    .join("");

  const bubblesMarkup = nodes
    .map((node) => {
      const wordText = escapeHtml(node.clueWord);
      const pctText = `${Math.round(Number(node.similarity))} %`;
      const bubbleR = node.isGoal ? 47 : 40;
      const fontSize = wordText.length > 10 ? 12.5 : wordText.length > 7 ? 14.5 : 16.5;
      const animClass = node.isNewest ? "node-pop-new" : "";

      const starBadge = node.isGoal
        ? `
          <g transform="translate(0, ${-bubbleR - 4})">
            <rect x="-24" y="-11" width="48" height="20" rx="10" fill="#fde047" stroke="#ffffff" stroke-width="1.5"/>
            <text x="0" y="3" text-anchor="middle" fill="#1e1b4b" font-size="10.5" font-weight="900">⭐ MÅL!</text>
          </g>
        `
        : "";

      return `
        <g class="radar-bubble-node" transform="translate(${node.x.toFixed(1)}, ${node.y.toFixed(1)})">
          <g class="${animClass}">
            <title>${wordText} (${pctText})</title>
            <!-- Färgglad halo -->
            <circle r="${bubbleR + 8}" fill="${node.hex}" opacity="${node.isGoal ? 0.36 : 0.22}" filter="url(#neonGlow)"/>
            <!-- Rund godisbubbla i RGB-färgen -->
            <circle r="${bubbleR}"
              fill="${node.hex}"
              stroke="${node.isGoal ? "#fde047" : "#ffffff"}"
              stroke-width="${node.isGoal ? 3.8 : 2.5}"
              filter="url(#candyShadow)"/>
            <!-- Liten glansreflex uppe till vänster på bubblan -->
            <ellipse cx="${(-bubbleR * 0.28).toFixed(1)}" cy="${(-bubbleR * 0.36).toFixed(1)}"
              rx="${(bubbleR * 0.36).toFixed(1)}" ry="${(bubbleR * 0.17).toFixed(1)}"
              transform="rotate(-24)"
              fill="#ffffff" opacity="0.32"/>

            ${starBadge}

            <text x="0" y="-2" text-anchor="middle" fill="${node.textColor}" font-size="${fontSize}" font-weight="900">${wordText}</text>
            <text x="0" y="17" text-anchor="middle" fill="${node.textColor}" opacity="0.92" font-size="13.5" font-weight="800">${pctText}</text>
          </g>
        </g>
      `;
    })
    .join("");

  const displayWord = revealedWord ? escapeHtml(revealedWord.toUpperCase()) : "?";
  const centerWordSize = !revealedWord
    ? 68
    : displayWord.length > 10
      ? 16
      : displayWord.length > 7
        ? 20
        : 25;

  const analyzingRing = isAnalyzing
    ? `<circle cx="${cx}" cy="${cy}" r="${coreRadius + 14}" fill="none" stroke="#fde047" stroke-width="4.5" stroke-dasharray="16 14" stroke-linecap="round" class="radar-spin-ring"/>`
    : "";

  const centerCoreMarkup = `
    <g class="radar-center-core">
      ${analyzingRing}
      <g class="center-q-bob">
        <circle cx="${cx}" cy="${cy}" r="${coreRadius + 8}"
          fill="none"
          stroke="${revealedWord ? "rgba(52, 211, 153, 0.55)" : "rgba(253, 224, 71, 0.4)"}"
          stroke-width="3"/>
        <circle cx="${cx}" cy="${cy}" r="${coreRadius}"
          fill="url(#coreCandyGrad)"
          stroke="${revealedWord ? "#6ee7b7" : "#fde047"}"
          stroke-width="4.5"
          filter="url(#candyShadow)"/>
        <ellipse cx="${cx - 18}" cy="${cy - 26}" rx="22" ry="10" transform="rotate(-22 ${cx - 18} ${cy - 26})" fill="#ffffff" opacity="0.22"/>
        <text x="${cx}" y="${revealedWord ? cy + 3 : cy + 19}"
          text-anchor="middle"
          fill="#ffffff"
          font-size="${centerWordSize}"
          font-weight="900"
          class="radar-q-title">${displayWord}</text>
        <text x="${cx}" y="${cy + 45}"
          text-anchor="middle"
          fill="rgba(255, 255, 255, 0.9)"
          font-size="10.5"
          font-weight="800"
          letter-spacing="0.08em">${escapeHtml(centerSubtitle)}</text>
      </g>
    </g>
  `;

  return `
    <svg class="association-radar-svg" viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Spelplan med frågetecknet i mitten">
      ${defsMarkup}
      ${ringsMarkup}
      ${linesMarkup}
      ${centerCoreMarkup}
      ${bubblesMarkup}
    </svg>
  `;
}

/**
 * Barnvänlig, busenkel färgnyckel med glada ikoner (inga siffror avslöjas!).
 */
export function renderColorLegendHtml() {
  return `
    <div class="rgb-legend-bar" aria-label="Vad färgerna betyder">
      <div class="rgb-pill pill-red">
        <span class="rgb-dot dot-red"></span>
        <span><strong>Röd:</strong> Liknande (eller tvärtom!)</span>
      </div>
      <div class="rgb-pill pill-green">
        <span class="rgb-dot dot-green"></span>
        <span><strong>Grön:</strong> Hör ihop i vardagen</span>
      </div>
      <div class="rgb-pill pill-blue">
        <span class="rgb-dot dot-blue"></span>
        <span><strong>Blå:</strong> En sort eller del av något</span>
      </div>
      <div class="rgb-pill pill-white">
        <span class="rgb-dot dot-white"></span>
        <span><strong>Vit:</strong> Lite av allt!</span>
      </div>
    </div>
  `;
}
