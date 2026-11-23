# PCC Porada CRM & Expert Portal (Open Mercato Overlay)

System CRM oraz portal indywidualnych konsultacji eksperckich i doradztwa prawno-administracyjnego dla sektora publicznego (B2G) oraz biznesu (B2B), budowany jako budowany jako rozszerzenie (warstwa *Overlay*) na bazie architektury **Open Mercato**.

Projekt realizowany w ramach programu **AI TECHLEADERS (Brave)**.


---


## 🎯 Cel projektu i kontekst biznesowy

Celem projektu jest stworzenie nowoczesnego systemu zarządzania relacjami z klientami instytucjonalnymi (JST - Jednostki Samorządu Terytorialnego), prelegentami oraz procesem rezerwacji konsultacji 1-na-1 dla platformy **pccporada.pl**.

Aplikacja łączy sprawdzone wzorce UX portali mentoringowych (benchmark: *Preply* - wyszukiwarka ekspertów, dynamiczny kalendarz dostępności, rezerwacje slotów czasowych; *DevMentor* - projekt konsultacji mentorskich z branży IT (**Projekt realizowany przez prowadzących z AI Teachleaders**) z twardą logiką biznesową i rozliczeniową sektora publicznego w Polsce.

### Główne założenia:
1. **Zastąpienie i modernizacja procesów legacy:** Weryfikacja architektury Open Mercato pod kątem docelowej migracji systemów wewnętrznych PCC Porada.
2. **Obsługa specyfiki B2G (Business-to-Goverment):** Wsparcie dla dwupoziomowej struktury kontrahenta (Nabywca vs Odbiorca), oświadczeń o zwolnieniu z VAT oraz odroczonych terminów płatności.
3. **AI-Driven Development:** Rozwój modułów w oparciu o agentów kodujących AI, protokół MCP oraz reguły kontekstowe zdefiniowane w repozytorium.

---

## 🧩 Kluczowe moduły funkcjonalne (Zakres MVP)

### 1. Zarządzanie struktura klientów instytucjonalnych (B2G Multi-tenancy)
* Modelowanie relacji **Nabywca** (np. Gmina / Miasto - dane do faktury z NIP) $\rightarrow$ **Odbiorca** (np. Urząd Gminy, MOPS, Szkoła - jednostka korzystająca z konta).
* **Role i uprawnienia (RBAC):**
 * **Użytkownik (Urzędnik):** Wyszukiwanie ekspertów, zadawanie pytań prawnych, rezerwacja slotów w ramach aktywnego pakietu instytucji.
 * **Ekspert / Prelegent:** Zarządzanie kalendarzem dostępności, obsługa zgłoszonych kazusów, dostęp do historii swoich rozliczeń.
 * **Backoffice / Admin (PCC):** Weryfikacja zamówień publicznych, przydzielanie pakietów godzinowych, nadzór nad fakturowaniem.

### 2. Katalog ekspertów i silnik rezerwacji (Preply-like flow)
* Wyszukiwarka prelegentów z filtrowaniem po specjalizacjach administracyjno-prawnych (m.in. KPA, Zamówienia publiczne, Podatki lokalne, Oświata, Kadry i płace w JST).
* Kalendarz dostępności z obsługą blokad czasowych i buforów między spotkaniami.
* Formularz rezerwacji wzbogacony o **Kartę Kazusu** (opis stanu faktycznego, załączniki, powiązane akty prawne przekazywane ekspertowi przed sesją).

### 3. Portfel godzinowy i Pakiet abonamentowe
* Obsługa abonamentów instytucjonalnych (pula godzin konsultacyjnych współdzielona przez pracowników danej jednostki).
* Mechanizm rezerwacji środków: blokada czasu z puli przy utworzeniu rezerwacji (`Pending` / `Confirmed`) oraz automatyczne rozliczenie po zakończeniu sesji (`Completed`).

### 4. Silnik Reguł Zamówień Publicznych i Rozliczeń (B2G Checkout)
* Obsługa zamówień z odroczonym terminem płatności (np. 14/30 dni po wykonaniu usługi).
* Automatyczna walidacja **oświadczeń o finansowaniu usługi w min. 70% ze środków publicznych** – zmiana stawki podatku VAT z `23%` na `zw` (zwolniony).
* Przygotowanie struktur danych pod eksport faktur i integrację z KSeF.
* Moduł rozliczeń prowizyjnych i godzinowych z prelegentami na podstawie zrealizowanych konsultacji.

---

## 🛠️ Stack technologiczny i struktura repozytorium

Projekt wykorzystuje bazowy szablon **Open Mercato** i rozszerza go o dedykowane moduły domenowe.

* **Framework & Runtime:** Next.js, TypeScript, Node.js (zarządzane przez `yarn`)
* **Infrastruktura lokalna:** Docker / Docker Compose (katalog `docker/`)
* **Konfiguracja AI & Agentów:**
  * `.ai/` oraz `AGENTS.md` – instrukcje systemowe, konwencje kodowania i kontekst architektoniczny dla agentów AI.
  * `.mcp.json.example` – szablon konfiguracji serwerów Model Context Protocol (MCP).
* **Kod źródłowy:**
  * `src/` – moduły aplikacji, komponenty UI, endpointy API oraz logika biznesowa warstwy *Overlay*.
  * `types/` – globalne definicje typów TypeScript i schematy modeli danych.
  * `scripts/` – skrypty pomocnicze, migracje i automatyzacje deweloperskie.
