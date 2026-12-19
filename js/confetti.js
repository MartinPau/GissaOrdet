/**
 * Lättviktigt konfettiregn (ren DOM + CSS-animation, inga beroenden).
 */
const CONFETTI_COLORS = ["#fde047", "#f43f5e", "#22c55e", "#38bdf8", "#a855f7", "#fb923c", "#ffffff"];

export function launchConfetti(count = 90) {
  if (typeof document === "undefined") return;
  const root = document.getElementById("confetti-root");
  if (!root) return;
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const frag = document.createDocumentFragment();
  for (let i = 0; i < count; i++) {
    const piece = document.createElement("span");
    piece.className = "confetti-piece";
    piece.style.left = `${Math.random() * 100}vw`;
    piece.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    piece.style.animationDelay = `${Math.random() * 0.6}s`;
    piece.style.animationDuration = `${1.8 + Math.random() * 1.4}s`;
    piece.style.transform = `rotate(${Math.random() * 360}deg)`;
    if (Math.random() > 0.6) piece.style.borderRadius = "50%";
    frag.appendChild(piece);
    setTimeout(() => piece.remove(), 3800);
  }
  root.appendChild(frag);
}
