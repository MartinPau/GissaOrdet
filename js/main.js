/**
 * Huvudkontroller för Gissa Ordet.
 *
 * 1. Låser hela spelet och den krypterade API-nyckeln bakom lösenordsspärren (`vault.js`).
 * 2. Erbjuder både:
 *    - 1-spelarläge (Gissa Ordet mot AI, Göm ett Ord mot AI, samt Fritt AI-Lab – direkt på mobil eller dator!)
 *    - Flerspelarläge (Dator som storskärm med QR-kod + Mobiler som handkontroller över WebRTC/PeerJS).
 */

import {
  PHASES,
  createInitialGameState,
  registerOrUpdatePlayer,
  removePlayerInLobby,
  startSandboxPhase,
  startRoundWordSelection,
  selectPlayerHiddenWord,
  startTurn,
  beginClueStage,
  applyEvaluatedClueAttempt,
  lockClueForCurrentStage,
  buildFallbackAttemptForTimeout,
  spendExtraGuessToken,
  submitPlayerGuesses,
  resolveGuessStage,
  advanceAfterTurnReveal,
  buildPlayerViewState
} from "./game.js";
import {
  evaluateClueWithDecision2,
  testDecision2ApiKey,
  generateSoloAiClue,
  generateSoloAiGuesses,
  SOLO_CURATED_CLUES
} from "./decisions.js";
import {
  SWEDISH_HIDDEN_WORDS,
  dealWordEnvelopes,
  isCorrectSwedishGuess,
  normalizeSwedishWord
} from "./words.js";
import { HostTransport, PlayerTransport, generateRoomCode } from "./network.js";
import { generateQrSvg } from "./qr.js";
import { renderHostScreen, formatRemainingSeconds } from "./hostView.js";
import { renderPlayerScreen, QUICK_EMOJIS } from "./playerView.js";
import {
  renderPasswordGateScreen,
  renderModeLauncherScreen,
  renderSoloScreen
} from "./soloView.js";
import {
  unlockVaultWithPassword,
  getSessionUnlockedApiKey,
  saveSessionUnlockedApiKey,
  lockSessionVault
} from "./vault.js";
import {
  SelfieCameraController,
  resizeImageFileToAvatar,
  generateEmojiAvatar
} from "./camera.js";
import { sound } from "./sound.js";
import { launchConfetti } from "./confetti.js";

// Färgglad feedback: konfetti när en ledtråd når målet och när någon gissar rätt!
{
  const origLocked = sound.playClueLocked.bind(sound);
  const origSolve = sound.playCorrectSolve.bind(sound);
  sound.playClueLocked = () => {
    origLocked();
    launchConfetti(35);
  };
  sound.playCorrectSolve = () => {
    origSolve();
    launchConfetti(120);
  };
}

const STORAGE_KEYS = {
  HOST_ROOM: "gissaordet_host_room_code",
  PLAYER_ID: "gissaordet_player_id",
  PLAYER_NAME: "gissaordet_player_name",
  PLAYER_AVATAR: "gissaordet_player_avatar"
};

const appEl = document.getElementById("app");
let activeCleanup = null;
let lastRenderedHtml = "";

function setActiveCleanup(fn) {
  if (activeCleanup) {
    try {
      activeCleanup();
    } catch (_e) {}
  }
  activeCleanup = fn;
  lastRenderedHtml = "";
}

/**
 * Bevarar fokus och inmatad text om DOM:en renderas om medan någon skriver.
 * Hoppar över DOM-uppdatering helt om HTML:en är identisk (motverkar blinkningar!).
 */
function renderPreservingInputs(container, html) {
  if (container === appEl && html === lastRenderedHtml) {
    return;
  }
  if (container === appEl) {
    lastRenderedHtml = html;
  }

  const active = document.activeElement;
  let focusSelector = null;
  let selectionStart = null;
  let selectionEnd = null;

  if (active && container.contains(active) && (active.tagName === "INPUT" || active.tagName === "SELECT")) {
    if (active.id) {
      focusSelector = `#${CSS.escape(active.id)}`;
    } else if (active.name) {
      focusSelector = `${active.tagName.toLowerCase()}[name="${CSS.escape(active.name)}"]`;
    }
    try {
      selectionStart = active.selectionStart;
      selectionEnd = active.selectionEnd;
    } catch (_e) {}
  }

  const draftValues = new Map();
  container.querySelectorAll("input[type='text'], input[type='password']").forEach((inp) => {
    const key = inp.id ? `#${inp.id}` : inp.name ? `[name="${inp.name}"]` : null;
    if (key && inp.id !== "host-api-key-input" && inp.id !== "vault-password-input") {
      draftValues.set(key, inp.value);
    }
  });

  container.innerHTML = html;

  draftValues.forEach((val, sel) => {
    const el = container.querySelector(sel);
    if (el && !el.readOnly && val && !el.value) {
      el.value = val;
    }
  });

  if (focusSelector) {
    const nextEl = container.querySelector(focusSelector);
    if (nextEl) {
      nextEl.focus();
      if (selectionStart !== null && typeof nextEl.setSelectionRange === "function") {
        try {
          nextEl.setSelectionRange(selectionStart, selectionEnd);
        } catch (_e) {}
      }
    }
  }
}

// ============================================================================
// 1. LÖSENORDSSPÄRR & START-ROUTING
// ============================================================================
function bootGateOrRoute() {
  const unlockedKey = getSessionUnlockedApiKey();
  if (!unlockedKey) {
    mountPasswordGate();
    return;
  }
  routeUnlockedSession(unlockedKey);
}

function mountPasswordGate(initialError = null) {
  let errorText = initialError;
  let unlocking = false;

  const render = () => {
    appEl.innerHTML = renderPasswordGateScreen({ errorText, unlocking });
    const inp = document.getElementById("vault-password-input");
    if (inp) inp.focus();
  };

  const onSubmit = async (ev) => {
    const form = ev.target.closest("[data-form='unlock-vault']");
    if (!form) return;
    ev.preventDefault();
    const pwd = String(new FormData(form).get("password") || "");
    unlocking = true;
    errorText = null;
    render();

    try {
      const apiKey = await unlockVaultWithPassword(pwd);
      saveSessionUnlockedApiKey(apiKey);
      routeUnlockedSession(apiKey);
    } catch (err) {
      unlocking = false;
      errorText = err?.message || "Fel lösenord.";
      render();
    }
  };

  appEl.addEventListener("submit", onSubmit);
  setActiveCleanup(() => {
    appEl.removeEventListener("submit", onSubmit);
  });
  render();
}

function lockAndReturnToGate() {
  lockSessionVault();
  const cleanUrl = `${window.location.origin}${window.location.pathname}`;
  window.history.replaceState({}, "", cleanUrl);
  mountPasswordGate();
}

function routeUnlockedSession(apiKey) {
  const params = new URLSearchParams(window.location.search);
  const modeParam = (params.get("mode") || "").toLowerCase();
  const roomParam = (params.get("room") || "").trim().toUpperCase();
  const simParam = params.get("sim") || null;

  if (modeParam === "solo") {
    bootSoloApp(apiKey);
    return;
  }
  if (roomParam) {
    bootPlayerApp(apiKey, roomParam, simParam);
    return;
  }

  // Om man öppnar huvudsidan på en mobil skärm utan QR-kod -> visa tydlig lägesväljare med 1-spelarläge överst!
  const isMobileViewport = window.innerWidth <= 820;
  if (isMobileViewport && modeParam !== "host") {
    mountModeLauncher(apiKey);
    return;
  }

  bootHostApp(apiKey);
}

function mountModeLauncher(apiKey) {
  appEl.innerHTML = renderModeLauncherScreen();

  const onClick = (ev) => {
    const btn = ev.target.closest("[data-action]");
    if (!btn) return;
    const act = btn.dataset.action;
    if (act === "launch-solo") {
      window.history.replaceState({}, "", "?mode=solo");
      bootSoloApp(apiKey);
    } else if (act === "launch-host") {
      window.history.replaceState({}, "", "?mode=host");
      bootHostApp(apiKey);
    } else if (act === "lock-vault") {
      lockAndReturnToGate();
    }
  };

  const onSubmit = (ev) => {
    const form = ev.target.closest("[data-form='join-room-code']");
    if (!form) return;
    ev.preventDefault();
    const code = String(new FormData(form).get("roomCode") || "")
      .trim()
      .toUpperCase();
    if (!code) return;
    window.history.replaceState({}, "", `?room=${encodeURIComponent(code)}`);
    bootPlayerApp(apiKey, code, null);
  };

  appEl.addEventListener("click", onClick);
  appEl.addEventListener("submit", onSubmit);
  setActiveCleanup(() => {
    appEl.removeEventListener("click", onClick);
    appEl.removeEventListener("submit", onSubmit);
  });
}

// ============================================================================
// 2. KOMPLETT 1-SPELARLÄGE (SOLO CONTROLLER – MOBIL & DATOR)
// ============================================================================
function bootSoloApp(apiKey) {
  const curatedWords = Object.keys(SOLO_CURATED_CLUES);
  const usedGuesserWords = new Set();

  function pickNextGuesserHiddenWord() {
    const pool = [
      ...curatedWords.filter((w) => !usedGuesserWords.has(w)),
      ...SWEDISH_HIDDEN_WORDS.filter((w) => !usedGuesserWords.has(w))
    ];
    const word = pool[Math.floor(Math.random() * Math.min(pool.length, 24))] || "krona";
    usedGuesserWords.add(word);
    return word;
  }

  const solo = {
    tab: "GUESSER", // "GUESSER" | "QUESTIONER" | "LAB"
    threshold: 80,
    score: 0,
    busy: false,
    error: null,
    guesser: {
      hiddenWord: "",
      stage: 1,
      clues: [],
      wrongGuesses: [],
      finished: false,
      won: false,
      earnedPts: 0
    },
    questioner: {
      envelope: dealWordEnvelopes(["solo"], 5).solo,
      selectedWord: null,
      stage: 1,
      maxAttempts: 10,
      lockedClues: [],
      currentAttempts: [],
      botHistory: [],
      feedback: null,
      finished: false,
      survivedAll: false,
      crackedBy: null,
      earnedPts: 0
    },
    lab: {
      targetWord: "krona",
      items: []
    }
  };

  function render() {
    renderPreservingInputs(appEl, renderSoloScreen(solo));
  }

  async function startNewGuesserRound() {
    solo.error = null;
    solo.guesser = {
      hiddenWord: pickNextGuesserHiddenWord(),
      stage: 1,
      clues: [],
      wrongGuesses: [],
      finished: false,
      won: false,
      earnedPts: 0
    };
    await loadAiClueForStage(1);
  }

  async function loadAiClueForStage(stageNum) {
    solo.busy = true;
    solo.guesser.stage = stageNum;
    render();
    try {
      const used = solo.guesser.clues.map((c) => c.clueWord);
      const evalRes = await generateSoloAiClue({
        apiKey,
        hiddenWord: solo.guesser.hiddenWord,
        stage: stageNum,
        usedClues: used,
        demoMode: false
      });
      solo.busy = false;
      if (evalRes.valid) {
        solo.guesser.clues.push({
          stage: stageNum,
          clueWord: evalRes.clueWord,
          similarity: evalRes.similarity,
          criteria: evalRes.criteria,
          color: evalRes.color
        });
        sound.playClueLocked();
      } else {
        solo.error = evalRes.reason || "Kunde inte generera ledtråd.";
      }
    } catch (err) {
      solo.busy = false;
      solo.error = err?.message || "Fel vid anrop till Gemini Decision 2.";
    }
    render();
  }

  function resetQuestionerRound() {
    solo.questioner = {
      envelope: dealWordEnvelopes(["solo"], 5).solo,
      selectedWord: null,
      stage: 1,
      maxAttempts: 10,
      lockedClues: [],
      currentAttempts: [],
      botHistory: [],
      feedback: null,
      finished: false,
      survivedAll: false,
      crackedBy: null,
      earnedPts: 0
    };
    render();
  }

  const onClick = async (ev) => {
    const btn = ev.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;

    if (action === "lock-vault") {
      lockAndReturnToGate();
      return;
    }
    if (action === "switch-to-host") {
      window.history.replaceState({}, "", "?mode=host");
      bootHostApp(apiKey);
      return;
    }
    if (action === "solo-clear-error") {
      solo.error = null;
      render();
      return;
    }
    if (action === "solo-tab") {
      solo.tab = btn.dataset.tab;
      solo.error = null;
      render();
      return;
    }
    if (action === "solo-new-guesser-word") {
      await startNewGuesserRound();
      return;
    }
    if (action === "solo-next-ai-clue") {
      if (solo.guesser.stage < 3 && !solo.busy) {
        await loadAiClueForStage(solo.guesser.stage + 1);
      }
      return;
    }
    if (action === "solo-give-up-word") {
      solo.guesser.finished = true;
      solo.guesser.won = false;
      render();
      return;
    }
    if (action === "solo-pick-word") {
      solo.questioner.selectedWord = btn.dataset.word;
      solo.questioner.feedback = null;
      render();
      return;
    }
    if (action === "solo-reroll-envelope") {
      resetQuestionerRound();
      return;
    }
    if (action === "solo-lab-clear") {
      solo.lab.items = [];
      render();
    }
  };

  const onSubmit = async (ev) => {
    const form = ev.target.closest("[data-form]");
    if (!form) return;
    ev.preventDefault();
    const formName = form.dataset.form;
    const fd = new FormData(form);

    // A) Gissa på AI:ns gömda ord
    if (formName === "solo-submit-guess") {
      const guess = String(fd.get("guess") || "").trim();
      if (!guess || solo.guesser.finished) return;
      form.reset();

      if (isCorrectSwedishGuess(guess, solo.guesser.hiddenWord)) {
        const ptsMap = { 1: 6, 2: 3, 3: 1 };
        const pts = ptsMap[solo.guesser.stage] || 1;
        solo.score += pts;
        solo.guesser.won = true;
        solo.guesser.earnedPts = pts;
        solo.guesser.finished = true;
        sound.playCorrectSolve();
        render();
        return;
      }

      sound.playClueRejected();
      solo.guesser.wrongGuesses.push(guess);
      if (solo.guesser.stage < 3) {
        await loadAiClueForStage(solo.guesser.stage + 1);
      } else {
        solo.guesser.finished = true;
        solo.guesser.won = false;
        render();
      }
      return;
    }

    // B) Spela som Ordgivare mot 90%-gränsen & AI-gissare
    if (formName === "solo-submit-clue") {
      const clueWord = String(fd.get("clueWord") || "").trim();
      const q = solo.questioner;
      if (!clueWord || !q.selectedWord || solo.busy) return;

      const normClue = normalizeSwedishWord(clueWord);
      if (q.lockedClues.some((c) => normalizeSwedishWord(c.clueWord) === normClue)) {
        q.feedback = { type: "error", text: `"${clueWord}" har redan låsts i ett tidigare steg.` };
        render();
        return;
      }

      solo.busy = true;
      q.feedback = null;
      form.reset();
      render();

      try {
        const evalRes = await evaluateClueWithDecision2({
          apiKey,
          hiddenWord: q.selectedWord,
          clueWord,
          demoMode: false
        });

        if (!evalRes.valid) {
          solo.busy = false;
          q.feedback = { type: "error", text: evalRes.reason };
          render();
          return;
        }

        const attempt = {
          attemptNumber: q.currentAttempts.length + 1,
          clueWord: evalRes.clueWord,
          similarity: evalRes.similarity,
          criteria: evalRes.criteria,
          color: evalRes.color
        };
        q.currentAttempts.push(attempt);

        const reachedThreshold = Number(evalRes.similarity) >= Number(solo.threshold);
        const hitCap = q.currentAttempts.length >= q.maxAttempts;

        if (!reachedThreshold && !hitCap) {
          solo.busy = false;
          sound.playClueRejected();
          q.feedback = {
            type: "error",
            text: `"${evalRes.clueWord}" fick ${evalRes.similarity.toFixed(1)} % (krävs ${solo.threshold} %). Bubblan visas som streckat försök på grafen!`
          };
          render();
          return;
        }

        // Lås in ledtråden (antingen >= 90 % eller bästa av 10 försök) och låt AI-Sofia & AI-Viktor gissa!
        const chosen = reachedThreshold
          ? attempt
          : [...q.currentAttempts].sort((a, b) => b.similarity - a.similarity)[0];

        const locked = {
          stage: q.stage,
          clueWord: chosen.clueWord,
          similarity: chosen.similarity,
          criteria: chosen.criteria,
          color: chosen.color
        };
        q.lockedClues.push(locked);
        sound.playClueLocked();
        render();

        const prevBotGuesses = q.botHistory.flatMap((h) => h.guesses.map((g) => g.guess));
        const botGuesses = await generateSoloAiGuesses({
          apiKey,
          lockedClues: q.lockedClues,
          previousGuesses: prevBotGuesses,
          demoMode: false
        });

        solo.busy = false;
        let cracker = null;
        const evaluatedBots = botGuesses.map((bg) => {
          const correct = isCorrectSwedishGuess(bg.guess, q.selectedWord);
          if (correct && !cracker) cracker = bg.botName;
          return { ...bg, correct };
        });

        q.botHistory.push({
          stage: q.stage,
          clue: locked,
          guesses: evaluatedBots
        });

        if (cracker) {
          q.crackedBy = cracker;
          q.finished = true;
          sound.playClueRejected();
        } else {
          const survivePts = q.stage; // +1, +2, +3
          q.earnedPts += survivePts;
          solo.score += survivePts;
          if (q.stage >= 3) {
            q.survivedAll = true;
            q.finished = true;
            sound.playCorrectSolve();
          } else {
            q.stage += 1;
            q.currentAttempts = [];
            q.feedback = {
              type: "info",
              text: `Snyggt! Båda AI-spelarna gissade fel (+${survivePts} p). Dags för Steg ${q.stage}!`
            };
            sound.playStageSurvive();
          }
        }
      } catch (err) {
        solo.busy = false;
        solo.error = err?.message || "Fel vid anrop till Gemini Decision 2.";
      }
      render();
      return;
    }

    // C) Fritt AI-Lab
    if (formName === "solo-lab-test") {
      const targetWord = String(fd.get("targetWord") || "").trim();
      const clueWord = String(fd.get("clueWord") || "").trim();
      if (!targetWord || !clueWord || solo.busy) return;

      if (normalizeSwedishWord(targetWord) !== normalizeSwedishWord(solo.lab.targetWord)) {
        solo.lab.targetWord = targetWord;
        solo.lab.items = [];
      }

      solo.busy = true;
      solo.error = null;
      const clueInp = form.querySelector("[name='clueWord']");
      if (clueInp) clueInp.value = "";
      render();

      try {
        const evalRes = await evaluateClueWithDecision2({
          apiKey,
          hiddenWord: targetWord,
          clueWord,
          demoMode: false
        });
        solo.busy = false;
        if (!evalRes.valid) {
          solo.error = evalRes.reason;
        } else {
          solo.lab.items.push(evalRes);
          sound.playClueLocked();
        }
      } catch (err) {
        solo.busy = false;
        solo.error = err?.message || "Fel vid anrop till Gemini Decision 2.";
      }
      render();
    }
  };

  appEl.addEventListener("click", onClick);
  appEl.addEventListener("submit", onSubmit);
  setActiveCleanup(() => {
    appEl.removeEventListener("click", onClick);
    appEl.removeEventListener("submit", onSubmit);
  });

  startNewGuesserRound();
}

// ============================================================================
// 3. HOST CONTROLLER (Datorskärmen / Storskärmen för Flerspelare)
// ============================================================================
async function bootHostApp(initialApiKey) {
  let roomCode = generateRoomCode(5);
  sessionStorage.setItem(STORAGE_KEYS.HOST_ROOM, roomCode);

  const state = createInitialGameState(roomCode);
  let apiKey = initialApiKey || "";

  const getJoinUrl = () => {
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    return `${baseUrl}?room=${encodeURIComponent(state.roomCode)}`;
  };

  let qrSvg = "";
  let apiStatusText = apiKey ? "✓ Krypterad Gemini Decision 2-nyckel upplåst och redo." : "";
  let networkStatusText = "Startar rum...";
  let isAnalyzing = false;
  let botBusy = false;
  let hostError = null;
  let showSettings = false;
  let lastNodeCount = 0;
  let resolvingTimeout = false;

  const transport = new HostTransport(roomCode, {
    onStatusChange: (st) => {
      networkStatusText = st.message || "Realtidssynk aktiv";
    },
    onRoomCodeRotated: async (newCode) => {
      state.roomCode = newCode;
      sessionStorage.setItem(STORAGE_KEYS.HOST_ROOM, newCode);
      qrSvg = await generateQrSvg(getJoinUrl());
      renderHost();
    },
    onPlayerMessage: (playerId, msg) => handlePlayerMessage(playerId, msg)
  });

  function renderHost() {
    // Animera bara den nyaste bubblan när en ny nod faktiskt har tillkommit (inte vid varje omritning)
    const nodeCount = (state.turn?.allClues?.length || 0) + state.sandboxFeed.length;
    const animateNewest = nodeCount > lastNodeCount;
    lastNodeCount = nodeCount;

    const html = renderHostScreen({
      state,
      joinUrl: getJoinUrl(),
      qrSvg,
      apiKeyPresent: Boolean(apiKey),
      apiStatusText,
      networkStatusText,
      isAnalyzing,
      muted: sound.muted,
      hostError,
      showSettings,
      animateNewest
    });
    renderPreservingInputs(appEl, html);
  }

  function syncPlayer(playerId) {
    transport.sendToPlayer(playerId, {
      type: "STATE_SYNC",
      viewState: buildPlayerViewState(state, playerId)
    });
  }

  function syncAllPlayers() {
    for (const p of state.players) {
      if (!p.isBot) syncPlayer(p.id);
    }
    scheduleBotCheck();
  }

  /**
   * Om spelaren testar med bara 1 ansluten mobil mot datorn finns en synkad AI-Motståndare i rummet.
   * Den spelar sina ledtrådar och gissningar automatiskt mot datorns storskärm och din mobil!
   */
  function scheduleBotCheck() {
    if (botBusy) return;
    if (!state.turn) return;

    // Fall A: AI-boten är Ordgivare i CLUE_STAGE -> generera & lås en ledtråd på storskärmen så mobilen får gissa!
    if (state.phase === PHASES.CLUE_STAGE) {
      const qPlayer = state.players.find((p) => p.id === state.turn.questionerId);
      if (qPlayer?.isBot) {
        botBusy = true;
        isAnalyzing = true;
        renderHost();
        setTimeout(async () => {
          try {
            if (state.phase !== PHASES.CLUE_STAGE || !state.turn) return;
            const used = state.turn.lockedClues.map((c) => c.clueWord);
            const evalRes = await generateSoloAiClue({
              apiKey,
              hiddenWord: state.turn.hiddenWord,
              stage: state.turn.stage,
              usedClues: used,
              demoMode: state.settings.demoMode
            });
            isAnalyzing = false;
            botBusy = false;
            if (state.phase !== PHASES.CLUE_STAGE || !state.turn) return;
            const entry = evalRes.valid
              ? evalRes
              : buildFallbackAttemptForTimeout(state);
            lockClueForCurrentStage(state, entry, false);
            sound.playClueLocked();
            renderHost();
            syncAllPlayers();
          } catch (err) {
            isAnalyzing = false;
            botBusy = false;
            hostError = err?.message || "AI-motståndaren kunde inte nå Gemini Decision 2.";
            renderHost();
          }
        }, 850);
        return;
      }
    }

    // Fall B: Människan på mobilen är Ordgivare och har nyss låst en ledtråd -> AI-boten gissar i GUESS_STAGE!
    if (state.phase === PHASES.GUESS_STAGE) {
      const stage = state.turn.stage;
      const pendingBots = state.players.filter(
        (p) =>
          p.isBot &&
          p.id !== state.turn.questionerId &&
          !state.turn.guessesByStage[stage]?.[p.id]
      );
      if (pendingBots.length > 0) {
        botBusy = true;
        setTimeout(async () => {
          try {
            if (state.phase !== PHASES.GUESS_STAGE || !state.turn) {
              botBusy = false;
              return;
            }
            const botGuesses = await generateSoloAiGuesses({
              apiKey,
              lockedClues: state.turn.lockedClues,
              demoMode: state.settings.demoMode
            });
            botBusy = false;
            if (state.phase !== PHASES.GUESS_STAGE || !state.turn) return;
            let allDone = false;
            pendingBots.forEach((bot, idx) => {
              const gWord = botGuesses[idx]?.guess || botGuesses[0]?.guess || "gåta";
              const res = submitPlayerGuesses(state, bot.id, [gWord]);
              if (res.allSubmitted) allDone = true;
            });
            if (allDone) {
              finishGuessStage();
            } else {
              renderHost();
              syncAllPlayers();
            }
          } catch (_e) {
            botBusy = false;
          }
        }, 1200);
      }
    }
  }

  async function handlePlayerMessage(playerId, msg) {
    if (!playerId || !msg || !msg.type) return;

    switch (msg.type) {
      case "PING": {
        const isKnown = state.players.some((p) => p.id === playerId);
        if (isKnown) {
          // Skicka BARA uppdatering om mobilens version släpar efter (hindrar blinkningar på mobilen!)
          if (msg.version !== state.version) {
            syncPlayer(playerId);
          }
        } else {
          transport.sendToPlayer(playerId, {
            type: "WELCOME",
            roomCode: state.roomCode,
            registered: false,
            viewState: null
          });
        }
        break;
      }

      case "REGISTER_PLAYER": {
        const existed = state.players.some((p) => p.id === playerId);
        registerOrUpdatePlayer(state, {
          id: playerId,
          name: msg.name,
          avatar: msg.avatar
        });
        if (!existed) sound.playJoin();
        renderHost();
        syncAllPlayers();
        break;
      }

      case "SELECT_WORD": {
        const res = selectPlayerHiddenWord(state, playerId, msg.word);
        if (!res.ok) {
          transport.sendToPlayer(playerId, { type: "FEEDBACK", level: "error", text: res.error });
          return;
        }
        sound.playTick();
        renderHost();
        syncAllPlayers();
        if (res.allReady && state.phase === PHASES.WORD_SELECTION) {
          setTimeout(() => {
            if (state.phase === PHASES.WORD_SELECTION) {
              startTurn(state, 0);
              renderHost();
              syncAllPlayers();
            }
          }, 900);
        }
        break;
      }

      case "SANDBOX_TEST": {
        if (state.phase !== PHASES.SANDBOX) return;
        isAnalyzing = true;
        renderHost();
        try {
          const evalRes = await evaluateClueWithDecision2({
            apiKey,
            hiddenWord: msg.targetWord,
            clueWord: msg.clueWord,
            demoMode: state.settings.demoMode
          });
          isAnalyzing = false;
          if (!evalRes.valid) {
            transport.sendToPlayer(playerId, {
              type: "SANDBOX_RESULT",
              ok: false,
              error: evalRes.reason
            });
            renderHost();
            return;
          }
          const player = state.players.find((p) => p.id === playerId);
          state.sandboxFeed.push({
            playerName: player?.name || "Spelare",
            targetWord: evalRes.hiddenWord,
            clueWord: evalRes.clueWord,
            similarity: evalRes.similarity,
            criteria: evalRes.criteria,
            color: evalRes.color
          });
          transport.sendToPlayer(playerId, {
            type: "SANDBOX_RESULT",
            ok: true,
            result: evalRes
          });
          sound.playClueLocked();
          renderHost();
        } catch (err) {
          isAnalyzing = false;
          const errMsg = err?.message || "Kunde inte nå Gemini Decision 2.";
          hostError = errMsg;
          transport.sendToPlayer(playerId, {
            type: "SANDBOX_RESULT",
            ok: false,
            error: errMsg
          });
          renderHost();
        }
        break;
      }

      case "SUBMIT_CLUE": {
        if (state.phase !== PHASES.CLUE_STAGE || !state.turn) return;
        if (playerId !== state.turn.questionerId) return;
        if (isAnalyzing) return;

        isAnalyzing = true;
        renderHost();
        try {
          const evalRes = await evaluateClueWithDecision2({
            apiKey,
            hiddenWord: state.turn.hiddenWord,
            clueWord: msg.clueWord,
            demoMode: state.settings.demoMode
          });
          isAnalyzing = false;

          const outcome = applyEvaluatedClueAttempt(state, evalRes);
          if (outcome.status === "INVALID") {
            transport.sendToPlayer(playerId, {
              type: "CLUE_ACK",
              level: "error",
              text: outcome.reason
            });
            renderHost();
            return;
          }

          if (outcome.status === "LOCKED_IN") {
            sound.playClueLocked();
            transport.sendToPlayer(playerId, {
              type: "CLUE_ACK",
              level: "info",
              text: `⭐ Fullträff (${Math.round(evalRes.similarity)} %)! Nu får de andra gissa.`
            });
          } else if (outcome.status === "CAP_AUTO_LOCKED") {
            sound.playClueLocked();
            transport.sendToPlayer(playerId, {
              type: "CLUE_ACK",
              level: "info",
              text: `Alla ${state.settings.maxAttempts} försök förbrukade – ditt bästa ord "${outcome.locked.clueWord}" (${Math.round(outcome.locked.similarity)} %) låstes automatiskt!`
            });
          } else if (outcome.status === "BELOW_THRESHOLD") {
            sound.playClueRejected();
            transport.sendToPlayer(playerId, {
              type: "CLUE_ACK",
              level: "error",
              text: `"${evalRes.clueWord}" fick ${Math.round(evalRes.similarity)} % – ordet syns nu på skärmen! Ge ett till som når ${Number(state.settings.threshold)} %.`
            });
          }

          renderHost();
          syncAllPlayers();
        } catch (err) {
          isAnalyzing = false;
          const errMsg = err?.message || "Fel vid anrop till Gemini Decision 2.";
          hostError = errMsg;
          transport.sendToPlayer(playerId, {
            type: "CLUE_ACK",
            level: "error",
            text: errMsg
          });
          renderHost();
        }
        break;
      }

      case "SPEND_TOKEN": {
        const res = spendExtraGuessToken(state, playerId);
        if (!res.ok) {
          transport.sendToPlayer(playerId, { type: "FEEDBACK", level: "error", text: res.error });
          return;
        }
        sound.playTick();
        renderHost();
        syncPlayer(playerId);
        break;
      }

      case "SUBMIT_GUESS": {
        const res = submitPlayerGuesses(state, playerId, msg.guesses);
        if (!res.ok) {
          transport.sendToPlayer(playerId, { type: "FEEDBACK", level: "error", text: res.error });
          return;
        }
        sound.playTick();
        if (res.allSubmitted) {
          finishGuessStage();
        } else {
          renderHost();
          syncAllPlayers();
        }
        break;
      }
    }
  }

  function finishGuessStage() {
    if (state.phase !== PHASES.GUESS_STAGE) return;
    const result = resolveGuessStage(state);
    if (result?.outcome === "SOLVED") {
      sound.playCorrectSolve();
    } else {
      sound.playStageSurvive();
    }
    renderHost();
    syncAllPlayers();
  }

  const onClick = async (ev) => {
    const btn = ev.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;

    switch (action) {
      case "lock-vault":
        lockAndReturnToGate();
        break;

      case "open-solo-mode":
        window.history.replaceState({}, "", "?mode=solo");
        bootSoloApp(apiKey);
        break;

      case "toggle-settings":
        showSettings = !showSettings;
        renderHost();
        break;

      case "toggle-mute":
        sound.muted = !sound.muted;
        renderHost();
        break;

      case "clear-error":
        hostError = null;
        renderHost();
        break;

      case "open-local-player":
        window.open(`${getJoinUrl()}&sim=${Math.random().toString(36).slice(2, 6)}`, "_blank");
        break;

      case "copy-join-url":
        try {
          await navigator.clipboard.writeText(getJoinUrl());
          apiStatusText = "Anslutningslänken kopierades till urklipp!";
          renderHost();
        } catch (_e) {}
        break;

      case "test-api-key": {
        const inp = document.getElementById("host-api-key-input");
        const val = (inp?.value || "").trim();
        if (val && !val.startsWith("••••")) {
          apiKey = val;
          saveSessionUnlockedApiKey(apiKey);
        }
        if (!apiKey) {
          apiStatusText = "Ingen aktiv API-nyckel hittades.";
          renderHost();
          break;
        }
        apiStatusText = "Testar anrop mot Gemini Decision 2...";
        renderHost();
        try {
          const check = await testDecision2ApiKey(apiKey);
          apiStatusText = `✓ Gemini Decision 2 svarade på ${check.latencyMs} ms! (träd→rot = ${check.sample.similarity}%)`;
          state.settings.demoMode = false;
        } catch (err) {
          apiStatusText = `✕ Fel: ${err?.message || "Kunde inte nå API:et"}`;
        }
        renderHost();
        break;
      }

      case "remove-player":
        removePlayerInLobby(state, btn.dataset.playerId);
        renderHost();
        syncAllPlayers();
        break;

      case "start-sandbox":
        startSandboxPhase(state);
        renderHost();
        syncAllPlayers();
        break;

      case "start-round-1":
        startRoundWordSelection(state, 1, Object.keys(SOLO_CURATED_CLUES));
        renderHost();
        syncAllPlayers();
        break;

      case "begin-first-turn":
        startTurn(state, 0);
        renderHost();
        syncAllPlayers();
        break;

      case "force-clue-timeout":
        if (state.phase === PHASES.CLUE_STAGE && state.turn) {
          const fb = buildFallbackAttemptForTimeout(state);
          lockClueForCurrentStage(state, fb, true);
          sound.playClueLocked();
          renderHost();
          syncAllPlayers();
        }
        break;

      case "force-guess-resolve":
        finishGuessStage();
        break;

      case "advance-next-stage":
        if (state.phase === PHASES.STAGE_FEEDBACK && state.turn) {
          beginClueStage(state, state.turn.stage + 1);
          renderHost();
          syncAllPlayers();
        }
        break;

      case "next-turn":
        advanceAfterTurnReveal(state);
        if (state.phase === PHASES.GAME_OVER) launchConfetti(160);
        renderHost();
        syncAllPlayers();
        break;

      case "start-next-round":
        startRoundWordSelection(state, state.round + 1, Object.keys(SOLO_CURATED_CLUES));
        renderHost();
        syncAllPlayers();
        break;

      case "play-again-same-players":
        for (const p of state.players) {
          p.score = 0;
          p.tokens = p.isBot ? 0 : 2;
        }
        startRoundWordSelection(state, 1, Object.keys(SOLO_CURATED_CLUES));
        renderHost();
        syncAllPlayers();
        break;

      case "return-to-lobby":
        state.players = state.players.filter((p) => !p.isBot);
        for (const p of state.players) {
          p.score = 0;
          p.tokens = 2;
        }
        state.phase = PHASES.LOBBY;
        state.turn = null;
        state.phaseDeadline = null;
        renderHost();
        syncAllPlayers();
        break;
    }
  };

  const onChange = (ev) => {
    const el = ev.target.closest("[data-setting]");
    if (!el) return;
    const key = el.dataset.setting;
    if (el.type === "checkbox") {
      state.settings[key] = el.checked;
    } else {
      state.settings[key] = Number(el.value);
    }
    renderHost();
    syncAllPlayers();
  };

  const onSubmit = async (ev) => {
    const form = ev.target.closest("[data-form]");
    if (!form) return;
    ev.preventDefault();

    if (form.dataset.form === "host-sandbox-test") {
      const fd = new FormData(form);
      const targetWord = String(fd.get("targetWord") || "").trim();
      const clueWord = String(fd.get("clueWord") || "").trim();
      if (!targetWord || !clueWord) return;

      isAnalyzing = true;
      renderHost();
      try {
        const evalRes = await evaluateClueWithDecision2({
          apiKey,
          hiddenWord: targetWord,
          clueWord,
          demoMode: state.settings.demoMode
        });
        isAnalyzing = false;
        if (!evalRes.valid) {
          hostError = evalRes.reason;
        } else {
          state.sandboxFeed.push({
            playerName: "Värd",
            targetWord: evalRes.hiddenWord,
            clueWord: evalRes.clueWord,
            similarity: evalRes.similarity,
            criteria: evalRes.criteria,
            color: evalRes.color
          });
          sound.playClueLocked();
        }
      } catch (err) {
        isAnalyzing = false;
        hostError = err?.message || "Fel vid anrop till Gemini Decision 2.";
      }
      renderHost();
    }
  };

  const timerId = setInterval(() => {
    if (!state.phaseDeadline) return;
    const timerEl = appEl.querySelector(".timer-value");
    if (timerEl) {
      const txt = formatRemainingSeconds(state.phaseDeadline) || "0s";
      if (timerEl.textContent !== txt) {
        timerEl.textContent = txt;
      }
    }

    if (Date.now() >= state.phaseDeadline && !resolvingTimeout && !isAnalyzing) {
      resolvingTimeout = true;
      try {
        if (state.phase === PHASES.CLUE_STAGE && state.turn) {
          const fb = buildFallbackAttemptForTimeout(state);
          lockClueForCurrentStage(state, fb, true);
          sound.playClueLocked();
          renderHost();
          syncAllPlayers();
        } else if (state.phase === PHASES.GUESS_STAGE) {
          finishGuessStage();
        } else if (state.phase === PHASES.STAGE_FEEDBACK && state.turn) {
          beginClueStage(state, state.turn.stage + 1);
          renderHost();
          syncAllPlayers();
        }
      } finally {
        resolvingTimeout = false;
      }
    }
  }, 250);

  appEl.addEventListener("click", onClick);
  appEl.addEventListener("change", onChange);
  appEl.addEventListener("submit", onSubmit);
  setActiveCleanup(() => {
    clearInterval(timerId);
    transport.destroy();
    appEl.removeEventListener("click", onClick);
    appEl.removeEventListener("change", onChange);
    appEl.removeEventListener("submit", onSubmit);
  });

  renderHost();
  qrSvg = await generateQrSvg(getJoinUrl());
  renderHost();
  await transport.start();
}

// ============================================================================
// 4. PLAYER CONTROLLER (Spelarens mobil efter QR-skanning)
// ============================================================================
async function bootPlayerApp(apiKey, roomCode, simSlot = null) {
  const storageSuffix = simSlot ? `_${simSlot}` : "";
  let playerId = localStorage.getItem(STORAGE_KEYS.PLAYER_ID + storageSuffix);
  if (!playerId) {
    playerId = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(STORAGE_KEYS.PLAYER_ID + storageSuffix, playerId);
  }

  let draftName = localStorage.getItem(STORAGE_KEYS.PLAYER_NAME + storageSuffix) || "";
  let draftAvatar = localStorage.getItem(STORAGE_KEYS.PLAYER_AVATAR + storageSuffix) || "";
  if (!draftAvatar) {
    const pick = QUICK_EMOJIS[Math.floor(Math.random() * QUICK_EMOJIS.length)];
    draftAvatar = generateEmojiAvatar(pick.emoji, pick.bg);
  }

  let connected = false;
  let registered = false;
  let editingProfile = false;
  let cameraOpen = false;
  let viewState = null;
  let pendingBusy = false;
  let playerFeedback = null;
  let sandboxResult = null;
  let hideSecretWord = false;
  let pickedWordDraft = null;
  let localDeadline = null;

  const camera = new SelfieCameraController();

  const transport = new PlayerTransport(roomCode, playerId, {
    onConnectionChange: (st) => {
      connected = Boolean(st.connected);
      if (st.error && !connected) {
        playerFeedback = { type: "error", text: st.error };
      } else if (connected && playerFeedback?.text?.includes("Hittar ingen aktiv dator")) {
        playerFeedback = null;
      }
      renderMobile();
    },
    onHostMessage: (msg) => {
      if (!msg || !msg.type) return;

      if (msg.type === "WELCOME") {
        const wasConnected = connected;
        connected = true;
        let stateChanged = !wasConnected;
        if (msg.registered && msg.viewState) {
          if (!registered || msg.viewState.version !== viewState?.version) {
            registered = true;
            viewState = msg.viewState;
            syncLocalDeadline(msg.viewState);
            stateChanged = true;
          }
        }
        if (stateChanged) renderMobile();
      } else if (msg.type === "STATE_SYNC") {
        const wasConnected = connected;
        connected = true;
        pendingBusy = false;
        const isSameVersion =
          registered &&
          viewState &&
          msg.viewState &&
          msg.viewState.version === viewState.version;
        if (!wasConnected || !isSameVersion) {
          const prevPhase = viewState?.phase;
          viewState = msg.viewState;
          if (viewState?.me) {
            registered = true;
          }
          if (prevPhase !== viewState?.phase) {
            pickedWordDraft = null;
          }
          // Rensa eventuell gammal "låg %" varning när ett nytt ord når målet!
          if (prevPhase !== viewState?.phase && viewState?.phase === PHASES.GUESS_STAGE) {
            playerFeedback = null;
          }
          syncLocalDeadline(viewState);
          renderMobile();
        }
      } else if (msg.type === "FEEDBACK" || msg.type === "CLUE_ACK") {
        pendingBusy = false;
        playerFeedback = {
          type: msg.level === "error" ? "error" : "info",
          text: msg.text
        };
        renderMobile();
      } else if (msg.type === "SANDBOX_RESULT") {
        pendingBusy = false;
        if (!msg.ok) {
          playerFeedback = { type: "error", text: msg.error };
        } else {
          sandboxResult = msg.result;
          playerFeedback = null;
        }
        renderMobile();
      }
    }
  });

  function syncLocalDeadline(vs) {
    if (!vs || !vs.phaseDeadline) {
      localDeadline = null;
      return;
    }
    const skew = vs.serverNow ? Date.now() - vs.serverNow : 0;
    localDeadline = vs.phaseDeadline + skew;
  }

  function renderMobile() {
    const html = renderPlayerScreen({
      roomCode,
      connected,
      registered,
      editingProfile,
      draftName,
      draftAvatar,
      cameraOpen,
      viewState: localDeadline && viewState ? { ...viewState, phaseDeadline: localDeadline } : viewState,
      pendingBusy,
      playerFeedback,
      sandboxResult,
      hideSecretWord,
      pickedWordDraft
    });
    renderPreservingInputs(appEl, html);

    if (cameraOpen) {
      const videoEl = document.getElementById("selfie-video");
      if (videoEl && camera.stream && videoEl.srcObject !== camera.stream) {
        videoEl.srcObject = camera.stream;
        videoEl.play().catch(() => {});
      }
    }
  }

  const onClick = async (ev) => {
    const btn = ev.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;

    switch (action) {
      case "retry-host-connect":
        playerFeedback = { type: "info", text: `Söker efter rum ${roomCode}...` };
        renderMobile();
        transport.retryNow();
        break;

      case "switch-to-solo":
        camera.stop();
        window.history.replaceState({}, "", "?mode=solo");
        bootSoloApp(apiKey);
        break;

      case "dismiss-feedback":
        playerFeedback = null;
        renderMobile();
        break;

      case "start-camera": {
        const nameInp = document.getElementById("player-name-input");
        if (nameInp) draftName = nameInp.value;
        cameraOpen = true;
        renderMobile();
        try {
          const videoEl = document.getElementById("selfie-video");
          await camera.start(videoEl);
        } catch (err) {
          cameraOpen = false;
          playerFeedback = {
            type: "error",
            text: err?.message || "Kunde inte starta kameran. Prova knappen 'Systemkamera / bild'."
          };
          renderMobile();
        }
        break;
      }

      case "capture-selfie": {
        const nameInp = document.getElementById("player-name-input");
        if (nameInp) draftName = nameInp.value;
        try {
          const videoEl = document.getElementById("selfie-video");
          draftAvatar = camera.captureFromVideo(videoEl, 160);
          localStorage.setItem(STORAGE_KEYS.PLAYER_AVATAR + storageSuffix, draftAvatar);
          cameraOpen = false;
        } catch (err) {
          playerFeedback = { type: "error", text: err?.message || "Kunde inte ta bilden." };
        }
        renderMobile();
        break;
      }

      case "stop-camera":
        camera.stop();
        cameraOpen = false;
        renderMobile();
        break;

      case "pick-emoji-avatar": {
        const nameInp = document.getElementById("player-name-input");
        if (nameInp) draftName = nameInp.value;
        camera.stop();
        cameraOpen = false;
        draftAvatar = generateEmojiAvatar(btn.dataset.emoji, btn.dataset.bg);
        localStorage.setItem(STORAGE_KEYS.PLAYER_AVATAR + storageSuffix, draftAvatar);
        renderMobile();
        break;
      }

      case "edit-profile":
        editingProfile = true;
        renderMobile();
        break;

      case "cancel-edit-profile":
        camera.stop();
        cameraOpen = false;
        editingProfile = false;
        renderMobile();
        break;

      case "pick-envelope-word":
        pickedWordDraft = btn.dataset.word;
        renderMobile();
        break;

      case "confirm-envelope-word":
        if (pickedWordDraft) {
          transport.send({ type: "SELECT_WORD", word: pickedWordDraft });
        }
        break;

      case "toggle-secret-visibility":
        hideSecretWord = !hideSecretWord;
        renderMobile();
        break;

      case "spend-token":
        transport.send({ type: "SPEND_TOKEN" });
        break;
    }
  };

  const onChange = async (ev) => {
    if (ev.target.id === "selfie-file-input") {
      const nameInp = document.getElementById("player-name-input");
      if (nameInp) draftName = nameInp.value;
      const file = ev.target.files?.[0];
      if (!file) return;
      try {
        draftAvatar = await resizeImageFileToAvatar(file, 160);
        localStorage.setItem(STORAGE_KEYS.PLAYER_AVATAR + storageSuffix, draftAvatar);
        camera.stop();
        cameraOpen = false;
        renderMobile();
      } catch (err) {
        playerFeedback = { type: "error", text: err?.message || "Kunde inte läsa bilden." };
        renderMobile();
      }
    }
  };

  const onSubmit = (ev) => {
    const form = ev.target.closest("[data-form]");
    if (!form) return;
    ev.preventDefault();
    const formType = form.dataset.form;
    const fd = new FormData(form);

    if (formType === "register-player") {
      const cleanName = String(fd.get("playerName") || "").trim();
      if (!cleanName) return;
      camera.stop();
      cameraOpen = false;
      draftName = cleanName;
      localStorage.setItem(STORAGE_KEYS.PLAYER_NAME + storageSuffix, draftName);
      localStorage.setItem(STORAGE_KEYS.PLAYER_AVATAR + storageSuffix, draftAvatar);
      registered = true;
      editingProfile = false;
      transport.send({
        type: "REGISTER_PLAYER",
        name: draftName,
        avatar: draftAvatar
      });
      renderMobile();
    } else if (formType === "mobile-sandbox-test") {
      const targetWord = String(fd.get("targetWord") || "").trim();
      const clueWord = String(fd.get("clueWord") || "").trim();
      if (!targetWord || !clueWord) return;
      pendingBusy = true;
      playerFeedback = null;
      renderMobile();
      transport.send({ type: "SANDBOX_TEST", targetWord, clueWord });
    } else if (formType === "submit-clue") {
      const clueWord = String(fd.get("clueWord") || "").trim();
      if (!clueWord) return;
      pendingBusy = true;
      playerFeedback = null;
      form.reset();
      renderMobile();
      transport.send({ type: "SUBMIT_CLUE", clueWord });
    } else if (formType === "submit-guess") {
      const g1 = String(fd.get("guess1") || "").trim();
      const g2 = String(fd.get("guess2") || "").trim();
      const guesses = [g1, g2].filter(Boolean);
      if (guesses.length === 0) return;
      pendingBusy = true;
      playerFeedback = null;
      renderMobile();
      transport.send({ type: "SUBMIT_GUESS", guesses });
    }
  };

  // Kontinuerlig synk-kontroll var 2.2 sekund så mobilen ALDRIG tappar synk med datorns ord eller fas!
  const syncHeartbeatId = setInterval(() => {
    if (connected) {
      transport.send({ type: "PING", version: viewState?.version || 0 });
    }
  }, 2200);

  const timerId = setInterval(() => {
    if (!localDeadline) return;
    const tEl = appEl.querySelector("[data-timer-text]");
    if (tEl) {
      const txt = formatRemainingSeconds(localDeadline) || "0s";
      if (tEl.textContent !== txt) tEl.textContent = txt;
    }
  }, 250);

  appEl.addEventListener("click", onClick);
  appEl.addEventListener("change", onChange);
  appEl.addEventListener("submit", onSubmit);
  setActiveCleanup(() => {
    clearInterval(syncHeartbeatId);
    clearInterval(timerId);
    camera.stop();
    transport.destroy();
    appEl.removeEventListener("click", onClick);
    appEl.removeEventListener("change", onChange);
    appEl.removeEventListener("submit", onSubmit);
  });

  renderMobile();
  await transport.start();
}

// ============================================================================
// ENTRYPOINT:
// - Mobiler som skannar QR-koden (`?room=KOD`) kopplar direkt upp mot datorns upplåsta rum UTAN lösenord!
// - Datorn som hostar (eller 1-skärmsläge utan `?room=`) låses upp med lösenordet.
// ============================================================================
const bootParams = new URLSearchParams(window.location.search);
const bootRoom = (bootParams.get("room") || "").trim().toUpperCase();
const bootSim = bootParams.get("sim") || null;

if (bootRoom) {
  bootPlayerApp(null, bootRoom, bootSim);
} else {
  bootGateOrRoute();
}
