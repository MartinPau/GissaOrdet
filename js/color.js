/**
 * Färg- och avståndsmotor för Gissa Ordet.
 *
 * Översätter de tre lingvistiska kriterierna till en steglös primärfärgsblandning (Röd, Grön, Blå)
 * samt beräknar avståndet från frågetecknet (?) i mitten av skärmen:
 *
 *  - Kategori 1 (RÖD):   Semantiskt avstånd / Koncept & Motsats (definition, synonym, antonym)
 *  - Kategori 2 (GRÖN):  Kontextuell samförekomst (meningar, uttryck, vardagssammanhang)
 *  - Kategori 3 (BLÅ):   Relationell struktur (kunskapsgraf: kategori/exempel, del/helhet, orsak/verkan)
 *
 * Exempel på färgblandning:
 *  - Hög Röd, låg Grön/Blå          -> Klar Röd
 *  - Hög Blå, låg Röd/Grön          -> Klar Blå
 *  - Lika hög Röd & Blå             -> Klar Lila
 *  - Hög Blå, medelhög Röd          -> Blå-lila ("mer blå än lila, men inte riktigt helt blå")
 *  - Lika hög Röd & Grön            -> Guldgul / Bärnsten
 *  - Lika hög Grön & Blå            -> Turkos / Cyan
 *  - Lika hög på alla tre           -> Prismatisk vit-skimrande triad
 */

export function clamp(val, min = 0, max = 1) {
  return Math.min(max, Math.max(min, Number.isFinite(val) ? val : min));
}

/**
 * Blandar primärfärgerna Röd, Grön och Blå utifrån de tre kriteriepoängen (0..100 eller 0..1).
 *
 * @param {object} criteria - { semantic, contextual, relational } (0..100)
 * @returns {{
 *   r: number, g: number, b: number,
 *   hex: string,
 *   rgb: string,
 *   glow: string,
 *   weights: { red: number, green: number, blue: number },
 *   dominantLabel: string
 * }}
 */
export function computeCriteriaColor(criteria = {}) {
  const sRed = clamp((criteria.semantic ?? 0) / 100, 0, 1);
  const sGreen = clamp((criteria.contextual ?? 0) / 100, 0, 1);
  const sBlue = clamp((criteria.relational ?? 0) / 100, 0, 1);

  const maxScore = Math.max(sRed, sGreen, sBlue, 0.001);

  // Kontrastexponent (gamma = 1.85) gör att lågt bakgrundsbrus inte grumlar en ren primärfärg,
  // samtidigt som jämna/delade kriterier ger mjuk steglös övergång (t.ex. blå -> blålila -> lila -> rödlila -> röd).
  const gamma = 1.85;
  const wR = Math.pow(sRed / maxScore, gamma);
  const wG = Math.pow(sGreen / maxScore, gamma);
  const wB = Math.pow(sBlue / maxScore, gamma);

  // Kalibrerade skärmprimärer med maximal läsbarhet och lyster mot mörk bakgrund:
  // Pure Red:   (255, 38, 56)
  // Pure Green: (24, 232, 118)
  // Pure Blue:  (42, 118, 255)
  // Vid ren additiv max-normaliserad kanalmix blir R+B kristallklar Lila, R+G varm Guldgul, G+B klar Cyan!
  let rawR = 255 * wR + 18 * wG + 34 * wB;
  let rawG = 30 * wR + 235 * wG + 78 * wB;
  let rawB = 48 * wR + 92 * wG + 255 * wB;

  // Skala så att den starkaste RGB-komponenten alltid har full lyster (245..255)
  const peakChannel = Math.max(rawR, rawG, rawB, 1);
  const boost = 255 / peakChannel;

  const r = Math.round(clamp(rawR * boost, 0, 255));
  const g = Math.round(clamp(rawG * boost, 0, 255));
  const b = Math.round(clamp(rawB * boost, 0, 255));

  const toHex = (n) => n.toString(16).padStart(2, "0");
  const hex = `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  const rgb = `rgb(${r}, ${g}, ${b})`;
  const glow = `rgba(${r}, ${g}, ${b}, 0.55)`;

  const sumW = wR + wG + wB || 1;
  const weights = {
    red: Math.round((wR / sumW) * 100),
    green: Math.round((wG / sumW) * 100),
    blue: Math.round((wB / sumW) * 100)
  };

  const dominantLabel = describeColorMix(wR, wG, wB);

  return { r, g, b, hex, rgb, glow, weights, dominantLabel };
}

function describeColorMix(wR, wG, wB) {
  const high = (v) => v >= 0.72;
  const mid = (v) => v >= 0.35 && v < 0.72;

  if (high(wR) && high(wG) && high(wB)) return "Full trevägskoppling ( Alla tre )";
  if (high(wR) && high(wB)) return "Semantisk + Relationell (Lila)";
  if (high(wR) && mid(wB)) return "Mest Semantisk med Relationellt inslag (Rödlila)";
  if (high(wB) && mid(wR)) return "Mest Relationell med Semantiskt inslag (Blålila)";
  if (high(wR) && high(wG)) return "Semantisk + Samförekomst (Bärnsten)";
  if (high(wG) && high(wB)) return "Samförekomst + Relationell (Turkos)";
  if (high(wG) && mid(wB)) return "Mest Samförekomst med Relationellt inslag";
  if (high(wB) && mid(wG)) return "Mest Relationell med Samförekomst";
  if (high(wR) && mid(wG)) return "Mest Semantisk med Samförekomst";
  if (high(wG) && mid(wR)) return "Mest Samförekomst med Semantiskt inslag";

  if (wR >= wG && wR >= wB) return "Semantisk närhet (Röd)";
  if (wG >= wR && wG >= wB) return "Kontextuell samförekomst (Grön)";
  return "Relationell struktur (Blå)";
}

/**
 * Beräknar normaliserat radiellt avstånd [0..1] från kanten av frågetecknets cirkel (0.0 = kloss intill ?)
 * ut till radarkanten (1.0 = 0 % association).
 *
 * Vi använder en lätt icke-linjär upplösning nära mitten så att:
 *  - 100 % ligger precis vid frågetecknets inre gloria (dist = 0.04)
 *  - 90 % (tröskelringen!) ligger tydligt nära frågetecknet (dist = 0.26) så att man även ser skillnad
 *    mellan t.ex. 90.2 % och 97.5 %
 *  - 50 % ligger halvvägs ut (dist ~ 0.65)
 *  - 0 % ligger längst ut vid periferin (dist = 1.00)
 *
 * @param {number} similarityPercent - 0..100
 * @param {number} thresholdPercent - t.ex. 90
 * @returns {number} normaliserad radieandel i [0.04, 1.0]
 */
export function similarityToRadialFraction(similarityPercent, thresholdPercent = 90) {
  const s = clamp(similarityPercent, 0, 100);
  const t = clamp(thresholdPercent, 50, 99);

  const innerMin = 0.05;
  const thresholdRing = 0.27; // 90%-ringen ligger nära ? i mitten
  const outerMax = 0.98;

  if (s >= t) {
    // Skala [t .. 100] -> [thresholdRing .. innerMin]
    const ratio = (s - t) / Math.max(100 - t, 0.1);
    return thresholdRing - ratio * (thresholdRing - innerMin);
  }

  // Skala [0 .. t] -> [outerMax .. thresholdRing] med svag kurva så både 20%, 60% och 85% separeras tydligt
  const ratio = s / t;
  const curved = Math.pow(ratio, 1.12);
  return outerMax - curved * (outerMax - thresholdRing);
}
