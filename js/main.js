/**
 * Huvudkontroller för Gissa Ordet.
 * Avgör automatiskt om enheten är Värddator (Host) eller Mobilspelare (via `?room=KOD`).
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
import { evaluateClueWithDecision2, testDecision2ApiKey } from "./decisions.js";
import { HostTransport, PlayerTransport, generateRoomCode } from "./network.js";
import { generateQrSvg } from "./qr.js";
import { renderHostScreen, formatRemainingSeconds } from "./hostView.js";
import { renderPlayerScreen, QUICK_EMOJIS } from "./playerView.js";
import {
  SelfieCameraController,
  resizeImageFileToAvatar,
  generateEmojiAvatar
} from "./camera.js";
import { sound } from "./sound.js";

const STORAGE_KEYS = {
  API_KEY: "gissaordet_gemini_api_key",
  HOST_ROOM: "gissaordet_host_room_code",
  PLAYER_ID: "gissaordet_player_id",
  PLAYER_NAME: "gissaordet_player_name",
  PLAYER_AVATAR: "gissaordet_player_avatar"
};

const appEl = document.getElementById("app");

/**
 * Bevarar fokus och inmatad text om DOM:en renderas om medan någon skriver i ett fält.
 */
function renderPreservingInputs(container, html) {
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

  // Spara osparade textvärden i synliga inputs
  const draftValues = new Map();
  container.querySelectorAll("input[type='text'], input[type='password']").forEach((inp) => {
    const key = inp.id ? `#${inp.id}` : inp.name ? `[name="${inp.name}"]` : null;
    if (key && inp.id !== "host-api-key-input") {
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
// HOST CONTROLLER (Datorskärmen / Storskärmen)
// ============================================================================
async function bootHostApp() {
  let roomCode = sessionStorage.getItem(STORAGE_KEYS.HOST_ROOM);
  if (!roomCode) {
    roomCode = generateRoomCode(5);
    sessionStorage.setItem(STORAGE_KEYS.HOST_ROOM, roomCode);
  }

  const state = createInitialGameState(roomCode);
  let apiKey = localStorage.getItem(STORAGE_KEYS.API_KEY) || "";
  if (!apiKey) {
    // Om ingen API-nyckel är inlagd ännu, håll demoläge lättillgängligt men ej påtvingat
    state.settings.demoMode = false;
  }

  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  const joinUrl = `${baseUrl}?room=${encodeURIComponent(roomCode)}`;
  let qrSvg = "";
  let apiStatusText = apiKey ? "Sparad API-nyckel laddad lokalt." : "";
  let networkStatusText = "Startar rum...";
  let isAnalyzing = false;
  let hostError = null;
  let resolvingTimeout = false;

  const transport = new HostTransport(roomCode, {
    onStatusChange: (st) => {
      networkStatusText = st.message || "Realtidssynk aktiv";
      renderHost();
    },
    onPlayerMessage: (playerId, msg) => handlePlayerMessage(playerId, msg)
  });

  function renderHost() {
    const html = renderHostScreen({
      state,
      joinUrl,
      qrSvg,
      apiKeyPresent: Boolean(apiKey),
      apiStatusText,
      networkStatusText,
      isAnalyzing,
      muted: sound.muted,
      hostError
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
      syncPlayer(p.id);
    }
  }

  async function handlePlayerMessage(playerId, msg) {
    if (!playerId || !msg || !msg.type) return;

    switch (msg.type) {
      case "PING": {
        const isKnown = state.players.some((p) => p.id === playerId);
        transport.sendToPlayer(playerId, {
          type: "WELCOME",
          roomCode: state.roomCode,
          registered: isKnown,
          viewState: isKnown ? buildPlayerViewState(state, playerId) : null
        });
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
        // Om alla spelare har valt sitt ord -> starta första turen automatiskt efter 900 ms!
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
              text: `Fullträff (${evalRes.similarity.toFixed(1)} %)! Ledtråden är nu låst.`
            });
          } else if (outcome.status === "CAP_AUTO_LOCKED") {
            sound.playClueLocked();
            transport.sendToPlayer(playerId, {
              type: "CLUE_ACK",
              level: "info",
              text: `Alla ${state.settings.maxAttempts} försök förbrukade – ditt högsta ord "${outcome.locked.clueWord}" (${outcome.locked.similarity.toFixed(1)} %) låstes automatiskt!`
            });
          } else if (outcome.status === "BELOW_THRESHOLD") {
            sound.playClueRejected();
            transport.sendToPlayer(playerId, {
              type: "CLUE_ACK",
              level: "error",
              text: `"${evalRes.clueWord}" fick ${evalRes.similarity.toFixed(1)} % (krävs ${state.settings.threshold} %). Försök komma närmare!`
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

  // Event-delegering för Host-knappar & formulär
  appEl.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;

    switch (action) {
      case "toggle-mute":
        sound.muted = !sound.muted;
        renderHost();
        break;

      case "clear-error":
        hostError = null;
        renderHost();
        break;

      case "open-local-player":
        window.open(`${joinUrl}&sim=${Math.random().toString(36).slice(2, 6)}`, "_blank");
        break;

      case "copy-join-url":
        try {
          await navigator.clipboard.writeText(joinUrl);
          apiStatusText = "Anslutningslänken kopierades till urklipp!";
          renderHost();
        } catch (_e) {}
        break;

      case "save-api-key": {
        const inp = document.getElementById("host-api-key-input");
        const val = (inp?.value || "").trim();
        if (val && !val.startsWith("••••")) {
          apiKey = val;
          localStorage.setItem(STORAGE_KEYS.API_KEY, apiKey);
          state.settings.demoMode = false;
          apiStatusText = "✓ API-nyckel sparad lokalt på datorn.";
        } else if (!val) {
          apiKey = "";
          localStorage.removeItem(STORAGE_KEYS.API_KEY);
          apiStatusText = "API-nyckel rensad.";
        }
        renderHost();
        break;
      }

      case "test-api-key": {
        const inp = document.getElementById("host-api-key-input");
        const val = (inp?.value || "").trim();
        if (val && !val.startsWith("••••")) {
          apiKey = val;
          localStorage.setItem(STORAGE_KEYS.API_KEY, apiKey);
        }
        if (!apiKey) {
          apiStatusText = "Skriv in din Gemini API-nyckel först.";
          renderHost();
          break;
        }
        apiStatusText = "Testar anrop mot Gemini Decision 2...";
        renderHost();
        try {
          const check = await testDecision2ApiKey(apiKey);
          apiStatusText = `✓ Gemini Decision 2 redo! (${check.latencyMs} ms — träd→rot = ${check.sample.similarity}%)`;
          state.settings.demoMode = false;
        } catch (err) {
          apiStatusText = `✕ Fel: ${err?.message || "Kunde inte nå API:et"}`;
        }
        renderHost();
        break;
      }

      case "remove-player": {
        removePlayerInLobby(state, btn.dataset.playerId);
        renderHost();
        syncAllPlayers();
        break;
      }

      case "start-sandbox":
        startSandboxPhase(state);
        renderHost();
        syncAllPlayers();
        break;

      case "start-round-1":
        startRoundWordSelection(state, 1);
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
        renderHost();
        syncAllPlayers();
        break;

      case "start-next-round":
        startRoundWordSelection(state, state.round + 1);
        renderHost();
        syncAllPlayers();
        break;

      case "play-again-same-players":
        for (const p of state.players) {
          p.score = 0;
          p.tokens = 2;
        }
        startRoundWordSelection(state, 1);
        renderHost();
        syncAllPlayers();
        break;

      case "return-to-lobby":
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
  });

  appEl.addEventListener("change", (ev) => {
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
  });

  appEl.addEventListener("submit", async (ev) => {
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
  });

  // Lättviktig nedräkningstimer (var 250 ms) som INTE förstör fokus i inputs!
  setInterval(() => {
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

  // Initiera QR-kod & nätverk
  renderHost();
  qrSvg = await generateQrSvg(joinUrl);
  renderHost();
  await transport.start();
}

// ============================================================================
// PLAYER CONTROLLER (Spelarens mobil efter QR-skanning)
// ============================================================================
async function bootPlayerApp(roomCode, simSlot = null) {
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
      connected = st.connected;
      renderMobile();
    },
    onHostMessage: (msg) => {
      if (!msg || !msg.type) return;

      if (msg.type === "WELCOME") {
        connected = true;
        if (msg.registered && msg.viewState) {
          registered = true;
          viewState = msg.viewState;
          syncLocalDeadline(msg.viewState);
        }
        renderMobile();
      } else if (msg.type === "STATE_SYNC") {
        connected = true;
        pendingBusy = false;
        const prevPhase = viewState?.phase;
        viewState = msg.viewState;
        if (viewState?.me) {
          registered = true;
        }
        if (prevPhase !== viewState?.phase) {
          pickedWordDraft = null;
        }
        syncLocalDeadline(viewState);
        renderMobile();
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
    // Justera för eventuell klockskillnad mellan dator och mobil
    const skew = vs.serverNow ? Date.now() - vs.serverNow : 0;
    localDeadline = vs.phaseDeadline + skew;
  }

  function renderMobile() {
    if (cameraOpen) {
      // Rendera bara om videon inte redan är monterad och aktiv
    }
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

  appEl.addEventListener("click", async (ev) => {
    const btn = ev.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;

    switch (action) {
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
  });

  appEl.addEventListener("change", async (ev) => {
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
  });

  appEl.addEventListener("submit", (ev) => {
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
  });

  // Lättviktig mobil timer-uppdatering som inte saboterar tangentbordsinmatning
  setInterval(() => {
    if (!localDeadline) return;
    const tEl = appEl.querySelector("[data-timer-text]");
    if (tEl) {
      const txt = formatRemainingSeconds(localDeadline) || "0s";
      if (tEl.textContent !== txt) tEl.textContent = txt;
    }
  }, 250);

  renderMobile();
  await transport.start();
}

// ============================================================================
// BOOTSTRAP & URL ROUTING
// ============================================================================
const params = new URLSearchParams(window.location.search);
const roomParam = (params.get("room") || "").trim().toUpperCase();
const simParam = params.get("sim") || null;

if (roomParam) {
  bootPlayerApp(roomParam, simParam);
} else {
  bootHostApp();
}
