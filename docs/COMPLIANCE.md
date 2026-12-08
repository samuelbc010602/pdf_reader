# Overholdelse af juridiske krav – eidasign

Status pr. 25. november 2026. Dokumentet beskriver, hvordan koden understøtter de juridiske krav, og hvad der stadig kræver handling fra dig.

> **Forbehold:** Dette er en teknisk gennemgang, ikke juridisk rådgivning. Lad en jurist med erfaring i GDPR og elektroniske underskrifter læse de juridiske tekster og signeringsflowet igennem før en kommerciel lancering.

Linkene peger på filer og linjenumre i repoet (klik i VS Code). Linjenumre kan flytte sig, når koden ændres.

---

## Overblik

| Område | Regel | Status i koden |
|---|---|---|
| Oplysningspligt | GDPR art. 12–14 | ✅ Privatlivspolitik og note i hver signeringsmail. Firmaoplysninger mangler (du). |
| Behandlingsgrundlag og roller | GDPR art. 6 og 28 | ✅ Beskrevet. Accept af databehandleraftale gemmes med version og tidspunkt. |
| Dataminimering | GDPR art. 5(1)(c) | ✅ Ingen PDF i mails, AI og Langfuse er slået fra som standard. |
| Opbevaringsbegrænsning | GDPR art. 5(1)(e) | ✅ Automatisk sletning af PDF'er, gæstekontrakter, backup og logs. |
| Ret til sletning | GDPR art. 17 | ✅ "Slet konto" på profilsiden. |
| Indsigt og dataportabilitet | GDPR art. 15 og 20 | ⚠️ Håndteres manuelt via e-mail. Ingen eksportfunktion. |
| Privacy by design | GDPR art. 25 | ✅ Privatlivsvenlige standardindstillinger (se afsnit 6). |
| Sikkerhed | GDPR art. 32 | ✅ Kryptering, hashing, adgangskontrol, udløbne links, backup, overvågning. |
| Brud på sikkerheden | GDPR art. 33–34 | ⚠️ Overvågning og alarmer findes. Procedure for anmeldelse mangler (du). |
| Overførsel til tredjelande | GDPR kap. V | ⚠️ Koden understøtter Vertex AI i EU. Skal slås til (du). |
| Underdatabehandlere | GDPR art. 28(2) og (4) | ✅ Offentlig liste. Aftaler med leverandørerne mangler (du). |
| Cookies | Cookiebekendtgørelsen § 3–4 | ✅ Kun nødvendige cookies, ingen tredjepartsindhold, intet banner nødvendigt. |
| Virksomhedsoplysninger | E-handelsloven § 7 | ⚠️ Pladsholdere skal udfyldes (du). |
| Elektroniske underskrifter | eIDAS-forordningen | ✅ Lover ikke QES. Typen skal bekræftes af SIGNITS (du). |
| AI-gennemsigtighed | AI-forordningen art. 50 | ✅ Oplysning ved slå-til og ved resultatet. |
| Vilkår og ansvar | Aftaleloven, forbrugerregler | ✅ Vilkår og accept ved oprettelse eller afsendelse. Juristgennemgang mangler (du). |

---

## 1. Oplysningspligt (GDPR art. 12–14)

**Krav:** De registrerede skal have klar information om, hvem der behandler deres data, hvorfor, hvor længe og med hvilke rettigheder. Underskrivere har ikke selv givet os deres data (art. 14), så de skal oplyses særskilt.

**Hvordan:**
- **Privatlivspolitik:** findes på dansk og engelsk på `/privacy`. Den dækker roller, formål, retsgrundlag, opbevaringstider, modtagere, overførsler, sikkerhed og rettigheder, herunder klage til Datatilsynet.
- **Underskrivere:** politikken har et afsnit specifikt til dem ("Hvis du er blevet bedt om at underskrive et dokument"), inkl. hvad de skal gøre, hvis mailen er modtaget ved en fejl.
- **Note i hver mail:** hver signeringsmail slutter med en kort note på mailens sprog om, hvorfor modtageren får mailen, med et link til `/privacy`.
- **Footer:** de juridiske sider er linket fra forsiden, login, signeringssiden, profilen og siden til ny adgangskode.
- **Adgangsgaten:** siderne er altid offentlige, også bag adgangsgaten, så underskrivere kan læse dem.

**Kode:**
- Tekster: [src/legal/content.js](../src/legal/content.js#L68) (privatliv) og [src/legal/LegalPage.jsx](../src/legal/LegalPage.jsx)
- Note i mailen: [backend/api_handlers/gmail_handle.py:289](../backend/api_handlers/gmail_handle.py#L289), tekster i [backend/mail_i18n.py:71](../backend/mail_i18n.py#L71) (4 sprog)
- Footer-links: [src/legal/LegalLinks.jsx](../src/legal/LegalLinks.jsx)
- Offentlig adgang: [deploy/Caddyfile:27](../deploy/Caddyfile#L27)

## 2. Behandlingsgrundlag og roller (GDPR art. 6 og 28)

**Krav:** Hver behandling skal have et retsgrundlag. Er du databehandler for kundernes dokumenter, skal der være en databehandleraftale, der opfylder art. 28, stk. 3, og du skal kunne dokumentere, at den er indgået.

**Hvordan:**
- **Rollefordeling:** privatlivspolitikken angiver dig som dataansvarlig for konto- og gæstedata og som databehandler for dokumenter og underskriverdata, med retsgrundlag for hver behandling i en tabel.
- **Databehandleraftalen:** `/dpa` dækker art. 28, stk. 3: instruks, fortrolighed, sikkerhed, underdatabehandlere, bistand, brud, sletning og revision.
- **Accept ved oprettelse:** der kræves et aktivt flueben. Serveren afviser oprettelse uden accept og gemmer versionen og tidspunktet.
- **Accept for gæster:** gæster uden konto skal også krydse af, når de sender en kontrakt, og serveren afviser uden.
- **Version på kontrakten:** hver kontrakt gemmer den vilkårsversion, der gjaldt, så du kan bevise, hvilken aftale der dækkede den.

**Kode:**
- Afkrydsningsfelt: [src/legal/LegalLinks.jsx:20](../src/legal/LegalLinks.jsx#L20), brugt i [src/components/auth/Login.jsx:371](../src/components/auth/Login.jsx#L371) og i afsendelsesdialogen ([makeSignature.jsx](../src/components/toolbar/signatureDropDown/makeSignature.jsx))
- Krav ved oprettelse: [backend/routes/auth_routes.py:162](../backend/routes/auth_routes.py#L162)
- Krav for gæster: [backend/routes/signatures_routes.py:114](../backend/routes/signatures_routes.py#L114)
- Version gemt på kontrakten: [backend/routes/signatures_routes.py:222](../backend/routes/signatures_routes.py#L222)
- Kolonner: [backend/database.py:1397](../backend/database.py#L1397) (`users.terms_version`, `terms_accepted_at`, `contracts.terms_version`)
- Version: [backend/config.py:66](../backend/config.py#L66) skal matche `LEGAL_VERSION` i [src/legal/company.js](../src/legal/company.js)

## 3. Dataminimering (GDPR art. 5(1)(c))

**Krav:** Behandl kun de data, der er nødvendige.

**Hvordan:**
- **PDF'en sendes aldrig med mail.** Brevo får kun navn, e-mail, titel og link. Titlen skjules, hvis dokumentet er beskyttet med adgangskode.
- **Redigering sker i browseren.** Et dokument uploades først, når det sendes til underskrift.
- **AI-tjekket er slået fra som standard** og slås til pr. kontrakt.
- **Langfuse-logning er slået fra,** medmindre den udtrykkeligt slås til, så prompts og svar ikke sendes til endnu en tjeneste.
- **IP-adresser** gemmes kun i Redis til rate limiting og udløber efter højst 1 time.

**Kode:**
- Mail uden vedhæftning: [backend/api_handlers/gmail_handle.py:243](../backend/api_handlers/gmail_handle.py#L243), skjult titel ved adgangskode: [gmail_handle.py:266](../backend/api_handlers/gmail_handle.py#L266)
- Langfuse slået fra: [backend/mcp_server/llm_wrapper.py:27](../backend/mcp_server/llm_wrapper.py#L27)
- Rate limiting (nøgler med udløb): [backend/rate_limit.py](../backend/rate_limit.py)

## 4. Opbevaringsbegrænsning (GDPR art. 5(1)(e))

**Krav:** Data må ikke opbevares længere end nødvendigt, og der skal være en konkret slettepolitik.

**Hvordan** (det samme står i privatlivspolitikken, afsnit 4):

| Data | Slettes | Kode |
|---|---|---|
| Arbejdskopier af PDF'er | Når kontrakten er afsluttet, ellers efter 60 dage uden aktivitet | [document_store.py:189](../backend/document_store.py#L189), [branches.py:881](../backend/signing_service/branches.py#L881) |
| Uploads uden kontrakt | Inden for 48 timer (24 t + daglig kørsel) | [document_store.py:41](../backend/document_store.py#L41) |
| Gæstekontrakter (metadata) | 12 måneder efter afslutning | [database.py:1435](../backend/database.py#L1435), kørt dagligt i [branches.py:899](../backend/signing_service/branches.py#L899) |
| Kontodata og kontrakter | Når brugeren sletter sin konto | [database.py:1411](../backend/database.py#L1411) |
| Gemte skabeloner | Når brugeren sletter dem eller sin konto (krypteret, kun ejeren har adgang) | [template_store.py](../backend/template_store.py), [template_routes.py](../backend/routes/template_routes.py) |
| Signeringslinks | Udløber 14 dage efter seneste mail | [signer_links.py:27](../backend/signing_service/signer_links.py#L27) |
| Tokens til nulstilling af adgangskode | 60 minutter, engangsbrug | [database.py:1346](../backend/database.py#L1346) |
| Backup | 30 dage | [deploy/backup.sh](../deploy/backup.sh) |
| Containerlogs | Begrænset til ca. 30 MB pr. tjeneste | [docker-compose.yml:11](../docker-compose.yml#L11) |
| IP i rate limiting | Højst 1 time | [backend/rate_limit.py](../backend/rate_limit.py) |

Underskrevne kontrakter arkiveres hos SIGNITS i op til 30 år som en del af deres signeringstjeneste. Det står i privatlivspolitikken og databehandleraftalen.

## 5. De registreredes rettigheder (GDPR art. 15–21)

**Hvordan:**
- **Sletning (art. 17):** "Slet konto" på profilsiden kræver adgangskoden og en bekræftelse. Kontoen, mapper, kontrakter, underskrivere, tokens og PDF'er slettes via `ON DELETE CASCADE`. Sletning afvises, mens en underskrift er i gang, så ingen baggrundsjob arbejder på data, der forsvinder.
- **Berigtigelse (art. 16):** navn, e-mail og adgangskode kan ændres på profilsiden.
- **Indsigt og portabilitet (art. 15 og 20):** der er ingen eksportfunktion. Privatlivspolitikken henviser til e-mail, så anmodninger håndteres manuelt (svarfrist 1 måned).
- **Underskrivere:** anmodninger sendes videre til afsenderen, der er dataansvarlig (står i politikken).

**Kode:**
- Frontend: [src/components/profile/Profile.jsx:171](../src/components/profile/Profile.jsx#L171)
- Rute: [backend/routes/auth_routes.py:390](../backend/routes/auth_routes.py#L390)
- Sletning: [backend/database.py:1411](../backend/database.py#L1411)

## 6. Databeskyttelse gennem design og standardindstillinger (GDPR art. 25)

- **AI-tjekket** er slået fra som standard: [makeSignature.jsx](../src/components/toolbar/signatureDropDown/makeSignature.jsx) (`useState(false)`).
- **Langfuse** er slået fra som standard: [llm_wrapper.py:27](../backend/mcp_server/llm_wrapper.py#L27).
- **Valgfri adgangskode** pr. kontrakt beskytter dokumentet på signeringssiden. Fem forkerte forsøg låser i 15 minutter: [signer_routes.py:43](../backend/routes/signer_routes.py#L43).
- **Tilfældig sletning er forhindret:** `init_database.py` sletter ikke længere alle tabeller, medmindre `INIT_DB_RESET=true` er sat: [init_database.py:24](../backend/init_database.py#L24).
- **Ingen kopier på disk:** de gamle PDF'er i `backend/mcp_server/secure_vault/` er slettet, og PDF'er skrives aldrig til lokal disk.

## 7. Behandlingssikkerhed (GDPR art. 32)

| Krav | Sådan er det løst | Kode |
|---|---|---|
| Kryptering under overførsel | HTTPS via Caddy (Let's Encrypt), HSTS | [deploy/Caddyfile:17](../deploy/Caddyfile#L17) |
| Kryptering ved opbevaring | PDF'er krypteres med AES-256-GCM før de gemmes i databasen | [document_store.py:10](../backend/document_store.py#L10) |
| Krypteret backup | `pg_dump` krypteret med AES-256 (PBKDF2), egen nøgle | [deploy/backup.sh:30](../deploy/backup.sh#L30) |
| Gendannelse | Testet: fuld gendannelse, alle rækker identiske, forkert nøgle afvises | [deploy/restore.sh](../deploy/restore.sh) |
| Adgangskoder | scrypt-hash, mindst 12 tegn | [auth_routes.py:39](../backend/routes/auth_routes.py#L39) |
| Brute force | Rate limiting på login, oprettelse, afsendelse og nulstilling | [auth_routes.py:235](../backend/routes/auth_routes.py#L235) |
| Rate limiting kan ikke omgås | I produktion stoles kun på Caddys `X-Forwarded-For` | [rate_limit.py:23](../backend/rate_limit.py#L23), [Caddyfile:36](../deploy/Caddyfile#L36) |
| Sessioner | HttpOnly, Secure, SameSite=Lax, 8 t / 30 dage, kan tilbagekaldes | [config.py:50](../backend/config.py#L50), [auth_routes.py:113](../backend/routes/auth_routes.py#L113) |
| CSRF | Flask-WTF CSRFProtect på alle ændrende kald | [extensions.py](../backend/extensions.py) |
| Adgangskontrol (IDOR) | Hvert dashboardkald tjekker, at kontrakten tilhører brugeren | [dashboard_routes.py:166](../backend/routes/dashboard_routes.py#L166) |
| Signeringslinks | HMAC-token, kun hashen gemmes, bundet til én underskriver, udløber, kan fornyes, kan ikke genbruges efter indsendelse | [signer_links.py:47](../backend/signing_service/signer_links.py#L47), [signer_routes.py:74](../backend/routes/signer_routes.py#L74) |
| Linkscannere i mailklienter | Et GET registrerer kun "åbnet". Underskrift kræver et aktivt POST og MitID | [signer_routes.py:210](../backend/routes/signer_routes.py#L210) |
| Glemt adgangskode | Tilfældigt token, kun hashen gemmes, 60 min., engangsbrug, alle sessioner logges ud, samme svar uanset om kontoen findes | [auth_routes.py:453](../backend/routes/auth_routes.py#L453), [database.py:1364](../backend/database.py#L1364) |
| Upload | Maks. 25 MB, PDF valideres på serveren, krypterede PDF'er afvises | [app.py:21](../backend/app.py#L21), [signatures_routes.py:73](../backend/routes/signatures_routes.py#L73) |
| Ingen caching af dokumenter | `Cache-Control: no-store` på PDF'en | [signer_routes.py:205](../backend/routes/signer_routes.py#L205) |
| Clickjacking og sniffing | `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff` | [deploy/Caddyfile](../deploy/Caddyfile) |
| Hemmeligheder | Kun i `.env` på serveren. Holdes ude af git, Docker-images og deploy | [.gitignore](../.gitignore), [deploy/rsync-exclude.txt](../deploy/rsync-exclude.txt) |
| Tilgængelighed | Overvågning af API, database, Redis, Celery og backup med alarm på mail | [health.py:33](../backend/health.py#L33), [monitor.py:32](../backend/monitor.py#L32) |
| Backup må ikke slettes ved deploy | `backups/` og `secrets/` er undtaget fra `rsync --delete` | [deploy/rsync-exclude.txt:27](../deploy/rsync-exclude.txt#L27) |

## 8. Brud på persondatasikkerheden (GDPR art. 33–34)

**Krav:** Den dataansvarlige skal anmelde brud til Datatilsynet inden for 72 timer. Som databehandler skal du underrette dine kunder uden unødig forsinkelse.

**Hvordan:**
- **Databehandleraftalen** lover kunderne besked inden for 48 timer (afsnit 9).
- **Overvågningen** (`monitor.py`) opdager nedbrud og manglende backup, men den opdager ikke datalæk.
- **Mangler:** en skriftlig procedure (se handlingslisten).

## 9. Overførsel til tredjelande (GDPR kap. V)

**Hvordan:**
- **Gemini via Vertex AI:** med `GEMINI_USE_VERTEX=true` kører AI-tjekket på Google Cloud i en EU-region (`europe-west1` som standard), hvor data ikke bruges til træning: [llm_wrapper.py:40](../backend/mcp_server/llm_wrapper.py#L40).
- **Ingen CDN:** PDF-motoren (pdfium) blev hentet fra jsDelivr ét sted. Den hostes nu selv, så besøgendes IP-adresser ikke sendes til en tredjepart: [loaders.js:8](../src/components/document/pdf_editors/loaders.js#L8).
- **Ingen eksterne skrifttyper:** der bruges ingen Google Fonts eller andre eksterne skrifttyper.
- **Øvrige leverandører:** Brevo (Frankrig) og SIGNITS (Danmark) er i EU.

## 10. Underdatabehandlere (GDPR art. 28, stk. 2 og 4)

- **Offentlig liste:** `/subprocessors` viser hosting, Brevo, SIGNITS og Google Cloud (Vertex AI), med formål, data og placering: [content.js:187](../src/legal/content.js#L187).
- **Varsling:** databehandleraftalen giver generel godkendelse med 30 dages varsel og ret til indsigelse.
- **Mangler:** selve aftalerne med leverandørerne indgår du (se handlingslisten).

## 11. Cookies (cookiebekendtgørelsen)

**Krav:** Cookies, der ikke er strengt nødvendige, kræver forudgående samtykke.

**Hvordan:**
- **Kun nødvendige cookies:** `session`, `remember_token` (kun med "Husk mig") og `eidasign_access` (kun på private testsider). De er alle førstepartscookies, HttpOnly og Secure.
- **Ingen sporing:** ingen statistik, reklame eller tredjepartsscripts, så der kræves intet cookiebanner (§ 4, stk. 2).
- **Lokalt lager:** bruges kun til brugerens egne valg (sidepanel, underskriftsindstillinger, valgt mappe).
- **Cookiepolitik:** `/cookies` lister alle cookies med formål og levetid: [content.js:204](../src/legal/content.js#L204).

**Vigtigt:** tilføjer du senere Google Analytics, Meta Pixel eller lignende, skal der et samtykkebanner til.

## 12. Virksomhedsoplysninger (e-handelsloven § 7)

Navn, CVR, adresse og e-mail vises på alle juridiske sider fra én fil: [src/legal/company.js:6](../src/legal/company.js#L6). **De er pladsholdere nu** (se handlingslisten).

## 13. Elektroniske underskrifter (eIDAS)

- **Ingen QES-påstand:** vilkårene (afsnit 4) siger, at den juridiske virkning afhænger af den underskriftstype, SIGNITS leverer, og at eidasign *ikke* påstår, at alle underskrifter er kvalificerede.
- **Aktiv handling:** underskriveren ser dokumentet og skal aktivt bekræfte med MitID. Det sker ikke ved blot at åbne et link.
- **Afvisning og fejl:** hvad der sker ved afvisning eller fejl, er beskrevet, og afsenderen ser status og kan sende igen.
- **Verifikation:** det underskrevne dokument og underskriftsbeviset udstedes og arkiveres af SIGNITS og kan verificeres fra PDF'en.
- **Begrænsninger:** vilkårene nævner, at visse dokumenter (skøder, testamenter m.m.) ikke kan underskrives gyldigt på denne måde.

## 14. AI-gennemsigtighed (AI-forordningen art. 50)

- **Ved slå-til:** når AI-tjekket slås til, står der, at dokumentet sendes til Google (Gemini), ikke bruges til træning, og at resultatet ikke er juridisk rådgivning: [makeSignature.jsx:895](../src/components/toolbar/signatureDropDown/makeSignature.jsx#L895).
- **Ved resultatet:** dashboardet viser, at resultatet er lavet af AI og kan være forkert: [dashboard.jsx:1800](../src/components/dashboard/dashboard.jsx#L1800).
- **Afsenderen bestemmer:** et "stop" fra AI'en kan altid tilsidesættes af afsenderen.

## 15. Vilkår for brug

`/terms` dækker:
- hvem der må bruge tjenesten (18+, fuldmagt for virksomheder)
- ansvar for dokumenter og underskrivere, og forbud mod misbrug
- opbevaring og sletning, underskrifter og AI
- nedetid, ansvarsbegrænsning (uden at begrænse forbrugerrettigheder), opsigelse
- dansk ret og klageadgang

Tekst: [content.js:13](../src/legal/content.js#L13).

---

## Kendte begrænsninger i koden

Disse er ikke lavet, men er dækket på anden måde:
- **Ingen eksportfunktion (art. 15/20):** anmodninger om indsigt håndteres manuelt via e-mail.
- **Hash før og efter underskrift:** dokumentets integritet sikres af SIGNITS' signatur. eidasign gemmer selv en SHA-256 af arbejdskopierne, men de slettes efter afslutning.
- **Søgemaskiner er blokeret:** `X-Robots-Tag: noindex` står stadig i Caddyfile (en rest fra den private demo). Fjern linjen ved offentlig lancering (se [deploy/README.md](../deploy/README.md), afsnit 5).
- **Tilgængelighed (European Accessibility Act):** ikke gennemgået. Mikrovirksomheder er undtaget.

---

## Det skal du gøre (prioriteret)

### Før lancering – skal

1. [ ] **Firmaoplysninger:** udfyld navn, CVR, adresse, e-mail og hostingudbyder i [src/legal/company.js](../src/legal/company.js). Kræves af e-handelsloven § 7 og bruges i alle juridiske tekster.
2. [ ] **Registrér virksomheden** (CVR), hvis det ikke er gjort.
3. [ ] **Server og domæne:** vælg hostingudbyder i EU, sæt domænet op, og følg [deploy/README.md](../deploy/README.md), afsnit 5 "Going live".
4. [ ] **Nye nøgler på serveren:** `SECRET_KEY`, `DOCUMENT_ENCRYPTION_KEY`, `BACKUP_ENCRYPTION_KEY`, `DB_PASSWORD`. Gem dem i en password manager uden for serveren. Uden de to krypteringsnøgler kan PDF'er og backup ikke læses.
5. [ ] **E-mail:**
   - Sæt `SENDER_EMAIL` til en adresse på dit eget domæne, ikke din private Gmail.
   - Verificér domænet i Brevo med SPF, DKIM og DMARC.
   - **Slå sporing af åbninger og klik fra** i Brevo. Privatlivspolitikken lover det, og ellers går signeringslinket gennem Brevos sporingsdomæne.
6. [ ] **AI-tjekket:** opsæt Vertex AI i en EU-region (`GEMINI_USE_VERTEX=true`, service-account i `secrets/`), eller brug en *betalt* Gemini-nøgle. Lovet i teksterne ("bruges ikke til træning", "EU-region"). Alternativt: lad være at tilbyde AI-tjekket.
7. [ ] **Langfuse:** behold `LANGFUSE_TRACING_ENABLED=false`, eller tilføj Langfuse til listen over underdatabehandlere.
8. [ ] **Aftaler med underdatabehandlere:** accepter eller download databehandleraftalerne hos hostingudbyderen, Brevo, SIGNITS og Google Cloud, og gem dem.
9. [ ] **SIGNITS:**
   - produktionsnøgle
   - **skriftlig bekræftelse af underskriftstypen** (AES eller QES), og hvordan den verificeres
   - tjek deres vilkår for videresalg og ansvar
10. [ ] **Overvågning:**
    - sæt `ALERT_EMAIL`
    - opret et gratis eksternt uptime-tjek (fx UptimeRobot) af `https://<domæne>/api/health`
11. [ ] **Backup:**
    - lav én testgendannelse på serveren (kommandoerne står i README)
    - kør `deploy/fetch-backups.sh` jævnligt, så der findes en kopi uden for serveren
12. [ ] **Offentlig lancering:** fjern `DEMO_ACCESS_TOKEN` og `X-Robots-Tag`-linjen.

### Dokumentation, du skal have liggende (ikke på hjemmesiden)

13. [ ] **Fortegnelse over behandlingsaktiviteter** (art. 30), både som dataansvarlig og som databehandler. Datatilsynet har skabeloner.
14. [ ] **Risikovurdering**, og overvej en **konsekvensanalyse (DPIA)**, fordi kontrakter kan indeholde CPR-numre og følsomme oplysninger. Afsnit 7 i dette dokument kan bruges som bilag om sikkerhedsforanstaltninger.
15. [ ] **Procedure for brud på persondatasikkerheden:** hvem gør hvad, hvordan kunderne underrettes inden for 48 timer, og hvordan nøgler skiftes. Datatilsynets vejledning kan bruges.
16. [ ] **Procedure for anmodninger fra registrerede** (indsigt og eksport) via e-mail, med svarfrist på 1 måned.

### Juridisk gennemgang

17. [ ] **Jurist:** få vilkår, privatlivspolitik, databehandleraftale og signeringsflowet gennemgået én gang. Erhvervshusene tilbyder gratis første rådgivning til iværksættere.
18. [ ] **Ved ændringer i teksterne:** opdater `TERMS_VERSION` i [backend/config.py](../backend/config.py#L66) og `LEGAL_VERSION` i [src/legal/company.js](../src/legal/company.js), og varsl kontohavere på e-mail ved væsentlige ændringer.

### Hvis du senere tager betaling

19. [ ] **Abonnementsvilkår, bogføringsloven og moms:** abonnements- og betalingsvilkår, digital bogføring efter bogføringsloven, og momsregistrering ved over 50.000 kr. i omsætning.
