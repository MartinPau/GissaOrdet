/**
 * Lösenordsskärm, Lägesväljare & Komplett 1-spelarläge (fungerar på både mobil och dator!).
 */

import { renderAssociationRadarSvg, renderColorLegendHtml } from "./radar.js";

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * 1. LÖSENORDSSPÄRR (visas innan någon kan se eller spela spelet)
 */
export function renderPasswordGateScreen({ errorText = null, unlocking = false } = {}) {
  return `
    <div class="gate-shell">
      <section class="glass-card gate-card pop-in">
        <div class="gate-emblem">?</div>
        <div class="card-eyebrow">PRIVAT SPEL · LÖSENORDSSKYDDAT</div>
        <h1>GISSA ORDET</h1>
        <p class="gate-desc">
          Ange lösenordet för att låsa upp spelet och aktivera <strong>Gemini Decision 2</strong>.
        </p>

        ${
          errorText
            ? `<div class="mobile-alert is-error" style="margin-bottom:0.9rem"><span>${esc(errorText)}</span></div>`
            : ""
        }

        <form data-form="unlock-vault" class="gate-form">
          <div class="form-group">
            <label for="vault-password-input">Lösenord</label>
            <input
              id="vault-password-input"
              name="password"
              type="password"
              placeholder="Ange lösenord..."
              autocomplete="current-password"
              autofocus
              required
            />
          </div>
          <button type="submit" class="btn btn-primary btn-xl btn-block" ${unlocking ? "disabled" : ""}>
            ${unlocking ? "Låser upp krypterat valv..." : "🔓 Lås upp spelet →"}
          </button>
        </form>
      </section>
    </div>
  `;
}

/**
 * 2. STARTMENY FÖR MOBIL (när man öppnar huvudlänken direkt i mobilen utan QR-kod)
 */
export function renderModeLauncherScreen() {
  return `
    <div class="gate-shell">
      <section class="glass-card gate-card pop-in">
        <div class="gate-emblem">?</div>
        <div class="card-eyebrow">GEMINI DECISION 2 AKTIVERAD ✓</div>
        <h1>Välj hur du vill spela</h1>
        <p class="gate-desc">
          Testa spelet direkt på din enhet i 1-spelarläget, eller koppla ihop mobiler med en datorskärm!
        </p>

        <div class="launcher-buttons">
          <button class="btn btn-primary btn-xl btn-block" data-action="launch-solo">
            🕹️ Enspelarläge (Testa &amp; spela direkt här)
          </button>

          <form data-form="join-room-code" class="join-code-inline-form">
            <input
              type="text"
              name="roomCode"
              maxlength="6"
              placeholder="Rumskod (t.ex. AB12C)"
              style="text-transform:uppercase"
              required
            />
            <button type="submit" class="btn btn-secondary">📱 Anslut</button>
          </form>

          <button class="btn btn-ghost btn-lg btn-block" data-action="launch-host">
            🖥️ Visa Storskärm / Värdläge (med QR-kod)
          </button>

          <button class="btn btn-ghost btn-xs" data-action="lock-vault" style="margin-top:0.5rem">
            🔒 Lås spelet
          </button>
        </div>
      </section>
    </div>
  `;
}

/**
 * 3. KOMPLETT 1-SPELARLÄGE (Gissare mot AI, Ordgivare mot AI, samt Fritt AI-Lab)
 */
export function renderSoloScreen(solo) {
  const threshold = solo.threshold || 90;

  let radarClues = [];
  let revealedWord = null;
  let centerSubtitle = "1-SPELARLÄGE";

  if (solo.tab === "GUESSER") {
    radarClues = solo.guesser.clues.map((c) => ({
      ...c,
      labelPrefix: `STEG ${c.stage}`
    }));
    revealedWord = solo.guesser.finished ? solo.guesser.hiddenWord : null;
    centerSubtitle = solo.guesser.finished
      ? "AVSLÖJAT ORD"
      : `STEG ${solo.guesser.stage} AV 3`;
  } else if (solo.tab === "QUESTIONER") {
    radarClues = [
      ...solo.questioner.lockedClues.map((c) => ({
        ...c,
        isGhost: false,
        labelPrefix: `STEG ${c.stage}`
      })),
      ...solo.questioner.currentAttempts.map((a) => ({
        ...a,
        isGhost: true,
        labelPrefix: `FÖRSÖK #${a.attemptNumber}`
      }))
    ];
    revealedWord = solo.questioner.selectedWord || null;
    centerSubtitle = solo.questioner.selectedWord ? "DITT GÖMDA ORD" : "VÄLJ ORD";
  } else {
    // LAB
    radarClues = solo.lab.items.map((item, idx) => ({
      ...item,
      labelPrefix: `#${idx + 1}`
    }));
    revealedWord = solo.lab.targetWord || null;
    centerSubtitle = solo.lab.targetWord ? "MÅLORD" : "AI-LAB";
  }

  return `
    <div class="solo-shell">
      <header class="host-topbar solo-topbar">
        <div class="brand-lockup">
          <div class="brand-mark">?</div>
          <div>
            <h1>GISSA ORDET · 1 SPELARE</h1>
            <span class="brand-sub">GEMINI DECISION 2 · POÄNG: ${solo.score} P</span>
          </div>
        </div>

        <div class="topbar-pills">
          <button class="btn btn-ghost btn-sm" data-action="switch-to-host">
            🖥️ Flerspelare (QR-storskärm)
          </button>
          <button class="btn btn-ghost btn-sm" data-action="lock-vault">
            🔒 Lås
          </button>
        </div>
      </header>

      <!-- Lägesflikar i 1-spelarläget -->
      <nav class="solo-tabs" aria-label="1-spelarlägen">
        <button class="solo-tab-btn ${solo.tab === "GUESSER" ? "is-active" : ""}" data-action="solo-tab" data-tab="GUESSER">
          🎯 Gissa Ordet (mot AI)
        </button>
        <button class="solo-tab-btn ${solo.tab === "QUESTIONER" ? "is-active" : ""}" data-action="solo-tab" data-tab="QUESTIONER">
          🕵️ Göm ett Ord (jaga ${threshold} %)
        </button>
        <button class="solo-tab-btn ${solo.tab === "LAB" ? "is-active" : ""}" data-action="solo-tab" data-tab="LAB">
          🧪 Fritt AI-Lab
        </button>
      </nav>

      ${
        solo.error
          ? `<div class="alert-banner alert-error"><span>${esc(solo.error)}</span><button class="btn-close" data-action="solo-clear-error">✕</button></div>`
          : ""
      }

      <div class="solo-grid">
        <!-- Vänster / Övre på mobil: Interaktiv ?-graf + RGB-nyckel -->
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

        <!-- Höger / Undre på mobil: Spelkontroller för vald flik -->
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
  const ptsMap = { 1: 6, 2: 3, 3: 1 };

  const cluesList =
    g.clues.length === 0
      ? `<p class="muted-note">${solo.busy ? "AI-ordgivaren tar fram första ledtråden via Gemini Decision 2..." : "Klicka nedan för att starta ett nytt gömt ord!"}</p>`
      : `
        <div class="mobile-clues-list">
          ${g.clues
            .map(
              (c) => `
              <div class="breakdown-card" style="border-left: 4px solid ${esc(c.color.hex)}">
                <div class="breakdown-top">
                  <strong>Steg ${c.stage}: ${esc(c.clueWord)}</strong>
                  <strong style="color:${esc(c.color.hex)}">${c.similarity.toFixed(1)} %</strong>
                </div>
                <div class="breakdown-rgb">
                  <span class="c-red">Röd ${c.criteria.semantic}%</span> ·
                  <span class="c-green">Grön ${c.criteria.contextual}%</span> ·
                  <span class="c-blue">Blå ${c.criteria.relational}%</span>
                </div>
              </div>
            `
            )
            .join("")}
        </div>
      `;

  const pastGuessesHtml =
    g.wrongGuesses.length > 0
      ? `
        <div class="guess-chips" style="margin-bottom:0.85rem">
          ${g.wrongGuesses.map((w) => `<span class="guess-chip wrong">✕ ${esc(w)}</span>`).join("")}
        </div>
      `
      : "";

  if (g.finished) {
    return `
      <div class="card-eyebrow">RESULTAT · GISSA ORDET</div>
      <div class="reveal-outcome-box ${g.won ? "is-solved" : "is-unsolved"}">
        <h3>${g.won ? `🎉 Rätt gissat i Steg ${g.stage} (+${g.earnedPts} p)!` : "Ordet förblev gömt!"}</h3>
        <div class="revealed-word-pill">${esc(g.hiddenWord.toUpperCase())}</div>
      </div>
      ${cluesList}
      <button class="btn btn-primary btn-xl btn-block" data-action="solo-new-guesser-word">
        Spela nästa Gömda Ord →
      </button>
    `;
  }

  return `
    <div class="card-eyebrow">DU ÄR GISSARE · STEG ${g.stage} AV 3 (VÄRT +${ptsMap[g.stage] || 1} P)</div>
    <h2>Knäck AI:ns Gömda Ord</h2>
    <p class="settings-desc">
      Se hur nära <strong>?</strong> ledtråden hamnar och läs av RGB-färgen för att lista ut vilket svenskt substantiv som gömmer sig i mitten!
    </p>

    ${cluesList}
    ${pastGuessesHtml}

    <form data-form="solo-submit-guess" class="mobile-form">
      <div class="form-group">
        <label>Din gissning (svenskt substantiv)</label>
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
      <button type="submit" class="btn btn-primary btn-xl btn-block" ${solo.busy || g.clues.length === 0 ? "disabled" : ""}>
        Gissa på ordet →
      </button>
    </form>

    <div class="solo-sub-actions">
      ${
        g.stage < 3
          ? `
          <button class="btn btn-secondary btn-block" data-action="solo-next-ai-clue" ${solo.busy ? "disabled" : ""}>
            Hoppa till Steg ${g.stage + 1} (få en ny ledtråd)
          </button>
        `
          : ""
      }
      <button class="btn btn-ghost btn-sm btn-block" data-action="solo-give-up-word" ${solo.busy ? "disabled" : ""}>
        Avslöja det gömda ordet
      </button>
    </div>
  `;
}

function renderSoloQuestionerPanel(solo) {
  const q = solo.questioner;
  const threshold = solo.threshold;

  // Steg A: Välj 1 av 5 slumpade svenska substantiv
  if (!q.selectedWord) {
    return `
      <div class="card-eyebrow">DU ÄR ORDGIVARE · VÄLJ 1 AV 5 ORD</div>
      <h2>Välj ett ord att gömma</h2>
      <p class="settings-desc">
        Välj ett av de 5 slumpade substantiven nedan. Ditt mål är att ge ledtrådar på minst <strong>${threshold} %</strong> utan att AI-gissarna knäcker ditt ord!
      </p>

      <div class="envelope-words-list">
        ${q.envelope
          .map(
            (w) => `
            <button type="button" class="envelope-word-btn" data-action="solo-pick-word" data-word="${esc(w)}">
              <span class="env-word-text">${esc(w.toUpperCase())}</span>
              <span class="env-word-check">Välj →</span>
            </button>
          `
          )
          .join("")}
      </div>

      <button class="btn btn-ghost btn-sm btn-block" data-action="solo-reroll-envelope">
        🔄 Slumpa 5 nya ord
      </button>
    `;
  }

  if (q.finished) {
    return `
      <div class="card-eyebrow">TUREN KLAR · ORDGIVARE</div>
      <div class="reveal-outcome-box ${q.survivedAll ? "is-solved" : "is-unsolved"}">
        <h3>${
          q.survivedAll
            ? `🏆 Du lurade AI-gissarna i alla 3 steg (+${q.earnedPts} p)!`
            : `${esc(q.crackedBy)} knäckte "${esc(q.selectedWord.toUpperCase())}" i Steg ${q.stage}!`
        }</h3>
        <p>Poäng denna omgång: <strong>+${q.earnedPts} p</strong></p>
      </div>

      ${renderSoloBotLog(q.botHistory)}

      <button class="btn btn-primary btn-xl btn-block" data-action="solo-reroll-envelope">
        Spela en ny omgång som Ordgivare →
      </button>
    `;
  }

  return `
    <div class="card-eyebrow">DU ÄR ORDGIVARE · STEG ${q.stage} AV 3 · FÖRSÖK ${q.currentAttempts.length}/${q.maxAttempts}</div>
    <h2>Göm "${esc(q.selectedWord.toUpperCase())}" (krav ${threshold} %)</h2>
    <p class="settings-desc">
      Skriv ett associerat substantiv eller egennamn. Sikta precis ovanför <strong>${threshold} %</strong> (t.ex. via dubbelbetydelser!) så att AI-Sofia &amp; AI-Viktor gissar fel!
    </p>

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
      <button type="submit" class="btn btn-primary btn-xl btn-block" ${solo.busy ? "disabled" : ""}>
        ${solo.busy ? "Gemini Decision 2 bedömer..." : `Testa ledtråd mot ${threshold} % →`}
      </button>
    </form>

    ${renderSoloBotLog(q.botHistory)}

    ${
      q.currentAttempts.length > 0
        ? `
        <div class="private-attempts-box">
          <h4>Dina försök i Steg ${q.stage}:</h4>
          ${[...q.currentAttempts]
            .reverse()
            .map(
              (a) => `
              <div class="attempt-item" style="border-left: 4px solid ${esc(a.color.hex)}">
                <div class="attempt-top">
                  <strong>#${a.attemptNumber} ${esc(a.clueWord)}</strong>
                  <span style="color:${esc(a.color.hex)}">${a.similarity.toFixed(1)} %</span>
                </div>
                <div class="attempt-rgb">
                  🔴 ${a.criteria.semantic}% · 🟢 ${a.criteria.contextual}% · 🔵 ${a.criteria.relational}%
                </div>
              </div>
            `
            )
            .join("")}
        </div>
      `
        : ""
    }

    <button class="btn btn-ghost btn-xs btn-block" data-action="solo-reroll-envelope" style="margin-top:0.9rem">
      Byt gömt ord
    </button>
  `;
}

function renderSoloBotLog(botHistory) {
  if (!botHistory || botHistory.length === 0) return "";
  return `
    <div class="wrong-guesses-feed" style="margin-top:0.75rem">
      <h4>AI-motståndarnas gissningar:</h4>
      ${botHistory
        .map(
          (entry) => `
          <div class="breakdown-card" style="border-left: 3px solid ${esc(entry.clue.color.hex)}">
            <div class="breakdown-top">
              <span>Steg ${entry.stage} (<strong>${esc(entry.clue.clueWord)}</strong> · ${entry.clue.similarity.toFixed(1)}%)</span>
            </div>
            <div class="guess-chips">
              ${entry.guesses
                .map(
                  (g) =>
                    `<span class="guess-chip ${g.correct ? "correct" : "wrong"}">${esc(g.botName)}: "${esc(g.guess)}"</span>`
                )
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
    <div class="card-eyebrow">FRITT AI-LAB · GEMINI DECISION 2</div>
    <h2>Utforska avstånd &amp; RGB-färger</h2>
    <p class="settings-desc">
      Testa valfritt målord mot hur många ledtrådsord du vill och se hur <strong>Gemini Decision 2</strong> placerar och färglägger varje bubbla runt mittpunkten!
    </p>

    <form data-form="solo-lab-test" class="mobile-form">
      <div class="form-group">
        <label>Målord i mitten (substantiv)</label>
        <input
          type="text"
          name="targetWord"
          value="${esc(lab.targetWord || "")}"
          placeholder="t.ex. krona, träd, hår"
          required
        />
      </div>
      <div class="form-group">
        <label>Ledtrådsord att placera på grafen</label>
        <input
          type="text"
          name="clueWord"
          placeholder="t.ex. kung, rot, frisörsalong"
          autocomplete="off"
          required
        />
      </div>
      <div class="lab-btn-row">
        <button type="submit" class="btn btn-primary btn-lg" style="flex:1" ${solo.busy ? "disabled" : ""}>
          ${solo.busy ? "Beräknar..." : "Placera på grafen →"}
        </button>
        ${
          lab.items.length > 0
            ? `<button type="button" class="btn btn-ghost btn-sm" data-action="solo-lab-clear">Rensa</button>`
            : ""
        }
      </div>
    </form>

    ${
      lab.items.length > 0
        ? `
        <div class="sandbox-log-list" style="margin-top:1rem">
          ${[...lab.items]
            .reverse()
            .map(
              (item) => `
              <div class="sandbox-log-item" style="border-left: 4px solid ${esc(item.color.hex)}">
                <div class="sandbox-pair">
                  <strong>${esc(item.hiddenWord)} → ${esc(item.clueWord)}</strong>
                  <strong style="color:${esc(item.color.hex)}">${item.similarity.toFixed(1)} %</strong>
                </div>
                <div class="sandbox-rgb-mini">
                  <span class="c-red">Röd ${item.criteria.semantic}%</span> ·
                  <span class="c-green">Grön ${item.criteria.contextual}%</span> ·
                  <span class="c-blue">Blå ${item.criteria.relational}%</span>
                  <div><small style="color:#cbd5e1">${esc(item.color.dominantLabel)}</small></div>
                </div>
              </div>
            `
            )
            .join("")}
        </div>
      `
        : ""
    }
  `;
}
