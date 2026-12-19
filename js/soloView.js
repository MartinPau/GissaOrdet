/**
 * Lösenordsskärm, Lägesväljare & 1-spelarläge – i samma glada, barnvänliga stil!
 */

import { renderAssociationRadarSvg, renderColorLegendHtml } from "./radar.js";

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderPasswordGateScreen({ errorText = null, unlocking = false } = {}) {
  return `
    <div class="gate-shell">
      <section class="glass-card gate-card pop-in">
        <div class="gate-emblem wobble-slow">?</div>
        <h1>🎈 GISSA ORDET!</h1>
        <p class="gate-desc">Skriv lösenordet för att öppna spelet på datorn:</p>

        ${
          errorText
            ? `<div class="mobile-alert is-error" style="margin-bottom:0.9rem"><span>${esc(errorText)}</span></div>`
            : ""
        }

        <form data-form="unlock-vault" class="gate-form">
          <div class="form-group">
            <input
              id="vault-password-input"
              name="password"
              type="password"
              placeholder="Lösenord..."
              autocomplete="current-password"
              autofocus
              required
            />
          </div>
          <button type="submit" class="btn btn-green btn-xl btn-block" ${unlocking ? "disabled" : ""}>
            ${unlocking ? "✨ Öppnar..." : "🔓 Öppna spelet! 🚀"}
          </button>
        </form>
      </section>
    </div>
  `;
}

export function renderModeLauncherScreen() {
  return `
    <div class="gate-shell">
      <section class="glass-card gate-card pop-in">
        <div class="gate-emblem wobble-slow">?</div>
        <h1>🎈 GISSA ORDET!</h1>
        <p class="gate-desc">Hur vill du spela?</p>

        <div class="launcher-buttons">
          <button class="btn btn-green btn-xl btn-block" data-action="launch-solo">
            🕹️ Spela själv här!
          </button>

          <form data-form="join-room-code" class="join-code-inline-form">
            <input
              type="text"
              name="roomCode"
              maxlength="6"
              placeholder="Rumskod (AB12C)"
              style="text-transform:uppercase"
              required
            />
            <button type="submit" class="btn btn-primary">📱 Gå med</button>
          </form>

          <button class="btn btn-secondary btn-lg btn-block" data-action="launch-host">
            🖥️ Visa Storskärm med QR-kod
          </button>
        </div>
      </section>
    </div>
  `;
}

export function renderSoloScreen(solo) {
  const threshold = solo.threshold || 90;

  let radarClues = [];
  let revealedWord = null;
  let centerSubtitle = "HEMLIGT ORD";

  if (solo.tab === "GUESSER") {
    radarClues = solo.guesser.clues.map((c) => ({
      ...c,
      passedThreshold: c.similarity >= threshold
    }));
    revealedWord = solo.guesser.finished ? solo.guesser.hiddenWord : null;
    centerSubtitle = solo.guesser.finished ? "SVARET!" : `OMGÅNG ${solo.guesser.stage}/3`;
  } else if (solo.tab === "QUESTIONER") {
    radarClues = [
      ...solo.questioner.lockedClues.map((c) => ({ ...c, passedThreshold: true })),
      ...solo.questioner.currentAttempts
        .filter((a) => !solo.questioner.lockedClues.some((l) => l.clueWord === a.clueWord))
        .map((a) => ({ ...a, passedThreshold: a.similarity >= threshold }))
    ];
    revealedWord = solo.questioner.selectedWord || null;
    centerSubtitle = solo.questioner.selectedWord ? "DITT ORD" : "VÄLJ ORD";
  } else {
    radarClues = solo.lab.items.map((item) => ({
      ...item,
      passedThreshold: item.similarity >= threshold
    }));
    revealedWord = solo.lab.targetWord || null;
    centerSubtitle = solo.lab.targetWord ? "MÅLORD" : "TESTKARTA";
  }

  return `
    <div class="solo-shell">
      <header class="host-topbar solo-topbar">
        <div class="brand-lockup">
          <div class="brand-mark wobble-slow">?</div>
          <div>
            <h1>🎈 GISSA ORDET!</h1>
          </div>
        </div>

        <div class="topbar-pills">
          <div class="status-pill room-pill"><strong>🏆 ${solo.score} p</strong></div>
          <button class="btn btn-secondary btn-sm" data-action="switch-to-host">
            🖥️ Flerspelare (QR)
          </button>
        </div>
      </header>

      <nav class="solo-tabs" aria-label="Spellägen">
        <button class="solo-tab-btn ${solo.tab === "GUESSER" ? "is-active" : ""}" data-action="solo-tab" data-tab="GUESSER">
          🎯 Gissa Ordet
        </button>
        <button class="solo-tab-btn ${solo.tab === "QUESTIONER" ? "is-active" : ""}" data-action="solo-tab" data-tab="QUESTIONER">
          🤫 Göm ett Ord
        </button>
        <button class="solo-tab-btn ${solo.tab === "LAB" ? "is-active" : ""}" data-action="solo-tab" data-tab="LAB">
          🧪 Testkarta
        </button>
      </nav>

      ${
        solo.error
          ? `<div class="alert-banner alert-error"><span>⚠️ ${esc(solo.error)}</span><button class="btn-close" data-action="solo-clear-error">✕</button></div>`
          : ""
      }

      <div class="solo-grid">
        <section class="solo-radar-col">
          <div class="radar-stage-wrap solo-radar-wrap">
            ${renderAssociationRadarSvg({
              clues: radarClues,
              threshold,
              revealedWord,
              centerSubtitle,
              isAnalyzing: solo.busy
            })}
          </div>
          ${renderColorLegendHtml()}
        </section>

        <section class="glass-card solo-control-col">
          ${
            solo.tab === "GUESSER"
              ? renderSoloGuesserPanel(solo)
              : solo.tab === "QUESTIONER"
                ? renderSoloQuestionerPanel(solo)
                : renderSoloLabPanel(solo)
          }
        </section>
      </div>
    </div>
  `;
}

function renderSoloGuesserPanel(solo) {
  const g = solo.guesser;

  const cluesList =
    g.clues.length === 0
      ? `<p class="muted-note">${solo.busy ? "✨ Hämtar en klurig ledtråd..." : ""}</p>`
      : `
        <div class="mobile-clues-list">
          ${g.clues
            .map(
              (c) => `
              <div class="mobile-clue-pill" style="border-color:${esc(c.color.hex)}">
                <span style="display:inline-flex;align-items:center;gap:0.45rem">
                  <span class="mini-color-swatch" style="width:15px;height:15px;background:${esc(c.color.hex)}"></span>
                  <strong>${esc(c.clueWord)}</strong>
                </span>
                <strong>${Math.round(c.similarity)} %</strong>
              </div>
            `
            )
            .join("")}
        </div>
      `;

  const pastGuessesHtml =
    g.wrongGuesses.length > 0
      ? `<div class="guess-chips" style="margin-bottom:0.85rem">${g.wrongGuesses.map((w) => `<span class="guess-chip wrong">✕ ${esc(w)}</span>`).join("")}</div>`
      : "";

  if (g.finished) {
    return `
      <div class="reveal-outcome-box ${g.won ? "is-solved" : "is-unsolved"} pop-in">
        <h3>${g.won ? `🎉 RÄTT! (+${g.earnedPts} p)` : "😮 Nästan! Ordet var:"}</h3>
        <div class="revealed-word-pill">${esc(g.hiddenWord.toUpperCase())}</div>
      </div>
      ${cluesList}
      <button class="btn btn-green btn-xl btn-block" data-action="solo-new-guesser-word">
        Nästa hemliga ord! 🚀
      </button>
    `;
  }

  return `
    <h2>🎯 Vad är det hemliga ordet?</h2>
    ${cluesList}
    ${pastGuessesHtml}

    <form data-form="solo-submit-guess" class="mobile-form">
      <div class="form-group">
        <input
          type="text"
          name="guess"
          placeholder="Skriv din gissning..."
          autocomplete="off"
          autocapitalize="off"
          ${solo.busy || g.clues.length === 0 ? "disabled" : ""}
          required
        />
      </div>
      <button type="submit" class="btn btn-green btn-xl btn-block" ${solo.busy || g.clues.length === 0 ? "disabled" : ""}>
        GISSA! 🎯
      </button>
    </form>

    <div class="solo-sub-actions">
      ${
        g.stage < 3
          ? `<button class="btn btn-secondary btn-block" data-action="solo-next-ai-clue" ${solo.busy ? "disabled" : ""}>💡 Ge mig en ledtråd till!</button>`
          : ""
      }
      <button class="btn btn-ghost btn-sm btn-block" data-action="solo-give-up-word" ${solo.busy ? "disabled" : ""}>
        Visa svaret
      </button>
    </div>
  `;
}

function renderSoloQuestionerPanel(solo) {
  const q = solo.questioner;
  const threshold = solo.threshold;

  if (!q.selectedWord) {
    return `
      <h2>🤫 Välj ett ord att gömma!</h2>
      <div class="envelope-words-list">
        ${q.envelope
          .map(
            (w) => `
            <button type="button" class="envelope-word-btn" data-action="solo-pick-word" data-word="${esc(w)}">
              <span class="env-word-text">${esc(w.toUpperCase())}</span>
              <span class="env-word-check">👉</span>
            </button>
          `
          )
          .join("")}
      </div>
      <button class="btn btn-ghost btn-sm btn-block" data-action="solo-reroll-envelope">
        🔄 5 nya ord
      </button>
    `;
  }

  if (q.finished) {
    return `
      <div class="reveal-outcome-box ${q.survivedAll ? "is-solved" : "is-unsolved"} pop-in">
        <h3>${q.survivedAll ? `🏆 Du lurade robotarna (+${q.earnedPts} p)!` : `🤖 ${esc(q.crackedBy)} listade ut ordet!`}</h3>
        <div class="revealed-word-pill">${esc(q.selectedWord.toUpperCase())}</div>
      </div>
      ${renderSoloBotLog(q.botHistory)}
      <button class="btn btn-green btn-xl btn-block" data-action="solo-reroll-envelope">
        Göm ett nytt ord! 🚀
      </button>
    `;
  }

  return `
    <h2>🤫 Göm "${esc(q.selectedWord.toUpperCase())}"</h2>
    <p class="simple-sub">Ge en ledtråd som når minst <strong>${threshold} %</strong> utan att robotarna gissar rätt!</p>

    ${
      q.feedback
        ? `<div class="mobile-alert ${q.feedback.type === "error" ? "is-error" : "is-info"}" style="margin-bottom:0.85rem"><span>${esc(q.feedback.text)}</span></div>`
        : ""
    }

    <form data-form="solo-submit-clue" class="mobile-form">
      <div class="form-group">
        <input
          type="text"
          name="clueWord"
          placeholder="Skriv en ledtråd..."
          autocomplete="off"
          autocapitalize="off"
          ${solo.busy ? "disabled" : ""}
          required
        />
      </div>
      <button type="submit" class="btn btn-green btn-xl btn-block" ${solo.busy ? "disabled" : ""}>
        ${solo.busy ? "✨ Mäter..." : "SKICKA! 🚀"}
      </button>
    </form>

    ${renderSoloBotLog(q.botHistory)}
  `;
}

function renderSoloBotLog(botHistory) {
  if (!botHistory || botHistory.length === 0) return "";
  return `
    <div class="wrong-guesses-feed" style="margin-top:0.75rem">
      ${botHistory
        .map(
          (entry) => `
          <div class="breakdown-card" style="border-left: 5px solid ${esc(entry.clue.color.hex)}">
            <div class="breakdown-top">
              <strong>"${esc(entry.clue.clueWord)}" (${Math.round(entry.clue.similarity)} %)</strong>
            </div>
            <div class="guess-chips">
              ${entry.guesses
                .map((g) => `<span class="guess-chip ${g.correct ? "correct" : "wrong"}">🤖 ${esc(g.guess)}</span>`)
                .join("")}
            </div>
          </div>
        `
        )
        .join("")}
    </div>
  `;
}

function renderSoloLabPanel(solo) {
  const lab = solo.lab;
  return `
    <h2>🧪 Testa ord på kartan!</h2>
    <form data-form="solo-lab-test" class="mobile-form">
      <div class="form-group">
        <input
          type="text"
          name="targetWord"
          value="${esc(lab.targetWord || "")}"
          placeholder="Ord i mitten (t.ex. krona)"
          required
        />
      </div>
      <div class="form-group">
        <input
          type="text"
          name="clueWord"
          placeholder="Ord att testa (t.ex. kung)"
          autocomplete="off"
          required
        />
      </div>
      <div class="lab-btn-row">
        <button type="submit" class="btn btn-green btn-lg" style="flex:1" ${solo.busy ? "disabled" : ""}>
          ${solo.busy ? "✨ Mäter..." : "Skicka ut på kartan! 🚀"}
        </button>
        ${
          lab.items.length > 0
            ? `<button type="button" class="btn btn-ghost btn-sm" data-action="solo-lab-clear">Rensa</button>`
            : ""
        }
      </div>
    </form>
  `;
}
