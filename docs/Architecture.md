# Spendito – Architektur

Kurzüberblick für Entwickler und KI-Agenten. Stand: Dezember 2026.

## Datenquellen

| Quelle | Weg | Code |
|---|---|---|
| Volksbank | CSV-Export, Import im Browser | `src/services/csvParser.ts`, `src/services/csvImport.ts` |
| PayPal | OAuth über das Backend (zustandsloser Proxy), Tokens nur im Client | `src/services/paypalAuth.ts`, `src/services/backendApi.ts`, `backend/` |

FinTS/Volksbank-Direktanbindung, Demo-Daten und GoCardless wurden entfernt.

## Schichten (Ist-Zustand)

```
app/                  Screens + Verdrahtung (Composition Root)
src/components/       UI (dumm, nur Props)
  home/               Bausteine der Startseite (Filterleiste, Liste, Kategorien)
  settings/           Abschnitte des SettingsModal
src/frontend/         Hooks: UI-Zustand + Aufruf der Services (ein Hook pro Datei)
src/context/          Globaler Zustand (AppContext, SettingsContext)
src/services/         Geschäftslogik + Speicher (AsyncStorage)
src/contracts/        Verträge der Auto-Sicherung (neue Ziel-Architektur)
src/business/         Regeln + Ablauf der Auto-Sicherung, gelernte Regeln (learnedRules.ts), Einrichtungshilfe
src/database/         Ordnerzugriff, Merkdaten, dauerhafter Speicher
src/composition/      Verdrahtung der Auto-Sicherung
src/types/            Datenvertrag (Transaction, CategoryRule, ...)
backend/              Express-Proxy für PayPal, KI-Zugang (Railway)
```

Abweichung von der Ziel-Architektur (`src/contracts`, `src/business`, `src/database`):
`src/services` mischt noch Geschäftslogik und Speicherzugriff. Der Umbau ist als
eigenes Projekt geplant (Repository-Interfaces in `src/contracts`, AsyncStorage-Implementierung in `src/database`).

## Kernregeln der Datenlogik

1. **Duplikate** (`duplicateDetection.ts`): Nur Bank-Buchungen, die *strukturell* eine PayPal-Überweisung sind
   (Empfänger „PayPal…“ oder Referenz `PP.xxxx.PP`), werden mit einer PayPal-Buchung verknüpft – 1:1,
   gleicher Betrag/Vorzeichen, max. 5 Tage. Der Bank-Text wird nie überschrieben (`linkedPayPalInfo`).
2. **Was zählt in Summen** (`transactionFilters.ts → isCountedInTotals`): keine Duplikate, keine
   Guthaben-Transfers, keine Umbuchungen. Liste, Summen, Finanzamt-Export nutzen dieselbe Funktion.
3. **Kontostände** (`storage.getBalanceAtDate`): alle Buchungen des Kontos zählen (auch Umbuchungen).
4. **CSV-IDs** (`csvImport.generateBaseExternalId`): Format nicht ändern – bestehende Buchungen werden
   darüber erkannt. Identische Zeilen bekommen `__2`, `__3`, …
5. **Regeln** (`categorization.ts`): Standardregeln werden nie durch Lernen verändert; `initialize(true)`
   lädt nur neu, setzt nie zurück.
   Neue Standardregeln für bestehende Nutzer werden einmalig per Migration *hinzugefügt* (Flag in AsyncStorage,
   z. B. `ensureAdvertisingRule`) – nie überschrieben, und eine vom Nutzer gelöschte Regel kommt nicht zurück.
   **Gelernte Regeln** (`business/learnedRules.ts`): nichtssagende Wörter („PayPal“, „SecureGo“, „Hund“ …) werden
   weder gelernt noch verglichen; nur ganze Wörter zählen; eine Person braucht zwei passende Namensteile;
   verschiedene Personen werden nie in einer Regel zusammengelegt. Reihenfolge: Person → Standard-Stichwort → Text.
   Passt nur ein Wort, bleibt die Buchung „Unsicher“. PayPal-Gebühren sind immer Verwaltung und lehren nichts.
   Alte Regeln werden beim Start bereinigt (`cleanLearnedRule`).
6. **Kategorien** (`types/index.ts`): Buchungen speichern nur den Kategorie-Schlüssel (z. B. `advertising`).
   Neue Kategorien ändern keine gespeicherten Buchungen. Ausgaben: Tierarzt, Foster, Transport,
   Vermittlung & Werbung (`advertising`), Verwaltung, Sonstiges.
7. **Reparatur alter Daten** (`dataRepair.ts`): läuft bei jedem Start, idempotent.

## Auto-Sicherung

Browser-Speicher kann jederzeit geleert werden. Deshalb schreibt die App nach jeder Änderung (1 s Verzögerung)
in `<gewählter Ordner>/Spendito-Sicherung` (File System Access API, nur Chrome/Edge).

- **Ablauf:** `dataChanges.ts` meldet Änderungen → `business/autoBackup.ts` → `database/browserBackupFolder.ts`.
  Jede neue Speicherstelle für App-Daten muss `reportSaved` / `reportSaveFailed` aufrufen.
- **Dateien:** eine pro Tag und Serie (`spendito_auto_<Datum>_<Serie>.json`). Werden es weniger Buchungen, wird
  geleert oder importiert, beginnt eine neue Serie – vollere Stände werden nie überschrieben. Leere App schreibt nie.
- **Aufräumen:** behalten werden die neuesten 60 sowie je Monat die neueste und die größte Datei.
- **Format:** `timestamp` und `transactionCount` müssen vor `storage` stehen (die Liste liest nur den Dateianfang).
- **BackupBanner:** zeigt nur Probleme; Reihenfolge in `business/backupRules.ts → getBackupNotice`.
- **Ohne Ordnerzugriff** (Firefox, Safari, Handy): Erinnerung, wenn der letzte Export älter als 7 Tage ist.
- **„Alle Daten löschen“** löscht nur, wenn vorher eine Kopie erstellt wurde (Ordner, sonst Download).

## Plattform-Hinweise

- `Alert.alert` funktioniert im Browser nicht → immer `src/services/dialogs.ts` nutzen.
- `expo-file-system` (SDK 54): klassische API über `expo-file-system/legacy`.

## Backend (Railway)

Pflicht-Umgebungsvariablen: `ALLOWED_ORIGINS`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`.
Login-Nonces liegen im Speicher → genau eine Instanz betreiben.

## KI-Zugang

Besucher nutzen die KI mit Aarons Gemini-Schlüssel, ohne ihn zu sehen. Jedes Gerät wird einzeln freigegeben.

- **Ablauf:** Einstellungen → „Zugang anfragen“ (Name) → Gerät bekommt zufälligen Token + Code → Aaron gibt auf
  `<backend>/freigabe` frei → App merkt es (Abfrage alle 10 s, solange die Einstellungen offen sind).
- **Gerät statt IP:** IP-Adressen wechseln und werden geteilt. Anderer Browser oder gelöschte Browserdaten = neue Anfrage.
- **Reihenfolge** (`aiReview.ts → getGenerator`): eigener Schlüssel → KI-Zugang → nur gelernte Regeln.
- **Code:** App `contracts/aiAccess.ts`, `database/aiAccessGateway.ts`, `frontend/useAiAccess.ts`, `AiAccessBox`;
  Backend `access-routes.ts`, `access-store.ts`, `access-page.ts`, `ai-routes.ts`.
- **Limits:** 100 KI-Anfragen pro Gerät und Tag, 300 insgesamt (1 Anfrage = bis 40 Buchungen, Tageswechsel UTC);
  5 Zugangsanfragen pro Stunde und IP. Änderbar über `AI_DEVICE_LIMIT`, `AI_TOTAL_LIMIT`.
- **Railway:** braucht `GEMINI_API_KEY` und `ACCESS_ADMIN_TOKEN_HASH`; fehlt einer, zeigt die App nur das Schlüssel-Feld.
  Freigaben überleben ein Update nur mit Volume. Optional `ACCESS_NOTIFY_URL` (Hinweis bei neuer Anfrage).
- **Persönlicher Link:** `node scripts/freigabe.mjs` öffnet die Seite und zeigt den Hash. Geheimnis: `~/.spendito/freigabe.json`.
- **Nie loggen:** Prompt und Antwort enthalten Spendernamen.

## Einrichtungshilfe und Übergabe

Einmaliges Schritt-für-Schritt-Fenster (`SetupGuideDialog`) nach dem Öffnen: sichern → Mail → Datei laden →
Ordner wählen. Kommt bei jedem Start, bis es abgeschlossen ist („Später“ schließt nur bis zum nächsten Start),
danach nie wieder. Läuft am 1.3.2027 ab und kann dann samt Übergabe entfernt werden.

- **Ablauf:** `useSetupGuide` → `business/setupGuide.ts`. Nur die vorbereitete Datei wird angenommen (Zeitstempel + Anzahl).
- **Nichts geht verloren:** `business/handoverMerge.ts` behält neue Buchungen, eigene Bestätigungen und neuere Kontostände.
- **Übergabe:** Stand vorher und nachher wird im Browser verschlüsselt (AES-256 + RSA) und auf dem Backend abgelegt
  (`handover-routes.ts`, Temp-Ordner: nach Neustart oder 30 Tagen weg). Der private Schlüssel liegt nur in
  `~/.spendito/uebergabe.json` auf Aarons Mac.
- **Abholen + Vergleichen:** `node scripts/uebergabe.mjs <vorbereitete-datei.json>` → `kundendaten/uebergabe/`.
- **Signal:** Zum Schluss antwortet die Nutzerin auf Aarons Mail mit „Fertig“. Aarons Mail-App erkennt die Antwort
  (Wiedervorlage), danach wird abgeholt und verglichen. Kein Dauerlauf, kein Mailversand durch den Server.
