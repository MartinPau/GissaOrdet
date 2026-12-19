/**
 * Storskärmsvy (Host) – Barnvänlig, färgglad och superenkel layout!
 *
 * - Endast 2 tydliga kort i lobbyn (QR-kod + Spelare med stor grön STARTA-knapp).
 * - Under spelet får den stora animerade ?-grafen huvudrollen, och ALLA ord (även <90 %) syns direkt!
 */

import { PHASES, BASE_GUESSER_POINTS, BASE_QUESTIONER_SURVIVE_POINTS } from "./game.js";
import { renderAssociationRadarSvg, renderColorLegendHtml } from "./radar.js";

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderAvatarHtml(player, sizeClass = "avatar-md") {
  if (player?.isBot) {
    return `<div class="player-avatar player-avatar-fallback ${sizeClass}" title="Robot-Kompis">🤖</div>`;
  }
  if (player?.avatar) {
    return `<img src="${esc(player.avatar)}" alt="${esc(player.name)}" class="player-avatar ${sizeClass}"/>`;
  }
  const initials = (player?.name || "?")
    .trim()
    .split(/\s+/)
    .map((s) => s[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return `<div class="player-avatar player-avatar-fallback ${sizeClass}">${esc(initials || "?")}</div>`;
}

export function formatRemainingSeconds(deadlineMs) {
  if (!deadlineMs) return null;
  const rem = Math.max(0, Math.ceil((deadlineMs - Date.now()) / 1000));
  const m = Math.floor(rem / 60);
  const s = rem % 60;
  return m > 0 ? `${m}:${String(s).padStart(2, "0")}` : `${s}s`;
}

export function renderHostScreen({
  state,
  joinUrl,
  qrSvg,
  apiKeyPresent,
  apiStatusText,
  isAnalyzing,
  muted,
  hostError,
  showSettings = false,
  animateNewest = false
}) {
  const topBar = `
    <header class="host-topbar">
      <div class="brand-lockup">
        <div class="brand-mark wobble-slow">?</div>
        <div>
          <h1>🎈 GISSA ORDET!</h1>
        </div>
      </div>

      <div class="topbar-pills">
        <div class="status-pill room-pill" title="Rumskod">
          <span>RUM:</span>
          <strong>${esc(state.roomCode)}</strong>
        </div>
        ${
          state.phase === PHASES.LOBBY
            ? `
            <button class="btn btn-ghost btn-sm" data-action="toggle-settings">
              ⚙️ ${showSettings ? "Stäng inställningar" : "Inställningar"}
            </button>
          `
            : ""
        }
        <button class="btn btn-ghost btn-sm" data-action="open-solo-mode" title="Spela direkt på denna skärm utan mobil">
          🕹️ Spela här
        </button>
        <button class="btn btn-ghost btn-sm" data-action="toggle-mute" title="Ljud på/av">
          ${muted ? "🔇" : "🔊"}
        </button>
      </div>
    </header>
  `;

  const errorBanner = hostError
    ? `<div class="alert-banner alert-error"><span>⚠️ ${esc(hostError)}</span><button class="btn-close" data-action="clear-error">✕</button></div>`
    : "";

  let mainContent = "";
  switch (state.phase) {
    case PHASES.LOBBY:
      mainContent = renderLobbyPhase({ state, joinUrl, qrSvg, apiKeyPresent, apiStatusText, showSettings });
      break;
    case PHASES.SANDBOX:
      mainContent = renderSandboxPhase({ state, isAnalyzing, animateNewest });
      break;
    case PHASES.WORD_SELECTION:
      mainContent = renderWordSelectionPhase({ state });
      break;
    case PHASES.CLUE_STAGE:
    case PHASES.GUESS_STAGE:
    case PHASES.STAGE_FEEDBACK:
    case PHASES.TURN_REVEAL:
      mainContent = renderArenaPhase({ state, isAnalyzing, animateNewest });
      break;
    case PHASES.ROUND_SUMMARY:
      mainContent = renderRoundSummaryPhase({ state });
      break;
    case PHASES.GAME_OVER:
      mainContent = renderGameOverPhase({ state });
      break;
    default:
      mainContent = renderLobbyPhase({ state, joinUrl, qrSvg, apiKeyPresent, apiStatusText, showSettings });
  }

  return `
    <div class="host-shell">
      ${topBar}
      ${errorBanner}
      <main class="host-main">
        ${mainContent}
      </main>
    </div>
  `;
}

function renderLobbyPhase({ state, joinUrl, qrSvg, apiKeyPresent, apiStatusText, showSettings }) {
  const humanPlayers = state.players.filter((p) => !p.isBot);
  const canStart = humanPlayers.length >= 1 && (apiKeyPresent || state.settings.demoMode);

  const playersMarkup =
    humanPlayers.length === 0
      ? `
        <div class="empty-players-box">
          <div class="empty-wave-emoji">📱👋</div>
          <p class="empty-title">Skanna QR-koden för att hoppa in!</p>
          <p class="empty-sub">Ta en rolig selfie eller välj ett djur på mobilen så dyker du upp här!</p>
        </div>
      `
      : `
        <div class="lobby-players-grid">
          ${humanPlayers
            .map(
              (p) => `
              <div class="lobby-player-card pop-in">
                <button class="remove-player-btn" data-action="remove-player" data-player-id="${esc(p.id)}" title="Ta bort">✕</button>
                ${renderAvatarHtml(p, "avatar-lg")}
                <div class="lobby-player-name">${esc(p.name)}</div>
                <div class="lobby-player-tag">Redo! ✨</div>
              </div>
            `
            )
            .join("")}
        </div>
      `;

  const settingsDrawer = showSettings
    ? `
      <section class="glass-card settings-drawer pop-in">
        <div class="settings-drawer-head">
          <h3>⚙️ Spelinställningar</h3>
          <div style="display:flex;gap:0.5rem">
            <button class="btn btn-ghost btn-xs" data-action="open-local-player">+ Testflik</button>
            <button class="btn btn-ghost btn-xs" data-action="copy-join-url">Kopiera länk</button>
            <button class="btn btn-ghost btn-xs" data-action="lock-vault">🔒 Lås</button>
          </div>
        </div>
        <div class="settings-grid-4">
          <div class="form-group">
            <label>Målgräns (%)</label>
            <select data-setting="threshold">
              ${[70, 75, 80, 85, 90, 95]
                .map((v) => `<option value="${v}" ${Number(state.settings.threshold) === v ? "selected" : ""}>${v} %${v === 80 ? " (Standard)" : ""}</option>`)
                .join("")}
            </select>
          </div>
          <div class="form-group">
            <label>Tid för ledtråd</label>
            <select data-setting="clueSeconds">
              ${[60, 90, 120, 180]
                .map((v) => `<option value="${v}" ${Number(state.settings.clueSeconds) === v ? "selected" : ""}>${v} sek</option>`)
                .join("")}
            </select>
          </div>
          <div class="form-group">
            <label>Tid att gissa</label>
            <select data-setting="guessSeconds">
              ${[30, 45, 60, 90]
                .map((v) => `<option value="${v}" ${Number(state.settings.guessSeconds) === v ? "selected" : ""}>${v} sek</option>`)
                .join("")}
            </select>
          </div>
          <div class="form-group">
            <label>Max försök</label>
            <select data-setting="maxAttempts">
              ${[5, 8, 10]
                .map((v) => `<option value="${v}" ${Number(state.settings.maxAttempts) === v ? "selected" : ""}>${v} st</option>`)
                .join("")}
            </select>
          </div>
        </div>
        ${apiStatusText ? `<p class="muted-note" style="margin:0.3rem 0 0">${esc(apiStatusText)}</p>` : ""}
      </section>
    `
    : "";

  return `
    ${settingsDrawer}
    <div class="lobby-simple-grid">
      <!-- Kort 1: Stor tydlig QR-kod -->
      <section class="glass-card qr-hero-card">
        <h2>📱 Gå med i spelet!</h2>
        <p class="simple-sub">Rikta mobilkameran mot koden:</p>
        <div class="qr-frame">
          ${qrSvg || `<div class="qr-loading">Laddar QR...</div>`}
        </div>
        <div class="room-code-banner">
          <span>KOD:</span>
          <strong>${esc(state.roomCode)}</strong>
        </div>
      </section>

      <!-- Kort 2: Spelarna + Stor STARTA-knapp -->
      <section class="glass-card lobby-roster-card">
        <h2>🎉 Spelare (${humanPlayers.length})</h2>
        ${playersMarkup}

        <div class="lobby-start-actions">
          <button class="btn btn-green btn-xxl" data-action="start-round-1" ${canStart ? "" : "disabled"}>
            ${
              humanPlayers.length === 1
                ? "🚀 STARTA (mot Robot-Kompis)!"
                : humanPlayers.length >= 2
                  ? `🚀 STARTA SPELET (${humanPlayers.length} spelare)!`
                  : "🚀 Väntar på minst 1 spelare..."
            }
          </button>
          ${
            canStart
              ? `
              <button class="btn btn-ghost btn-sm" style="align-self:center" data-action="start-sandbox">
                🧪 Prova ord på testkartan först
              </button>
            `
              : ""
          }
        </div>
      </section>
    </div>
  `;
}

function renderSandboxPhase({ state, isAnalyzing, animateNewest }) {
  const recentBubbles = state.sandboxFeed.slice(-8).map((entry) => ({
    clueWord: `${entry.targetWord} → ${entry.clueWord}`,
    similarity: entry.similarity,
    color: entry.color,
    passedThreshold: entry.similarity >= state.settings.threshold
  }));

  return `
    <div class="arena-simple-layout">
      <section class="arena-center">
        <div class="radar-stage-wrap">
          ${renderAssociationRadarSvg({
            clues: recentBubbles,
            threshold: state.settings.threshold,
            revealedWord: null,
            centerSubtitle: "TESTKARTA",
            isAnalyzing,
            animateNewest
          })}
        </div>
        ${renderColorLegendHtml()}
      </section>

      <aside class="glass-card arena-side-panel">
        <h2>🧪 Prova ordpar!</h2>
        <p class="simple-sub">Testa valfria ord i era mobiler eller här nedanför och se vilken färg och plats de får!</p>

        <form class="sandbox-host-form" data-form="host-sandbox-test">
          <div class="form-group">
            <input type="text" name="targetWord" placeholder="Hemligt ord (t.ex. träd)" required/>
          </div>
          <div class="form-group">
            <input type="text" name="clueWord" placeholder="Ledtråd (t.ex. rot)" required/>
          </div>
          <button type="submit" class="btn btn-primary btn-lg btn-block" ${isAnalyzing ? "disabled" : ""}>
            ${isAnalyzing ? "✨ Tänker..." : "Skicka ut på kartan! 🚀"}
          </button>
        </form>

        <hr class="divider"/>
        <button class="btn btn-green btn-xl btn-block" data-action="start-round-1">
          🚀 Starta Runda 1 på riktigt!
        </button>
      </aside>
    </div>
  `;
}

function renderWordSelectionPhase({ state }) {
  const readyCount = state.players.filter((p) => Boolean(state.selectedWords[p.id])).length;
  const allReady = readyCount === state.players.length && state.players.length > 0;

  return `
    <div class="centered-stage-card glass-card pop-in">
      <div class="round-pill-lg">
        🎈 RUNDA ${state.round} AV ${state.settings.totalRounds}
        ${state.round >= 2 ? " · 🔥 DUBBLA POÄNG!" : ""}
      </div>
      <h2>🤫 Välj ett hemligt ord i mobilen!</h2>
      <p class="lead-text">
        Alla har fått <strong>5 roliga ord</strong> på sin mobil. Välj vilket ord du vill gömma!
      </p>

      <div class="selection-status-grid">
        ${state.players
          .map((p) => {
            const done = Boolean(state.selectedWords[p.id]);
            return `
              <div class="selection-player-tile ${done ? "is-ready" : ""}">
                ${renderAvatarHtml(p, "avatar-lg")}
                <div class="tile-name">${esc(p.name)}</div>
                <div class="tile-status">${done ? "✅ Klar!" : "🤔 Väljer..."}</div>
              </div>
            `;
          })
          .join("")}
      </div>

      ${
        allReady
          ? `<button class="btn btn-green btn-xxl" data-action="begin-first-turn">🚀 Kör igång!</button>`
          : `<div class="progress-counter">${readyCount} av ${state.players.length} klara</div>`
      }
    </div>
  `;
}

const BAR_COLORS = [
  "linear-gradient(90deg, #38bdf8 0%, #0ea5e9 100%)",
  "linear-gradient(90deg, #fb7185 0%, #f43f5e 100%)",
  "linear-gradient(90deg, #4ade80 0%, #16a34a 100%)",
  "linear-gradient(90deg, #facc15 0%, #eab308 100%)",
  "linear-gradient(90deg, #c084fc 0%, #9333ea 100%)",
  "linear-gradient(90deg, #fb923c 0%, #ea580c 100%)"
];

export function renderScoreBarChartHtml(players, { highlightPlayerId = null, large = false } = {}) {
  const colorById = new Map();
  players.forEach((p, idx) => {
    colorById.set(p.id, BAR_COLORS[idx % BAR_COLORS.length]);
  });

  const sorted = [...players].sort((a, b) => b.score - a.score);
  const highest = Math.max(0, ...sorted.map((p) => p.score));
  const scaleMax = Math.max(6, Math.ceil(highest / 3) * 3);

  const rowsHtml = sorted
    .map((p) => {
      const pct = Math.min(100, (Math.max(0, p.score) / scaleMax) * 100);
      const isLeader = highest > 0 && p.score === highest;
      const isActive = highlightPlayerId && p.id === highlightPlayerId;
      const barBg = colorById.get(p.id) || BAR_COLORS[0];

      return `
        <div class="score-bar-row ${isActive ? "is-questioner" : ""} ${isLeader ? "is-leader" : ""}">
          <div class="score-bar-meta">
            ${renderAvatarHtml(p, large ? "avatar-md" : "avatar-sm")}
            <span class="score-bar-name">${isLeader ? "👑 " : ""}${esc(p.name)}</span>
          </div>
          <div class="score-bar-track" aria-label="${esc(p.name)}: ${p.score} poäng">
            <div class="score-bar-grid">
              <span></span><span></span><span></span>
            </div>
            <div class="score-bar-fill" style="width:${pct.toFixed(1)}%; background:${barBg}"></div>
          </div>
          <strong class="score-bar-value">${p.score} p</strong>
        </div>
      `;
    })
    .join("");

  return `
    <div class="score-chart ${large ? "is-large" : ""}" role="img" aria-label="Poänggraf">
      ${rowsHtml}
      <div class="score-bar-axis">
        <span></span>
        <div class="score-bar-ticks">
          <span>0</span>
          <span>${Math.round(scaleMax / 2)}</span>
          <span>${scaleMax} p</span>
        </div>
        <span></span>
      </div>
    </div>
  `;
}

function renderArenaPhase({ state, isAnalyzing, animateNewest }) {
  const turn = state.turn;
  const questioner = state.players.find((p) => p.id === turn.questionerId);
  const timerStr = formatRemainingSeconds(state.phaseDeadline);
  const isRevealed = state.phase === PHASES.TURN_REVEAL;

  // ALLA givna ledtrådar (både <90 % och >=90 %!) visas direkt på storskärmens ?-graf!
  const radarClues = turn.allClues || [];

  const starsHtml = [1, 2, 3]
    .map((s) => `<span class="stage-star ${s === turn.stage ? "is-now" : s < turn.stage ? "is-used" : ""}">⭐</span>`)
    .join("");

  return `
    <div class="arena-simple-layout">
      <!-- Stora ?-grafen i centrum! -->
      <section class="arena-center">
        <div class="radar-stage-wrap">
          ${renderAssociationRadarSvg({
            clues: radarClues,
            threshold: state.settings.threshold,
            revealedWord: isRevealed ? turn.hiddenWord : null,
            centerSubtitle: isRevealed ? "SVARET!" : `OMGÅNG ${turn.stage} AV 3`,
            isAnalyzing,
            animateNewest
          })}
        </div>
        ${renderColorLegendHtml()}
      </section>

      <!-- En enda enkel, glad högerpanel -->
      <aside class="arena-side-col">
        <div class="glass-card turn-spotlight-card">
          <div class="round-badge-row">
            <span class="badge-round">🎈 Runda ${state.round}/${state.settings.totalRounds}</span>
            ${turn.multiplier > 1 ? `<span class="badge-mult">🔥 2× POÄNG!</span>` : ""}
            <span class="stars-strip" title="Omgång ${turn.stage} av 3">${starsHtml}</span>
          </div>

          <div class="questioner-spotlight">
            ${renderAvatarHtml(questioner, "avatar-xl")}
            <div>
              <div class="spotlight-role">🤫 GÖMMER ORDET</div>
              <div class="spotlight-name">${esc(questioner?.name || "Spelare")}</div>
            </div>
          </div>

          ${
            timerStr !== null
              ? `
              <div class="timer-display-box ${parseInt(timerStr, 10) <= 10 && !timerStr.includes(":") ? "timer-urgent" : ""}">
                <span class="timer-label">⏱ TID KVAR</span>
                <strong class="timer-value">${timerStr}</strong>
              </div>
            `
              : ""
          }

          ${renderSimpleTurnActionBox(state, questioner, isAnalyzing)}
        </div>

        <!-- Tydlig poänggraf (stapeldiagram) -->
        <div class="glass-card scoreboard-card">
          <div class="scoreboard-title">📊 Poänggraf</div>
          ${renderScoreBarChartHtml(state.players, { highlightPlayerId: turn.questionerId })}
        </div>
      </aside>
    </div>
  `;
}

function renderSimpleTurnActionBox(state, questioner, isAnalyzing) {
  const turn = state.turn;
  const stage = turn.stage;
  const threshold = state.settings.threshold;
  const qName = questioner?.name || "Spelaren";

  // 1. ORD-INMATNING (CLUE_STAGE)
  if (state.phase === PHASES.CLUE_STAGE) {
    const last = turn.lastSubmittedClue;
    return `
      ${
        isAnalyzing
          ? `<div class="fun-status-box is-thinking">✨ Mäter hur nära ordet är...</div>`
          : last && !last.passedThreshold
            ? `
            <div class="fun-status-box is-warm pop-in" style="border-color:${esc(last.color.hex)}">
              <div class="warm-word">"${esc(last.clueWord)}" → <strong>${Math.round(last.similarity)} %</strong></div>
              <div>Nära! Ordet syns nu på kartan – ge ett till som når <strong>${threshold} %</strong>!</div>
            </div>
          `
            : `
            <div class="fun-status-box is-waiting">
              🤔 <strong>${esc(qName)}</strong> skriver en ledtråd i mobilen...<br/>
              <small>Alla försök dyker upp på kartan tills ett ord når ${threshold} %!</small>
            </div>
          `
      }
      <div class="mini-skip-row">
        <small>Försök ${turn.currentAttempts.length} av ${state.settings.maxAttempts}</small>
        <button class="btn-link-subtle" data-action="force-clue-timeout">Hoppa fram →</button>
      </div>
    `;
  }

  // 2. GISSNINGSFAS (GUESS_STAGE)
  if (state.phase === PHASES.GUESS_STAGE) {
    const latestClue = turn.lockedClues.at(-1);
    const guessers = state.players.filter((p) => p.id !== turn.questionerId);
    const subs = turn.guessesByStage[stage] || {};

    return `
      ${
        latestClue
          ? `
          <div class="featured-clue-banner pop-in" style="border-color:${esc(latestClue.color.hex)}">
            <span class="featured-clue-stage">⭐ NY LEDTRÅD (${Math.round(latestClue.similarity)} %)</span>
            <strong class="featured-clue-word">${esc(latestClue.clueWord)}</strong>
          </div>
        `
          : ""
      }
      <div class="fun-guess-prompt">🎯 Gissa det hemliga ordet i mobilen!</div>
      <div class="guesser-status-list">
        ${guessers
          .map((g) => {
            const sub = subs[g.id];
            return `
              <div class="guesser-status-row ${sub ? "is-locked" : ""}">
                ${renderAvatarHtml(g, "avatar-sm")}
                <span class="guesser-name">${esc(g.name)}</span>
                <span class="guesser-badge">${sub ? "✅ Gissat!" : "💭 Klurar..."}</span>
              </div>
            `;
          })
          .join("")}
      </div>
      <div class="mini-skip-row">
        <span></span>
        <button class="btn-link-subtle" data-action="force-guess-resolve">Rätta nu →</button>
      </div>
    `;
  }

  // 3. MELLANSTEG (STAGE_FEEDBACK – ingen gissade rätt ännu!)
  if (state.phase === PHASES.STAGE_FEEDBACK) {
    const fb = turn.lastStageFeedback;
    return `
      <div class="survive-callout pop-in">
        <h3>😅 Ingen gissade rätt!</h3>
        <p><strong>${esc(qName)}</strong> får <strong>+${fb?.survivePts} poäng</strong>! Nu kommer en ny ledtråd!</p>
      </div>

      <div class="wrong-guesses-feed">
        ${(fb?.publicGuesses || [])
          .map(
            (pg) => `
            <div class="public-guess-row">
              ${renderAvatarHtml(pg, "avatar-sm")}
              <div>
                <strong>${esc(pg.playerName)}:</strong>
                ${
                  pg.guesses.length
                    ? pg.guesses.map((g) => `<span class="guess-chip wrong">${esc(g)}</span>`).join(" ")
                    : `<span class="guess-chip muted">hann inte</span>`
                }
              </div>
            </div>
          `
          )
          .join("")}
      </div>

      <button class="btn btn-primary btn-lg btn-block" data-action="advance-next-stage">
        Nästa ledtråd! 🚀
      </button>
    `;
  }

  // 4. AVSLÖJANDE (TURN_REVEAL)
  const res = turn.result;
  const solved = res?.outcome === "SOLVED";

  return `
    <div class="reveal-outcome-box ${solved ? "is-solved" : "is-unsolved"} pop-in">
      <h3>${solved ? "🎉 RÄTT GISSAT!" : `🏆 ${esc(qName)} lurade alla!`}</h3>
      <div class="revealed-word-pill">${esc(turn.hiddenWord.toUpperCase())}</div>
      ${
        solved
          ? res.solvers.length > 1
            ? `<p>${res.solvers.map((s) => `<strong>${esc(s.playerName)}</strong>`).join(" &amp; ")} delar på <strong>${res.totalPool} p</strong> (<strong>+${res.pointsPerSolver} p</strong> var)!</p>`
            : `<p>${res.solvers.map((s) => `<strong>${esc(s.playerName)}</strong>`).join(" &amp; ")} får <strong>+${res.pointsPerSolver} poäng</strong>!</p>`
          : `<p>Ingen knäckte ordet – <strong>+${res.questionerPointsTotal} poäng</strong> till ${esc(qName)}!</p>`
      }
    </div>

    <div class="wrong-guesses-feed compact">
      ${(res?.publicGuesses || [])
        .map(
          (pg) => `
          <div class="public-guess-row">
            ${renderAvatarHtml(pg, "avatar-sm")}
            <div>
              <strong>${esc(pg.playerName)}:</strong>
              ${
                pg.guesses.length
                  ? pg.guesses
                      .map((g) => `<span class="guess-chip ${pg.correct ? "correct" : "wrong"}">${esc(g)}</span>`)
                      .join(" ")
                  : `<span class="guess-chip muted">—</span>`
              }
            </div>
          </div>
        `
        )
        .join("")}
    </div>

    <button class="btn btn-green btn-xl btn-block" data-action="next-turn">
      ${
        state.turnIndex + 1 < state.turnOrder.length
          ? "Nästa spelare! 🚀"
          : state.round < state.settings.totalRounds
            ? "Till Runda 2 (Dubbla poäng!) 🔥"
            : "Se vem som vann! 🏆"
      }
    </button>
  `;
}

function renderRoundSummaryPhase({ state }) {
  return `
    <div class="centered-stage-card glass-card pop-in">
      <div class="round-pill-lg gold">🔥 DAGS FÖR RUNDA 2 · DUBBLA POÄNG!</div>
      <h2>📊 Ställningen hittills</h2>
      <p class="lead-text">Nu blir alla poäng <strong>dubbelt så stora</strong> – allt kan vända!</p>

      <div class="summary-chart-wrap">
        ${renderScoreBarChartHtml(state.players, { large: true })}
      </div>

      <button class="btn btn-green btn-xxl" data-action="start-next-round">
        🚀 Dela ut 5 nya ord!
      </button>
    </div>
  `;
}

function renderGameOverPhase({ state }) {
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  const winner = sorted[0];

  return `
    <div class="centered-stage-card glass-card gameover-card pop-in">
      <div class="round-pill-lg gold">🏆 SPELET ÄR SLUT! 🏆</div>
      ${
        winner
          ? `
          <div class="winner-hero">
            ${renderAvatarHtml(winner, "avatar-xxl")}
            <h2>🎉 ${esc(winner.name)} vann med ${winner.score} poäng!</h2>
          </div>
        `
          : "<h2>Bra spelat!</h2>"
      }

      <div class="summary-chart-wrap">
        ${renderScoreBarChartHtml(state.players, { large: true })}
      </div>

      <div class="gameover-actions">
        <button class="btn btn-green btn-xxl" data-action="play-again-same-players">
          🔄 Spela igen!
        </button>
        <button class="btn btn-ghost btn-lg" data-action="return-to-lobby">
          Till startsidan
        </button>
      </div>
    </div>
  `;
}
