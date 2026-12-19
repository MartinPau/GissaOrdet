/**
 * Spelmotor & tillståndsmaskin för Gissa Ordet.
 *
 * Viktig spelregel i vår version:
 *  - ALLA giltiga ledtrådsord som ordgivaren skickar in – även de som hamnar UNDER 90 % –
 *    visas DIREKT på den gemensamma skärmen (och i gissarnas ledtrådslista) och ligger kvar
 *    runt frågetecknet under hela omgången!
 *  - Ordgivaren fortsätter ge ord tills ett ord når >= 90 % (eller maxförsök/tid tar slut),
 *    varpå gissningsfasen öppnas för alla andra spelare.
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

export const BASE_GUESSER_POINTS = { 1: 6, 2: 3, 3: 1 };
export const BASE_QUESTIONER_SURVIVE_POINTS = { 1: 1, 2: 2, 3: 3 };

export function createInitialGameState(roomCode) {
  return {
    roomCode,
    version: 1,
    phase: PHASES.LOBBY,
    settings: {
      threshold: 80,
      clueSeconds: 120,
      guessSeconds: 45,
      maxAttempts: 10,
      totalRounds: 2,
      enableSandbox: true,
      demoMode: false
    },
    players: [],
    usedWords: [],
    round: 1,
    envelopes: {},
    selectedWords: {},
    turnOrder: [],
    turnIndex: 0,
    turn: null,
    sandboxFeed: [],
    history: [],
    phaseDeadline: null
  };
}

export function bumpVersion(state) {
  state.version = (state.version || 1) + 1;
}

export function registerOrUpdatePlayer(state, { id, name, avatar, isBot = false }) {
  const cleanName = (name || "").trim().slice(0, 20) || "Spelare";
  if (!isBot && state.phase === PHASES.LOBBY) {
    const humanCount = state.players.filter((p) => !p.isBot && p.id !== id).length;
    if (humanCount >= 1) {
      state.players = state.players.filter((p) => !p.isBot);
    }
  }

  const existing = state.players.find((p) => p.id === id);
  if (existing) {
    existing.name = cleanName;
    if (avatar) existing.avatar = avatar;
    existing.connected = true;
    bumpVersion(state);
    return existing;
  }
  const player = {
    id,
    name: cleanName,
    avatar: avatar || null,
    isBot: Boolean(isBot),
    score: 0,
    tokens: isBot ? 0 : 2,
    connected: true,
    joinedAt: Date.now()
  };
  state.players.push(player);
  bumpVersion(state);
  return player;
}

export function ensureBotOpponentIfSingleHuman(state) {
  const humans = state.players.filter((p) => !p.isBot);
  const bots = state.players.filter((p) => p.isBot);
  if (humans.length === 1 && bots.length === 0) {
    registerOrUpdatePlayer(state, {
      id: "bot_ai_opponent",
      name: "Robot-Kompis",
      avatar: null,
      isBot: true
    });
  }
}

export function removePlayerInLobby(state, playerId) {
  if (state.phase !== PHASES.LOBBY) return;
  state.players = state.players.filter((p) => p.id !== playerId);
  bumpVersion(state);
}

export function startSandboxPhase(state) {
  state.phase = PHASES.SANDBOX;
  state.sandboxFeed = [];
  state.phaseDeadline = null;
  bumpVersion(state);
}

export function startRoundWordSelection(state, roundNumber = 1, preferredBotWords = []) {
  ensureBotOpponentIfSingleHuman(state);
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

  const prefSet = new Set(preferredBotWords.map(normalizeSwedishWord));
  for (const p of state.players) {
    if (p.isBot) {
      const env = envelopes[p.id] || [];
      const pick = env.find((w) => prefSet.has(normalizeSwedishWord(w))) || env[0];
      if (pick) state.selectedWords[p.id] = pick;
    }
  }

  const order = [...playerIds];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  state.turnOrder = order;
  state.turnIndex = 0;
  state.phaseDeadline = null;
  bumpVersion(state);
}

export function selectPlayerHiddenWord(state, playerId, word) {
  if (state.phase !== PHASES.WORD_SELECTION) return { ok: false, error: "Inte i ordvalsfas." };
  const allowed = state.envelopes[playerId] || [];
  const match = allowed.find((w) => normalizeSwedishWord(w) === normalizeSwedishWord(word));
  if (!match) {
    return { ok: false, error: "Ordet finns inte i din lista." };
  }
  state.selectedWords[playerId] = match;
  bumpVersion(state);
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
    stage: 1,
    questionerEarnedPoints: 0,
    allClues: [],              // ALLA inskickade ord under hela turen (både <90 % och >=90 %)!
    lockedClues: [],           // De ledtrådar som låste varje steg (1..3)
    currentAttempts: [],       // Försök i nuvarande steg
    lastSubmittedClue: null,   // Senaste inskickade ledtråden (för live-banner & animation)
    guessesByStage: { 1: {}, 2: {}, 3: {} },
    tokenUsedThisTurn: {},
    result: null
  };

  beginClueStage(state, 1);
}

export function beginClueStage(state, stageNumber) {
  state.turn.stage = stageNumber;
  state.turn.currentAttempts = [];
  state.turn.lastSubmittedClue = null;
  state.phase = PHASES.CLUE_STAGE;
  state.phaseDeadline = Date.now() + state.settings.clueSeconds * 1000;
  bumpVersion(state);
}

export function applyEvaluatedClueAttempt(state, evalResult) {
  if (state.phase !== PHASES.CLUE_STAGE || !state.turn) {
    return { status: "IGNORED" };
  }

  if (!evalResult.valid) {
    return { status: "INVALID", reason: evalResult.reason };
  }

  // Kontrollera mot ALLA tidigare givna ord under denna tur (både <90 % och >=90 %)
  const normClue = normalizeSwedishWord(evalResult.clueWord);
  const alreadyUsed = state.turn.allClues.some(
    (c) => normalizeSwedishWord(c.clueWord) === normClue
  );
  if (alreadyUsed) {
    return {
      status: "INVALID",
      reason: `Du har redan skrivit "${evalResult.clueWord}"! Prova ett nytt ord.`
    };
  }

  const threshold = Number(state.settings.threshold) || 80;
  const passedThreshold = Number(evalResult.similarity) >= threshold;

  const clueNode = {
    nodeId: state.turn.allClues.length + 1,
    stage: state.turn.stage,
    attemptNumber: state.turn.currentAttempts.length + 1,
    clueWord: evalResult.clueWord,
    similarity: Number(evalResult.similarity),
    color: evalResult.color,
    passedThreshold,
    timestamp: Date.now()
  };

  state.turn.currentAttempts.push(clueNode);
  state.turn.allClues.push(clueNode);
  state.turn.lastSubmittedClue = clueNode;

  if (passedThreshold) {
    lockClueForCurrentStage(state, clueNode, false);
    return { status: "LOCKED_IN", locked: state.turn.lockedClues.at(-1) };
  }

  if (state.turn.currentAttempts.length >= state.settings.maxAttempts) {
    const bestAttempt = [...state.turn.currentAttempts].sort(
      (a, b) => b.similarity - a.similarity
    )[0];
    bestAttempt.passedThreshold = true;
    lockClueForCurrentStage(state, bestAttempt, true);
    return { status: "CAP_AUTO_LOCKED", locked: state.turn.lockedClues.at(-1) };
  }

  bumpVersion(state);
  return { status: "BELOW_THRESHOLD", attempt: clueNode };
}

export function lockClueForCurrentStage(state, attemptOrFallback, autoFallback = false) {
  // Om reservledtråd vid timeout inte redan ligger i allClues, lägg till den så den också syns på grafen!
  const norm = normalizeSwedishWord(attemptOrFallback.clueWord);
  const existingInAll = state.turn.allClues.find(
    (c) => normalizeSwedishWord(c.clueWord) === norm
  );
  if (existingInAll) {
    existingInAll.passedThreshold = true;
  } else {
    state.turn.allClues.push({
      nodeId: state.turn.allClues.length + 1,
      stage: state.turn.stage,
      attemptNumber: state.turn.currentAttempts.length + 1,
      clueWord: attemptOrFallback.clueWord,
      similarity: attemptOrFallback.similarity,
      color: attemptOrFallback.color,
      passedThreshold: true,
      timestamp: Date.now()
    });
  }

  const locked = {
    stage: state.turn.stage,
    clueWord: attemptOrFallback.clueWord,
    similarity: attemptOrFallback.similarity,
    color: attemptOrFallback.color,
    autoFallback
  };
  state.turn.lockedClues.push(locked);
  state.phase = PHASES.GUESS_STAGE;
  state.phaseDeadline = Date.now() + state.settings.guessSeconds * 1000;
  bumpVersion(state);
}

export function buildFallbackAttemptForTimeout(state) {
  if (state.turn.currentAttempts.length > 0) {
    return [...state.turn.currentAttempts].sort((a, b) => b.similarity - a.similarity)[0];
  }
  const hiddenNorm = normalizeSwedishWord(state.turn.hiddenWord);
  const used = new Set(state.turn.allClues.map((c) => normalizeSwedishWord(c.clueWord)));
  let candidate = FALLBACK_CLUES_BY_WORD[hiddenNorm] || "föremål";
  if (used.has(normalizeSwedishWord(candidate))) {
    candidate = state.turn.stage === 2 ? "sak" : "vardag";
  }
  const criteria = { semantic: 78, contextual: 91, relational: 82 };
  return {
    clueWord: candidate,
    similarity: Math.max(state.settings.threshold, 90.5),
    color: computeCriteriaColor(criteria)
  };
}

export function spendExtraGuessToken(state, playerId) {
  if (state.phase !== PHASES.GUESS_STAGE || !state.turn) {
    return { ok: false, error: "Det är inte dags att gissa riktigt än." };
  }
  if (playerId === state.turn.questionerId) {
    return { ok: false, error: "Du gissar inte på ditt eget ord." };
  }
  if (state.turn.tokenUsedThisTurn[playerId]) {
    return { ok: false, error: "Du kan bara använda 1 extra gissning per ord." };
  }
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.tokens <= 0) {
    return { ok: false, error: "Du har inga extragissningar kvar." };
  }
  player.tokens -= 1;
  state.turn.tokenUsedThisTurn[playerId] = true;
  bumpVersion(state);
  return { ok: true, remainingTokens: player.tokens };
}

export function submitPlayerGuesses(state, playerId, guessesArray) {
  if (state.phase !== PHASES.GUESS_STAGE || !state.turn) {
    return { ok: false, error: "Gissningen är inte öppen just nu." };
  }
  if (playerId === state.turn.questionerId) {
    return { ok: false, error: "Du gömmer ordet denna gång!" };
  }

  const stage = state.turn.stage;
  const hasExtra = Boolean(state.turn.tokenUsedThisTurn[playerId]);
  const maxAllowed = hasExtra ? 2 : 1;
  const cleaned = (guessesArray || [])
    .map((g) => String(g || "").trim())
    .filter(Boolean)
    .slice(0, maxAllowed);

  if (cleaned.length === 0) {
    return { ok: false, error: "Skriv en gissning först!" };
  }

  state.turn.guessesByStage[stage][playerId] = {
    guesses: cleaned,
    usedToken: hasExtra,
    submittedAt: Date.now()
  };
  bumpVersion(state);

  const guessers = state.players.filter((p) => p.id !== state.turn.questionerId);
  const allSubmitted = guessers.every((g) => Boolean(state.turn.guessesByStage[stage][g.id]));

  return { ok: true, allSubmitted };
}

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
      isBot: player.isBot,
      guesses,
      correct: Boolean(solvedWith)
    });
  }

  const questioner = state.players.find((p) => p.id === turn.questionerId);

  if (solvers.length > 0) {
    const totalPool = BASE_GUESSER_POINTS[stage] * mult;
    // Om flera spelare gissar rätt delar de lika på poängen!
    const ptsPerSolver = Math.round((totalPool / solvers.length) * 10) / 10;
    for (const s of solvers) {
      const p = state.players.find((pl) => pl.id === s.playerId);
      if (p) p.score = Math.round((p.score + ptsPerSolver) * 10) / 10;
    }

    turn.result = {
      outcome: "SOLVED",
      stageSolved: stage,
      solvers,
      totalPool,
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
      clues: turn.allClues.map((c) => `${c.clueWord} (${c.similarity}%)`)
    });
    state.phase = PHASES.TURN_REVEAL;
    state.phaseDeadline = null;
    bumpVersion(state);
    return turn.result;
  }

  const survivePts = BASE_QUESTIONER_SURVIVE_POINTS[stage] * mult;
  turn.questionerEarnedPoints += survivePts;
  if (questioner) {
    questioner.score += survivePts;
  }

  if (stage < 3) {
    turn.lastStageFeedback = {
      stage,
      survivePts,
      publicGuesses
    };
    state.phase = PHASES.STAGE_FEEDBACK;
    state.phaseDeadline = Date.now() + 5500;
    bumpVersion(state);
    return { outcome: "STAGE_SURVIVED", stage, survivePts, publicGuesses };
  }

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
    clues: turn.allClues.map((c) => `${c.clueWord} (${c.similarity}%)`)
  });
  state.phase = PHASES.TURN_REVEAL;
  state.phaseDeadline = null;
  bumpVersion(state);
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
    bumpVersion(state);
    return state.phase;
  }
  state.phase = PHASES.GAME_OVER;
  state.phaseDeadline = null;
  bumpVersion(state);
  return state.phase;
}

/**
 * Skapar en lätt (<1.5 KB) delvy för varje mobilspelare.
 * Obs: `allClues` (både <90 % och >=90 %) skickas nu live till ALLA spelare!
 * Själva det gömda ordet hålls såklart hemligt för alla gissare tills turen är slut.
 */
export function buildPlayerViewState(state, playerId) {
  const me = state.players.find((p) => p.id === playerId) || null;
  const turn = state.turn;
  const isQuestioner = Boolean(turn && turn.questionerId === playerId);
  const stage = turn?.stage || 1;
  const myStageGuess = turn?.guessesByStage?.[stage]?.[playerId] || null;
  const guessers = turn ? state.players.filter((p) => p.id !== turn.questionerId) : [];
  const stageSubs = turn?.guessesByStage?.[stage] || {};
  const guessStatus = guessers.map((g) => ({
    id: g.id,
    name: g.name,
    done: Boolean(stageSubs[g.id])
  }));

  return {
    roomCode: state.roomCode,
    version: state.version,
    phase: state.phase,
    round: state.round,
    settings: state.settings,
    phaseDeadline: state.phaseDeadline,
    serverNow: Date.now(),
    me: me
      ? {
          id: me.id,
          name: me.name,
          score: me.score,
          tokens: me.tokens
        }
      : null,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: Boolean(p.isBot),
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
          hiddenWord:
            isQuestioner || state.phase === PHASES.TURN_REVEAL ? turn.hiddenWord : null,
          stage: turn.stage,
          questionerEarnedPoints: turn.questionerEarnedPoints,
          allClues: turn.allClues,
          lockedClues: turn.lockedClues,
          attemptCount: turn.currentAttempts.length,
          canUseToken:
            !isQuestioner &&
            Boolean(me && me.tokens > 0) &&
            !turn.tokenUsedThisTurn[playerId] &&
            !myStageGuess,
          usedTokenThisTurn: Boolean(turn.tokenUsedThisTurn[playerId]),
          myStageGuess,
          guessStatus,
          lastStageFeedback: turn.lastStageFeedback
            ? {
                stage: turn.lastStageFeedback.stage,
                survivePts: turn.lastStageFeedback.survivePts
              }
            : null,
          result: turn.result
            ? {
                outcome: turn.result.outcome,
                stageSolved: turn.result.stageSolved,
                pointsPerSolver: turn.result.pointsPerSolver,
                totalPool: turn.result.totalPool,
                questionerPointsTotal: turn.result.questionerPointsTotal,
                solvers: turn.result.solvers
              }
            : null
        }
      : null
  };
}
