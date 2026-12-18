/**
 * Mobilkameramodul för att ta en rund selfie-avatar direkt i webbläsaren.
 * Beskär och komprimerar bilden till 160x160 JPEG (~8 KB) så att den synkas blixtsnabbt över WebRTC.
 */

export class SelfieCameraController {
  constructor() {
    this.stream = null;
    this.active = false;
  }

  async start(videoEl) {
    this.stop();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("Kameran stöds inte direkt här – använd knappen 'Välj/ta foto' nedan.");
    }
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: "user",
        width: { ideal: 480 },
        height: { ideal: 480 }
      },
      audio: false
    });
    this.stream = stream;
    this.active = true;
    if (videoEl) {
      videoEl.srcObject = stream;
      await videoEl.play().catch(() => {});
    }
    return stream;
  }

  captureFromVideo(videoEl, size = 112) {
    if (!videoEl || !videoEl.videoWidth) {
      throw new Error("Kamerabilden är inte redo ännu.");
    }
    const vw = videoEl.videoWidth;
    const vh = videoEl.videoHeight;
    const side = Math.min(vw, vh);
    const sx = (vw - side) / 2;
    const sy = (vh - side) / 2;

    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");

    // Spegelvänd horisontellt så selfien ser naturlig ut
    ctx.translate(size, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(videoEl, sx, sy, side, side, 0, 0, size, size);

    this.stop();
    return canvas.toDataURL("image/jpeg", 0.72);
  }

  stop() {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.active = false;
  }
}

/**
 * Läser in en bildfil från `<input type="file" accept="image/*" capture="user">`
 * och beskär den kvadratiskt till 160x160 JPEG.
 */
export function resizeImageFileToAvatar(file, size = 112) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error("Ingen fil vald."));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Kunde inte läsa bildfilen."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Ogiltigt bildformat."));
      img.onload = () => {
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL("image/jpeg", 0.72));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Skapar en snygg SVG/Canvas-avatar med emoji eller initialer om spelaren hoppar över kamera.
 */
export function generateEmojiAvatar(emoji = "🦊", bgHex = "#2563eb", size = 112) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, bgHex);
  grad.addColorStop(1, "#0f172a");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  ctx.font = `${Math.round(size * 0.52)}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(emoji, size / 2, size / 2 + 4);
  return canvas.toDataURL("image/jpeg", 0.88);
}
