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
 
