/**
 * Självständig SVG QR-kodsgenerator (ISO/IEC 18004 Nivå L, Version 1–6 + valfri CDN-modul för ännu längre URL:er).
 * Fungerar 100 % i webbläsaren och i Node utan externa byggsteg.
 */

const VERSIONS_L = [
  null,
  { v: 1, size: 21, dataBytes: 19, ecPerBlock: 7, blocks: 1, align: [] },
  { v: 2, size: 25, dataBytes: 34, ecPerBlock: 10, blocks: 1, align: [6, 18] },
  { v: 3, size: 29, dataBytes: 55, ecPerBlock: 15, blocks: 1, align: [6, 22] },
  { v: 4, size: 33, dataBytes: 80, ecPerBlock: 20, blocks: 1, align: [6, 26] },
  { v: 5, size: 37, dataBytes: 108, ecPerBlock: 26, blocks: 1, align: [6, 30] },
  { v: 6, size: 41, dataBytes: 136, ecPerBlock: 18, blocks: 2, align: [6, 34] }
];

// GF(256) tabeller med primitivt polynom 0x11d
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecLen) {
  const gen = rsGeneratorPoly(ecLen);
  const rem = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    for (let j = 0; j < ecLen - 1; j++) {
      rem[j] = rem[j + 1] ^ gfMul(gen[j + 1], factor);
    }
    rem[ecLen - 1] = gfMul(gen[ecLen], factor);
  }
  return rem;
}

export function encodeQrMatrix(text) {
  const utf8 = new TextEncoder().encode(text);
  // Byte mode: 4 bitar mode (0100) + 8 bitar längd + 8*N bitar + 4 terminator
  let spec = null;
  for (let v = 1; v <= 6; v++) {
    if (utf8.length + 2 <= VERSIONS_L[v].dataBytes) {
      spec = VERSIONS_L[v];
      break;
    }
  }
  if (!spec) {
    throw new Error("URL för lång för lokal V1-V6 QR-kodare");
  }

  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(utf8.length, 8);
  for (const byte of utf8) pushBits(byte, 8);

  const maxDataBits = spec.dataBytes * 8;
  const term = Math.min(4, maxDataBits - bits.length);
  pushBits(0, term);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCodewords = new Uint8Array(spec.dataBytes);
  for (let i = 0; i < bits.length / 8; i++) {
    let b = 0;
    for (let bit = 0; bit < 8; bit++) b = (b << 1) | bits[i * 8 + bit];
    dataCodewords[i] = b;
  }
  const padBytes = [0xec, 0x11];
  for (let i = bits.length / 8, p = 0; i < spec.dataBytes; i++, p++) {
    dataCodewords[i] = padBytes[p % 2];
  }

  // Delning i block & Reed-Solomon
  const blockLen = spec.dataBytes / spec.blocks;
  const dataBlocks = [];
  const ecBlocks = [];
  for (let b = 0; b < spec.blocks; b++) {
    const slice = dataCodewords.slice(b * blockLen, (b + 1) * blockLen);
    dataBlocks.push(slice);
    ecBlocks.push(rsEncode(slice, spec.ecPerBlock));
  }

  const finalCodewords = [];
  for (let i = 0; i < blockLen; i++) {
    for (let b = 0; b < spec.blocks; b++) finalCodewords.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) finalCodewords.push(ecBlocks[b][i]);
  }

  const size = spec.size;
  const modules = Array.from({ length: size }, () => new Uint8Array(size));
  const isFunction = Array.from({ length: size }, () => new Uint8Array(size));

  const setFunc = (r, c, dark) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    modules[r][c] = dark ? 1 : 0;
    isFunction[r][c] = 1;
  };

  const drawFinder = (top, left) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(top + dr, left + dc, inOuter && (onBorder || inCenter));
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const coords = spec.align;
  for (const ar of coords) {
    for (const ac of coords) {
      if ((ar === 6 && ac === 6) || (ar === 6 && ac === size - 7) || (ar === size - 7 && ac === 6)) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFunc(ar + dr, ac + dc, dark);
        }
      }
    }
  }

  // Reservera format-info-rutor + fast mörk modul
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      if (!isFunction[8][i]) setFunc(8, i, false);
      if (!isFunction[i][8]) setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, size - 1 - i, false);
    if (i < 7) setFunc(size - 1 - i, 8, false);
  }
  setFunc(size - 8, 8, true);

  // Placera databitar i zick-zack
  const streamBits = [];
  for (const cw of finalCodewords) {
    for (let i = 7; i >= 0; i--) streamBits.push((cw >>> i) & 1);
  }

  let bitIdx = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (!isFunction[r][c]) {
          const dark = bitIdx < streamBits.length ? streamBits[bitIdx++] : 0;
          // Mask 0: (r + c) % 2 === 0
          modules[r][c] = dark ^ ((r + c) % 2 === 0 ? 1 : 0);
        }
      }
    }
    upward = !upward;
  }

  // Skriv formatbits för Level L (01) + Mask 0 (000) -> 0x77c4
  const formatBits = 0x77c4;
  const getFmtBit = (i) => (formatBits >>> i) & 1;

  // Top-left runt finder
  const row8Cols = [0, 1, 2, 3, 4, 5, 7, 8];
  for (let idx = 0; idx < 8; idx++) {
    modules[8][row8Cols[idx]] = getFmtBit(14 - idx);
  }
  const col8Rows = [7, 5, 4, 3, 2, 1, 0];
  for (let idx = 0; idx < 7; idx++) {
    modules[col8Rows[idx]][8] = getFmtBit(6 - idx);
  }

  // Bottom-left & top-right kopia
  for (let idx = 0; idx < 7; idx++) {
    modules[size - 1 - idx][8] = getFmtBit(14 - idx);
  }
  for (let idx = 0; idx < 8; idx++) {
    modules[8][size - 8 + idx] = getFmtBit(7 - idx);
  }

  return modules;
}

/**
 * Renderar en skarp SVG-sträng för en URL. Försöker först med vår inbyggda omedelbara ISO-kodare,
 * och faller vid extremt långa URL:er (>134 tecken) tillbaka på ESM-paketet `qrcode`.
 */
export async function generateQrSvg(url, { darkColor = "#0b0f1c", lightColor = "#ffffff" } = {}) {
  try {
    const matrix = encodeQrMatrix(url);
    return matrixToSvg(matrix, { darkColor, lightColor });
  } catch (_err) {
    try {
      const QRCode = await import("qrcode");
      const api = QRCode.default || QRCode;
      return await api.toString(url, {
        type: "svg",
        margin: 2,
        color: { dark: darkColor, light: lightColor }
      });
    } catch (_cdnErr) {
      return `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg"><rect width="120" height="120" fill="${lightColor}"/><text x="60" y="64" text-anchor="middle" font-size="10" fill="${darkColor}">Öppna länken nedan</text></svg>`;
    }
  }
}

function matrixToSvg(matrix, { darkColor, lightColor }) {
  const n = matrix.length;
  const margin = 3;
  const total = n + margin * 2;
  let path = "";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (matrix[r][c]) {
        path += `M${c + margin},${r + margin}h1v1h-1z`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="QR-kod för att ansluta till spelet"><rect width="${total}" height="${total}" rx="2" fill="${lightColor}"/><path d="${path}" fill="${darkColor}"/></svg>`;
}
