import test from "node:test";
import assert from "node:assert/strict";

import {
  SWEDISH_HIDDEN_WORDS,
  dealWordEnvelopes,
  isCorrectSwedishGuess,
  isTooSimilarSurfaceForm
} from "../js/words.js";
import { computeCriteriaColor, similarityToRadialFraction } from "../js/color.js";
import { parseDecision2Response } from "../js/decisions.js";
import {
  PHASES,
  createInitialGameState,
  registerOrUpdatePlayer,
  startRoundWordSelection,
  selectPlayerHiddenWord,
  startTurn,
  beginClueStage,
  applyEvaluatedClueAttempt,
  spendExtraGuessToken,
  submitPlayerGuesses,
  resolveGuessStage,
  advanceAfterTurnReveal,
  buildPlayerViewState
} from "../js/game.js";
import { encodeQrMatrix, generateQrSvg } from "../js/qr.js";
import { renderAssociationRadarSvg, renderColorLegendHtml } from "../js/radar.js";

test("Svensk ordlista innehåller 1000+ unika gemena substantiv utan egennamn", () => {
  assert.ok(SWEDISH_HIDDEN_WORDS.length >= 1000, `Antal ord: ${SWEDISH_HIDDEN_WORDS.length}`);
  const seen = new Set();
  for (const w of SWEDISH_HIDDEN_WORDS) {
    assert.equal(w, w.trim().toLowerCase(), `Ord måste vara trimmat och gement: ${w}`);
    assert.ok(w.length >= 2);
    assert.ok(!seen.has(w), `Dubblett hittades i ordlistan: ${w}`);
    seen.add(w);
  }

  const envelopes = dealWordEnvelopes(["p1", "p2", "p3", "p4"], 5);
  const allDealt = new Set();
  for (const pid of ["p1", "p2", "p3", "p4"]) {
    assert.equal(envelopes[pid].length, 5);
    for (const w of envelopes[pid]) allDealt.add(w);
  }
  assert.equal(allDealt.size, 20, "Alla utdelade kuvertord ska vara unika mellan spelarna");
});

test("Svensk gissningsrättning och böjningsskydd fungerar korrekt", () => {
  assert.equal(isCorrectSwedishGuess("krona", "krona"), true);
  assert.equal(isCorrectSwedishGuess("Kronan", "krona"), true);
  assert.equal(isCorrectSwedishGuess("en krona", "krona"), true);
  assert.equal(isCorrectSwedishGuess("slottet", "slott"), true);
  assert.equal(isCorrectSwedishGuess("kung", "krona"), false);

  assert.equal(isTooSimilarSurfaceForm("kronor", "krona"), true);
  assert.equal(isTooSimilarSurfaceForm("kronorna", "krona"), true);
  assert.equal(isTooSimilarSurfaceForm("kung", "krona"), false);
});

test("RGB-primärfärgsblandning ger Vit vid lika association, Röd/Grön/Blå/Lila och steglös Blålila", () => {
  // Lika association på alla tre -> exakt Vit (#ffffff)
  const equalWhite = computeCriteriaColor({ semantic: 84, contextual: 84, relational: 84 });
  assert.equal(equalWhite.hex, "#ffffff", `Förväntade vit #ffffff, fick ${equalWhite.hex}`);

  // Mer semantisk än övriga -> mer Röd relativt de andra färgerna
  const moreRed = computeCriteriaColor({ semantic: 92, contextual: 55, relational: 55 });
  assert.equal(moreRed.r, 255);
  assert.ok(moreRed.r > moreRed.g + 80 && moreRed.g === moreRed.b);

  const pureRed = computeCriteriaColor({ semantic: 95, contextual: 5, relational: 5 });
  assert.ok(pureRed.r === 255 && pureRed.g < 15 && pureRed.b < 15, `Förväntade röd: ${pureRed.rgb}`);

  const pureGreen = computeCriteriaColor({ semantic: 5, contextual: 95, relational: 5 });
  assert.ok(pureGreen.g === 255 && pureGreen.r < 15 && pureGreen.b < 15, `Förväntade grön: ${pureGreen.rgb}`);

  const pureBlue = computeCriteriaColor({ semantic: 5, contextual: 5, relational: 95 });
  assert.ok(pureBlue.b === 255 && pureBlue.r < 15 && pureBlue.g < 15, `Förväntade blå: ${pureBlue.rgb}`);

  const equalPurple = computeCriteriaColor({ semantic: 90, contextual: 5, relational: 90 });
  assert.ok(equalPurple.r === 255 && equalPurple.b === 255 && equalPurple.g < 15, `Förväntade lila: ${equalPurple.rgb}`);

  const blueLeaningPurple = computeCriteriaColor({ semantic: 68, contextual: 5, relational: 92 });
  assert.equal(blueLeaningPurple.b, 255);
  assert.ok(
    blueLeaningPurple.r > pureBlue.r + 90 && blueLeaningPurple.r < equalPurple.r - 40,
    `Förväntade 'mer blå än lila': ${blueLeaningPurple.rgb}`
  );

  // Avstånd från frågetecknet i mitten: högre procent = närmare mitten (mindre radieandel)
  const d97 = similarityToRadialFraction(97, 90);
  const d90 = similarityToRadialFraction(90, 90);
  const d50 = similarityToRadialFraction(50, 90);
  const d0 = similarityToRadialFraction(0, 90);
  assert.ok(d97 < d90 && d90 < d50 && d50 < d0);
});

test("Gemini Decision 2-parser hanterar noul [0,1] och score [0..10] korrekt", () => {
  // Avvisar icke-substantiv
  const nonNoun = parseDecision2Response(
    {
      answers: {
        is_valid_clue_noun: { type: "noul", noul: 0.04, confidence: 0.96 },
        is_same_lemma: { type: "noul", noul: 0.0, confidence: 1.0 }
      }
    },
    "träd",
    "springande"
  );
  assert.equal(nonNoun.valid, false);

  // En stark relationell koppling (träd -> rot) når >= 90 % och får blå färg
  const validRel = parseDecision2Response(
    {
      answers: {
        is_valid_clue_noun: { type: "noul", noul: 0.998, confidence: 0.998 },
        is_same_lemma: { type: "noul", noul: 0.002, confidence: 0.998 },
        semantic_distance: { type: "score", score: 4.2, confidence: 0.85, probabilities: {}, legend: {} },
        contextual_cooccur: { type: "score", score: 6.5, confidence: 0.82, probabilities: {}, legend: {} },
        relational_struct: { type: "score", score: 9.5, confidence: 0.94, probabilities: {}, legend: {} },
        overall_assoc: { type: "score", score: 9.3, confidence: 0.91, probabilities: {}, legend: {} }
      }
    },
    "träd",
    "rot"
  );
  assert.equal(validRel.valid, true);
  assert.ok(validRel.similarity >= 90.0, `Förväntade >=90%, fick ${validRel.similarity}`);
  assert.equal(validRel.color.b, 255);
});

test("Komplett 2-rundors spelcykel med 90%-gräns, Polletter, poäng & sekretess", () => {
  const state = createInitialGameState("TEST9");
  state.settings.threshold = 90;
  registerOrUpdatePlayer(state, { id: "p1", name: "Alice", avatar: "data:image/jpeg;base64,a" });
  registerOrUpdatePlayer(state, { id: "p2", name: "Bob", avatar: "data:image/jpeg;base64,b" });
  registerOrUpdatePlayer(state, { id: "p3", name: "Cleo", avatar: "data:image/jpeg;base64,c" });

  startRoundWordSelection(state, 1);
  assert.equal(state.phase, PHASES.WORD_SELECTION);

  for (const pid of ["p1", "p2", "p3"]) {
    const firstWord = state.envelopes[pid][0];
    const sel = selectPlayerHiddenWord(state, pid, firstWord);
    assert.equal(sel.ok, true);
  }

  startTurn(state, 0);
  assert.equal(state.phase, PHASES.CLUE_STAGE);
  const qId = state.turn.questionerId;
  const guessers = ["p1", "p2", "p3"].filter((id) => id !== qId);

  // Försök #1 under 90 % -> stannar i CLUE_STAGE men visas NU live för ALLA spelare!
  const sub90 = applyEvaluatedClueAttempt(state, {
    valid: true,
    clueWord: "metall",
    similarity: 82.4,
    criteria: { semantic: 40, contextual: 60, relational: 82 },
    color: computeCriteriaColor({ semantic: 40, contextual: 60, relational: 82 })
  });
  assert.equal(sub90.status, "BELOW_THRESHOLD");
  assert.equal(state.phase, PHASES.CLUE_STAGE);

  const guesserView = buildPlayerViewState(state, guessers[0]);
  assert.equal(guesserView.turn.hiddenWord, null, "Gissare får ALDRIG se det gömda ordet under spel");
  assert.equal(guesserView.turn.allClues.length, 1, "Gissare ska se även <90%-ledtrådar live");
  assert.equal(guesserView.turn.allClues[0].clueWord, "metall");
  assert.equal(guesserView.turn.allClues[0].passedThreshold, false);

  const questionerView = buildPlayerViewState(state, qId);
  assert.equal(questionerView.turn.hiddenWord, state.turn.hiddenWord);
  assert.equal(questionerView.turn.allClues.length, 1);

  // Försök #2 når 91.8 % -> låser in direkt och byter till GUESS_STAGE
  const hit90 = applyEvaluatedClueAttempt(state, {
    valid: true,
    clueWord: "valuta",
    similarity: 91.8,
    criteria: { semantic: 91, contextual: 85, relational: 88 },
    color: computeCriteriaColor({ semantic: 91, contextual: 85, relational: 88 })
  });
  assert.equal(hit90.status, "LOCKED_IN");
  assert.equal(state.phase, PHASES.GUESS_STAGE);

  // Gissare 1 använder en Pollett och skickar 2 felgissningar; Gissare 2 skickar 1 felgissning
  const tok = spendExtraGuessToken(state, guessers[0]);
  assert.equal(tok.ok, true);
  assert.equal(tok.remainingTokens, 1);
  assert.equal(spendExtraGuessToken(state, guessers[0]).ok, false, "Max 1 pollett per gömt ord");

  submitPlayerGuesses(state, guessers[0], ["felord1", "felord2"]);
  const subAll = submitPlayerGuesses(state, guessers[1], ["felord3"]);
  assert.equal(subAll.allSubmitted, true);

  const resStage1 = resolveGuessStage(state);
  assert.equal(resStage1.outcome, "STAGE_SURVIVED");
  assert.equal(state.players.find((p) => p.id === qId).score, 1, "Ordgivaren får +1 p för överlevt Steg 1");

  // Gå till Steg 2 -> Gissare 2 knäcker ordet (+3 p i Steg 2, medan ordgivaren behåller sin 1 p från Steg 1)
  beginClueStage(state, 2);
  applyEvaluatedClueAttempt(state, {
    valid: true,
    clueWord: "skattkista",
    similarity: 93.2,
    criteria: { semantic: 75, contextual: 93, relational: 70 },
    color: computeCriteriaColor({ semantic: 75, contextual: 93, relational: 70 })
  });
  submitPlayerGuesses(state, guessers[0], ["annatfel"]);
  submitPlayerGuesses(state, guessers[1], [state.turn.hiddenWord]);
  const resStage2 = resolveGuessStage(state);

  assert.equal(resStage2.outcome, "SOLVED");
  assert.equal(state.phase, PHASES.TURN_REVEAL);
  assert.equal(state.players.find((p) => p.id === guessers[1]).score, 3);
  assert.equal(state.players.find((p) => p.id === qId).score, 1);

  // Verifiera 2× multiplikator i Runda 2
  startRoundWordSelection(state, 2);
  for (const pid of ["p1", "p2", "p3"]) {
    selectPlayerHiddenWord(state, pid, state.envelopes[pid][0]);
  }
  startTurn(state, 0);
  assert.equal(state.turn.multiplier, 2);
  advanceAfterTurnReveal(state);
});

test("QR-kod och SVG-associationsgraf renderas korrekt", async () => {
  const url = "https://example.github.io/GissaOrdet/?room=ORD90";
  const matrix = encodeQrMatrix(url);
  assert.ok(matrix.length >= 25 && matrix.length <= 41);
  const qrSvg = await generateQrSvg(url);
  assert.ok(qrSvg.startsWith("<svg") && qrSvg.includes("<path"));

  const radarHidden = renderAssociationRadarSvg({
    clues: [
      {
        stage: 1,
        clueWord: "kung",
        similarity: 92.4,
        criteria: { semantic: 88, contextual: 50, relational: 89 },
        color: computeCriteriaColor({ semantic: 88, contextual: 50, relational: 89 })
      }
    ],
    threshold: 90,
    revealedWord: null
  });
  assert.ok(radarHidden.includes(">?<"), "Ska visa ? i mitten under pågående tur");
  assert.ok(radarHidden.includes("GRÄNS 90 %"));
  assert.ok(radarHidden.includes("kung"));

  const radarRevealed = renderAssociationRadarSvg({
    clues: [],
    threshold: 90,
    revealedWord: "krona"
  });
  assert.ok(radarRevealed.includes(">KRONA<"), "Ska avslöja KRONA i mitten vid turens slut");
});

import { unlockVaultWithPassword } from "../js/vault.js";
import { renderPasswordGateScreen, renderSoloScreen } from "../js/soloView.js";

test("Krypterat valv nekar fel lösenord och renderar lås- och 1-spelarvyer", async () => {
  await assert.rejects(() => unlockVaultWithPassword("felLosenord123"));
  await assert.rejects(() => unlockVaultWithPassword(""));

  const gateHtml = renderPasswordGateScreen({});
  assert.ok(gateHtml.includes("Öppna spelet"));

  const soloHtml = renderSoloScreen({
    tab: "GUESSER",
    threshold: 90,
    score: 6,
    busy: false,
    error: null,
    guesser: {
      hiddenWord: "krona",
      stage: 1,
      clues: [],
      wrongGuesses: [],
      finished: false,
      won: false,
      earnedPts: 0
    },
    questioner: {
      envelope: ["krona", "bank", "mål", "våg", "lås"],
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
    lab: { targetWord: "krona", items: [] }
  });
  assert.ok(soloHtml.includes("GISSA ORDET!"));
  assert.ok(soloHtml.includes("Gissa Ordet"));
});

test("1 ansluten mobil får synkad AI-motståndare, lätta paket (<1.5 KB) och inga läckta delprocent", () => {
  const state = createInitialGameState("SYNC1");
  registerOrUpdatePlayer(state, {
    id: "mobile1",
    name: "Martin",
    avatar: "data:image/jpeg;base64," + "A".repeat(8000)
  });

  startRoundWordSelection(state, 1, ["krona", "lås"]);
  assert.equal(state.players.length, 2, "Ska automatiskt lägga till 1 synkad AI-motståndare");
  const bot = state.players.find((p) => p.isBot);
  assert.ok(bot && state.selectedWords[bot.id], "AI-motståndaren ska direkt låsa sitt ord");

  const mobilePacket = JSON.stringify(buildPlayerViewState(state, "mobile1"));
  assert.ok(mobilePacket.length < 1500, `WebRTC-paketet ska vara litet (<1.5 KB), var ${mobilePacket.length} B`);

  const radarSvg = renderAssociationRadarSvg({
    clues: [
      {
        stage: 1,
        clueWord: "kung",
        similarity: 92.4,
        criteria: { semantic: 71, contextual: 83, relational: 94 },
        color: computeCriteriaColor({ semantic: 71, contextual: 83, relational: 94 })
      }
    ],
    threshold: 90
  });
  assert.ok(!radarSvg.includes("71%") && !radarSvg.includes("83%") && !radarSvg.includes("94%"), "Inga individuella delprocent får visas i grafen");
});

import {
  encodeMqttVarLen,
  decodeMqttVarLen,
  buildMqttConnectPacket,
  buildMqttSubscribePacket,
  buildMqttPublishPacket,
  parseMqttFrames
} from "../js/network.js";

test("MQTT 3.1.1 över WebSocket kodar och avkodar 6 KB svenska selfie-paket felfritt", () => {
  for (const len of [0, 1, 127, 128, 4500, 16383, 16384, 65535]) {
    const enc = new Uint8Array(encodeMqttVarLen(len));
    const dec = decodeMqttVarLen(enc, 0);
    assert.equal(dec.value, len);
    assert.equal(dec.bytesUsed, enc.length);
  }

  const connPkt = buildMqttConnectPacket("go_test_client", 25);
  assert.equal(connPkt[0], 0x10);

  const subPkt = buildMqttSubscribePacket("gissaordet/se/v3/AB12C/to_host", 1);
  assert.equal(subPkt[0], 0x82);

  const bigPayload = JSON.stringify({
    msgId: "m1",
    direction: "to_host",
    playerId: "p_åäö",
    payload: {
      type: "REGISTER_PLAYER",
      name: "Åsa Öberg",
      avatar: "data:image/jpeg;base64," + "Z".repeat(5200)
    }
  });
  const pubPkt = buildMqttPublishPacket("gissaordet/se/v3/AB12C/to_host", bigPayload);
  const parsed = parseMqttFrames(pubPkt);
  assert.equal(parsed.events.length, 1);
  assert.equal(parsed.events[0].type, "PUBLISH");
  assert.equal(parsed.events[0].topic, "gissaordet/se/v3/AB12C/to_host");
  assert.equal(JSON.parse(parsed.events[0].text).payload.name, "Åsa Öberg");
  assert.equal(parsed.remaining.length, 0);
});

import { renderPlayerScreen } from "../js/playerView.js";
import { renderScoreBarChartHtml } from "../js/hostView.js";

test("Flera som gissar rätt delar på poängen & default-gräns är 80 % & ingen Vit-kategori", () => {
  const state = createInitialGameState("SPLIT");
  assert.equal(state.settings.threshold, 80, "Default-gränsvärdet ska vara 80 %");

  registerOrUpdatePlayer(state, { id: "a", name: "Alice" });
  registerOrUpdatePlayer(state, { id: "b", name: "Bob" });
  registerOrUpdatePlayer(state, { id: "c", name: "Cleo" });

  startRoundWordSelection(state, 1);
  for (const pid of ["a", "b", "c"]) {
    selectPlayerHiddenWord(state, pid, state.envelopes[pid][0]);
  }
  startTurn(state, 0);
  const qId = state.turn.questionerId;
  const [g1, g2] = ["a", "b", "c"].filter((id) => id !== qId);

  applyEvaluatedClueAttempt(state, {
    valid: true,
    clueWord: "hint83",
    similarity: 83.0,
    color: computeCriteriaColor({ semantic: 83, contextual: 20, relational: 20 })
  });
  assert.equal(state.phase, PHASES.GUESS_STAGE, "83 % ska räcka för att nå default-gränsen 80 % och öppna gissning");

  submitPlayerGuesses(state, g1, [state.turn.hiddenWord]);
  submitPlayerGuesses(state, g2, [state.turn.hiddenWord]);
  const res = resolveGuessStage(state);
  assert.equal(res.outcome, "SOLVED");
  assert.equal(res.totalPool, 6);
  assert.equal(res.pointsPerSolver, 3, "2 spelare som gissar rätt i Steg 1 delar på 6 p -> 3 p var");
  assert.equal(state.players.find((p) => p.id === g1).score, 3);
  assert.equal(state.players.find((p) => p.id === g2).score, 3);
  assert.equal(state.players.find((p) => p.id === qId).score, 0);

  const legend = renderColorLegendHtml();
  assert.ok(legend.includes("Röd") && legend.includes("Grön") && legend.includes("Blå"));
  assert.ok(!legend.includes("Vit"), "Vit ska inte listas som en egen kategori");
});

test("Tydliga vänta-/gissningsvyer för Spelare A, B och C samt poänggraf på datorn", () => {
  const state = createInitialGameState("ROLLE");
  registerOrUpdatePlayer(state, { id: "a", name: "Alice" });
  registerOrUpdatePlayer(state, { id: "b", name: "Bob" });
  registerOrUpdatePlayer(state, { id: "c", name: "Cleo" });

  startRoundWordSelection(state, 1);
  for (const pid of ["a", "b", "c"]) {
    selectPlayerHiddenWord(state, pid, state.envelopes[pid][0]);
  }
  startTurn(state, 0);
  const qId = state.turn.questionerId;
  const [g1, g2] = ["a", "b", "c"].filter((id) => id !== qId);

  // Lås ledtråd >= 90 % -> GUESS_STAGE
  applyEvaluatedClueAttempt(state, {
    valid: true,
    clueWord: "sol",
    similarity: 93,
    color: computeCriteriaColor({ semantic: 90, contextual: 90, relational: 90 })
  });
  assert.equal(state.phase, PHASES.GUESS_STAGE);

  const qView = buildPlayerViewState(state, qId);
  const qHtml = renderPlayerScreen({
    roomCode: "ROLLE",
    connected: true,
    registered: true,
    viewState: qView
  });
  assert.ok(qHtml.includes("VÄNTA! DE ANDRA GISSAR"), "Ordgivaren ska tydligt se VÄNTA under gissning");

  const g1View = buildPlayerViewState(state, g1);
  const g1Html = renderPlayerScreen({
    roomCode: "ROLLE",
    connected: true,
    registered: true,
    viewState: g1View
  });
  assert.ok(g1Html.includes("DIN TUR ATT GISSA!"), "Gissaren ska tydligt se DIN TUR ATT GISSA!");

  // När g1 har gissat ska g1 se VÄNTA på g2
  submitPlayerGuesses(state, g1, ["felgissning"]);
  const g1AfterHtml = renderPlayerScreen({
    roomCode: "ROLLE",
    connected: true,
    registered: true,
    viewState: buildPlayerViewState(state, g1)
  });
  assert.ok(g1AfterHtml.includes("VÄNTA! DU HAR GISSAT"), "Gissare som gissat klart ska se VÄNTA");
  assert.ok(g1AfterHtml.includes(state.players.find((p) => p.id === g2).name));

  // Verifiera poänggrafen (stapeldiagram)
  state.players[0].score = 6;
  state.players[1].score = 3;
  state.players[2].score = 0;
  const chartHtml = renderScoreBarChartHtml(state.players);
  assert.ok(chartHtml.includes("score-bar-fill"));
  assert.ok(chartHtml.includes("score-bar-ticks"));
  assert.ok(chartHtml.includes("6 p") && chartHtml.includes("3 p") && chartHtml.includes("0 p"));
});
