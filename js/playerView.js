/**
 * Mobilvy (Player Controller) – Barnvänlig, färgglad, enkel och tydlig!
 * Visar alla ledtrådsord (även <90 %) så att spelarna enkelt kan se dem både på skärmen och i mobilen.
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
  { emoji: "🦊", bg: "#f97316" },
  { emoji: "🐼", bg: "#6366f1" },
  { emoji: "🦁", bg: "#eab308" },
  { emoji: "🐸", bg: "#22c55e" },
  { emoji: "🦄", bg: "#ec4899" },
  { emoji: "🐙", bg: "#06b6d4" }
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
        <strong>🎈 GISSA ORDET</strong>
      </div>
      <div class="mobile-conn-pill ${connected ? "is-online" : "is-connecting"}">
        <span class="conn-dot"></span>
        <span>${connected ? `Rum ${esc(roomCode)}` : `Kopplar upp...`}</span>
      </div>
    </header>
  `;

  const feedbackBanner = playerFeedback
    ? `
      <div class="mobile-alert ${playerFeedback.type === "error" ? "is-error" : "is-info"} pop-in">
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
    <section class="glass-card mobile-card pop-in">
      <h2 style="text-align:center">${isUpdate ? "🎨 Byt bild eller namn" : "👋 Vem spelar?"}</h2>

      <div class="selfie-stage">
        <div class="selfie-circle-frame ${cameraOpen ? "is-live" : ""}">
          ${
            cameraOpen
              ? `<video id="selfie-video" autoplay playsinline muted class="selfie-video"></video>`
              : draftAvatar
                ? `<img src="${esc(draftAvatar)}" alt="Din bild" class="selfie-preview-img"/>`
                : `<div class="selfie-placeholder">📸<span>Ta en bild!</span></div>`
          }
        </div>

        <div class="selfie-controls">
          ${
            cameraOpen
              ? `
                <button type="button" class="btn btn-green btn-sm" data-action="capture-selfie">
                  📸 Ta bild!
                </button>
                <button type="button" class="btn btn-ghost btn-sm" data-action="stop-camera">
                  Avbryt
                </button>
              `
              : `
                <button type="button" class="btn btn-secondary btn-sm" data-action="start-camera">
                  📷 Ta selfie
                </button>
                <label class="btn btn-ghost btn-sm file-upload-label">
                  📁 Välj foto
                  <input type="file" accept="image/*" capture="user" id="selfie-file-input" hidden/>
                </label>
              `
          }
        </div>

        <div class="quick-emoji-row">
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
          <label for="player-name-input">Vad heter du?</label>
          <input
            id="player-name-input"
            name="playerName"
            type="text"
            maxlength="18"
            placeholder="Skriv ditt namn..."
            value="${esc(draftName || "")}"
            required
          />
        </div>

        <button type="submit" class="btn btn-green btn-xl btn-block" ${!connected ? "disabled" : ""}>
          ${
            !connected
              ? `Kopplar upp mot rum ${esc(roomCode)}...`
              : isUpdate
                ? "Spara! ✅"
                : "JAG ÄR REDO! 🚀"
          }
        </button>

        ${
          !connected
            ? `
            <div class="mobile-offline-escape">
              <button type="button" class="btn btn-secondary btn-sm btn-block" data-action="retry-host-connect">
                🔄 Försök igen
              </button>
            </div>
          `
            : ""
        }

        ${
          isUpdate
            ? `<button type="button" class="btn btn-ghost btn-block" style="margin-top:0.5rem" data-action="cancel-edit-profile">Avbryt</button>`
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
            <div class="me-stats">🏆 ${me.score} p · 🪙 ${me.tokens} extra</div>
          </div>
        </div>
        ${
          viewState.phase === PHASES.LOBBY
            ? `<button class="btn btn-ghost btn-xs" data-action="edit-profile">🎨 Byt bild</button>`
            : `<span class="round-chip">Runda ${viewState.round}</span>`
        }
      </div>
    `
    : "";

  let stageCard = "";

  switch (viewState.phase) {
    case PHASES.LOBBY:
      stageCard = `
        <section class="glass-card mobile-card centered-text pop-in">
          <div class="big-check-badge">🎉</div>
          <h2>Du är med!</h2>
          <p class="mobile-sub">
            Titta på datorskärmen – nu väntar vi bara på att trycka på <strong>STARTA</strong>!
          </p>
        </section>
      `;
      break;

    case PHASES.SANDBOX:
      stageCard = renderMobileSandbox({ sandboxResult, pendingBusy });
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
        <section class="glass-card mobile-card centered-text pop-in">
          <h2>🔥 Dags för Dubbla Poäng!</h2>
          <p class="mobile-sub">Du har <strong>${me?.score ?? 0} poäng</strong>. Strax får du 5 nya ord!</p>
        </section>
      `;
      break;

    case PHASES.GAME_OVER: {
      const sorted = [...viewState.players].sort((a, b) => b.score - a.score);
      const myRank = sorted.findIndex((p) => p.id === me?.id) + 1;
      stageCard = `
        <section class="glass-card mobile-card centered-text pop-in">
          <h2>${myRank === 1 ? "🏆 DU VANN!" : `🎉 Plats #${myRank}!`}</h2>
          <p class="mobile-sub">Du fick totalt <strong>${me?.score ?? 0} poäng</strong>!</p>
        </section>
      `;
      break;
    }

    default:
      stageCard = `<section class="glass-card mobile-card"><p>Väntar...</p></section>`;
  }

  return `
    ${playerStrip}
    ${stageCard}
  `;
}

function renderMobileSandbox({ sandboxResult, pendingBusy }) {
  return `
    <section class="glass-card mobile-card pop-in">
      <h2>🧪 Testa ord på kartan!</h2>
      <form data-form="mobile-sandbox-test" class="mobile-form">
        <div class="form-group">
          <input type="text" name="targetWord" placeholder="Hemligt ord (t.ex. krona)" required/>
        </div>
        <div class="form-group">
          <input type="text" name="clueWord" placeholder="Ledtråd (t.ex. kung)" required/>
        </div>
        <button type="submit" class="btn btn-primary btn-xl btn-block" ${pendingBusy ? "disabled" : ""}>
          ${pendingBusy ? "✨ Mäter..." : "Skicka till skärmen! 🚀"}
        </button>
      </form>

      ${
        sandboxResult
          ? `
          <div class="mobile-eval-result pop-in" style="border-color:${esc(sandboxResult.color.hex)}">
            <div class="eval-top">
              <span style="display:inline-flex;align-items:center;gap:0.5rem">
                <span class="mini-color-swatch" style="width:18px;height:18px;background:${esc(sandboxResult.color.hex)}"></span>
                ${esc(sandboxResult.hiddenWord)} → <strong>${esc(sandboxResult.clueWord)}</strong>
              </span>
              <strong class="eval-pct">${Math.round(sandboxResult.similarity)} %</strong>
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
      <section class="glass-card mobile-card centered-text pop-in">
        <h2>🤫 Ordet är gömt!</h2>
        <p class="mobile-sub">Visa inte din skärm för de andra!</p>

        <div class="secret-word-vault">
          <span class="vault-label">DITT HEMLIGA ORD</span>
          <strong class="vault-word">${hideSecretWord ? "🙈 ••••••" : esc(lockedWord.toUpperCase())}</strong>
          <button type="button" class="btn btn-ghost btn-xs" data-action="toggle-secret-visibility">
            ${hideSecretWord ? "👁 Visa" : "🙈 Göm"}
          </button>
        </div>

        <p class="muted-note">Väntar på att alla blir klara...</p>
      </section>
    `;
  }

  return `
    <section class="glass-card mobile-card pop-in">
      <h2>🤫 Välj 1 hemligt ord!</h2>
      <p class="mobile-sub">Tryck på det ord du vill gömma för de andra:</p>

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
                <span class="env-word-check">${active ? "✅" : "👉"}</span>
              </button>
            `;
          })
          .join("")}
      </div>

      <button
        type="button"
        class="btn btn-green btn-xl btn-block"
        data-action="confirm-envelope-word"
        ${pickedWordDraft ? "" : "disabled"}
      >
        🔒 Göm "${esc((pickedWordDraft || "...").toUpperCase())}"!
      </button>
    </section>
  `;
}

function renderAllCluesPillsHtml(allClues = []) {
  if (!allClues || allClues.length === 0) return "";
  return `
    <div class="mobile-clues-list">
      ${[...allClues]
        .reverse()
        .map(
          (c) => `
          <div class="mobile-clue-pill" style="border-color:${esc(c.color.hex)}">
            <span style="display:inline-flex;align-items:center;gap:0.45rem">
              <span class="mini-color-swatch" style="width:15px;height:15px;background:${esc(c.color.hex)}"></span>
              <strong class="mc-word">${esc(c.clueWord)}</strong>
            </span>
            <span class="mc-pct">${c.passedThreshold ? "⭐ " : ""}${Math.round(c.similarity)} %</span>
          </div>
        `
        )
        .join("")}
    </div>
  `;
}

function renderMobileTurn({ viewState, pendingBusy, hideSecretWord }) {
  const turn = viewState.turn;
  if (!turn) return "";

  const timerStr = formatRemainingSeconds(viewState.phaseDeadline);
  const timerBadge =
    timerStr !== null
      ? `<div class="mobile-timer-bar" data-deadline="${viewState.phaseDeadline}">⏱ <strong data-timer-text>${timerStr}</strong></div>`
      : "";

  if (viewState.phase === PHASES.TURN_REVEAL) {
    const res = turn.result;
    const solved = res?.outcome === "SOLVED";
    return `
      <section class="glass-card mobile-card centered-text pop-in">
        <h2>${solved ? "🎉 Någon gissade rätt!" : `🏆 ${esc(turn.questionerName)} lurade alla!`}</h2>
        <div class="secret-word-vault">
          <span class="vault-label">SVARET VAR</span>
          <strong class="vault-word">${esc((turn.hiddenWord || "").toUpperCase())}</strong>
        </div>
      </section>
    `;
  }

  if (turn.isQuestioner) {
    return renderQuestionerConsole({ viewState, turn, timerBadge, pendingBusy, hideSecretWord });
  }

  return renderGuesserConsole({ viewState, turn, timerBadge, pendingBusy });
}

function renderGuessStatusChipsHtml(guessStatus = []) {
  if (!guessStatus || guessStatus.length === 0) return "";
  return `
    <div class="mobile-status-chips">
      ${guessStatus
        .map(
          (gs) => `
          <span class="status-chip ${gs.done ? "is-done" : "is-pending"}">
            ${gs.done ? "✅" : "💭"} ${esc(gs.name)}
          </span>
        `
        )
        .join("")}
    </div>
  `;
}

function renderQuestionerConsole({ viewState, turn, timerBadge, pendingBusy, hideSecretWord }) {
  const threshold = viewState.settings.threshold;
  const isWaitingForGuesses = viewState.phase === PHASES.GUESS_STAGE;
  const isFeedback = viewState.phase === PHASES.STAGE_FEEDBACK;
  const pendingNames = (turn.guessStatus || [])
    .filter((g) => !g.done)
    .map((g) => g.name);

  if (isWaitingForGuesses) {
    return `
      <section class="glass-card mobile-card mobile-wait-card pop-in">
        <div class="role-banner role-wait">⏳ VÄNTA! DE ANDRA GISSAR</div>
        ${timerBadge}

        <div class="big-action-emoji">🍿</div>
        <h2 style="text-align:center;margin-bottom:0.35rem">Ta det lugnt &amp; vänta!</h2>
        <p class="mobile-sub centered-text">
          ${
            pendingNames.length > 0
              ? `Nu gissar <strong>${pendingNames.map(esc).join(" &amp; ")}</strong> på ditt hemliga ord.`
              : "Alla har gissat – rättar nu..."
          }
        </p>

        ${renderGuessStatusChipsHtml(turn.guessStatus)}

        <div class="secret-word-vault compact" style="margin-top:0.9rem">
          <div>
            <span class="vault-label">DITT HEMLIGA ORD</span>
            <strong class="vault-word">${hideSecretWord ? "🙈 ••••••" : esc((turn.hiddenWord || "").toUpperCase())}</strong>
          </div>
          <button type="button" class="btn btn-ghost btn-xs" data-action="toggle-secret-visibility">
            ${hideSecretWord ? "👁 Visa" : "🙈 Göm"}
          </button>
        </div>

        ${renderAllCluesPillsHtml(turn.allClues)}
      </section>
    `;
  }

  if (isFeedback) {
    return `
      <section class="glass-card mobile-card mobile-wait-card centered-text pop-in">
        <div class="role-banner role-wait">⏳ VÄNTA LITE...</div>
        <div class="big-action-emoji">😅</div>
        <h2>Ingen gissade rätt!</h2>
        <p class="mobile-sub">Bra gömt! Snart får du skriva en ny ledtråd.</p>
        ${renderAllCluesPillsHtml(turn.allClues)}
      </section>
    `;
  }

  return `
    <section class="glass-card mobile-card mobile-active-clue-card pop-in">
      <div class="role-banner role-questioner">✍️ DIN TUR! GE EN LEDTRÅD (${turn.stage}/3)</div>
      ${timerBadge}

      <div class="secret-word-vault compact">
        <div>
          <span class="vault-label">DITT HEMLIGA ORD</span>
          <strong class="vault-word">${hideSecretWord ? "🙈 ••••••" : esc((turn.hiddenWord || "").toUpperCase())}</strong>
        </div>
        <button type="button" class="btn btn-ghost btn-xs" data-action="toggle-secret-visibility">
          ${hideSecretWord ? "👁 Visa" : "🙈 Göm"}
        </button>
      </div>

      <p class="mobile-sub">
        Skriv ett ord som hör ihop med ditt ord! Alla dina ord syns på skärmen tills du når <strong>${threshold} %</strong>!
      </p>

      <form data-form="submit-clue" class="mobile-form">
        <div class="form-group">
          <input
            type="text"
            name="clueWord"
            placeholder="Skriv en ledtråd..."
            autocomplete="off"
            autocapitalize="off"
            required
          />
        </div>
        <button type="submit" class="btn btn-green btn-xl btn-block" ${pendingBusy ? "disabled" : ""}>
          ${pendingBusy ? "✨ Mäter..." : "SKICKA LEDTRÅD! 🚀"}
        </button>
      </form>

      ${renderAllCluesPillsHtml(turn.allClues)}
    </section>
  `;
}

function renderGuesserConsole({ viewState, turn, timerBadge, pendingBusy }) {
  const cluesHtml = renderAllCluesPillsHtml(turn.allClues);
  const pendingNames = (turn.guessStatus || [])
    .filter((g) => !g.done)
    .map((g) => g.name);

  if (viewState.phase === PHASES.CLUE_STAGE) {
    return `
      <section class="glass-card mobile-card mobile-wait-card centered-text pop-in">
        <div class="role-banner role-wait">⏳ VÄNTA! ${esc(turn.questionerName.toUpperCase())} SKRIVER</div>
        ${timerBadge}
        <div class="big-action-emoji">👀</div>
        <h3>Titta på skärmen!</h3>
        <p class="mobile-sub">
          <strong>${esc(turn.questionerName)}</strong> ger ledtrådar. Så fort ett ord når <strong>⭐ ${viewState.settings.threshold} %</strong> är det din tur att gissa!
        </p>
        ${cluesHtml}
      </section>
    `;
  }

  if (viewState.phase === PHASES.STAGE_FEEDBACK) {
    return `
      <section class="glass-card mobile-card mobile-wait-card centered-text pop-in">
        <div class="role-banner role-wait">⏳ VÄNTA LITE...</div>
        <div class="big-action-emoji">😅</div>
        <h3>Ingen träff! Ny ledtråd kommer snart...</h3>
        ${cluesHtml}
      </section>
    `;
  }

  if (turn.myStageGuess) {
    return `
      <section class="glass-card mobile-card mobile-wait-card centered-text pop-in">
        <div class="role-banner role-wait">⏳ VÄNTA! DU HAR GISSAT</div>
        <div class="big-check-badge">✅</div>
        <h3>Din gissning är skickad!</h3>
        <div class="locked-guess-summary">
          <strong>${turn.myStageGuess.guesses.map(esc).join(" / ")}</strong>
        </div>
        ${
          pendingNames.length > 0
            ? `<p class="mobile-sub" style="margin-top:0.75rem">Väntar på: <strong>${pendingNames.map(esc).join(" &amp; ")}</strong></p>`
            : `<p class="mobile-sub" style="margin-top:0.75rem">Rättar alla gissningar...</p>`
        }
        ${renderGuessStatusChipsHtml(turn.guessStatus)}
        ${cluesHtml}
      </section>
    `;
  }

  return `
    <section class="glass-card mobile-card mobile-active-guess-card pop-in">
      <div class="role-banner role-guesser role-banner-pulse">🎯 DIN TUR ATT GISSA!</div>
      ${timerBadge}
      <p class="mobile-sub centered-text" style="margin-bottom:0.8rem">
        Gissa vilket hemligt ord <strong>${esc(turn.questionerName)}</strong> gömmer!
      </p>

      <form data-form="submit-guess" class="mobile-form">
        <div class="form-group">
          <input
            type="text"
            name="guess1"
            placeholder="Vad tror du ordet är?"
            autocomplete="off"
            autocapitalize="off"
            required
          />
        </div>

        ${
          turn.usedTokenThisTurn
            ? `
            <div class="form-group">
              <input
                type="text"
                name="guess2"
                placeholder="🪙 Din extra gissning..."
                autocomplete="off"
                autocapitalize="off"
              />
            </div>
          `
            : turn.canUseToken
              ? `
              <button type="button" class="btn btn-secondary btn-sm btn-block token-btn" data-action="spend-token">
                🪙 Använd 1 extragissning (${viewState.me?.tokens ?? 0} kvar)
              </button>
            `
              : ""
        }

        <button type="submit" class="btn btn-green btn-xl btn-block" ${pendingBusy ? "disabled" : ""}>
          SKICKA GISSNING! 🎯
        </button>
      </form>

      ${cluesHtml}
    </section>
  `;
}
