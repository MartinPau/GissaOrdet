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
  "bläckfisk", "kameleont", "fladdermus", "uggla", "korp", "svan", "humla", "spindel", "kokong", "bikupa",
  "myrstack", "kotte", "bark", "mossa", "lav", "orkidé", "kaktus", "bambu", "kanel", "saffran",
  "ingefära", "vanilj", "honung", "sirap", "vinäger", "olivolja", "surdeg", "ost", "choklad", "kaffe",

  // Djur i Sverige & världen
  "älg", "björn", "varg", "räv", "lo", "hare", "ekorre", "igelkott", "grävling", "utter",
  "bäver", "ren", "hjort", "rådjur", "vildsvin", "säl", "valross", "delfin", "späckhuggare", "haj",
  "sköldpadda", "krokodil", "alligator", "ödla", "orm", "kobra", "groda", "padda", "salamander", "krabba",
  "hummer", "räka", "manet", "sjöstjärna", "sjöhäst", "snigel", "daggmask", "fjäril", "nyckelpiga", "geting",
  "mygga", "fluga", "slända", "syrsa", "gräshoppa", "skalbagge", "myrslok", "lejon", "tiger", "leopard",
  "gepard", "panter", "elefant", "noshörning", "flodhäst", "giraff", "zebra", "kamel", "dromedar", "lama",
  "alpacka", "känguru", "koala", "panda", "gorilla", "schimpans", "orangutang", "lemur", "sengångare", "tvättbjörn",
  "skunk", "hamster", "marsvin", "kanin", "iller", "häst", "ponny", "åsna", "ko", "tjur",
  "kalv", "gris", "får", "lamm", "get", "höna", "tupp", "kyckling", "anka", "gås",
  "kalkon", "örn", "falk", "hök", "mås", "trut", "kråka", "skata", "kaja", "duva",
  "sparv", "talgoxe", "koltrast", "hackspett", "gök", "stork", "flamingo", "pelikan", "pingvin", "struts",
  "papegoja", "kolibri", "påfågel", "lax", "torsk", "sill", "abborre", "gädda", "forell", "tonfisk",

  // Växter, träd, blommor & svampar
  "björk", "tall", "gran", "ek", "bok", "lönn", "asp", "al", "rönn", "hägg",
  "syren", "pil", "palm", "cypress", "ros", "tulpan", "lilja", "maskros", "prästkrage", "blåklocka",
  "vitsippa", "blåsippa", "smörblomma", "solros", "pion", "nejlika", "krokus", "påsklilja", "lavendel", "ljung",
  "klöver", "nässla", "tistel", "ormbunke", "säv", "vass", "sjögräs", "alg", "kantarell", "flugsvamp",
  "karljohan", "champinjon", "tryffel", "ekollon", "kastanj", "nypon", "enris", "krusbär", "vinbär", "hallon",

  // Mat, dryck, bakverk & kryddor
  "bröd", "knäckebröd", "bulle", "kanelbulle", "semla", "våffla", "pannkaka", "plätt", "kaka", "tårta",
  "paj", "muffins", "scones", "kex", "skorpa", "wienerbröd", "pepparkaka", "lussekatt", "prinsesstårta", "kladdkaka",
  "glass", "sorbet", "maräng", "kola", "karamell", "lakrits", "gelé", "marmelad", "sylt", "kompott",
  "äpple", "päron", "banan", "apelsin", "citron", "lime", "grapefrukt", "mandarin", "kiwi", "mango",
  "ananas", "melon", "vattenmelon", "persika", "nektarin", "plommon", "körsbär", "jordgubbe", "blåbär", "lingon",
  "hjortron", "tranbär", "fikon", "dadel", "russin", "vindruva", "granatäpple", "avokado", "kokosnöt", "nöt",
  "mandel", "valnöt", "hasselnöt", "jordnöt", "pistasch", "potatis", "morot", "lök", "vitlök", "purjolök",
  "rödbeta", "palsternacka", "selleri", "rädisa", "gurka", "tomat", "paprika", "chili", "majs", "ärta",
  "böna", "lins", "sparris", "broccoli", "blomkål", "vitkål", "rödkål", "spenat", "sallad", "squash",
  "pumpa", "aubergine", "kronärtskocka", "pasta", "spaghetti", "lasagne", "ris", "nudlar", "couscous", "havre",
  "vete", "råg", "korn", "mjöl", "gröt", "müsli", "yoghurt", "filmjölk", "mjölk", "grädde",
  "smör", "margarin", "ägg", "soppa", "gryta", "sås", "pizza", "hamburgare", "korv", "köttbulle",
  "pannbiff", "stek", "kotlett", "bacon", "skinka", "salami", "leverpastej", "kaviar", "sillburk", "smörgås",
  "macka", "taco", "sushi", "kebab", "falafel", "wok", "salladskål", "salt", "peppar", "socker",
  "senap", "ketchup", "majonnäs", "curry", "paprikapulver", "oregano", "basilika", "timjan", "rosmarin", "persilja",
  "dill", "gräslök", "mynta", "kardemumma", "te", "kakao", "juice", "saft", "läsk", "vatten",
  "mineralvatten", "smoothie", "milkshake", "cider", "glögg", "must", "buljong", "deg", "fika", "mellanmål",

  // Hem, möbler, kök & inredning
  "hus", "villa", "stuga", "torp", "lägenhet", "radhus", "höghus", "skyskrapa", "koja", "igloo",
  "tältpinne", "kök", "vardagsrum", "sovrum", "badrum", "hall", "garage", "förråd", "skafferi", "garderob",
  "dörr", "fönster", "tak", "golv", "vägg", "tapet", "matta", "gardin", "persienn", "rullgardin",
  "soffa", "fåtölj", "pall", "bänk", "bord", "skrivbord", "soffbord", "byrå", "bokhylla", "hylla",
  "skåp", "vitrin", "säng", "madrass", "kudde", "täcke", "lakan", "filt", "överkast", "lampa",
  "golvlampa", "bordslampa", "takkrona", "glödlampa", "sladd", "kontakt", "strömbrytare", "element", "spis", "ugn",
  "mikro", "kylskåp", "frys", "diskmaskin", "brödrost", "vattenkokare", "kaffebryggare", "mixer", "vågskål", "kastrull",
  "stekpanna", "grytlock", "ugnsform", "bakplåt", "skärbräda", "kniv", "gaffel", "sked", "tesked", "soppslev",
  "stekspade", "visp", "rivjärn", "durkslag", "kavel", "mått", "tratt", "tallrik", "assiett", "skål",
  "mugg", "kopp", "fat", "karaff", "kanna", "termos", "flaska", "burk", "lock", "servett",
  "duk", "vas", "kruka", "tavelsnöre", "tavelram", "sopor", "soptunna", "diskborste", "disktrasa", "svabb",
  "dammsugare", "kvast", "skyffel", "mopp", "hink", "tvål", "schampo", "balsam", "tandborste", "tandkräm",
  "tandtråd", "kam", "borste", "hårtork", "rakhyvel", "handduk", "badlakan", "toalett", "handfat", "dusch",
  "badkar", "bastu", "kran", "avlopp", "tvättmaskin", "torktumlare", "strykjärn", "strykbräda", "klädhängare", "galge",

  // Kläder, skor & accessoarer
  "tröja", "skjorta", "blus", "klänning", "kjol", "byxa", "jeans", "shorts", "overall", "pyjamas",
  "morgonrock", "jacka", "kappa", "rock", "väst", "kavaj", "kostym", "regnkappa", "regnställ", "baddräkt",
  "badbyxor", "strumpa", "strumpbyxa", "vante", "tumvante", "handske", "mössa", "keps", "hatt", "hjälm",
  "halsduk", "sjal", "slips", "slipsnål", "skärp", "bälte", "hängslen", "sko", "känga", "stövel",
  "gummistövel", "sandal", "toffel", "sneaker", "skridsko", "skida", "pjäxa", "snösko", "glasögon", "solglasögon",
  "armband", "halsband", "örhänge", "brosch", "armbandsur", "väska", "handväska", "kasse", "tygväska", "pläd",
  "knapp", "dragkedja", "ficka", "krage", "ärm", "skorem", "spänne", "tyglapp", "tråd", "sytråd",

  // Verktyg, material & hobby
  "hammare", "skruvmejsel", "skiftnyckel", "tång", "såg", "yxa", "spik", "skruv", "mutter", "bricka",
  "plugg", "borr", "borrmaskin", "slippapper", "pensel", "roller", "färgburk", "lim", "tejp", "snöre",
  "rep", "kedja", "krok", "spade", "kratta", "räfsa", "skottkärra", "vattenkanna", "gräsklippare", "sekatör",
  "stege", "pallbock", "trä", "plank", "bräda", "metall", "järn", "stål", "koppar", "mässing",
  "aluminium", "guld", "silver", "brons", "tenn", "plast", "gummi", "läder", "bomull", "ull",
  "siden", "linne", "sammet", "papper", "kartong", "papp", "lera", "keramik", "porslin", "betong",
  "cement", "tegel", "sand", "grus", "jord", "marmor", "granit", "kvarts", "diamant", "smaragd",
  "rubin", "safir", "bärnsten", "kol", "olja", "bensin", "gas", "vattenånga", "isbit", "tändsticka",
  "tändare", "stearinljus", "veke", "fyrverkeri", "raket", "ballong", "konfetti", "girlang", "flaggstång", "flagga",

  // Skola, kontor, böcker & teknik
  "skola", "klassrum", "krittavla", "krita", "penna", "blyertspenna", "kulspetspenna", "tuschpenna", "överstrykningspenna", "sudd",
  "pennvässare", "linjal", "passare", "gradskiva", "sax", "limstift", "häftapparat", "gem", "gummiband", "mapp",
  "pärm", "anteckningsbok", "skrivbok", "lärobok", "ordbok", "atlas", "karta", "jordglob", "bokmärke", "bokstav",
  "tidning", "tidskrift", "serietidning", "broschyr", "affisch", "vykort", "brev", "stämpeldyna", "räknare", "miniräknare",
  "dator", "bildskärm", "tangentbord", "datormus", "musmatta", "högtalare", "hörlurar", "mikrofon", "webbkamera", "skrivare",
  "skanner", "router", "modem", "kabel", "laddare", "batteri", "powerbank", "usb-minne", "hårddisk", "surfplatta",
  "mobil", "telefon", "kamera", "objektiv", "stativ", "minneskort", "drönare", "robot", "sensor", "chip",
  "processor", "server", "program", "app", "webbsida", "lösenord", "pixel", "skärmbild", "notis", "emoji",

  // Transport, trafik & resor
  "bil", "buss", "tåg", "tunnelbana", "spårvagn", "lastbil", "skåpbil", "traktor", "grävmaskin", "brandbil",
  "ambulans", "polisbil", "taxi", "cykel", "elcykel", "sparkcykel", "skateboard", "rullskridsko", "moped", "motorcykel",
  "båt", "jolle", "kanot", "kajak", "roddbåt", "motorbåt", "färja", "kryssningsfartyg", "ubåt", "flotte",
  "flygplan", "helikopter", "luftballong", "segelflygplan", "rymdskepp", "rymdraket", "satellit", "fallskärm", "vagn", "kärra",
  "pulka", "kälke", "snowboard", "väg", "gata", "torg", "stig", "trottoar", "övergångsställe", "rondell",
  "korsning", "trafikljus", "vägmärke", "skylt", "parkering", "bensinmack", "tågstation", "busshållplats", "flygplats", "landningsbana",
  "hamnpir", "brygga", "boj", "ratt", "pedal", "växelspak", "broms", "blinkers", "strålkastare", "backspegel",
  "vindruta", "hjul", "däck", "fälg", "navkapsel", "säkerhetsbälte", "krockkudde", "bagage", "resplan", "turist",

  // Sport, spel & fritid
  "fotboll", "ishockey", "bandy", "innebandy", "handboll", "basket", "volleyboll", "tennis", "badminton", "bordtennis",
  "padel", "golf", "minigolf", "bowling", "biljard", "dart", "schack", "dam", "ludo", "kortspel",
  "tärning", "pussel", "glaskula", "jojo", "drake", "frisbee", "hopprep", "rockring", "boll", "puck",
  "klubba", "racket", "målbur", "mållinje", "domare", "visselpipa", "tränare", "lagkapten", "avbytare", "målvakt",
  "anfallare", "försvarare", "arena", "stadion", "sporthall", "gym", "simhall", "bassäng", "trampolin", "studsmatta",
  "gunga", "rutschkana", "sandlåda", "klätterställning", "karusell", "pariserhjul", "berg-och-dalbana", "cirkus", "clown", "jonglör",
  "trollkarl", "fiske", "fiskespö", "metkrok", "flöte", "mete", "camping", "sovsäck", "liggunderlag", "primuskök",
  "fickkniv", "tändstål", "promenad", "vandring", "orientering", "löpning", "sprint", "maraton", "simning", "dykning",

  // Musik, konst & teater
  "musik", "sång", "visa", "psalm", "kör", "duett", "solo", "opera", "musikal", "konsert",
  "festival", "scen", "scenljus", "gitarr", "elgitarr", "bas", "fiol", "cello", "kontrabas", "harpa",
  "piano", "flygel", "orgel", "synt", "dragspel", "flöjt", "tvärflöjt", "blockflöjt", "klarinett", "oboe",
  "saxofon", "trumpet", "trombon", "valthorn", "tuba", "trumma", "trummor", "puka", "tamburin", "triangel",
  "maracas", "xylofon", "plektrum", "stråke", "not", "notställ", "taktpinne", "dirigent", "målning", "akvarell",
  "teckning", "skiss", "kolkrita", "staffli", "palett", "skulptur", "statyett", "keramikvas", "foto", "film",
  "bio", "biograf", "popcorn", "filmkamera", "teater", "pjäs", "drama", "komedi", "tragedi", "scendräkt",
  "peruk", "smink", "maskerad", "dans", "balett", "vals", "tango", "hiphop", "dikt", "roman",

  // Rymden, väder, natur & geografi
  "sol", "måne", "stjärna", "planet", "komet", "asteroid", "meteor", "galax", "nebulosa", "rymd",
  "solsystem", "bana", "rymdstation", "förmörkelse", "fullmåne", "nymåne", "polstjärna", "norrsken", "vintergata", "himmel",
  "moln", "regn", "skur", "duggregn", "hagel", "snö", "snöflinga", "snöstorm", "slask", "dimbank",
  "regnbåge", "värme", "kyla", "hetta", "torka", "stormby", "tromb", "tyfon", "monsun", "flod",
  "älv", "bäck", "strömvirvel", "vattenfall", "fors", "sjö", "tjärn", "hav", "ocean", "vik",
  "fjärd", "fjord", "sund", "udde", "halvö", "holme", "skärgård", "strand", "sandstrand", "dyning",
  "berg", "fjäll", "backe", "kulle", "ås", "dal", "ravin", "slätt", "äng", "hage",
  "skog", "tallskog", "granskog", "regnskog", "savann", "stäpp", "tundra", "myr", "mosse", "träsk",

  // Kropp, hälsa & känslor
  "huvud", "hår", "panna", "öga", "ögonbryn", "ögonfrans", "näsa", "kind", "öra", "mun",
  "läpp", "tand", "tunga", "haka", "hals", "nacke", "axel", "arm", "armbåge", "handled",
  "hand", "finger", "tumme", "nagel", "bröst", "rygg", "mage", "navel", "höft", "ben",
  "knä", "vad", "fotled", "fot", "häl", "tå", "blod", "pulsåder", "skelettben", "led",
  "skalle", "revben", "tallkotte", "glädje", "lycka", "sorg", "ilska", "rädsla", "oro", "lugn",
  "stolthet", "skam", "avund", "nyfikenhet", "hopp", "mod", "trötthet", "hunger", "törst", "kärlek",
  "vänskap", "saknad", "skratt", "leende", "tår", "gäspning", "nysning", "hosta", "plåster", "bandage",
  "medicin", "tablett", "spruta", "stetoskop", "febertermometer", "rullstol", "krycka", "sjukhus", "apotek", "ambulansbår",

  // Yrken, platser i samhället & högtider
  "läkare", "sjuksköterska", "tandläkare", "veterinär", "apotekare", "lärare", "rektor", "elev", "student", "professor",
  "polis", "brandman", "rättssal", "advokat", "kock", "bagare", "servitör", "bartender", "snickare", "elektriker",
  "rörmokare", "målare", "murare", "svetsare", "mekaniker", "ingenjör", "arkitekt", "pilot", "flygvärdinna", "kapten",
  "sjöman", "lokförare", "chaufför", "brevbärare", "bonde", "trädgårdsmästare", "frisör", "skräddare", "skomakare", "guldsmed",
  "journalist", "fotograf", "författare", "skådespelare", "regissör", "konstnär", "musiker", "sångare", "forskare", "astronaut",
  "affär", "butik", "varuhus", "galleria", "bageri", "konditori", "kafé", "restaurang", "bibliotek", "museum",
  "kyrka", "katedral", "kloster", "kapell", "rådhus", "parlament", "ambassad", "fängelse", "polishus", "brandstation",
  "hotell", "vandrarhem", "simbassäng", "park", "lekplats", "djurpark", "akvarium", "botanik", "kyrkogård", "stadshus",
  "jul", "jultomte", "julgran", "julklapp", "adventsljus", "glöggmugg", "påsk", "påskägg", "påskris", "midsommar",
  "midsommarstång", "lucia", "nyår", "halloween", "födelsedag", "kalas", "bröllop", "dop", "studentexamen", "semester",
  "helg", "morgon", "middag", "kväll", "natt", "midnatt", "gryning", "skymning", "vår", "sommar",
  "höst", "vinter", "årstid", "månad", "vecka", "dygn", "timme", "minut", "sekund", "framtid"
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
