/**
 * Spelmotor & tillståndsmaskin för Gissa Ordet (Devil's Plan: Hidden Word – Svensk utgåva).
 *
 * Hanterar hela spelcykeln deterministiskt på Hosten och skapar sanerade vyer för:
 *  - Storskärmen (Host) – avslöjar ALDRIG det gömda ordet eller underkända <90 %-försök förrän turen är slut!
 *  - Varje enskild spelares mobil – visar spelarens egna 5 kuvertord, egna valda gömda ord,
 *    ordgivarens privata försökshistorik, eller gissarens inmatning + Pollett (extra gissning).
 */

import { computeCriteriaColor } from "./color.js";
import {
  FALLBACK_CLUES_BY_WORD,
  dealWordEnvelopes,
  isCorrectSwedishGuess,
  normalizeSwedishWord
} from "./words.js";

export const PHASES = {
  LOBBY: "LOBBY",
  SANDBOX: "SANDBOX",
  WORD_SELECTION: "WORD_SELECTION",
  CLUE_STAGE: "CLUE_STAGE",
  GUESS_STAGE: "GUESS_STAGE",
  STAGE_FEEDBACK: "STAGE_FEEDBACK",
  TURN_REVEAL: "TURN_REVEAL",
  ROUND_SUMMARY: "ROUND_SUMMARY",
  GAME_OVER: "GAME_OVER"
};

// Poängtabell i Runda 1 (multipliceras med 2× i Runda 2!)
export const BASE_GUESSER_POINTS = { 1: 6, 2: 3, 3: 1 };
export const BASE_QUESTIONER_SURVIVE_POINTS = { 1: 1, 2: 2, 3: 3 };

export function createInitialGameState(roomCode) {
  return {
    roomCode,
    phase: PHASES.LOBBY,
    settings: {
      threshold: 90,        // 90 % i vår version (95 % i tv-serien)
      clueSeconds: 120,     // 2 min per ledtrådssteg
      guessSeconds: 45,     // 45 sek gissningstid
      maxAttempts: 10,      // Max 10 försök per steg
      totalRounds: 2,       // 2 rundor (Runda 2 = 2× poäng)
      enableSandbox: true,  // Valfri Sandbox innan Runda 1
      demoMode: false       // Kan slås på om man saknar API-nyckel
    },
    players: [],            // [{ id, name, avatar, score, tokens, connected, joinedAt }]
    usedWords: [],          // Alla ord som redan delats ut i tidigare rundor
    round: 1,
    envelopes: {},          // playerId -> [5 svenska substantiv]
    selectedWords: {},      // playerId -> valt gömt ord för aktuell runda
    turnOrder: [],          // [playerId, ...] slumpad turordning för aktuell runda
    turnIndex: 0,
    turn: null,             // Aktuell tur-data
    sandboxFeed: [],        // Senaste publika/egna tester i Sandbox-fasen (utan hemliga matchord)
    history: [],            // Avslutade turer i matchen
    phaseDeadline: null     // Timestamp (ms) för nedräkning
  };
}

export function registerOrUpdatePlayer(state, { id, name, avatar }) {
  const cleanName = (name || "").trim().slice(0, 20) || "Spelare";
  const existing = state.players.find((p) => p.id === id);
  if (existing) {
    existing.name = cleanName;
    if (avatar) existing.avatar = avatar;
    existing.connected = true;
    return existing;
  }
  const player = {
    id,
    name: cleanName,
    avatar: avatar || null,
    score: 0,
    tokens: 2, // 2 Polletter per match för att låsa upp en extra gissning (max 1 per gömt ord)
    connected: true,
    joinedAt: Date.now()
  };
  state.players.push(player);
  return player;
}

export function removePlayerInLobby(state, playerId) {
  if (state.phase !== PHASES.LOBBY) return;
  state.players = state.players.filter((p) => p.id !== playerId);
}

export function startSandboxPhase(state) {
  state.phase = PHASES.SANDBOX;
  state.sandboxFeed = [];
  state.phaseDeadline = null;
}

export function startRoundWordSelection(state, roundNumber = 1) {
  state.round = roundNumber;
  state.phase = PHASES.WORD_SELECTION;
  state.selectedWords = {};

  const playerIds = state.players.map((p) => p.id);
  const exclude = new Set(state.usedWords.map(normalizeSwedishWord));
  const envelopes = dealWordEnvelopes(playerIds, 5, exclude);
  state.envelopes = envelopes;

  for (const words of Object.values(envelopes)) {
    state.usedWords.push(...words);
  }

  // Slumpa turordningen för denna runda
  const order = [...playerIds];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  state.turnOrder = order;
  state.turnIndex = 0;
  state.phaseDeadline = null;
}

export function selectPlayerHiddenWord(state, playerId, word) {
  if (state.phase !== PHASES.WORD_SELECTION) return { ok: false, error: "Inte i ordvalsfas." };
  const allowed = state.envelopes[playerId] || [];
  const match = allowed.find((w) => normalizeSwedishWord(w) === normalizeSwedishWord(word));
  if (!match) {
    return { ok: false, error: "Ordet finns inte i ditt kuvert." };
  }
  state.selectedWords[playerId] = match;
  return {
    ok: true,
    allReady: state.players.every((p) => Boolean(state.selectedWords[p.id]))
  };
}

export function startTurn(state, turnIndex = 0) {
  state.turnIndex = turnIndex;
  const questionerId = state.turnOrder[turnIndex];
  const hiddenWord = state.selectedWords[questionerId];

  state.turn = {
    round: state.round,
    multiplier: state.round >= 2 ? 2 : 1,
    questionerId,
    hiddenWord,
    stage: 1,                  // 1, 2 eller 3
    questionerEarnedPoints: 0, // Poäng säkrade från överlevda steg under denna tur
    lockedClues: [],           // [{ stage, clueWord, similarity, criteria, color, autoFallback }]
    currentAttempts: [],       // Privata försök i nuvarande steg (<90 %)
    lastAttemptPulse: null,    // Anonym puls på storskärmen ("Försök 2/10 under 90 %")
    guessesByStage: { 1: {}, 2: {}, 3: {} }, // stage -> { playerId: { guesses: ["..."], usedToken: bool } }
    tokenUsedThisTurn: {},     // playerId -> true (max 1 pollett per gömt ord!)
    result: null               // Sätts vid TURN_REVEAL
  };

  beginClueStage(state, 1);
}

export function beginClueStage(state, stageNumber) {
  state.turn.stage = stageNumber;
  state.turn.currentAttempts = [];
  state.turn.lastAttemptPulse = null;
  state.phase = PHASES.CLUE_STAGE;
  state.phaseDeadline = Date.now() + state.settings.clueSeconds * 1000;
}

/**
 * Registrerar ett utvärderat ledtrådsförsök från Ordgivaren.
 * Returnerar vad som hände: "INVALID", "BELOW_THRESHOLD", "LOCKED_IN", eller "CAP_AUTO_LOCKED".
 */
export function applyEvaluatedClueAttempt(state, evalResult) {
  if (state.phase !== PHASES.CLUE_STAGE || !state.turn) {
    return { status: "IGNORED" };
  }

  if (!evalResult.valid) {
    return { status: "INVALID", reason: evalResult.reason };
  }

  // Kontrollera att samma ledtråd inte redan har låsts in i ett tidigare steg
  const normClue = normalizeSwedishWord(evalResult.clueWord);
  const alreadyLocked = state.turn.lockedClues.some(
    (c) => normalizeSwedishWord(c.clueWord) === normClue
  );
  if (alreadyLocked) {
    return {
      status: "INVALID",
      reason: `"${evalResult.clueWord}" har redan använts i ett tidigare steg!`
    };
  }

  const attemptEntry = {
    attemptNumber: state.turn.currentAttempts.length + 1,
    clueWord: evalResult.clueWord,
    similarity: evalResult.similarity,
    criteria: evalResult.criteria,
    color: evalResult.color,
    timestamp: Date.now()
  };

  state.turn.currentAttempts.push(attemptEntry);

  // Nådde försöket >= tröskelvärdet (90 %)? Lås in OMEDELBART!
  if (evalResult.similarity >= state.settings.threshold) {
    lockClueForCurrentStage(state, attemptEntry, false);
    return { status: "LOCKED_IN", locked: state.turn.lockedClues.at(-1) };
  }

  // Har ordgivaren förbrukat alla 10 försök utan att nå 90 %? Lås automatiskt in bästa försöket!
  if (state.turn.currentAttempts.length >= state.settings.maxAttempts) {
    const bestAttempt = [...state.turn.currentAttempts].sort(
      (a, b) => b.similarity - a.similarity
    )[0];
    lockClueForCurrentStage(state, bestAttempt, true);
    return { status: "CAP_AUTO_LOCKED", locked: state.turn.lockedClues.at(-1) };
  }

  state.turn.lastAttemptPulse = {
    attemptNumber: attemptEntry.attemptNumber,
    maxAttempts: state.settings.maxAttempts,
    at: Date.now()
  };

  return { status: "BELOW_THRESHOLD", attempt: attemptEntry };
}

export function lockClueForCurrentStage(state, attemptOrFallback, autoFallback = false) {
  const locked = {
    stage: state.turn.stage,
    clueWord: attemptOrFallback.clueWord,
    similarity: attemptOrFallback.similarity,
    criteria: attemptOrFallback.criteria,
    color: attemptOrFallback.color,
    autoFallback
  };
  state.turn.lockedClues.push(locked);
  state.phase = PHASES.GUESS_STAGE;
  state.phaseDeadline = Date.now() + state.settings.guessSeconds * 1000;
}

/**
 * Om tiden går ut i CLUE_STAGE: välj högsta försöket om minst 1 finns, annars skapa en reservledtråd.
 */
export function buildFallbackAttemptForTimeout(state) {
  if (state.turn.currentAttempts.length > 0) {
    return [...state.turn.currentAttempts].sort((a, b) => b.similarity - a.similarity)[0];
  }
  const hiddenNorm = normalizeSwedishWord(state.turn.hiddenWord);
  const used = new Set(state.turn.lockedClues.map((c) => normalizeSwedishWord(c.clueWord)));
  let candidate = FALLBACK_CLUES_BY_WORD[hiddenNorm] || "föremål";
  if (used.has(normalizeSwedishWord(candidate))) {
    candidate = state.turn.stage === 2 ? "begrepp" : "vardag";
  }
  const criteria = { semantic: 78, contextual: 91, relational: 82 };
  return {
    clueWord: candidate,
    similarity: Math.max(state.settings.threshold, 90.5),
    criteria,
    color: computeCriteriaColor(criteria)
  };
}

export function spendExtraGuessToken(state, playerId) {
  if (state.phase !== PHASES.GUESS_STAGE || !state.turn) {
    return { ok: false, error: "Gissningsfasen är inte aktiv." };
  }
  if (playerId === state.turn.questionerId) {
    return { ok: false, error: "Ordgivaren gissar inte på sitt eget ord." };
  }
  if (state.turn.tokenUsedThisTurn[playerId]) {
    return { ok: false, error: "Du får bara använda 1 Pollett per gömt ord." };
  }
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.tokens <= 0) {
    return { ok: false, error: "Du har inga Polletter kvar." };
  }
  player.tokens -= 1;
  state.turn.tokenUsedThisTurn[playerId] = true;
  return { ok: true, remainingTokens: player.tokens };
}

export function submitPlayerGuesses(state, playerId, guessesArray) {
  if (state.phase !== PHASES.GUESS_STAGE || !state.turn) {
    return { ok: false, error: "Gissningsfasen är inte aktiv." };
  }
  if (playerId === state.turn.questionerId) {
    return { ok: false, error: "Ordgivaren kan inte gissa." };
  }

  const stage = state.turn.stage;
  const hasExtra = Boolean(state.turn.tokenUsedThisTurn[playerId]);
  const maxAllowed = hasExtra ? 2 : 1;
  const cleaned = (guessesArray || [])
    .map((g) => String(g || "").trim())
    .filter(Boolean)
    .slice(0, maxAllowed);

  if (cleaned.length === 0) {
    return { ok: false, error: "Skriv minst en gissning innan du skickar." };
  }

  state.turn.guessesByStage[stage][playerId] = {
    guesses: cleaned,
    usedToken: hasExtra,
    submittedAt: Date.now()
  };

  const guessers = state.players.filter((p) => p.id !== state.turn.questionerId);
  const allSubmitted = guessers.every((g) => Boolean(state.turn.guessesByStage[stage][g.id]));

  return { ok: true, allSubmitted };
}

/**
 * Rättar alla inkomna gissningar i aktuellt steg och uppdaterar poäng & fas!
 */
export function resolveGuessStage(state) {
  if (!state.turn) return null;
  const turn = state.turn;
  const stage = turn.stage;
  const mult = turn.multiplier;
  const stageSubmissions = turn.guessesByStage[stage] || {};

  const solvers = [];
  const publicGuesses = [];

  for (const player of state.players) {
    if (player.id === turn.questionerId) continue;
    const sub = stageSubmissions[player.id];
    const guesses = sub ? sub.guesses : [];
    let solvedWith = null;
    for (const g of guesses) {
      if (isCorrectSwedishGuess(g, turn.hiddenWord)) {
        solvedWith = g;
        break;
      }
    }
    if (solvedWith) {
      solvers.push({ playerId: player.id, playerName: player.name, guess: solvedWith });
    }
    publicGuesses.push({
      playerId: player.id,
      playerName: player.name,
      avatar: player.avatar,
      guesses,
      correct: Boolean(solvedWith)
    });
  }

  const questioner = state.players.find((p) => p.id === turn.questionerId);

  if (solvers.length > 0) {
    // Någon knäckte ordet! Turen avslutas OMEDELBART.
    const ptsPerSolver = BASE_GUESSER_POINTS[stage] * mult;
    for (const s of solvers) {
      const p = state.players.find((pl) => pl.id === s.playerId);
      if (p) p.score += ptsPerSolver;
    }

    turn.result = {
      outcome: "SOLVED",
      stageSolved: stage,
      solvers,
      pointsPerSolver: ptsPerSolver,
      questionerPointsTotal: turn.questionerEarnedPoints,
      publicGuesses
    };
    state.history.push({
      round: turn.round,
      questionerName: questioner?.name || "",
      hiddenWord: turn.hiddenWord,
      outcome: "SOLVED",
      stage: stage,
      solvers: solvers.map((s) => s.playerName),
      clues: turn.lockedClues.map((c) => `${c.clueWord} (${c.similarity}%)`)
    });
    state.phase = PHASES.TURN_REVEAL;
    state.phaseDeadline = null;
    return turn.result;
  }

  // Ingen gissade rätt i detta steg -> Ordgivaren tjänar överlevnadspoäng!
  const survivePts = BASE_QUESTIONER_SURVIVE_POINTS[stage] * mult;
  turn.questionerEarnedPoints += survivePts;
  if (questioner) {
    questioner.score += survivePts;
  }

  if (stage < 3) {
    // Visa kort mellanstegsresultat (felgissningarna) innan nästa ledtrådssteg
    turn.lastStageFeedback = {
      stage,
      survivePts,
      publicGuesses
    };
    state.phase = PHASES.STAGE_FEEDBACK;
    state.phaseDeadline = Date.now() + 6500;
    return { outcome: "STAGE_SURVIVED", stage, survivePts, publicGuesses };
  }

  // Steg 3 överlevt -> Ordgivaren klarade hela turen med maxpoäng!
  turn.result = {
    outcome: "UNSOLVED",
    stageSolved: null,
    solvers: [],
    pointsPerSolver: 0,
    questionerPointsTotal: turn.questionerEarnedPoints,
    publicGuesses
  };
  state.history.push({
    round: turn.round,
    questionerName: questioner?.name || "",
    hiddenWord: turn.hiddenWord,
    outcome: "UNSOLVED",
    stage: 3,
    solvers: [],
    clues: turn.lockedClues.map((c) => `${c.clueWord} (${c.similarity}%)`)
  });
  state.phase = PHASES.TURN_REVEAL;
  state.phaseDeadline = null;
  return turn.result;
}

export function advanceAfterTurnReveal(state) {
  if (state.turnIndex + 1 < state.turnOrder.length) {
    startTurn(state, state.turnIndex + 1);
    return state.phase;
  }
  if (state.round < state.settings.totalRounds) {
    state.phase = PHASES.ROUND_SUMMARY;
    state.phaseDeadline = null;
    return state.phase;
  }
  state.phase = PHASES.GAME_OVER;
  state.phaseDeadline = null;
  return state.phase;
}

/**
 * Skapar en skräddarsydd, säker delvy för EN specifik mobilspelare
 * så att inga andra spelares hemliga ord läcker.
 */
export function buildPlayerViewState(state, playerId) {
  const me = state.players.find((p) => p.id === playerId) || null;
  const turn = state.turn;
  const isQuestioner = Boolean(turn && turn.questionerId === playerId);
  const stage = turn?.stage || 1;
  const myStageGuess = turn?.guessesByStage?.[stage]?.[playerId] || null;

  return {
    roomCode: state.roomCode,
    phase: state.phase,
    round: state.round,
    settings: state.settings,
    phaseDeadline: state.phaseDeadline,
    serverNow: Date.now(),
    me,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      score: p.score,
      tokens: p.tokens,
      hasSelectedWord: Boolean(state.selectedWords[p.id])
    })),
    myEnvelope: state.envelopes[playerId] || [],
    mySelectedWord: state.selectedWords[playerId] || null,
    turn: turn
      ? {
          round: turn.round,
          multiplier: turn.multiplier,
          questionerId: turn.questionerId,
          questionerName: state.players.find((p) => p.id === turn.questionerId)?.name || "",
          isQuestioner,
          // Gömda ordet skickas ENDAST till ordgivaren själv, eller till alla när turen är i TURN_REVEAL
          hiddenWord:
            isQuestioner || state.phase === PHASES.TURN_REVEAL ? turn.hiddenWord : null,
          stage: turn.stage,
          questionerEarnedPoints: turn.questionerEarnedPoints,
          lockedClues: turn.lockedClues,
          // Underkända <90%-försök visas ENDAST för ordgivaren under pågående steg (och vid TURN_REVEAL)
          myAttempts:
            isQuestioner || state.phase === PHASES.TURN_REVEAL ? turn.currentAttempts : [],
          attemptCount: turn.currentAttempts.length,
          canUseToken:
            !isQuestioner &&
            Boolean(me && me.tokens > 0) &&
            !turn.tokenUsedThisTurn[playerId] &&
            !myStageGuess,
          usedTokenThisTurn: Boolean(turn.tokenUsedThisTurn[playerId]),
          myStageGuess,
          lastStageFeedback: turn.lastStageFeedback || null,
          result: turn.result || null
        }
      : null
  };
}
