/**
 * Storskärmsvy (Host Terminal) som visas på laptopen/datorn.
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
    return `<div class="player-avatar player-avatar-fallback ${sizeClass}" title="AI-Motståndare">🤖</div>`;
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
  networkStatusText,
  isAnalyzing,
  muted,
  hostError
}) {
  const topBar = `
    <header class="host-topbar">
      <div class="brand-lockup">
        <div class="brand-mark">?</div>
        <div>
          <h1>GISSA ORDET</h1>
          <span class="brand-sub">HIDDEN WORD · GEMINI DECISION 2</span>
        </div>
      </div>

      <div class="topbar-pills">
        <div class="status-pill room-pill" title="Rumskod">
          <span class="pill-label">RUM</span>
          <strong>${esc(state.roomCode)}</strong>
        </div>
        <div class="status-pill">
          <span class="dot-live"></span>
          <span>${esc(networkStatusText || "Realtidssynk redo")}</span>
        </div>
        <div class="status-pill ${apiKeyPresent || state.settings.demoMode ? "pill-ok" : "pill-warn"}">
          <span>${
            apiKeyPresent
              ? "Gemini Decision 2 aktiv"
              : state.settings.demoMode
                ? "Demoläge (utan API-nyckel)"
                : "API-nyckel saknas"
          }</span>
        </div>
        <button class="btn btn-primary btn-sm" data-action="open-solo-mode" title="Testa och spela själv i 1-spelarläget på den här skärmen">
          🕹️ 1-spelarläge
        </button>
        <button class="btn btn-ghost btn-sm" data-action="open-local-player" title="Öppna en mobilvy i en ny flik för att testa eller spela med själv">
          + Öppna spelarflik
        </button>
        <button class="btn btn-ghost btn-sm" data-action="toggle-mute" title="Ljud på/av">
          ${muted ? "🔇 Ljud av" : "🔊 Ljud på"}
        </button>
        <button class="btn btn-ghost btn-sm" data-action="lock-vault" title="Lås spelet med lösenord">
          🔒 Lås
        </button>
      </div>
    </header>
  `;

  const errorBanner = hostError
    ? `<div class="alert-banner alert-error"><span>${esc(hostError)}</span><button class="btn-close" data-action="clear-error">✕</button></div>`
    : "";

  let mainContent = "";
  switch (state.phase) {
    case PHASES.LOBBY:
      mainContent = renderLobbyPhase({ state, joinUrl, qrSvg, apiKeyPresent, apiStatusText });
      break;
    case PHASES.SANDBOX:
      mainContent = renderSandboxPhase({ state, isAnalyzing });
      break;
    case PHASES.WORD_SELECTION:
      mainContent = renderWordSelectionPhase({ state });
      break;
    case PHASES.CLUE_STAGE:
    case PHASES.GUESS_STAGE:
    case PHASES.STAGE_FEEDBACK:
    case PHASES.TURN_REVEAL:
      mainContent = renderArenaPhase({ state, isAnalyzing });
      break;
    case PHASES.ROUND_SUMMARY:
      mainContent = renderRoundSummaryPhase({ state });
      break;
    case PHASES.GAME_OVER:
      mainContent = renderGameOverPhase({ state });
      break;
    default:
      mainContent = renderLobbyPhase({ state, joinUrl, qrSvg, apiKeyPresent, apiStatusText });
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

function renderLobbyPhase({ state, joinUrl, qrSvg, apiKeyPresent, apiStatusText }) {
  const humanPlayers = state.players.filter((p) => !p.isBot);
  const canStart = humanPlayers.length >= 1 && (apiKeyPresent || state.settings.demoMode);

  const playersMarkup =
    state.players.length === 0
      ? `
        <div class="empty-players-box">
          <p class="empty-title">Väntar på spelare...</p>
          <p class="empty-sub">Skanna QR-koden med mobilkameran för att gå med, ta en selfie och registrera ditt namn!</p>
        </div>
      `
      : `
        <div class="lobby-players-grid">
          ${state.players
            .map(
              (p) => `
              <div class="lobby-player-card pop-in">
                <button class="remove-player-btn" data-action="remove-player" data-player-id="${esc(p.id)}" title="Ta bort spelare">✕</button>
                ${renderAvatarHtml(p, "avatar-lg")}
                <div class="lobby-player-name">${esc(p.name)}</div>
                <div class="lobby-player-tag">Ansluten</div>
              </div>
            `
            )
            .join("")}
        </div>
      `;

  return `
    <div class="lobby-layout">
      <!-- Vänster: QR-kod & Anslutning -->
      <section class="glass-card qr-hero-card">
        <div class="card-eyebrow">STEG 1 · ANSLUT MED MOBILEN</div>
        <h2>Skanna för att bli spelare</h2>
        <div class="qr-frame">
          ${qrSvg || `<div class="qr-loading">Genererar QR-kod...</div>`}
        </div>
        <div class="room-code-banner">
          <span>RUMSKOD:</span>
          <strong>${esc(state.roomCode)}</strong>
        </div>
        <div class="join-url-box">
          <input type="text" readonly value="${esc(joinUrl)}" class="join-url-input" aria-label="Anslutningslänk"/>
          <button class="btn btn-secondary btn-sm" data-action="copy-join-url">Kopiera länk</button>
        </div>
      </section>

      <!-- Mitten: Registrerade spelare med kamera-avatarer -->
      <section class="glass-card lobby-roster-card">
        <div class="roster-header">
          <div>
            <div class="card-eyebrow">STEG 2 · SPELARE I LOBBYN</div>
            <h2>Registrerade spelare (${humanPlayers.length})</h2>
          </div>
          <span class="badge-hint">1+ mobiler (1 mobil = möt AI!)</span>
        </div>

        ${playersMarkup}

        <div class="lobby-start-actions">
          <button class="btn btn-primary btn-xl" data-action="start-round-1" ${canStart ? "" : "disabled"}>
            ${
              humanPlayers.length === 1
                ? "Starta med 1 mobil (mot AI-motståndare) →"
                : `Starta Flerspelarmatch (${humanPlayers.length} spelare) →`
            }
          </button>
          <div style="display:flex; gap:0.6rem; flex-wrap:wrap">
            <button class="btn btn-secondary btn-lg" style="flex:1" data-action="start-sandbox" ${canStart ? "" : "disabled"}>
              Övnings-Sandbox
            </button>
            <button class="btn btn-ghost btn-lg" style="flex:1" data-action="open-solo-mode" title="Spela direkt här på datorskärmen utan mobil">
              🕹️ Spela här utan mobil
            </button>
          </div>
          ${
            !canStart
              ? `<p class="start-blocker-hint">
                  ${
                    humanPlayers.length < 1
                      ? "Skanna QR-koden med din mobil (inget lösenord krävs på mobilen!) för att testa med 1 eller flera mobiler."
                      : "Kontrollera att Gemini API-nyckeln är aktiv eller slå på Demoläge."
                  }
                </p>`
              : ""
          }
        </div>
      </section>

      <!-- Höger: Gemini Decision 2 API-nyckel & Spelregler -->
      <section class="glass-card settings-card">
        <div class="card-eyebrow">AI-DOMARE &amp; REGLER</div>
        <h2>Gemini Decision 2</h2>
        <p class="settings-desc">
          Din krypterade API-nyckel låstes upp via lösenordet och hålls enbart i minnet under sessionen.
        </p>

        <div class="form-group">
          <label for="host-api-key-input">Aktiv API-nyckel (valfritt att byta)</label>
          <div class="api-key-row">
            <input id="host-api-key-input" type="password" placeholder="Upplåst via lösenord..." value="${apiKeyPresent ? "••••••••••••••••" : ""}" autocomplete="off"/>
            <button class="btn btn-secondary btn-sm" data-action="test-api-key">Testa AI</button>
          </div>
          ${apiStatusText ? `<div class="api-status-note">${esc(apiStatusText)}</div>` : ""}
        </div>

        <label class="toggle-row">
          <input type="checkbox" data-setting="demoMode" ${state.settings.demoMode ? "checked" : ""}/>
          <span><strong>Demoläge utan API-nyckel</strong> (lokal svensk testdomare)</span>
        </label>

        <hr class="divider"/>

        <div class="settings-grid">
          <div class="form-group">
            <label>AI-gränsvärde (%)</label>
            <select data-setting="threshold">
              ${[85, 88, 90, 92, 95]
                .map(
                  (v) =>
                    `<option value="${v}" ${Number(state.settings.threshold) === v ? "selected" : ""}>${v} % ${v === 90 ? "(Standard)" : v === 95 ? "(TV-serien)" : ""}</option>`
                )
                .join("")}
            </select>
          </div>

          <div class="form-group">
            <label>Tid för ledtråd</label>
            <select data-setting="clueSeconds">
              ${[60, 90, 120, 180, 300]
                .map(
                  (v) =>
                    `<option value="${v}" ${Number(state.settings.clueSeconds) === v ? "selected" : ""}>${v} sek</option>`
                )
                .join("")}
            </select>
          </div>

          <div class="form-group">
            <label>Tid för gissning</label>
            <select data-setting="guessSeconds">
              ${[30, 45, 60, 90]
                .map(
                  (v) =>
                    `<option value="${v}" ${Number(state.settings.guessSeconds) === v ? "selected" : ""}>${v} sek</option>`
                )
                .join("")}
            </select>
          </div>

          <div class="form-group">
            <label>Max försök / steg</label>
            <select data-setting="maxAttempts">
              ${[5, 8, 10]
                .map(
                  (v) =>
                    `<option value="${v}" ${Number(state.settings.maxAttempts) === v ? "selected" : ""}>${v} försök</option>`
                )
                .join("")}
            </select>
          </div>
        </div>

        <div class="mini-rules-box">
          <strong>Så fungerar grafen:</strong>
          <p>Ju närmare <strong>?</strong> bubblan hamnar, desto starkare association. Färgen på bubblan och sträcket blandas steglöst av <strong>Röd</strong> (semantisk/motsats), <strong>Grön</strong> (samförekomst) och <strong>Blå</strong> (relationell struktur).</p>
        </div>
      </section>
    </div>
  `;
}

function renderSandboxPhase({ state, isAnalyzing }) {
  const recentBubbles = state.sandboxFeed.slice(-6).map((entry, i) => ({
    clueWord: `${entry.targetWord} → ${entry.clueWord}`,
    similarity: entry.similarity,
    criteria: entry.criteria,
    color: entry.color,
    labelPrefix: entry.playerName || `TEST ${i + 1}`
  }));

  return `
    <div class="arena-layout">
      <aside class="glass-card arena-sidebar">
        <div class="card-eyebrow">ÖVNINGSLÄGE · SANDBOX</div>
        <h2>Testa AI-domaren</h2>
        <p class="settings-desc">
          Alla spelare kan nu testa valfria svenska ordpar på sina mobiler för att se hur <strong>Gemini Decision 2</strong> bedömer synonymer, motsatser, samförekomst och dubbelbetydelser!
        </p>

        <form class="sandbox-host-form" data-form="host-sandbox-test">
          <div class="form-group">
            <label>Testa målord (substantiv)</label>
            <input type="text" name="targetWord" placeholder="t.ex. träd, krona, hår" required/>
          </div>
          <div class="form-group">
            <label>Testa ledtråd (substantiv/egennamn)</label>
            <input type="text" name="clueWord" placeholder="t.ex. rot, kung, frisörsalong" required/>
          </div>
          <button type="submit" class="btn btn-secondary" ${isAnalyzing ? "disabled" : ""}>
            ${isAnalyzing ? "Analyserar..." : "Testa på storskärmen"}
          </button>
        </form>

        <hr class="divider"/>
        <button class="btn btn-primary btn-lg btn-block" data-action="start-round-1">
          Avsluta övning &amp; Starta Runda 1 →
        </button>
      </aside>

      <section class="arena-center">
        <div class="radar-stage-wrap">
          ${renderAssociationRadarSvg({
            clues: recentBubbles,
            threshold: state.settings.threshold,
            revealedWord: null,
            centerSubtitle: "ÖVNINGSRADAR",
            isAnalyzing
          })}
        </div>
        ${renderColorLegendHtml()}
      </section>

      <aside class="glass-card arena-sidebar">
        <div class="card-eyebrow">SENASTE ORDPAREN</div>
        <h3>Live-logg</h3>
        <div class="sandbox-log-list">
          ${
            state.sandboxFeed.length === 0
              ? `<p class="muted-note">Inga ordpar testade ännu. Prova t.ex. <em>träd → rot</em> (Blå), <em>hår → frisörsalong</em> (Grön) eller <em>vinst → förlust</em> (Röd)!</p>`
              : [...state.sandboxFeed]
                  .reverse()
                  .slice(0, 8)
                  .map(
                    (item) => `
                    <div class="sandbox-log-item" style="border-left: 5px solid ${esc(item.color.hex)}">
                      <div class="sandbox-pair" style="margin-bottom:0">
                        <span style="display:inline-flex;align-items:center;gap:0.45rem">
                          <span class="mini-color-swatch" style="background:${esc(item.color.hex)};box-shadow:0 0 8px ${esc(item.color.hex)}"></span>
                          <strong>${esc(item.targetWord)}</strong> → <strong>${esc(item.clueWord)}</strong>
                        </span>
                        <strong class="sandbox-pct">${item.similarity.toFixed(1)} %</strong>
                      </div>
                    </div>
                  `
                  )
                  .join("")
          }
        </div>
      </aside>
    </div>
  `;
}

function renderWordSelectionPhase({ state }) {
  const readyCount = state.players.filter((p) => Boolean(state.selectedWords[p.id])).length;
  const allReady = readyCount === state.players.length && state.players.length > 0;

  return `
    <div class="centered-stage-card glass-card">
      <div class="round-pill-lg">
        RUNDA ${state.round} AV ${state.settings.totalRounds}
        ${state.round >= 2 ? " · 2× DUBBLA POÄNG!" : ""}
      </div>
      <h2>Välj ert Gömda Ord i mobilen</h2>
      <p class="lead-text">
        Varje spelare har fått ett förseglat kuvert med <strong>5 slumpmässiga svenska substantiv</strong> på sin mobil. Välj 1 ord att gömma för dina motståndare!
      </p>

      <div class="selection-status-grid">
        ${state.players
          .map((p) => {
            const done = Boolean(state.selectedWords[p.id]);
            return `
              <div class="selection-player-tile ${done ? "is-ready" : ""}">
                ${renderAvatarHtml(p, "avatar-lg")}
                <div class="tile-name">${esc(p.name)}</div>
                <div class="tile-status">${done ? "✓ Ord låst" : "Väljer ord..."}</div>
              </div>
            `;
          })
          .join("")}
      </div>

      <div class="selection-footer">
        <div class="progress-counter">${readyCount} av ${state.players.length} spelare klara</div>
        ${
          allReady
            ? `<button class="btn btn-primary btn-xl" data-action="begin-first-turn">Starta Runda ${state.round} →</button>`
            : ""
        }
      </div>
    </div>
  `;
}

function renderArenaPhase({ state, isAnalyzing }) {
  const turn = state.turn;
  const questioner = state.players.find((p) => p.id === turn.questionerId);
  const timerStr = formatRemainingSeconds(state.phaseDeadline);
  const isRevealed = state.phase === PHASES.TURN_REVEAL;

  // Bygg bubblor för radarn: alla låsta ledtrådar (Steg 1..3),
  // plus vid TURN_REVEAL även spökbubblor för ordgivarens underkända <90%-försök så alla får se dem!
  const radarClues = turn.lockedClues.map((c) => ({
    ...c,
    isGhost: false,
    labelPrefix: `STEG ${c.stage}`
  }));

  if (isRevealed && turn.currentAttempts?.length) {
    for (const att of turn.currentAttempts) {
      const alreadyShown = turn.lockedClues.some(
        (lc) => lc.clueWord === att.clueWord && lc.similarity === att.similarity
      );
      if (!alreadyShown) {
        radarClues.push({
          ...att,
          isGhost: true,
          labelPrefix: `FÖRSÖK #${att.attemptNumber}`
        });
      }
    }
  }

  const centerSubtitle = isRevealed
    ? "AVSLÖJAT ORD"
    : `STEG ${turn.stage} AV 3`;

  const sortedPlayers = [...state.players].sort((a, b) => b.score - a.score);

  return `
    <div class="arena-layout">
      <!-- Vänsterkolumn: Aktuell Ordgivare + Poängställning -->
      <aside class="arena-left-col">
        <div class="glass-card turn-profile-card">
          <div class="round-badge-row">
            <span class="badge-round">RUNDA ${state.round}/${state.settings.totalRounds}</span>
            ${turn.multiplier > 1 ? `<span class="badge-mult">2× POÄNG</span>` : ""}
            <span class="badge-stage">STEG ${turn.stage} / 3</span>
          </div>

          <div class="questioner-spotlight">
            ${renderAvatarHtml(questioner, "avatar-xl")}
            <div>
              <div class="spotlight-role">ORDGIVARE</div>
              <div class="spotlight-name">${esc(questioner?.name || "Spelare")}</div>
              <div class="spotlight-pts">Säkrade poäng denna tur: <strong>+${turn.questionerEarnedPoints} p</strong></div>
            </div>
          </div>

          ${
            timerStr !== null
              ? `
              <div class="timer-display-box ${parseInt(timerStr, 10) <= 10 && !timerStr.includes(":") ? "timer-urgent" : ""}">
                <span class="timer-label">${
                  state.phase === PHASES.CLUE_STAGE
                    ? "TID FÖR LEDTRÅD"
                    : state.phase === PHASES.GUESS_STAGE
                      ? "TID ATT GISSA"
                      : "NÄSTA STEG OM"
                }</span>
                <strong class="timer-value">${timerStr}</strong>
              </div>
            `
              : ""
          }

          ${
            state.phase === PHASES.CLUE_STAGE
              ? `
              <div class="attempts-meter">
                <div class="attempts-header">
                  <span>Ledtrådsförsök mot ${state.settings.threshold} %</span>
                  <strong>${turn.currentAttempts.length} / ${state.settings.maxAttempts}</strong>
                </div>
                <div class="attempts-dots">
                  ${Array.from({ length: state.settings.maxAttempts })
                    .map((_, i) => `<span class="att-dot ${i < turn.currentAttempts.length ? "used" : ""}"></span>`)
                    .join("")}
                </div>
              </div>
            `
              : ""
          }
        </div>

        <div class="glass-card scoreboard-card">
          <div class="card-eyebrow">POÄNGSTÄLLNING</div>
          <div class="scoreboard-list">
            ${sortedPlayers
              .map(
                (p, idx) => `
                <div class="score-row ${p.id === turn.questionerId ? "is-questioner" : ""}">
                  <span class="score-rank">${idx + 1}</span>
                  ${renderAvatarHtml(p, "avatar-sm")}
                  <div class="score-name-wrap">
                    <span class="score-name">${esc(p.name)}</span>
                    <span class="score-tokens" title="Polletter för extra gissning">🪙 ${p.tokens}</span>
                  </div>
                  <strong class="score-pts">${p.score} p</strong>
                </div>
              `
              )
              .join("")}
          </div>
        </div>
      </aside>

      <!-- Mitten: Det stora frågetecknet i cirkeln + RGB-bubblor & sträck -->
      <section class="arena-center">
        <div class="radar-stage-wrap">
          ${renderAssociationRadarSvg({
            clues: radarClues,
            threshold: state.settings.threshold,
            revealedWord: isRevealed ? turn.hiddenWord : null,
            centerSubtitle,
            isAnalyzing
          })}
        </div>
        ${renderColorLegendHtml()}
      </section>

      <!-- Högerkolumn: Stegstatus / Gissningar / Avslöjande -->
      <aside class="glass-card arena-right-col">
        ${renderArenaRightPanel(state, isAnalyzing)}
      </aside>
    </div>
  `;
}

function renderArenaRightPanel(state, isAnalyzing) {
  const turn = state.turn;
  const mult = turn.multiplier;
  const stage = turn.stage;

  if (state.phase === PHASES.CLUE_STAGE) {
    const guessPts = BASE_GUESSER_POINTS[stage] * mult;
    const survivePts = BASE_QUESTIONER_SURVIVE_POINTS[stage] * mult;
    return `
      <div class="card-eyebrow">STEG ${stage} · LEDTRÅDSFAS</div>
      <h3>Ordgivaren väljer ledtråd</h3>
      <p class="settings-desc">
        Ordgivaren måste ge ett svenskt substantiv (eller egennamn) som når minst <strong>${state.settings.threshold} %</strong> association hos <strong>Gemini Decision 2</strong>.
      </p>

      ${
        isAnalyzing
          ? `<div class="pulse-status analyzing-box">⚡ Gemini Decision 2 beräknar de tre kriterierna...</div>`
          : turn.lastAttemptPulse
            ? `<div class="pulse-status rejected-box">Försök #${turn.lastAttemptPulse.attemptNumber} nådde inte ${state.settings.threshold} %! Ordgivaren försöker igen...</div>`
            : `<div class="pulse-status waiting-box">Väntar på ordgivarens inmatning i mobilen...</div>`
      }

      <div class="stakes-box">
        <div class="stake-item">
          <span>Om en gissare knäcker ordet nu:</span>
          <strong class="text-emerald">+${guessPts} p</strong>
        </div>
        <div class="stake-item">
          <span>Om ingen knäcker Steg ${stage}:</span>
          <strong class="text-amber">+${survivePts} p till ordgivaren</strong>
        </div>
      </div>

      ${renderLockedCluesSummaryList(turn.lockedClues)}

      <div class="host-override-footer">
        <button class="btn btn-ghost btn-sm" data-action="force-clue-timeout">
          Hoppa fram / Tvinga reservledtråd
        </button>
      </div>
    `;
  }

  if (state.phase === PHASES.GUESS_STAGE) {
    const latestClue = turn.lockedClues.at(-1);
    const guessers = state.players.filter((p) => p.id !== turn.questionerId);
    const subs = turn.guessesByStage[stage] || {};

    return `
      <div class="card-eyebrow">STEG ${stage} · GISSNINGSFAS</div>
      <h3>Gissa det Gömda Ordet!</h3>

      ${
        latestClue
          ? `
          <div class="featured-clue-banner" style="border-color:${esc(latestClue.color.hex)}; box-shadow: 0 0 24px ${esc(latestClue.color.glow)}">
            <span class="featured-clue-stage">LEDTRÅD STEG ${latestClue.stage} ${latestClue.autoFallback ? "(BÄSTA FÖRSÖK)" : ""}</span>
            <strong class="featured-clue-word">${esc(latestClue.clueWord)}</strong>
            <span class="featured-clue-pct">${latestClue.similarity.toFixed(1)} %</span>
          </div>
        `
          : ""
      }

      <div class="guesser-status-list">
        ${guessers
          .map((g) => {
            const sub = subs[g.id];
            return `
              <div class="guesser-status-row ${sub ? "is-locked" : ""}">
                ${renderAvatarHtml(g, "avatar-sm")}
                <span class="guesser-name">${esc(g.name)}</span>
                <span class="guesser-badge">${
                  sub
                    ? `✓ Låst (${sub.guesses.length} ${sub.guesses.length > 1 ? "gissningar" : "gissning"})`
                    : "Tänker..."
                }</span>
              </div>
            `;
          })
          .join("")}
      </div>

      ${renderLockedCluesSummaryList(turn.lockedClues)}

      <div class="host-override-footer">
        <button class="btn btn-ghost btn-sm" data-action="force-guess-resolve">
          Stäng gissningar nu
        </button>
      </div>
    `;
  }

  if (state.phase === PHASES.STAGE_FEEDBACK) {
    const fb = turn.lastStageFeedback;
    return `
      <div class="card-eyebrow">STEG ${fb?.stage} ÖVERLEVT!</div>
      <h3>Ingen gissade rätt!</h3>
      <div class="survive-callout">
        Ordgivaren får <strong>+${fb?.survivePts} poäng</strong> och går vidare till <strong>Steg ${turn.stage + 1}</strong>!
      </div>

      <div class="wrong-guesses-feed">
        <h4>Inskickade gissningar i Steg ${fb?.stage}:</h4>
        ${(fb?.publicGuesses || [])
          .map(
            (pg) => `
            <div class="public-guess-row">
              ${renderAvatarHtml(pg, "avatar-sm")}
              <div>
                <strong>${esc(pg.playerName)}</strong>
                <div class="guess-chips">
                  ${
                    pg.guesses.length
                      ? pg.guesses.map((g) => `<span class="guess-chip wrong">${esc(g)}</span>`).join("")
                      : `<span class="guess-chip muted">Ingen gissning</span>`
                  }
                </div>
              </div>
            </div>
          `
          )
          .join("")}
      </div>

      <button class="btn btn-primary btn-block" data-action="advance-next-stage">
        Starta Steg ${turn.stage + 1} nu →
      </button>
    `;
  }

  // TURN_REVEAL
  const res = turn.result;
  const solved = res?.outcome === "SOLVED";

  return `
    <div class="card-eyebrow">TUREN AVSLUTAD</div>
    <div class="reveal-outcome-box ${solved ? "is-solved" : "is-unsolved"}">
      <h3>${solved ? `Ordet knäcktes i Steg ${res.stageSolved}!` : "Ordgivaren överlevde alla 3 steg!"}</h3>
      <div class="revealed-word-pill">${esc(turn.hiddenWord.toUpperCase())}</div>
      ${
        solved
          ? `<p>${res.solvers.map((s) => `<strong>${esc(s.playerName)}</strong>`).join(", ")} får <strong>+${res.pointsPerSolver} p</strong>!</p>`
          : `<p>Ingen knäckte ordet – ordgivaren kammar hem full pott (<strong>+${res.questionerPointsTotal} p</strong>)!</p>`
      }
    </div>

    <h4>Alla givna ledtrådar:</h4>
    <div class="reveal-clues-breakdown">
      ${turn.lockedClues
        .map(
          (c) => `
          <div class="breakdown-card" style="border-left: 5px solid ${esc(c.color.hex)}">
            <div class="breakdown-top" style="margin-bottom:0">
              <strong style="display:inline-flex;align-items:center;gap:0.45rem">
                <span class="mini-color-swatch" style="background:${esc(c.color.hex)};box-shadow:0 0 8px ${esc(c.color.hex)}"></span>
                Steg ${c.stage}: ${esc(c.clueWord)}
              </strong>
              <strong>${c.similarity.toFixed(1)} %</strong>
            </div>
          </div>
        `
        )
        .join("")}
    </div>

    <h4>Sista stegets gissningar:</h4>
    <div class="wrong-guesses-feed compact">
      ${(res?.publicGuesses || [])
        .map(
          (pg) => `
          <div class="public-guess-row">
            ${renderAvatarHtml(pg, "avatar-sm")}
            <div>
              <strong>${esc(pg.playerName)}</strong>
              <div class="guess-chips">
                ${
                  pg.guesses.length
                    ? pg.guesses
                        .map(
                          (g) =>
                            `<span class="guess-chip ${pg.correct ? "correct" : "wrong"}">${esc(g)}</span>`
                        )
                        .join("")
                    : `<span class="guess-chip muted">—</span>`
                }
              </div>
            </div>
          </div>
        `
        )
        .join("")}
    </div>

    <button class="btn btn-primary btn-lg btn-block" data-action="next-turn">
      ${
        state.turnIndex + 1 < state.turnOrder.length
          ? "Nästa spelares tur →"
          : state.round < state.settings.totalRounds
            ? "Visa ställning inför Runda 2 →"
            : "Visa slutresultat & vinnare 🏆"
      }
    </button>
  `;
}

function renderLockedCluesSummaryList(lockedClues) {
  if (!lockedClues || lockedClues.length === 0) return "";
  return `
    <div class="locked-clues-mini-list">
      <h4>Låsta ledtrådar denna tur:</h4>
      ${lockedClues
        .map(
          (c) => `
          <div class="locked-mini-row">
            <span class="mini-color-swatch" style="background:${esc(c.color.hex)}"></span>
            <span>Steg ${c.stage}: <strong>${esc(c.clueWord)}</strong></span>
            <strong>${c.similarity.toFixed(1)} %</strong>
          </div>
        `
        )
        .join("")}
    </div>
  `;
}

function renderRoundSummaryPhase({ state }) {
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  return `
    <div class="centered-stage-card glass-card">
      <div class="round-pill-lg">RUNDA ${state.round} AVSLUTAD</div>
      <h2>Ställning inför Runda ${state.round + 1} (2× Dubbla Poäng!)</h2>
      <p class="lead-text">
        I nästa runda fördubblas alla poäng – både för tidiga gissningar och för ordgivare som överlever! Alla är fortfarande med i matchen.
      </p>

      <div class="standings-podium-list">
        ${sorted
          .map(
            (p, i) => `
            <div class="standing-card">
              <span class="standing-pos">#${i + 1}</span>
              ${renderAvatarHtml(p, "avatar-md")}
              <span class="standing-name">${esc(p.name)}</span>
              <span class="standing-tokens">🪙 ${p.tokens} polletter</span>
              <strong class="standing-score">${p.score} poäng</strong>
            </div>
          `
          )
          .join("")}
      </div>

      <button class="btn btn-primary btn-xl" data-action="start-next-round">
        Dela ut 5 nya ord för Runda ${state.round + 1} →
      </button>
    </div>
  `;
}

function renderGameOverPhase({ state }) {
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  const winner = sorted[0];

  return `
    <div class="centered-stage-card glass-card gameover-card">
      <div class="round-pill-lg gold">SLUTRESULTAT · GISSA ORDET</div>
      ${
        winner
          ? `
          <div class="winner-hero">
            ${renderAvatarHtml(winner, "avatar-xxl")}
            <h2>🏆 ${esc(winner.name)} vinner med ${winner.score} poäng!</h2>
          </div>
        `
          : "<h2>Matchen är slut!</h2>"
      }

      <div class="standings-podium-list">
        ${sorted
          .map(
            (p, i) => `
            <div class="standing-card ${i === 0 ? "is-winner" : ""}">
              <span class="standing-pos">#${i + 1}</span>
              ${renderAvatarHtml(p, "avatar-md")}
              <span class="standing-name">${esc(p.name)}</span>
              <strong class="standing-score">${p.score} poäng</strong>
            </div>
          `
          )
          .join("")}
      </div>

      <div class="gameover-actions">
        <button class="btn btn-primary btn-xl" data-action="play-again-same-players">
          Spela en ny match med samma spelare
        </button>
        <button class="btn btn-secondary btn-lg" data-action="return-to-lobby">
          Tillbaka till Lobbyn
        </button>
      </div>
    </div>
  `;
}
