/**
 * Svensk ordlista för Gissa Ordet (Hidden Word).
 *
 * Regler för Gömda Ord (enligt Devil's Plan):
 * - Måste vara substantiv i grundform (singular obestämd form).
 * - Inga egennamn (inga städer, personer eller varumärken).
 * - Rik på polysemi och homonymer (ord med flera betydelser, t.ex. KRONA, MÅL, BANK, STRÖM, FJÄDER, VÅG)
 *   så att skickliga spelare kan utnyttja dubbeltydighet mot AI-domaren!
 */

export const SWEDISH_HIDDEN_WORDS = [
  // Mångtydiga guldkorn (homonymer & polysemi)
  "krona", "bank", "mål", "ström", "våg", "fjäder", "lås", "kort", "skatt", "stam",
  "ton", "nät", "rot", "skugga", "spegel", "nyckel", "hamn", "bro", "mask", "glas",
  "ring", "blad", "spår", "slott", "kärna", "topp", "band", "plan", "drag", "slag",
  "pass", "val", "lov", "rätt", "lag", "dom", "arv", "bot", "fil", "korg",
  "ledning", "knut", "kula", "källa", "länk", "mina", "mynt", "nål", "order", "pärla",
  "ram", "rev", "rör", "sal", "skal", "skiva", "skärm", "slang", "spets", "stav",
  "sten", "stift", "stock", "stol", "sträng", "svamp", "tavla", "takt", "tält", "torn",

  // Natur, vetenskap & fenomen
  "dimma", "åska", "blixt", "glaciär", "vulkan", "kompass", "magnet", "kristall", "fossil", "horisont",
  "tidvatten", "ekologi", "molekyl", "tyngdkraft", "vakuum", "prisma", "eko", "feber", "puls", "minne",
  "dröm", "instinkt", "balans", "energi", "friktion", "gnista", "flamma", "aska", "frost", "dagg",
  "storm", "orkan", "öken", "djungel", "grotta", "klippa", "kärr", " korall".trim(), " snäckskal".trim(), "pollen",

  // Vardag, föremål & arkitektur
  "fyr", "ankare", "segel", "roder", "kompassros", "timglas", "pendel", "kugghjul", "ficklampa", "kikare",
  "mikroskop", "teleskop", "termometer", "barometer", "paraply", "ryggsäck", "resväska", "plånbok", "kvitto", "biljett",
  "stämpel", "sigill", "kuvert", "frimärke", "dagbok", "kalender", "klocka", "väckarklocka", "ljusstake", "lykta",
  "källare", "vind", "trappa", "balkong", "skorsten", "tröskel", "fasad", "pelare", "kupol", "fontän",
  "staty", "monument", "labyrint", "tunnel", "viadukt", "kanal", "sluss", "kvarn", "smedja", "gruva",

  // Kultur, samhälle & abstrakta substantiv
  "hemlighet", "löfte", "rykte", "alibi", "motiv", "bevis", "vittne", "gåta", "paradox", "illusion",
  "mirakel", "legendar", "myt", "saga", "fabel", "melodi", "rytm", "harmoni", "orkester", "kuliss",
  "ridå", "applåd", "publik", "premiär", "final", "trofé", "medalj", "rekord", "taktik", "strategi",
  "allians", "konflikt", "vapenvila", "gräns", "tull", "auktion", "valuta", "ränta", "skuld", "vinst",
  "förlust", "konkurs", "monopol", "patent", "censur", "propaganda", "strejk", "bojkott", "reform", "tradition",

  // Djur, växter, mat & kropp
  "hjärta", "hjärna", "skelett", "muskel", "nerv", "pupill", "strupe", "lunga", "lever", "hud",
  " bläckfisk".trim(), "kameleont", "fladdermus", "ugglas" === "ugglas" ? "uggla" : "uggla", "korp", "svan", "humla", "spindel", "kokong", "bikupa",
  "myrstack", "kotte", "bark", "mossa", "lav", "orkidé", "kaktus", "bambu", "kanel", "saffran",
  "ingefära", "vanilj", "honung", "sirap", "vinäger", "olivolja", "surdeg", "ost", "choklad", "kaffe"
];

/**
 * Reservledtrådar om en spelare låter tiden gå ut helt utan ett enda giltigt försök.
 * Ger ett rimligt substantiv med hög association utan att avslöja ordet gratis.
 */
export const FALLBACK_CLUES_BY_WORD = {
  krona: "kung",
  bank: "pengar",
  mål: "fotboll",
  ström: "elektricitet",
  våg: "hav",
  fjäder: "fågel",
  lås: "dörr",
  kort: "lek",
  skatt: "guld",
  stam: "träd",
  ton: "musik",
  nät: "fiske",
  rot: "jord",
  skugga: "ljus",
  spegel: "glas",
  nyckel: "metall",
  hamn: "båt",
  bro: "vatten",
  mask: "ansikte",
  glas: "fönster",
  ring: "finger",
  blad: "papper",
  spår: "snö",
  slott: "mur",
  vind: "luft"
};

/**
 * Normaliserar ett svenskt ord för jämförelse (gissning mot gömt ord eller dubblettkontroll).
 */
export function normalizeSwedishWord(raw) {
  if (!raw || typeof raw !== "string") return "";
  return raw
    .trim()
    .toLowerCase()
    .replace(/^en\s+|^ett\s+/i, "")
    .replace(/[^\p{L}\p{N}\-]/gu, "");
}

/**
 * Kontrollerar om en gissning matchar det gömda ordet.
 * Godkänner exakt grundform samt enkel bestämd form i svenskan (t.ex. "krona" / "kronan", "lås" / "låset").
 */
export function isCorrectSwedishGuess(guessRaw, hiddenWordRaw) {
  const guess = normalizeSwedishWord(guessRaw);
  const hidden = normalizeSwedishWord(hiddenWordRaw);
  if (!guess || !hidden) return false;
  if (guess === hidden) return true;

  // Tillåt vanlig bestämd form singular av exakt samma ord (t.ex. "kronan" för "krona", "slottet" för "slott")
  const definiteVariants = new Set([
    `${hidden}n`,
    `${hidden}en`,
    `${hidden}t`,
    `${hidden}et`
  ]);
  if (hidden.endsWith("a")) {
    definiteVariants.add(`${hidden}n`);
  }
  if (hidden.endsWith("el") || hidden.endsWith("er") || hidden.endsWith("or")) {
    definiteVariants.add(`${hidden}n`);
  }
  return definiteVariants.has(guess);
}

/**
 * Snabb lokal kontroll så att spelaren inte råkar skicka in själva det gömda ordet (eller rak böjning) som ledtråd.
 */
export function isTooSimilarSurfaceForm(clueRaw, hiddenWordRaw) {
  const clue = normalizeSwedishWord(clueRaw);
  const hidden = normalizeSwedishWord(hiddenWordRaw);
  if (!clue || !hidden) return false;
  if (clue === hidden) return true;
  if (isCorrectSwedishGuess(clue, hidden)) return true;

  // Enkla pluraländelser på exakt samma stam
  const stem = hidden.endsWith("a") ? hidden.slice(0, -1) : hidden;
  if (stem.length >= 3) {
    const inflections = [
      `${stem}or`, `${stem}orna`,
      `${stem}ar`, `${stem}arna`,
      `${stem}er`, `${stem}erna`,
      `${hidden}s`, `${hidden}ens`, `${hidden}ets`
    ];
    if (inflections.includes(clue)) return true;
  }
  return false;
}

/**
 * Drar `count` unika slumpmässiga ord per spelare så att ingen spelare får samma ord i sitt kuvert.
 */
export function dealWordEnvelopes(playerIds, wordsPerEnvelope = 5, excludeWords = new Set()) {
  const available = SWEDISH_HIDDEN_WORDS.filter((w) => !excludeWords.has(normalizeSwedishWord(w)));
  // Fisher-Yates shuffle
  const pool = [...available];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const envelopes = {};
  let cursor = 0;
  for (const pid of playerIds) {
    if (cursor + wordsPerEnvelope > pool.length) {
      cursor = 0;
    }
    envelopes[pid] = pool.slice(cursor, cursor + wordsPerEnvelope);
    cursor += wordsPerEnvelope;
  }
  return envelopes;
}
