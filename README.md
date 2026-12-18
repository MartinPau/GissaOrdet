# Gissa Ordet (Hidden Word · Svensk Utgåva)

Ett svenskt flerspelar-ordspel inspirerat av **Hidden Word** från *The Devil's Plan*, byggt för att hostas **100 % statiskt på GitHub Pages**.

En laptop/dator agerar **gemensam spelterminal (storskärm)** och visar en QR-kod. Varje spelare skannar QR-koden med sin **mobil**, tar en selfie som spelaravatar och spelar direkt i mobilens webbläsare!

---

## Höjdpunkter

- **AI-domare via `Gemini Decision 2` (`v1beta` Decisions API):**
  Utvärderar på ~150 ms (med 0 output-tokens) om ledtråden är ett giltigt substantiv/egennamn samt poängsätter de tre lingvistiska kriterierna över alla betydelser/homonymer:
  - 🔴 **Röd — Semantisk närhet:** Definition, konceptuella särdrag, synonymer & raka motsatsord (*vinst ↔ förlust*).
  - 🟢 **Grön — Kontextuell samförekomst:** Vardagsmeningar, uttryck, platser & sammanhang (*hår ↔ frisörsalong*).
  - 🔵 **Blå — Relationell struktur:** Kunskapsgraf med över-/underbegrepp, del–helhet & orsak–verkan (*träd ↔ rot*).
- **Grafisk `?`-konstellation med steglös RGB-färgblandning:**
  I mitten av datorskärmen finns ett stort **`?`** i en cirkel omgiven av **90 %-gränsen**. Avståndet från `?` visar hur starkt associerad ledtråden är (`0 %` längst ut, `90 %+` tätt intill `?`), medan bubblans och sträckets färg blandas steglöst av primärfärgerna Röd, Grön och Blå (t.ex. Röd + Blå = **Lila**, mer Blå än Röd = **Blålila**, Röd + Grön = **Guld/Bärnsten**, Grön + Blå = **Turkos**).
- **2 rundor × 3 steg & Polletter:**
  - Varje spelare får 5 slumpmässiga svenska substantiv i mobilen och väljer 1 som sitt **Gömda Ord**.
  - Upp till 3 ledtrådssteg per ord (krav: **90 %**, max 10 försök / 120 sek per steg).
  - Gissare har 45 sek per steg och 2 **Polletter** per match för att låsa upp en extra gissning.
  - Runda 2 ger **2× dubbla poäng**!

---

## Publicera på GitHub Pages (0 byggsteg!)

Eftersom spelet är byggt med rena ES-moduler och `.nojekyll` behövs **ingen kompilering eller backend**:

1. Pusha detta repo till GitHub.
2. Gå till **Settings → Pages** i ditt GitHub-repo.
3. Välj **Deploy from a branch** → `main` och `/ (root)` → **Save**.
4. Öppna din GitHub Pages-länk (`https://<ditt-namn>.github.io/<repo-namn>/`) på datorn, klistra in din Gemini API-nyckel i lobbyn (sparas enbart lokalt i datorns webbläsare) och låt vännerna skanna QR-koden med sina mobiler!

*(Tips: På `https://` som GitHub Pages fungerar mobilernas selfiekamera direkt i webbläsaren).*

---

## Köra lokalt

Starta valfri enkel statisk webbserver i mappen, t.ex.:

```bash
python3 -m http.server 8080
```

Öppna sedan `http://localhost:8080` på datorn. Du kan klicka på **`+ Öppna spelarflik`** uppe till höger för att simulera flera mobiler i olika webbläsarflikar på samma dator!
