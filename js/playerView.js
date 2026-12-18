/**
 * Mobilvy (Player Controller) som öppnas i spelarnas mobiler när de skannar QR-koden.
 * Kräver inget lösenord – mobilen kopplar direkt upp mot det upplåsta rummet på datorn!
 */

import { PHASES } from "./game.js";
import { renderAvatarHtml, formatRemainingSeconds } from "./hostView.js";

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export const QUICK_EMOJIS = [
  { emoji: "🦊", bg: "#ea580c" },
  { emoji: "🦉", bg: "#4f46e5" },
  { emoji: "🐺", bg: "#0284c7" },
  { emoji: "🦁", bg: "#ca8a04" },
  { emoji: "🐙", bg: "#db2777" },
  { emoji: "🐉", bg: "#059669" }
];

export function renderPlayerScreen({
  roomCode,
  connected,
  registered,
  editingProfile,
  draftName,
  draftAvatar,
  cameraOpen,
  viewState,
  pendingBusy,
  playerFeedback,
  sandboxResult,
  hideSecretWord,
  pickedWordDraft
}) {
  const me = viewState?.me ? { ...viewState.me, avatar: draftAvatar } : null;
  const headerBar = `
    <header class="mobile-topbar">
      <div class="mobile-brand">
        <span class="mobile-qmark">?</span>
        <strong>GISSA ORDET</strong>
      </div>
      <div class="mobile-conn-pill ${connected ? "is-online" : "is-connecting"}">
        <span class="conn-dot"></span>
        <span>${connected ? `Synkad · Rum ${esc(roomCode)}` : `Ansluter ${esc(roomCode)}...`}</span>
      </div>
    </header>
  `;

  const feedbackBanner = playerFeedback
    ? `
      <div class="mobile-alert ${playerFeedback.type === "error" ? "is-error" : "is-info"}">
        <span>${esc(playerFeedback.text)}</span>
        <button class="btn-close" data-action="dismiss-feedback">✕</button>
      </div>
    `
    : "";

  let bodyHtml = "";
  if (!registered || editingProfile || !viewState) {
    bodyHtml = renderRegistrationCard({
      roomCode,
      connected,
      draftName,
      draftAvatar,
      cameraOpen,
      isUpdate: Boolean(registered && editingProfile)
    });
  } else {
    bodyHtml = renderActiveGameMobile({
      viewState,
      me,
      pendingBusy,
      sandboxResult,
      hideSecretWord,
      pickedWordDraft
    });
  }

  return `
    <div class="mobile-shell">
      ${headerBar}
      ${feedbackBanner}
      <main class="mobile-main">
        ${bodyHtml}
      </main>
    </div>
  `;
}

function renderRegistrationCard({
  roomCode,
  connected,
  draftName,
  draftAvatar,
  cameraOpen,
  isUpdate
}) {
  return `
    <section class="glass-card mobile-card">
      <div class="card-eyebrow">RUM ${esc(roomCode)} · SPELARPROFIL</div>
      <h2>${isUpdate ? "Uppdatera din profil" : "Gå med i spelet"}</h2>
      <p class="mobile-sub">
        Skriv ditt namn och ta en selfie med mobilkameran som din avatar på datorskärmen!
      </p>

      <div class="selfie-stage">
        <div class="selfie-circle-frame ${cameraOpen ? "is-live" : ""}">
          ${
            cameraOpen
              ? `<video id="selfie-video" autoplay playsinline muted class="selfie-video"></video>`
              : draftAvatar
                ? `<img src="${esc(draftAvatar)}" alt="Din avatar" class="selfie-preview-img"/>`
                : `<div class="selfie-placeholder">📸<span>Ta en selfie</span></div>`
          }
        </div>

        <div class="selfie-controls">
          ${
            cameraOpen
              ? `
                <button type="button" class="btn btn-primary btn-sm" data-action="capture-selfie">
                  📸 Ta bild nu
                </button>
                <button type="button" class="btn btn-ghost btn-sm" data-action="stop-camera">
                  Avbryt
                </button>
              `
              : `
                <button type="button" class="btn btn-secondary btn-sm" data-action="start-camera">
                  📷 ${draftAvatar ? "Ta ny selfie" : "Öppna selfiekamera"}
                </button>
                <label class="btn btn-ghost btn-sm file-upload-label">
                  📁 Systemkamera / bild
                  <input type="file" accept="image/*" capture="user" id="selfie-file-input" hidden/>
                </label>
              `
          }
        </div>

        <div class="quick-emoji-row">
          <span class="emoji-row-label">Eller välj snabbikon:</span>
          <div class="emoji-buttons">
            ${QUICK_EMOJIS.map(
              (item) => `
              <button type="button" class="emoji-pick-btn" data-action="pick-emoji-avatar" data-emoji="${item.emoji}" data-bg="${item.bg}">
                ${item.emoji}
              </button>
            `
            ).join("")}
          </div>
        </div>
      </div>

      <form data-form="register-player" class="mobile-form">
        <div class="form-group">
          <label for="player-name-input">Ditt spelarnamn</label>
          <input
            id="player-name-input"
            name="playerName"
            type="text"
            maxlength="18"
            placeholder="t.ex. Martin"
            value="${esc(draftName || "")}"
            required
          />
        </div>

        <button type="submit" class="btn btn-primary btn-xl btn-block" ${!connected ? "disabled" : ""}>
          ${
            !connected
              ? `Ansluter till rum ${esc(roomCode)} på datorn...`
              : isUpdate
                ? "Spara profil ✓"
                : "Registrera mig i spelet →"
          }
        </button>

        ${
          !connected
            ? `
            <div class="mobile-offline-escape">
              <p class="muted-note" style="margin:0; text-align:center">
                Kontrollera att spelet är upplåst på datorn och att rumskoden uppe på datorskärmen är <strong>${esc(roomCode)}</strong>.
              </p>
              <button type="button" class="btn btn-secondary btn-sm btn-block" data-action="retry-host-connect">
                🔄 Försök ansluta igen
              </button>
            </div>
          `
            : ""
        }

        ${
          isUpdate
            ? `<button type="button" class="btn btn-ghost btn-block" data-action="cancel-edit-profile">Avbryt</button>`
            : ""
        }
      </form>
    </section>
  `;
}

function renderActiveGameMobile({
  viewState,
  me,
  pendingBusy,
  sandboxResult,
  hideSecretWord,
  pickedWordDraft
}) {
  const playerStrip = me
    ? `
      <div class="mobile-me-bar glass-card">
        <div class="me-left">
          ${renderAvatarHtml(me, "avatar-sm")}
          <div>
            <strong class="me-name">${esc(me.name)}</strong>
            <div class="me-stats">${me.score} poäng · 🪙 ${me.tokens} polletter</div>
          </div>
        </div>
        ${
          viewState.phase === PHASES.LOBBY
            ? `<button class="btn btn-ghost btn-xs" data-action="edit-profile">Ändra foto</button>`
            : `<span class="round-chip">Runda ${viewState.round}</span>`
        }
      </div>
    `
    : "";

  let stageCard = "";

  switch (viewState.phase) {
    case PHASES.LOBBY:
      stageCard = `
        <section class="glass-card mobile-card centered-text">
          <div class="big-check-badge">✓</div>
          <h2>Du är med i rum ${esc(viewState.roomCode)}!</h2>
          <p class="mobile-sub">
            Din bild syns nu på datorskärmen. Klicka på <strong>Starta</strong> på datorn när ni är redo (fungerar även om bara du är ansluten – då möter du en synkad AI-motståndare!).
          </p>
        </section>
      `;
      break;

    case PHASES.SANDBOX:
      stageCard = renderMobileSandbox({ sandboxResult, pendingBusy, threshold: viewState.settings.threshold });
      break;

    case PHASES.WORD_SELECTION:
      stageCard = renderMobileWordSelection({ viewState, pickedWordDraft, hideSecretWord });
      break;

    case PHASES.CLUE_STAGE:
    case PHASES.GUESS_STAGE:
    case PHASES.STAGE_FEEDBACK:
    case PHASES.TURN_REVEAL:
      stageCard = renderMobileTurn({ viewState, pendingBusy, hideSecretWord });
      break;

    case PHASES.ROUND_SUMMARY:
      stageCard = `
        <section class="glass-card mobile-card centered-text">
          <div class="card-eyebrow">RUNDA ${viewState.round} KLAR</div>
          <h2>Gör dig redo för 2× Poäng!</h2>
          <p class="mobile-sub">Du har just nu <strong>${me?.score ?? 0} poäng</strong>. Strax kommer 5 nya ord till din mobil!</p>
        </section>
      `;
      break;

    case PHASES.GAME_OVER: {
      const sorted = [...viewState.players].sort((a, b) => b.score - a.score);
      const myRank = sorted.findIndex((p) => p.id === me?.id) + 1;
      stageCard = `
        <section class="glass-card mobile-card centered-text">
          <div class="card-eyebrow">MATCHEN AVSLUTAD</div>
          <h2>${myRank === 1 ? "🏆 Du vann matchen!" : `Du slutade på plats #${myRank}`}</h2>
          <p class="mobile-sub">Slutpoäng: <strong>${me?.score ?? 0} poäng</strong></p>
        </section>
      `;
      break;
    }

    default:
      stageCard = `<section class="glass-card mobile-card"><p>Väntar på nästa steg...</p></section>`;
  }

  return `
    ${playerStrip}
    ${stageCard}
  `;
}

function renderMobileSandbox({ sandboxResult, pendingBusy, threshold }) {
  return `
    <section class="glass-card mobile-card">
      <div class="card-eyebrow">ÖVNINGSLÄGE · SANDBOX</div>
      <h2>Testa AI-likhet (${threshold} %)</h2>
      <p class="mobile-sub">
        Prova valfria svenska ordpar – noden dyker upp direkt på datorskärmen med sitt avstånd och sin RGB-färg!
      </p>

      <form data-form="mobile-sandbox-test" class="mobile-form">
        <div class="form-group">
          <label>Målord (substantiv)</label>
          <input type="text" name="targetWord" placeholder="t.ex. krona" required/>
        </div>
        <div class="form-group">
          <label>Ledtråd (substantiv eller egennamn)</label>
          <input type="text" name="clueWord" placeholder="t.ex. kung eller Stockholm" required/>
        </div>
        <button type="submit" class="btn btn-primary btn-lg btn-block" ${pendingBusy ? "disabled" : ""}>
          ${pendingBusy ? "AI analyserar..." : "Beräkna likhet & färg"}
        </button>
      </form>

      ${
        sandboxResult
          ? `
          <div class="mobile-eval-result" style="border-color:${esc(sandboxResult.color.hex)}">
            <div class="eval-top">
              <span style="display:inline-flex;align-items:center;gap:0.5rem">
                <span class="mini-color-swatch" style="width:16px;height:16px;background:${esc(sandboxResult.color.hex)};box-shadow:0 0 10px ${esc(sandboxResult.color.hex)}"></span>
                ${esc(sandboxResult.hiddenWord)} → <strong>${esc(sandboxResult.clueWord)}</strong>
              </span>
              <strong class="eval-pct">${sandboxResult.similarity.toFixed(1)} %</strong>
            </div>
          </div>
        `
          : ""
      }
    </section>
  `;
}

function renderMobileWordSelection({ viewState, pickedWordDraft, hideSecretWord }) {
  const lockedWord = viewState.mySelectedWord;
  const envelope = viewState.myEnvelope || [];

  if (lockedWord) {
    return `
      <section class="glass-card mobile-card centered-text">
        <div class="card-eyebrow">RUNDA ${viewState.round} · DITT KUVERT</div>
        <h2>Gömt ord låst! ✓</h2>
        <p class="mobile-sub">Håll skärmen dold för de andra spelarna.</p>

        <div class="secret-word-vault">
          <span class="vault-label">DITT GÖMDA ORD:</span>
          <strong class="vault-word">${hideSecretWord ? "••••••••" : esc(lockedWord.toUpperCase())}</strong>
          <button type="button" class="btn btn-ghost btn-xs" data-action="toggle-secret-visibility">
            ${hideSecretWord ? "👁 Visa" : "🙈 Dölj"}
          </button>
        </div>

        <p class="muted-note">Väntar på att övriga spelare ska välja sitt ord...</p>
      </section>
    `;
  }

  return `
    <section class="glass-card mobile-card">
      <div class="card-eyebrow">RUNDA ${viewState.round} · VÄLJ 1 AV 5 ORD</div>
      <h2>Välj ditt Gömda Ord</h2>
      <p class="mobile-sub">
        Välj det substantiv du vill gömma i denna runda (du kommer tvingas ge ledtrådar som når minst <strong>${viewState.settings.threshold} %</strong>)!
      </p>

      <div class="envelope-words-list">
        ${envelope
          .map((w) => {
            const active = pickedWordDraft === w;
            return `
              <button
                type="button"
                class="envelope-word-btn ${active ? "is-selected" : ""}"
                data-action="pick-envelope-word"
                data-word="${esc(w)}"
              >
                <span class="env-word-text">${esc(w.toUpperCase())}</span>
                <span class="env-word-check">${active ? "Valt ✓" : "Välj"}</span>
              </button>
            `;
          })
          .join("")}
      </div>

      <button
        type="button"
        class="btn btn-primary btn-xl btn-block"
        data-action="confirm-envelope-word"
        ${pickedWordDraft ? "" : "disabled"}
      >
        Lås in "${esc((pickedWordDraft || "...").toUpperCase())}" →
      </button>
    </section>
  `;
}

function renderMobileTurn({ viewState, pendingBusy, hideSecretWord }) {
  const turn = viewState.turn;
  if (!turn) return "";

  const timerStr = formatRemainingSeconds(viewState.phaseDeadline);
  const timerBadge =
    timerStr !== null
      ? `<div class="mobile-timer-bar" data-deadline="${viewState.phaseDeadline}">⏱ Tid kvar: <strong data-timer-text>${timerStr}</strong></div>`
      : "";

  if (viewState.phase === PHASES.TURN_REVEAL) {
    const res = turn.result;
    const solved = res?.outcome === "SOLVED";
    return `
      <section class="glass-card mobile-card centered-text">
        <div class="card-eyebrow">TUREN AVSLUTAD</div>
        <h2>${solved ? `Ordet knäcktes i Steg ${res.stageSolved}!` : `${esc(turn.questionerName)} överlevde alla 3 steg!`}</h2>
        <div class="secret-word-vault">
          <span class="vault-label">DET GÖMDA ORDET VAR:</span>
          <strong class="vault-word">${esc((turn.hiddenWord || "").toUpperCase())}</strong>
        </div>
        <p class="mobile-sub">Se noderna och poängen på datorskärmen!</p>
      </section>
    `;
  }

  if (turn.isQuestioner) {
    return renderQuestionerConsole({ viewState, turn, timerBadge, pendingBusy, hideSecretWord });
  }

  return renderGuesserConsole({ viewState, turn, timerBadge, pendingBusy });
}

function renderQuestionerConsole({ viewState, turn, timerBadge, pendingBusy, hideSecretWord }) {
  const threshold = viewState.settings.threshold;

  return `
    <section class="glass-card mobile-card">
      <div class="role-banner role-questioner">DU ÄR ORDGIVARE · STEG ${turn.stage} AV 3</div>
      ${timerBadge}

      <div class="secret-word-vault compact">
        <div>
          <span class="vault-label">DITT GÖMDA ORD:</span>
          <strong class="vault-word">${hideSecretWord ? "••••••••" : esc((turn.hiddenWord || "").toUpperCase())}</strong>
        </div>
        <button type="button" class="btn btn-ghost btn-xs" data-action="toggle-secret-visibility">
          ${hideSecretWord ? "👁 Visa" : "🙈 Dölj"}
        </button>
      </div>

      ${
        viewState.phase === PHASES.CLUE_STAGE
          ? `
          <p class="mobile-sub">
            Skriv ett substantiv (eller egennamn) som når minst <strong>${threshold} %</strong> association utan att göra ordet för uppenbart!
            (Försök <strong>${turn.attemptCount} / ${viewState.settings.maxAttempts}</strong>)
          </p>

          <form data-form="submit-clue" class="mobile-form">
            <div class="form-group">
              <input
                type="text"
                name="clueWord"
                placeholder="Skriv ett ledtrådsord..."
                autocomplete="off"
                autocapitalize="off"
                required
              />
            </div>
            <button type="submit" class="btn btn-primary btn-xl btn-block" ${pendingBusy ? "disabled" : ""}>
              ${pendingBusy ? "Gemini Decision 2 bedömer..." : `Skicka ledtråd (krav ${threshold} %)`}
            </button>
          </form>
        `
          : viewState.phase === PHASES.GUESS_STAGE
            ? `
            <div class="mobile-wait-box">
              <strong>Ledtråd låst: "${esc(turn.lockedClues.at(-1)?.clueWord)}" (${turn.lockedClues.at(-1)?.similarity.toFixed(1)} %)</strong>
              <p>Motståndarna gissar nu... Se noden på datorskärmen!</p>
            </div>
          `
            : `
            <div class="mobile-wait-box">
              <strong>Du överlevde Steg ${turn.stage}!</strong>
              <p>Gör dig redo att ge nästa ledtråd...</p>
            </div>
          `
      }

      ${
        turn.myAttempts && turn.myAttempts.length > 0
          ? `
          <div class="private-attempts-box">
            <h4>Dina försök i Steg ${turn.stage} (endast synliga för dig):</h4>
            ${[...turn.myAttempts]
              .reverse()
              .map(
                (a) => `
                <div class="attempt-item" style="border-left: 5px solid ${esc(a.color.hex)}">
                  <div class="attempt-top" style="margin-bottom:0">
                    <strong style="display:inline-flex;align-items:center;gap:0.45rem">
                      <span class="mini-color-swatch" style="background:${esc(a.color.hex)}"></span>
                      #${a.attemptNumber} ${esc(a.clueWord)}
                    </strong>
                    <span>${a.similarity.toFixed(1)} %</span>
                  </div>
                </div>
              `
              )
              .join("")}
          </div>
        `
          : ""
      }
    </section>
  `;
}

function renderGuesserConsole({ viewState, turn, timerBadge, pendingBusy }) {
  const cluesHtml =
    turn.lockedClues.length > 0
      ? `
        <div class="mobile-clues-list">
          ${turn.lockedClues
            .map(
              (c) => `
              <div class="mobile-clue-pill" style="border-color:${esc(c.color.hex)}">
                <span style="display:inline-flex;align-items:center;gap:0.45rem">
                  <span class="mini-color-swatch" style="width:14px;height:14px;background:${esc(c.color.hex)};box-shadow:0 0 8px ${esc(c.color.hex)}"></span>
                  <span class="mc-stage">STEG ${c.stage}</span>
                </span>
                <strong class="mc-word">${esc(c.clueWord)}</strong>
                <span class="mc-pct">${c.similarity.toFixed(1)} %</span>
              </div>
            `
            )
            .join("")}
        </div>
      `
      : "";

  if (viewState.phase === PHASES.CLUE_STAGE) {
    return `
      <section class="glass-card mobile-card">
        <div class="role-banner role-guesser">GISSARE · STEG ${turn.stage} AV 3</div>
        ${timerBadge}
        <h3>${esc(turn.questionerName)} tar fram en ledtråd...</h3>
        <p class="mobile-sub">
          Titta på frågetecknet på datorskärmen! Så fort en ledtråd låses in kan du gissa här på mobilen.
        </p>
        ${cluesHtml}
      </section>
    `;
  }

  if (viewState.phase === PHASES.STAGE_FEEDBACK) {
    return `
      <section class="glass-card mobile-card centered-text">
        <div class="role-banner role-guesser">INGEN TRÄFF I STEG ${turn.stage}</div>
        <h3>Nästa ledtråd strax!</h3>
        ${cluesHtml}
      </section>
    `;
  }

  if (turn.myStageGuess) {
    return `
      <section class="glass-card mobile-card centered-text">
        <div class="role-banner role-guesser">GISSNING INLÅST ✓</div>
        ${timerBadge}
        ${cluesHtml}
        <div class="locked-guess-summary">
          <span>Du gissade:</span>
          <strong>${turn.myStageGuess.guesses.map(esc).join(" / ")}</strong>
        </div>
        <p class="muted-note">Titta på datorskärmen för resultatet...</p>
      </section>
    `;
  }

  return `
    <section class="glass-card mobile-card">
      <div class="role-banner role-guesser">DIN TUR ATT GISSA · STEG ${turn.stage}</div>
      ${timerBadge}
      ${cluesHtml}

      <form data-form="submit-guess" class="mobile-form">
        <div class="form-group">
          <label>Gissa ${esc(turn.questionerName)}s Gömda Ord</label>
          <input
            type="text"
            name="guess1"
            placeholder="Skriv det gömda substantivet..."
            autocomplete="off"
            autocapitalize="off"
            required
          />
        </div>

        ${
          turn.usedTokenThisTurn
            ? `
            <div class="form-group">
              <label>🪙 Extra gissning #2 (Pollett aktiverad!)</label>
              <input
                type="text"
                name="guess2"
                placeholder="Skriv din andra gissning..."
                autocomplete="off"
                autocapitalize="off"
              />
            </div>
          `
            : turn.canUseToken
              ? `
              <button type="button" class="btn btn-secondary btn-sm btn-block token-btn" data-action="spend-token">
                🪙 Använd 1 Pollett för en extra gissning (${viewState.me?.tokens ?? 0} kvar)
              </button>
            `
              : ""
        }

        <button type="submit" class="btn btn-primary btn-xl btn-block" ${pendingBusy ? "disabled" : ""}>
          Lås in gissning →
        </button>
      </form>
    </section>
  `;
}
