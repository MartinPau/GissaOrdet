/**
 * Färg- och avståndsmotor för Gissa Ordet.
 *
 * Färgen på noden och sträcket är en steglös gradient i ren RGB-skala utifrån de tre kriterierna:
 *  - R (Röd):  Semantisk närhet (definition, synonym, motsatsord)
 *  - G (Grön): Kontextuell samförekomst (meningar, uttryck, vardagssammanhang)
 *  - B (Blå):  Relationell struktur (kategori/exempel, del/helhet, orsak/verkan)
 *
 * Egenskaper:
 *  - Om alla tre kriterierna är lika starkt associerade -> Vit (#ffffff, R=255, G=255, B=255).
 *  - Är ledtråden mer Semantisk -> mer Röd relativt de andra färgerna.
 *  - Lika mycket Semantisk och Relationell (utan Samförekomst) -> Lila/Magenta.
 *  - De individuella delvärdena visas aldrig numeriskt för spelarna, utan hintas enbart via färgen!
 */

export function clamp(val, min = 0, max = 1) {
  return Math.min(max, Math.max(min, Number.isFinite(val) ? val : min));
}

/**
 * Beräknar nodens RGB-färg utifrån kriteriernas inbördes styrka.
 *
 * @param {object} criteria - { semantic, contextual, relational } (0..100)
 * @returns {{
 *   r: number, g: number, b: number,
 *   hex: string,
 *   rgb: string,
 *   glow: string,
 *   textColor: string
 * }}
 */
export function computeCriteriaColor(criteria = {}) {
  const sRed = clamp((criteria.semantic ?? 0) / 100, 0, 1);
  const sGreen = clamp((criteria.contextual ?? 0) / 100, 0, 1);
  const sBlue = clamp((criteria.relational ?? 0) / 100, 0, 1);

  const maxScore = Math.max(sRed, sGreen, sBlue, 0.001);

  // Ren relativ RGB-skala: när alla tre är lika stora blir (wR, wG, wB) = (1, 1, 1) -> Vit (#ffffff).
  // Exponenten 1.55 ger tydlig färgmättnad när en kategori dominerar över bakgrundsnivåer,
  // samtidigt som delade kategorier ger mjuk steglös övergång mot t.ex. lila, turkos, guld eller vit.
  const gamma = 1.55;
  const wR = Math.pow(sRed / maxScore, gamma);
  const wG = Math.pow(sGreen / maxScore, gamma);
  const wB = Math.pow(sBlue / maxScore, gamma);

  const r = Math.round(clamp(255 * wR, 0, 255));
  const g = Math.round(clamp(255 * wG, 0, 255));
  const b = Math.round(clamp(255 * wB, 0, 255));

  const toHex = (n) => n.toString(16).padStart(2, "0");
  const hex = `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  const rgb = `rgb(${r}, ${g}, ${b})`;
  const glow = `rgba(${r}, ${g}, ${b}, 0.55)`;

  // Perceptuell luminans så att vit/gul/ljus nod får mörk, knivskarp text och mörkare röd/blå nod får vit text
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const textColor = luminance > 0.64 ? "#070b16" : "#ffffff";

  return { r, g, b, hex, rgb, glow, textColor };
}

/**
 * Beräknar normaliserat radiellt avstånd [0..1] från kanten av frågetecknets cirkel (0.0 = kloss intill ?)
 * ut till radarkanten (1.0 = 0 % association).
 */
export function similarityToRadialFraction(similarityPercent, thresholdPercent = 90) {
  const s = clamp(similarityPercent, 0, 100);
  const t = clamp(thresholdPercent, 50, 99);

  const innerMin = 0.05;
  const thresholdRing = 0.27;
  const outerMax = 0.98;

  if (s >= t) {
    const ratio = (s - t) / Math.max(100 - t, 0.1);
    return thresholdRing - ratio * (thresholdRing - innerMin);
  }

  const ratio = s / t;
  const curved = Math.pow(ratio, 1.12);
  return outerMax - curved * (outerMax - thresholdRing);
}
