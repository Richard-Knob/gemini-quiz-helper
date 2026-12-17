# Quiz Utility Helper (Kahoot & Blooket Solver)

Nenápadné rozšíření do prohlížeče pro **Kahoot** (včetně self-hosted instancí) a **Blooket**, které pomocí **Google Gemini API** rozpozná aktuální otázku i možnosti na stránce a diskrétně označí správnou odpověď.

## Funkce

- **Automatická extrakce ze stránky**: Rozpozná text otázky i jednotlivé možnosti odpovědí (výběr i řazení / order).
- **Nenápadné překryvné značení**: Správnou odpověď označí jemným kroužkem nebo pořadovým číslem přímo u možnosti (s nastavitelnou průhledností od 2 % do 100 %, výchozí `20 %`).
- **Stealth režim**: Jedním stiskem klávesy okamžitě skryje/zobrazí všechny nápovědy i tlačítko.
- **Ochrana limitu (15 RPM)**: Vestavěná fronta a rate limiter hlídají limit 15 požadavků za minutu (s minimálním rozestupem 2 s).
- **Automatický fallback modelu**: Pokud vybraný model vrátí chybu `404`, automaticky zkusí záložní modely (`gemini-2.5-flash-lite`, `gemini-2.0-flash`, `gemini-flash-lite-latest`).
- **Automatické čištění**: Při přechodu na další otázku se předchozí nápovědy samy smažou.

---

## Postup instalace do prohlížeče

### Chrome / Brave / Edge / Opera / Vivaldi (Chromium)

1. Stáhni nebo naklonuj tento repozitář do počítače:
   ```bash
   git clone https://github.com/<TVUJ-GITHUB-USERNAME>/gemini-quiz-helper.git
   ```
   *(Nebo klikni na **Code -> Download ZIP** a složku rozbal.)*
2. Otevři v prohlížeči správu rozšíření:
   - Chrome: `chrome://extensions/`
   - Brave: `brave://extensions/`
   - Edge: `edge://extensions/`
3. V pravém horním rohu zapni **Režim pro vývojáře** (*Developer mode*).
4. Klikni na **Načíst rozbalené** (*Load unpacked*) a vyber složku `gemini-quiz-helper` (tu, ve které je `manifest.json`).
5. Připni si ikonu rozšíření na lištu prohlížeče pro rychlý přístup k nastavení.

---

## Postup nastavení (Gemini API klíč)

1. Přejdi do [Google AI Studio](https://aistudio.google.com/apikey) a přihlas se svým Google účtem.
2. Klikni na **Create API key** a zkopíruj vygenerovaný klíč (začíná na `AIzaSy...`).
3. Klikni na ikonu **Quiz Helper** v prohlížeči.
4. Vlož klíč do pole **Gemini API Key**.
5. Volitelně uprav nastavení:
   - **Model**: výchozí je `gemini-2.5-flash`.
   - **Hide Key**: klávesa pro rychlé skrytí nápověd (výchozí `` ` ``).
   - **Hint Opacity**: průhlednost nápověd v procentech (výchozí `20%`).
   - **Auto-fallback on 404**: ponech zaškrtnuté pro automatické přepnutí modelu při nedostupnosti.
6. Klikni na **Save**.

---

## Ovládání a zkratky

| Akce | Zkratka / Ovládání |
| :--- | :--- |
| Vyřešit aktuální otázku | `Alt + Q`, kliknutí na nenápadné `· · ·` v pravém dolním rohu, nebo tlačítko **Solve Now** v popupu |
| Skrýt / zobrazit nápovědy (Stealth) | Klávesa `` ` `` (nastavitelná v popupu) nebo `Alt + H` |

---

## Struktura projektu

- `manifest.json` – konfigurace rozšíření (Manifest V3)
- `background.js` – komunikace s Gemini API, rate limiter (15 RPM), fallback modelů
- `content.js` – čtení otázek a odpovědí ze stránky, vykreslování nenápadných značek, klávesové zkratky
- `content.css` – styly pro překryvnou vrstvu a stealth režim
- `popup.html`, `popup.css`, `popup.js` – rozhraní pro nastavení API klíče, modelu, průhlednosti a sledování RPM

---

## Poznámka

Rozšíření slouží pro studijní, testovací a demonstrační účely (např. na vlastních self-hosted kvízech).
