/**
 * Gemini Decision 2-domare för Gissa Ordet.
 *
 * Använder Googles Decisions API (v1beta) med modellen `gemini-decision-2`:
 *  - Primärt via officiella JS SDK:t `@google/genai` (`ai.decisions.create`)
 *  - Automatisk REST-fallback till `POST https://generativelanguage.googleapis.com/v1beta/decisions`
 *  - Inbyggd intelligent svensk Demomotor om användaren vill provspela gränssnittet utan API-nyckel
 *
 * Utvärderar i ETT enda prefill-anrop (0 output-tokens, ~150 ms):
 *  1. is_valid_clue_noun (noul): Är ledtråden ett giltigt svenskt substantiv eller egennamn?
 *  2. is_same_lemma      (noul): Delar ledtråden samma ordstam/böjning som det gömda ordet?
 *  3. semantic_distance  (score 0..10): Kategori 1 (RÖD)  – Semantisk närhet, definition & motsatsord/antonymer
 *  4. contextual_cooccur (score 0..10): Kategori 2 (GRÖN) – Kontextuell samförekomst i vardag & uttryck
 *  5. relational_struct  (score 0..10): Kategori 3 (BLÅ)  – Relationell kunskapsgraf (del-helhet, kategori-exempel, orsak-verkan)
 *  6. overall_assoc      (score 0..10): Kalibrerad total Devil's Plan-association (inkl. homonymer/polysemi)
 */

import { clamp, computeCriteriaColor } from "./color.js";
import { isTooSimilarSurfaceForm, normalizeSwedishWord } from "./words.js";

const MODEL_ID = "gemini-decision-2";
const FAST_TEXT_MODEL_ID = "gemini-3.5-flash-lite";
const REST_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/decisions";
const INTERACTIONS_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions";

const SEMANTIC_RUBRIC = [
  "0: Helt orelaterade begrepp utan gemensam betydelse, funktion eller kontrast.",
  "1: Ytterst svag koppling (endast att båda existerar).",
  "2: Mycket avlägsna begrepp i helt olika världar.",
  "3: Vag begreppslikhet på mycket bred nivå (t.ex. båda är abstrakta eller fysiska).",
  "4: Långsökt likhet; orden beskriver olika saker men delar ett litet drag.",
  "5: Viss likhet inom samma breda område (t.ex. stol och matta som heminredning).",
  "6: Tydlig betydelselikhet eller gemensamma egenskaper (t.ex. flod och sjö, bil och cykel).",
  "7: Bra semantisk koppling eller nära beskrivning (t.ex. storm och blåst, kaffe och te, skugga och mörker).",
  "8: Stark semantisk närhet, tydlig synonym, nära egenskap eller tydligt motsatsord (t.ex. värme/kyla, natt/dag, vinst/förlust, kung/drottning).",
  "9: Mycket nära synonym, direkt motsatspar i samma dimension eller stark dubbelbetydelse (t.ex. glädje/sorg, lycka/olycka, krona/mynt, nyckel/kod).",
  "10: Nästan identisk betydelse eller klassiskt perfekt synonym-/antonympar."
];

const CONTEXTUAL_RUBRIC = [
  "0: Orden dyker i praktiken aldrig upp i samma situation, plats eller mening.",
  "1: Extremt sällsynt koppling i vardagsspråk.",
  "2: Mycket långsökt situation där orden råkar mötas.",
  "3: Kan ibland nämnas i samma breda miljö men utan tydligt samband.",
  "4: Svagt vardagssamband.",
  "5: Måttlig samförekomst i samma breda aktivitet eller miljö.",
  "6: Ganska vanlig vardagskoppling (man kan lätt se orden i samma berättelse).",
  "7: Tydlig och naturlig vardagskoppling (t.ex. strand och glass, vinter och halsduk, skola och rast).",
  "8: Stark samförekomst som svenskar direkt associerar (t.ex. kaffe/fika, fotboll/domare, tåg/station, hår/frisör, sommar/mygg, tand/borste).",
  "9: Extremt tät samförekomst i vardag, kultur, yrken eller uttryck (t.ex. hår/frisörsalong, lås/dörr, bank/pengar, regn/paraply, biograf/popcorn, elbil/Tesla).",
  "10: Oskiljaktigt ordpar eller stående svenskt uttryck (t.ex. salt/peppar, natt/dag, blixt/dunder)."
];

const RELATIONAL_RUBRIC = [
  "0: Ingen logisk eller hierarkisk koppling alls.",
  "1: Flera långa tankeled bort.",
  "2: Kopplas bara via en extremt bred kategori som 'saker'.",
  "3: Indirekt relation i flera steg.",
  "4: Svag funktionell koppling.",
  "5: Samma breda kategori men olika roller (t.ex. katt och fågel som djur).",
  "6: Tydlig syskon- eller verktygskoppling (t.ex. gaffel och kniv, penna och papper).",
  "7: Bra strukturell koppling (del av samma system eller vanligt redskap/material, t.ex. bil/bensin, båt/hav, lampa/el).",
  "8: Stark kunskapsgraf-länk: tydlig kategori/exempel, del/helhet, material/sak eller orsak/verkan (t.ex. träd/blad, hus/tak, vinter/snö, frukt/banan, bi/honung).",
  "9: Direkt definierande relation: över-/underbegrepp (frukt/äpple), del/helhet (träd/rot, bil/ratt), eller direkt orsak/verkan (eld/rök, moln/regn).",
  "10: Helt omedelbar och självklar del–helhet- eller kategori–medlem-relation."
];

const OVERALL_RUBRIC = [
  "0: 0–10 % – helt orelaterade ord.",
  "1: 10–20 % – knappt någon koppling.",
  "2: 20–30 % – mycket svag koppling.",
  "3: 30–40 % – vag koppling.",
  "4: 40–50 % – svag men skönjbar koppling.",
  "5: 50–60 % – måttlig association; man anar kopplingen.",
  "6: 60–70 % – tydlig men ganska bred ledtråd.",
  "7: 70–79 % – bra och begriplig ledtråd.",
  "8: 80–89 % – stark och träffsäker ledtråd som tydligt leder tankarna till ordet i minst en kategori (eller via en dubbelbetydelse).",
  "9: 90–96 % – mycket stark och direkt koppling via betydelse/motsats, vardagssammanhang eller kategori/del-helhet.",
  "10: 97–100 % – omedelbar kärnassociation."
];

function buildDecisionPayload(hiddenWord, clueWord) {
  const input = [
    "Du är en rättvis och skarpsynt svensk ordassociationsdomare för familje- och partyspelet Gissa Ordet (inspirerat av Hidden Word i Devil's Plan).",
    `Hemligt ord (målord, svenskt substantiv): "${hiddenWord}"`,
    `Ledtråd från spelaren: "${clueWord}"`,
    "Viktiga bedömningsregler:",
    "1. Tänk som en vanlig svensktalande person – uppskatta verkliga, naturliga associationer och var inte onödigt snål med poängen när kopplingen faktiskt är bra!",
    "2. Räkna alltid med ALLA etablerade svenska betydelser (homonymer/polysemi), och välj den betydelse som ger STARKAST koppling (t.ex. 'krona' = mynt/valuta, kungakrona, trädkrona, tandkrona; 'mål' = sportmål, rättegångsmål, språk, måltid, syfte; 'bank' = finansbank, sandbank, snöbank; 'våg' = havsvåg, köksvåg; 'ström' = elström, vattenström; 'fjäder' = fågelfjäder, metallfjäder; 'lås' = dörrlås, blixtlås).",
    "3. För ledtråden är både vanliga substantiv, sammansatta substantiv och egennamn (städer, länder, varumärken, kända personer som 'Stockholm', 'IKEA', 'Tesla') tillåtna.",
    "4. De tre oberoende kategorierna är: (1) Semantisk närhet (betydelse, synonym & motsatsord), (2) Kontextuell samförekomst (vardag, plats, aktivitet & uttryck), (3) Relationell struktur (kategori/exempel, del/helhet, material & orsak/verkan). En ledtråd behöver BARA vara stark i EN av kategorierna för att få högt betyg totalt!"
  ].join("\n");

  const questions = {
    is_valid_clue_noun: {
      type: "noul",
      instructions: `Kan "${clueWord}" användas som ett giltigt svenskt substantiv, sammansatt substantiv eller egennamn (inklusive om ordet är en homograf som både kan vara substantiv och verb/adjektiv, t.ex. "lås", "mål", "kort", "val", "ljus")?`,
      criteria: {
        true_description: "Ordet är ett giltigt svenskt substantiv, sammansatt substantiv/substantivfras eller ett känt egennamn (plats, person, varumärke, verk).",
        false_description: "Ordet är enbart ett böjt verb, adjektiv, adverb, pronomen, en hel mening eller meningslöst nonsens."
      }
    },
    is_same_lemma: {
      type: "noul",
      instructions: `Är ledtråden "${clueWord}" bara en böjningsform av "${hiddenWord}" eller ett sammansatt ord som innehåller hela ordet "${hiddenWord}" i klartext med samma grundbetydelse (t.ex. "kronor"/"kungakrona" för "krona")?`,
      criteria: {
        true_description: "Ledtråden är samma ord, en böjning av målordet, eller avslöjar hela målordets ordstam bokstavligt i en sammansättning med samma betydelse.",
        false_description: "Ledtråden är ett separat ord eller egennamn som inte bokstavligt avslöjar målordets stam."
      }
    },
    semantic_distance: {
      type: "score",
      instructions: `Bedöm SEMANTISK NÄRHET & KONCEPTUELL ÖVERLAPPNING mellan målordet "${hiddenWord}" och ledtråden "${clueWord}" (ordboksdefinition, delade begreppssärdrag, synonymer samt raka motsatsord/antonymer i samma domän).`,
      criteria: SEMANTIC_RUBRIC
    },
    contextual_cooccur: {
      type: "score",
      instructions: `Bedöm KONTEXTUELL SAMFÖREKOMST mellan målordet "${hiddenWord}" och ledtråden "${clueWord}" (hur tätt de uppträder tillsammans i vardagliga svenska meningar, uttryck, platser, yrken eller situationer).`,
      criteria: CONTEXTUAL_RUBRIC
    },
    relational_struct: {
      type: "score",
      instructions: `Bedöm RELATIONELL STRUKTUR i ett kunskapsnätverk mellan målordet "${hiddenWord}" och ledtråden "${clueWord}" (kategori/exempel, del/helhet, material/föremål eller direkt orsak/verkan).`,
      criteria: RELATIONAL_RUBRIC
    },
    overall_assoc: {
      type: "score",
      instructions: `Bedöm den TOTALA ASSOCIATIONSSTYRKAN från målordet "${hiddenWord}" till ledtråden "${clueWord}" enligt Devil's Plan-reglerna när den starkaste kopplingen över alla betydelser räknas.`,
      criteria: OVERALL_RUBRIC
    }
  };

  return { model: MODEL_ID, input, questions };
}

let cachedSdkModule = undefined;

async function tryLoadGenAiSdk() {
  if (cachedSdkModule !== undefined) return cachedSdkModule;
  try {
    cachedSdkModule = await import("@google/genai");
  } catch (_err) {
    cachedSdkModule = null;
  }
  return cachedSdkModule;
}

/**
 * Anropar Gemini Decision 2 via @google/genai (v1beta) med sömlös REST-fallback.
 */
async function callGeminiDecision2(apiKey, payload) {
  const sdk = await tryLoadGenAiSdk();
  if (sdk && sdk.GoogleGenAI) {
    try {
      const ai = new sdk.GoogleGenAI({
        apiKey,
        apiVersion: "v1beta",
        httpOptions: { apiVersion: "v1beta" }
      });
      if (ai.decisions && typeof ai.decisions.create === "function") {
        return await ai.decisions.create(payload);
      }
    } catch (sdkErr) {
      // Om det är ett tydligt autentiserings-/API-fel, skicka vidare felmeddelandet;
      // om det är ett webbläsar-bundlingsfel i CDN, fall tillbaka på direkt REST v1beta/decisions.
      const msg = String(sdkErr?.message || "");
      if (msg.includes("API_KEY_INVALID") || msg.includes("401") || msg.includes("403")) {
        throw new Error("Ogiltig Gemini API-nyckel. Kontrollera nyckeln i inställningarna.");
      }
    }
  }

  const res = await fetch(REST_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey
    },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    if (res.status === 400 && errText.includes("API_KEY")) {
      throw new Error("Ogiltig Gemini API-nyckel (HTTP 400).");
    }
    if (res.status === 401 || res.status === 403) {
      throw new Error("Åtkomst nekad för Gemini API-nyckeln (HTTP " + res.status + ").");
    }
    throw new Error(`Gemini Decision 2 svarade med HTTP ${res.status}: ${errText.slice(0, 160)}`);
  }

  return await res.json();
}

/**
 * Tolkar svaret från `gemini-decision-2` och returnerar validering, delpoäng (0..100), total % och RGB-färg.
 */
export function parseDecision2Response(rawResponse, hiddenWord, clueWord) {
  const answers = rawResponse?.answers || {};

  const validNounP = answers.is_valid_clue_noun?.noul ?? 1;
  const sameLemmaP = answers.is_same_lemma?.noul ?? 0;

  if (validNounP < 0.35) {
    return {
      valid: false,
      reason: `"${clueWord}" bedömdes inte vara ett giltigt svenskt substantiv eller egennamn.`,
      hiddenWord,
      clueWord
    };
  }

  if (sameLemmaP > 0.72) {
    return {
      valid: false,
      reason: `"${clueWord}" är för likt själva det gömda ordets ordstam/böjning! Välj ett annat substantiv.`,
      hiddenWord,
      clueWord
    };
  }

  const toPct = (ans) => clamp(((ans?.score ?? 0) / 10) * 100, 0, 100);

  const semantic = Number(toPct(answers.semantic_distance).toFixed(1));
  const contextual = Number(toPct(answers.contextual_cooccur).toFixed(1));
  const relational = Number(toPct(answers.relational_struct).toFixed(1));
  const overallRaw = toPct(answers.overall_assoc);

  const sortedPillars = [semantic, contextual, relational].sort((a, b) => b - a);
  const peakPillar = sortedPillars[0];
  const secondPillar = sortedPillars[1];

  // Kalibrerad formel:
  // En stark koppling i EN av de tre kategorierna räcker för att bära totalpoängen högt!
  let similarity = 0.35 * overallRaw + 0.55 * peakPillar + 0.10 * secondPillar;
  if (peakPillar >= 80) {
    similarity = Math.max(similarity, peakPillar * 0.99);
  }
  similarity = Number(clamp(similarity, 0, 99.9).toFixed(1));

  const criteria = { semantic, contextual, relational };
  const color = computeCriteriaColor(criteria);

  return {
    valid: true,
    model: MODEL_ID,
    hiddenWord,
    clueWord,
    similarity,
    criteria,
    color,
    confidence: answers.overall_assoc?.confidence ?? null
  };
}

/**
 * Huvudfunktion som anropas av Hosten när en spelare testar eller skickar in en ledtråd.
 */
export async function evaluateClueWithDecision2({ apiKey, hiddenWord, clueWord, demoMode = false }) {
  const cleanClue = (clueWord || "").trim();
  const cleanHidden = (hiddenWord || "").trim();

  if (!cleanClue) {
    return { valid: false, reason: "Skriv in ett substantiv som ledtråd." };
  }
  if (cleanClue.split(/\s+/).length > 2) {
    return {
      valid: false,
      reason: "Ledtråden får vara max ett ord (sammansatt substantiv eller ett vedertaget egennamn)."
    };
  }
  if (isTooSimilarSurfaceForm(cleanClue, cleanHidden)) {
    return {
      valid: false,
      reason: "Du får inte använda det gömda ordet eller en direkt böjningsform av det!"
    };
  }

  const trimmedKey = (apiKey || "").trim();
  if (!trimmedKey && demoMode) {
    return evaluateDemoHeuristic(cleanHidden, cleanClue);
  }
  if (!trimmedKey) {
    throw new Error("Ingen Gemini API-nyckel angiven på värddatorn (eller aktivera Demoläge i lobbyn).");
  }

  const payload = buildDecisionPayload(cleanHidden, cleanClue);
  const raw = await callGeminiDecision2(trimmedKey, payload);
  return parseDecision2Response(raw, cleanHidden, cleanClue);
}

/**
 * Snabb anslutningstestare för lobbyn så hosten direkt kan verifiera att Gemini Decision 2 svarar.
 */
export async function testDecision2ApiKey(apiKey) {
  const t0 = performance.now();
  const res = await evaluateClueWithDecision2({
    apiKey,
    hiddenWord: "träd",
    clueWord: "rot",
    demoMode: false
  });
  const latencyMs = Math.round(performance.now() - t0);
  return { ok: res.valid, latencyMs, sample: res };
}

/**
 * Deterministisk svensk Demomotor (endast om man slår på Demoläge utan API-nyckel för att provköra spelet).
 */
const DEMO_KNOWN_PAIRS = {
  "krona:kung": { semantic: 58, contextual: 92, relational: 88, similarity: 92.4 },
  "krona:mynt": { semantic: 93, contextual: 86, relational: 91, similarity: 94.2 },
  "krona:träd": { semantic: 34, contextual: 68, relational: 94, similarity: 91.5 },
  "krona:tand": { semantic: 32, contextual: 78, relational: 92, similarity: 90.8 },
  "träd:rot": { semantic: 44, contextual: 76, relational: 96, similarity: 95.8 },
  "frukt:äpple": { semantic: 72, contextual: 82, relational: 97, similarity: 96.2 },
  "hår:frisörsalong": { semantic: 38, contextual: 96, relational: 62, similarity: 95.1 },
  "lycka:olycka": { semantic: 96, contextual: 70, relational: 52, similarity: 95.6 },
  "bank:pengar": { semantic: 62, contextual: 95, relational: 84, similarity: 94.0 },
  "bank:sand": { semantic: 40, contextual: 74, relational: 91, similarity: 90.4 },
  "lås:nyckel": { semantic: 65, contextual: 96, relational: 89, similarity: 95.2 },
  "nyckel:lås": { semantic: 65, contextual: 96, relational: 89, similarity: 95.2 }
};

export function evaluateDemoHeuristic(hiddenWord, clueWord) {
  const h = normalizeSwedishWord(hiddenWord);
  const c = normalizeSwedishWord(clueWord);
  const key = `${h}:${c}`;
  if (DEMO_KNOWN_PAIRS[key]) {
    const preset = DEMO_KNOWN_PAIRS[key];
    const criteria = {
      semantic: preset.semantic,
      contextual: preset.contextual,
      relational: preset.relational
    };
    return {
      valid: true,
      model: "demo-heuristic",
      hiddenWord,
      clueWord,
      similarity: preset.similarity,
      criteria,
      color: computeCriteriaColor(criteria)
    };
  }

  // Skapa en repeterbar men varierad RGB-profil i demoläge (och låt ~var 3:e försök eller ord med '!' i demoläge nå >=90 %)
  let hash = 2166136261;
  const combined = `${h}|${c}`;
  for (let i = 0; i < combined.length; i++) {
    hash ^= combined.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const u1 = ((hash >>> 0) % 1000) / 1000;
  const u2 = (((hash >>> 8) ^ 0x5a5a) >>> 0) % 1000 / 1000;
  const u3 = (((hash >>> 16) ^ 0xa5a5) >>> 0) % 1000 / 1000;

  // Gör så att ord som delar första bokstav eller är >= 6 tecken ofta når 90 %+ i demoläge så man enkelt kan provspela
  const boost = h[0] === c[0] || c.length >= 6 ? 26 : 0;
  const semantic = Math.round(clamp(25 + u1 * 70 + (u1 > 0.6 ? boost : 0), 8, 97));
  const contextual = Math.round(clamp(25 + u2 * 70 + (u2 > 0.55 ? boost : 0), 8, 97));
  const relational = Math.round(clamp(25 + u3 * 70 + (u3 > 0.6 ? boost : 0), 8, 97));
  const peak = Math.max(semantic, contextual, relational);
  const similarity = Number(clamp(peak * 0.98 + 1.2, 12, 98.4).toFixed(1));
  const criteria = { semantic, contextual, relational };

  return {
    valid: true,
    model: "demo-heuristic",
    hiddenWord,
    clueWord,
    similarity,
    criteria,
    color: computeCriteriaColor(criteria)
  };
}

/**
 * Kurerade svenska 3-stegsledtrådar för 1-spelarläget (utvärderas ändå live av Gemini Decision 2
 * så att exakt % och RGB-färg kommer från AI-domaren!).
 */
export const SOLO_CURATED_CLUES = {
  krona: ["tand", "träd", "kung"],
  bank: ["sand", "ränta", "pengar"],
  mål: ["domstol", "språk", "fotboll"],
  ström: ["älv", "kabel", "elektricitet"],
  våg: ["kök", "strand", "hav"],
  fjäder: ["madrass", "vinge", "fågel"],
  lås: ["cykel", "dörr", "nyckel"],
  skugga: ["sol", "mörker", "silhuett"],
  spegel: ["bad", "reflektion", "glas"],
  kompass: ["magnet", "pol", "nord"],
  fyr: ["kust", "ljus", "sjöfart"],
  timglas: ["öken", "sand", "tid"],
  vulkan: ["aska", "krater", "lava"],
  ankare: ["kedja", "botten", "fartyg"],
  glaciär: ["klimat", "berg", "is"],
  labyrint: ["Minotauros", "gång", "gåta"],
  mikroskop: ["lins", "bakterie", "laboratorium"],
  paraply: ["vind", "moln", "regn"],
  kameleont: ["ödla", "kamouflage", "färg"],
  teleskop: ["galax", "lins", "stjärna"],
  pendel: ["svängning", "tyngdkraft", "klocka"],
  bikupa: ["vax", "drottning", "honung"],
  orkester: ["dirigent", "konsert", "instrument"],
  pass: ["gräns", "stämpel", "resa"]
};

async function callFastInteractionText(apiKey, promptText) {
  const sdk = await tryLoadGenAiSdk();
  if (sdk && sdk.GoogleGenAI) {
    try {
      const ai = new sdk.GoogleGenAI({
        apiKey,
        apiVersion: "v1beta",
        httpOptions: { apiVersion: "v1beta" }
      });
      if (ai.interactions && typeof ai.interactions.create === "function") {
        const resp = await ai.interactions.create({
          model: FAST_TEXT_MODEL_ID,
          input: promptText,
          store: false
        });
        if (resp?.output_text) return resp.output_text;
      }
    } catch (_e) {}
  }

  const res = await fetch(INTERACTIONS_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey
    },
    body: JSON.stringify({
      model: FAST_TEXT_MODEL_ID,
      input: promptText,
      store: false
    })
  });
  if (!res.ok) return "";
  const data = await res.json();
  const steps = data?.steps || [];
  let out = "";
  for (const st of steps) {
    if (st.type === "model_output" && Array.isArray(st.content)) {
      for (const item of st.content) {
        if (item.type === "text" && item.text) out += item.text;
      }
    }
  }
  return out;
}

/**
 * Hämtar en klurig svensk ledtråd för steg 1, 2 eller 3 när spelaren kör 1-spelarläge som Gissare,
 * och utvärderar den genom Gemini Decision 2 för äkta avstånd & RGB-färg!
 */
export async function generateSoloAiClue({ apiKey, hiddenWord, stage, usedClues = [], demoMode = false }) {
  const normHidden = normalizeSwedishWord(hiddenWord);
  const usedSet = new Set(usedClues.map(normalizeSwedishWord));
  let candidates = [];

  if (SOLO_CURATED_CLUES[normHidden]) {
    candidates.push(...SOLO_CURATED_CLUES[normHidden]);
  }

  if (apiKey && !demoMode && candidates.filter((c) => !usedSet.has(normalizeSwedishWord(c))).length === 0) {
    const prompt = `Du spelar ordassociationsspelet Hidden Word på svenska. Det hemliga ordet är "${hiddenWord}". Föreslå 3 olika svenska substantiv (ett ord per rad, inga förklaringar, inte själva ordet "${hiddenWord}") som är starkt associerade med "${hiddenWord}" – gärna lite kluriga i början och tydligare mot slutet. Undvik: ${usedClues.join(", ") || "inga"}.`;
    const text = await callFastInteractionText(apiKey, prompt).catch(() => "");
    const parsed = text
      .split(/[\n,;]+/)
      .map((s) => s.replace(/^[\d.\-*]+\s*/, "").trim())
      .filter((s) => s.length >= 2 && s.split(/\s+/).length === 1);
    candidates.push(...parsed);
  }

  const available = candidates.filter(
    (c) => !usedSet.has(normalizeSwedishWord(c)) && !isTooSimilarSurfaceForm(c, hiddenWord)
  );
  const chosenWord = available[Math.min(stage - 1, available.length - 1)] || available[0] || "begrepp";

  return await evaluateClueWithDecision2({
    apiKey,
    hiddenWord,
    clueWord: chosenWord,
    demoMode
  });
}

/**
 * Låter 2 AI-motståndare gissa på spelarens gömda ord i 1-spelarläget (AI:n ser ENBART de låsta ledtrådarna,
 * aldrig spelarens gömda ord!).
 */
export async function generateSoloAiGuesses({ apiKey, lockedClues, previousGuesses = [], demoMode = false }) {
  if (!apiKey || demoMode) {
    return [
      { botName: "AI-Sofia", guess: "föremål" },
      { botName: "AI-Viktor", guess: "natur" }
    ];
  }

  const clueDesc = lockedClues
    .map((c) => `Steg ${c.stage}: "${c.clueWord}" (${c.similarity.toFixed(1)} %)`)
    .join("; ");

  const prompt = [
    "Vi spelar det svenska ordspelet Gissa Ordet (Hidden Word).",
    "Det gömda ordet är ett svenskt substantiv i grundform (ej egennamn).",
    `Hittills givna ledtrådar: ${clueDesc}.`,
    previousGuesses.length ? `Tidigare felaktiga gissningar: ${previousGuesses.join(", ")}.` : "",
    "Ge exakt 2 kvalificerade gissningar (från två olika AI-spelare) på vilket det gömda svenska substantivet är.",
    "Svara ENDAST med två svenska substantiv i grundform separerade med kommatecken, t.ex.: ord1, ord2"
  ].join("\n");

  const raw = await callFastInteractionText(apiKey, prompt).catch(() => "");
  const parts = raw
    .split(/[,\n]+/)
    .map((s) => s.replace(/[^a-zA-ZåäöÅÄÖ\-]/g, "").trim().toLowerCase())
    .filter(Boolean);

  return [
    { botName: "AI-Sofia", guess: parts[0] || "gåta" },
    { botName: "AI-Viktor", guess: parts[1] || parts[0] || "symbol" }
  ];
}
