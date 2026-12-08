// Legal texts (English + Danish). Swedish and Norwegian visitors see English.
//
// Block format: "## Heading" | "Paragraph" | ["list", "items"] |
// { table: [[header...], [row...], ...] }
//
// Keep the facts in sync with the code: retention (DOCUMENT_RETENTION_DAYS,
// GUEST_ACCESS_DAYS, purge_expired_documents), cookies (backend/config.py),
// sub-processors (Brevo, SIGNITS, Google for the optional LLM check).
// Have a lawyer review once before relying on these texts.
import { COMPANY as C, LEGAL_VERSION as V } from "./company";

const EN = {
  terms: {
    title: "Terms of Service",
    blocks: [
      `Version ${V}. These terms apply between you and ${C.name} (CVR ${C.cvr}, ${C.address}, ${C.email}) when you use eidasign, whether with an account or as a guest sender.`,

      "## 1. The service",
      "eidasign lets you view, edit and convert PDF and Word documents in your browser, and send documents to other people for electronic signing with MitID through our signing partner SIGNITS. Documents you only open or edit stay in your browser. A document is uploaded to us only when you send it for signing.",
      "The service is currently free. We may introduce paid plans; we will tell you before anything you use becomes paid, and you are never charged without agreeing to it first.",

      "## 2. Your account",
      [
        "You must be at least 18. If you use eidasign for a company, you must be authorised to accept these terms on its behalf.",
        "You must give a correct name and email address. Your name is shown to signers as the sender.",
        "Keep your password secret. You are responsible for what happens in your account until you tell us it has been misused.",
        "You can delete your account at any time on your profile page.",
      ],

      "## 3. Your documents and your responsibility",
      [
        "You keep all rights to your documents. We only use them to provide the service to you (see the Data Processing Agreement).",
        "You are the data controller for the personal data in the documents you send and for the signers you add. You must have a lawful basis for sending the document and the signers' contact details to us.",
        "You choose whether an electronic signature is suitable for your document. Some documents (for example certain deeds, wills or documents with special form requirements) cannot be validly signed this way. eidasign does not give legal advice.",
        "You must make sure the signers' names and email addresses are correct and belong to the people who should sign. Anyone with access to a signer's inbox can open the signing link, so protect sensitive documents with a signing password.",
        "Only include CPR numbers or sensitive personal data (for example health data) in a document if it is necessary and you have a lawful basis.",
        "Do not use eidasign for anything illegal, for spam, to impersonate others, or to send malicious files.",
      ],

      "## 3a. Storage and deletion",
      "How long documents, signed contracts, contract details, logs and backups are kept, and how they are deleted, is described in section 4 of the Privacy Policy. Download your signed documents if you need your own copy.",

      "## 4. Electronic signatures",
      "Signing with MitID is provided by SIGNITS. The signer sees the document before signing and must actively confirm the signature with MitID; nothing is signed just by opening a link. The signed document and its signature proof are issued and archived by SIGNITS, and the signature can be verified afterwards from the signed PDF.",
      "The legal effect of a signature depends on the type of electronic signature SIGNITS provides, on the document, and on the law that applies to it. eidasign does not claim that every signature is a qualified electronic signature (QES) under the eIDAS regulation.",
      "If a signer declines, the MitID signing is cancelled or a step fails, no signed document is produced. The sender sees the status in the dashboard (and by email if notifications are on) and can send the request again or stop the signing.",

      "## 5. Optional AI check",
      "If you turn on the LLM signing check for a contract, the returned document and your instructions are analysed by an AI model (Google Gemini) to see whether the signing follows your instructions. AI can make mistakes. The result is guidance only, not legal advice and not a guarantee, and you decide whether to continue. The check is off unless you turn it on.",

      "## 6. Availability and changes",
      "We work to keep eidasign available and secure, but the service is provided as it is, without guaranteed uptime. If eidasign is unavailable, signings in progress continue when it is back; documents are not lost, but reminders and status updates are delayed, so do not rely on eidasign for time-critical deadlines. We may change or discontinue features. If we change these terms, we will show the new version on this page and, for material changes, notify account holders by email before they take effect. If you do not agree, you can delete your account.",

      "## 7. Liability",
      "To the extent the law allows, we are not liable for indirect losses, lost profits, lost data, or for the content or legal validity of documents you send, and our total liability is limited to the amount you have paid us in the 12 months before the claim (for the free service: DKK 0). This does not limit liability that cannot be limited by law, including for gross negligence or intent, or your rights as a consumer.",

      "## 8. Termination",
      "You can stop using eidasign and delete your account at any time. We may suspend or close accounts that break these terms. Contracts that are still being signed must finish before an account can be deleted.",

      "## 9. Law and disputes",
      "Danish law applies. Disputes are settled by the Danish courts. Consumers can also complain to the Danish Competition and Consumer Authority's complaints body (Nævnenes Hus) or use the EU's online dispute resolution platform.",

      "## 10. Contact",
      `${C.name}, ${C.address}. Email: ${C.email}.`,
    ],
  },

  privacy: {
    title: "Privacy Policy",
    blocks: [
      `Version ${V}. This policy explains how ${C.name} (CVR ${C.cvr}, ${C.address}) processes personal data in eidasign. Contact: ${C.email}.`,

      "## 1. Two roles",
      [
        "Data controller: for account holders' own data (name, email, password, settings) and for guest senders' contact details, we decide how the data is used.",
        "Data processor: for the documents sent for signing and the signers' names and email addresses, the sender is the controller and we process the data only on the sender's behalf, under our Data Processing Agreement.",
      ],

      "## 2. If you were asked to sign a document",
      "You received an email because a sender asked you to sign a document. The sender gave us your name and email address and decides why your data is processed; contact the sender for questions about the document itself. We use your data only to deliver the signing request, let you view and sign the document, send reminders if the sender turned them on, and complete the signing with MitID through SIGNITS. MitID identifies you to SIGNITS; we receive the signed document and the signature proof, not your MitID login.",
      `If you received a signing request by mistake, do not sign it and tell the sender, or write to us at ${C.email}.`,

      "## 3. What we process and why",
      {
        table: [
          ["Data", "Purpose", "Legal basis (GDPR)"],
          ["Account: name, email, password hash, language, accepted terms version", "Provide your account and log you in", "Contract, art. 6(1)(b)"],
          ["Saved templates (your own documents)", "Let you reuse your standard documents", "Contract, art. 6(1)(b)"],
          ["Guest sender: name, email", "Send you the private link to follow your contract", "Contract, art. 6(1)(b)"],
          ["Documents sent for signing, titles, signer names and emails, signing status and history", "Run the signing on the sender's behalf", "As processor for the sender (art. 28)"],
          ["IP address (temporarily), technical logs", "Security, rate limiting and abuse prevention", "Legitimate interest, art. 6(1)(f)"],
          ["Login cookies", "Keep you logged in", "Strictly necessary (see the Cookie Policy)"],
        ],
      },
      "We do not sell personal data, do not use it for advertising, and do not use your documents to train AI models.",

      "## 4. How long we keep data",
      [
        "Working copies of PDFs are stored encrypted (AES-256-GCM) and deleted when the contract is completed, or after 60 days without activity on the contract. Uploads that never became a contract are deleted within 48 hours.",
        "The signed contract is archived by SIGNITS (up to 30 years, as part of their signing service) and fetched from there only when you open it.",
        "Contract details (title, signers, status, history) are kept until the account is deleted. For guest senders they are deleted 12 months after the contract has finished. The guest's private link stops working after 60 days.",
        "Account data is kept until you delete your account. Deleting it removes your contracts, signers, saved templates and stored PDFs with us at once.",
        "Templates you save (your own standard documents) are stored encrypted in your account until you delete them or your account. Only you can see them. Save templates without personal data where possible.",
        "IP addresses used for rate limiting are kept for at most 1 hour. Server logs are kept for at most 30 days and do not contain document contents.",
        "Database backups are encrypted and kept for at most 30 days, so deleted data disappears from backups within 30 days.",
      ],

      "## 5. Who receives the data",
      `We use the sub-processors listed on the Sub-processors page: our hosting provider (${C.hosting}), Brevo (email delivery, France), SIGNITS (MitID signing and archiving, Denmark), and, only if the sender turns on the AI check, Google Cloud (Gemini on Vertex AI in an EU region). Signers see the document they are asked to sign; with some settings later signers see what earlier signers filled in.`,
      "Signing emails contain only the sender's name, the document title (hidden for password-protected documents), a neutral text and a personal HTTPS link. The document is never attached. We do not use open or click tracking in signing emails.",

      "## 6. Transfers outside the EU",
      "We aim to keep all data in the EU/EEA. If a sub-processor or its sub-processors process data outside the EU/EEA, this is done under the EU Commission's standard contractual clauses or an adequacy decision such as the EU–US Data Privacy Framework.",

      "## 7. Security",
      "Data is sent over HTTPS, stored PDFs are encrypted, passwords are stored as scrypt hashes, signing links are personal and can be protected with a password, and access is limited to what is needed to run the service.",

      "## 8. Your rights",
      [
        "Access, correction, deletion, restriction, data portability and objection (GDPR art. 15–21).",
        "Account holders can change their details and delete their account on the profile page. For anything else, email us.",
        "If we process your data as a processor (for example as a signer), we forward your request to the sender, who is the controller.",
        "You can complain to the Danish Data Protection Agency (Datatilsynet, datatilsynet.dk).",
      ],

      "## 9. Changes",
      "We will publish changes here and notify account holders of material changes by email.",
    ],
  },

  dpa: {
    title: "Data Processing Agreement",
    blocks: [
      `Version ${V}. This Data Processing Agreement ("DPA") is part of the Terms of Service and is accepted when you create an account or send a contract as a guest. It is entered into between you as data controller ("the Controller") and ${C.name}, CVR ${C.cvr}, ${C.address}, as data processor ("the Processor"), and fulfils Article 28(3) of the GDPR.`,

      "## 1. Subject matter and duration",
      "The Processor processes personal data on behalf of the Controller to provide eidasign: storing documents sent for signing, emailing signing requests and reminders, presenting the document to signers, completing the signing through SIGNITS and, if the Controller turns it on, the AI signing check. The DPA applies for as long as the Processor processes personal data for the Controller.",

      "## 2. Types of data and data subjects",
      {
        table: [
          ["Data subjects", "Personal data"],
          ["Signers", "Name, email address, signing status and timestamps, the data in the document and its signature proof"],
          ["Persons named in documents", "Any personal data the Controller puts in the documents"],
          ["The Controller's users", "Name and email address of the sender"],
        ],
      },
      "The Controller must not send special categories of personal data (art. 9) or CPR numbers in documents unless it has a lawful basis for doing so.",

      "## 3. Instructions",
      "The Processor processes the data only on the Controller's documented instructions, which are these Terms, this DPA and the Controller's choices in the service (for example which signers to add, reminders and the AI check). The Processor informs the Controller if it believes an instruction breaks data protection law. The Processor does not use the data for its own purposes, including training AI models.",

      "## 4. Confidentiality",
      "Everyone authorised by the Processor to process the data is bound by confidentiality.",

      "## 5. Security (art. 32)",
      [
        "Encryption in transit (HTTPS) and at rest (stored PDFs encrypted with AES-256-GCM).",
        "Working PDFs deleted automatically when the contract completes or within 60 days.",
        "Personal signing links derived with HMAC; only a hash is stored. Optional password per contract.",
        "Passwords stored as scrypt hashes; sessions can be revoked; rate limiting and CSRF protection.",
        "Access to production systems limited to the persons who operate the service.",
        "Backups and the encryption key kept separately.",
      ],

      "## 6. Sub-processors",
      "The Controller gives general authorisation to the sub-processors listed on the Sub-processors page. The Processor will announce new or replaced sub-processors on that page and by email to account holders at least 30 days in advance. The Controller can object; if the parties cannot agree, the Controller may stop using the service and delete its account. The Processor imposes the same data protection obligations on every sub-processor and remains responsible for them.",

      "## 7. Transfers to third countries",
      "Personal data is transferred outside the EU/EEA only under Chapter V of the GDPR (an adequacy decision or the EU Commission's standard contractual clauses).",

      "## 8. Assistance",
      "Taking into account the nature of the processing, the Processor assists the Controller with data subject requests, security, breach notification, data protection impact assessments and prior consultation (art. 32–36). Requests the Processor receives from data subjects are forwarded to the Controller.",

      "## 9. Personal data breaches",
      "The Processor notifies the Controller without undue delay, and where possible within 48 hours, after becoming aware of a personal data breach, with the information available, so the Controller can meet its 72-hour obligation towards the supervisory authority.",

      "## 10. Deletion and return",
      "When the service ends, or when the Controller deletes its account, the Processor deletes the personal data it holds for the Controller, unless EU or Danish law requires storage. Signed contracts archived by SIGNITS follow SIGNITS's retention as part of the signing service. The Controller can download its signed documents before deleting its account.",

      "## 11. Audits",
      "The Processor makes available the information needed to demonstrate compliance with this DPA and allows reasonable audits by the Controller or an auditor it appoints, with reasonable notice, at the Controller's expense and subject to confidentiality.",

      "## 12. Liability and precedence",
      "Liability follows the Terms of Service and art. 82 of the GDPR. In case of conflict on data protection matters, this DPA takes precedence over the Terms.",
    ],
  },

  subprocessors: {
    title: "Sub-processors",
    blocks: [
      `Version ${V}. ${C.name} uses the following sub-processors to provide eidasign. Changes are announced here and by email at least 30 days in advance.`,
      {
        table: [
          ["Sub-processor", "Purpose", "Data", "Location"],
          [C.hosting, "Servers and database", "All data stored in the service (PDFs encrypted)", "EU"],
          ["Brevo (Sendinblue SAS)", "Sending emails (signing requests, reminders, notifications)", "Names and email addresses of senders and signers, contract titles, links. No documents.", "France (EU)"],
          ["SIGNITS", "MitID signing, signature proof and archiving", "The document, signer names and email addresses, title", "Denmark (EU)"],
          ["Google Cloud (Vertex AI)", "Optional AI signing check, only when the sender turns it on", "The returned document and the sender's instructions", "EU region"],
        ],
      },
      "MitID is used by signers to identify themselves to SIGNITS. MitID is operated by the Danish Agency for Digital Government and is not our sub-processor.",
    ],
  },

  cookies: {
    title: "Cookie Policy",
    blocks: [
      "eidasign only uses cookies and browser storage that are strictly necessary for the service you ask for. We use no analytics, advertising or tracking cookies and load nothing from third-party servers in your browser. That is why we do not show a cookie banner (Danish cookie order § 4(2)).",
      {
        table: [
          ["Name", "Type", "Purpose", "Lifetime"],
          ["session", "Cookie", "Keeps you logged in, protects forms against CSRF, remembers an unlocked signing page", "Until you close the browser, at most 8 hours"],
          ["remember_token", "Cookie", "Keeps you logged in when you tick \"Remember me\"", "30 days"],
          ["eidasign_access", "Cookie", "Only on private preview sites: remembers that you opened the access link", "90 days"],
          ["Signature settings, sidebar, selected folder", "Local storage", "Remembers your choices in the editor and dashboard on this device", "Until you clear it"],
          ["Reload flag", "Session storage", "Prevents a reload loop after an update", "Until you close the tab"],
        ],
      },
      "All cookies are first-party, HttpOnly and Secure. You can delete them in your browser at any time; you will then be logged out.",
    ],
  },
};

const DA = {
  terms: {
    title: "Vilkår for brug",
    blocks: [
      `Version ${V}. Disse vilkår gælder mellem dig og ${C.name} (CVR ${C.cvr}, ${C.address}, ${C.email}), når du bruger eidasign, med eller uden konto.`,

      "## 1. Tjenesten",
      "Med eidasign kan du se, redigere og konvertere PDF- og Word-dokumenter i din browser og sende dokumenter til andre til elektronisk underskrift med MitID via vores signeringspartner SIGNITS. Dokumenter, du kun åbner eller redigerer, forbliver i din browser. Et dokument uploades først til os, når du sender det til underskrift.",
      "Tjenesten er i øjeblikket gratis. Vi kan indføre betalte abonnementer; vi giver dig besked, før noget du bruger bliver betalt, og du bliver aldrig opkrævet uden at have accepteret det først.",

      "## 2. Din konto",
      [
        "Du skal være mindst 18 år. Bruger du eidasign for en virksomhed, skal du have ret til at acceptere vilkårene på dens vegne.",
        "Du skal oplyse korrekt navn og e-mailadresse. Dit navn vises for underskrivere som afsender.",
        "Hold din adgangskode hemmelig. Du er ansvarlig for det, der sker på din konto, indtil du fortæller os, at den er misbrugt.",
        "Du kan til enhver tid slette din konto på din profilside.",
      ],

      "## 3. Dine dokumenter og dit ansvar",
      [
        "Du beholder alle rettigheder til dine dokumenter. Vi bruger dem kun til at levere tjenesten til dig (se databehandleraftalen).",
        "Du er dataansvarlig for personoplysningerne i de dokumenter, du sender, og for de underskrivere, du tilføjer. Du skal have et lovligt grundlag for at sende dokumentet og underskrivernes kontaktoplysninger til os.",
        "Du vælger selv, om elektronisk underskrift passer til dit dokument. Nogle dokumenter (fx visse skøder, testamenter eller dokumenter med særlige formkrav) kan ikke underskrives gyldigt på denne måde. eidasign giver ikke juridisk rådgivning.",
        "Du skal sikre, at underskrivernes navne og e-mailadresser er korrekte og tilhører de personer, der skal underskrive. Alle med adgang til en underskrivers indbakke kan åbne signeringslinket, så beskyt følsomme dokumenter med en adgangskode.",
        "Medtag kun CPR-numre eller følsomme personoplysninger (fx helbredsoplysninger) i et dokument, hvis det er nødvendigt, og du har et lovligt grundlag.",
        "Brug ikke eidasign til noget ulovligt, til spam, til at udgive dig for andre eller til at sende skadelige filer.",
      ],

      "## 3a. Opbevaring og sletning",
      "Hvor længe dokumenter, underskrevne kontrakter, kontraktoplysninger, logs og backup opbevares, og hvordan de slettes, er beskrevet i afsnit 4 i privatlivspolitikken. Download dine underskrevne dokumenter, hvis du har brug for din egen kopi.",

      "## 4. Elektroniske underskrifter",
      "Underskrift med MitID leveres af SIGNITS. Underskriveren ser dokumentet før underskrift og skal aktivt bekræfte underskriften med MitID; intet underskrives ved blot at åbne et link. Det underskrevne dokument og underskriftsbeviset udstedes og arkiveres af SIGNITS, og underskriften kan efterfølgende verificeres ud fra den underskrevne PDF.",
      "Den juridiske virkning af en underskrift afhænger af den type elektronisk underskrift, SIGNITS leverer, af dokumentet og af den lov, der gælder for det. eidasign påstår ikke, at alle underskrifter er kvalificerede elektroniske underskrifter (QES) efter eIDAS-forordningen.",
      "Hvis en underskriver afviser, MitID-underskriften annulleres, eller et trin fejler, dannes der ikke et underskrevet dokument. Afsenderen ser status på dashboardet (og på e-mail, hvis notifikationer er slået til) og kan sende anmodningen igen eller stoppe underskriften.",

      "## 5. Valgfri AI-kontrol",
      "Hvis du slår LLM-kontrollen til for en kontrakt, analyseres det returnerede dokument og dine instruktioner af en AI-model (Google Gemini) for at se, om underskriften følger dine instruktioner. AI kan tage fejl. Resultatet er kun vejledende, ikke juridisk rådgivning og ingen garanti, og du bestemmer selv, om du vil fortsætte. Kontrollen er slået fra, medmindre du slår den til.",

      "## 6. Tilgængelighed og ændringer",
      "Vi arbejder for, at eidasign er tilgængelig og sikker, men tjenesten leveres, som den er, uden garanteret oppetid. Er eidasign utilgængelig, fortsætter igangværende underskrifter, når tjenesten er tilbage; dokumenter går ikke tabt, men påmindelser og statusopdateringer forsinkes, så brug ikke eidasign til tidskritiske frister. Vi kan ændre eller fjerne funktioner. Ændrer vi vilkårene, viser vi den nye version på denne side og giver kontohavere besked på e-mail, før væsentlige ændringer træder i kraft. Er du ikke enig, kan du slette din konto.",

      "## 7. Ansvar",
      "I det omfang loven tillader det, er vi ikke ansvarlige for indirekte tab, tabt fortjeneste, tabte data eller for indholdet eller den juridiske gyldighed af dokumenter, du sender, og vores samlede ansvar er begrænset til det beløb, du har betalt os i de 12 måneder før kravet (for den gratis tjeneste: 0 kr.). Dette begrænser ikke ansvar, som ikke kan begrænses efter loven, herunder ved grov uagtsomhed eller forsæt, eller dine rettigheder som forbruger.",

      "## 8. Opsigelse",
      "Du kan til enhver tid stoppe med at bruge eidasign og slette din konto. Vi kan suspendere eller lukke konti, der bryder vilkårene. Kontrakter, der stadig er under underskrift, skal være afsluttet, før en konto kan slettes.",

      "## 9. Lovvalg og tvister",
      "Dansk ret gælder. Tvister afgøres ved de danske domstole. Forbrugere kan også klage til Nævnenes Hus eller bruge EU's online klageportal.",

      "## 10. Kontakt",
      `${C.name}, ${C.address}. E-mail: ${C.email}.`,
    ],
  },

  privacy: {
    title: "Privatlivspolitik",
    blocks: [
      `Version ${V}. Denne politik forklarer, hvordan ${C.name} (CVR ${C.cvr}, ${C.address}) behandler personoplysninger i eidasign. Kontakt: ${C.email}.`,

      "## 1. To roller",
      [
        "Dataansvarlig: for kontohaveres egne oplysninger (navn, e-mail, adgangskode, indstillinger) og for gæsteafsenderes kontaktoplysninger bestemmer vi, hvordan oplysningerne bruges.",
        "Databehandler: for dokumenter, der sendes til underskrift, og underskrivernes navne og e-mailadresser, er afsenderen dataansvarlig, og vi behandler kun oplysningerne på afsenderens vegne efter vores databehandleraftale.",
      ],

      "## 2. Hvis du er blevet bedt om at underskrive et dokument",
      "Du har fået en e-mail, fordi en afsender har bedt dig underskrive et dokument. Afsenderen har givet os dit navn og din e-mailadresse og bestemmer, hvorfor dine oplysninger behandles; kontakt afsenderen med spørgsmål om selve dokumentet. Vi bruger kun dine oplysninger til at levere anmodningen om underskrift, lade dig se og underskrive dokumentet, sende påmindelser, hvis afsenderen har slået dem til, og gennemføre underskriften med MitID via SIGNITS. MitID identificerer dig over for SIGNITS; vi modtager det underskrevne dokument og underskriftsbeviset, ikke dit MitID-login.",
      `Har du fået en anmodning om underskrift ved en fejl, så underskriv den ikke, og giv afsenderen besked, eller skriv til os på ${C.email}.`,

      "## 3. Hvad vi behandler og hvorfor",
      {
        table: [
          ["Oplysninger", "Formål", "Retsgrundlag (GDPR)"],
          ["Konto: navn, e-mail, hash af adgangskode, sprog, accepteret vilkårsversion", "Levere din konto og logge dig ind", "Kontrakt, art. 6, stk. 1, litra b"],
          ["Gemte skabeloner (dine egne dokumenter)", "Lade dig genbruge dine standarddokumenter", "Kontrakt, art. 6, stk. 1, litra b"],
          ["Gæsteafsender: navn, e-mail", "Sende dig det private link til at følge din kontrakt", "Kontrakt, art. 6, stk. 1, litra b"],
          ["Dokumenter sendt til underskrift, titler, underskriveres navne og e-mails, status og historik", "Gennemføre underskriften på afsenderens vegne", "Som databehandler for afsenderen (art. 28)"],
          ["IP-adresse (midlertidigt), tekniske logs", "Sikkerhed, begrænsning af forespørgsler og forebyggelse af misbrug", "Legitim interesse, art. 6, stk. 1, litra f"],
          ["Login-cookies", "Holde dig logget ind", "Strengt nødvendige (se cookiepolitikken)"],
        ],
      },
      "Vi sælger ikke personoplysninger, bruger dem ikke til annoncering og bruger ikke dine dokumenter til at træne AI-modeller.",

      "## 4. Hvor længe vi opbevarer oplysninger",
      [
        "Arbejdskopier af PDF'er gemmes krypteret (AES-256-GCM) og slettes, når kontrakten er afsluttet, eller efter 60 dage uden aktivitet på kontrakten. Uploads, der aldrig blev til en kontrakt, slettes inden for 48 timer.",
        "Den underskrevne kontrakt arkiveres hos SIGNITS (op til 30 år som en del af deres signeringstjeneste) og hentes derfra, kun når du åbner den.",
        "Kontraktoplysninger (titel, underskrivere, status, historik) opbevares, indtil kontoen slettes. For gæsteafsendere slettes de 12 måneder efter, at kontrakten er afsluttet. Gæstens private link holder op med at virke efter 60 dage.",
        "Kontooplysninger opbevares, indtil du sletter din konto. Sletning fjerner straks dine kontrakter, underskrivere, gemte skabeloner og gemte PDF'er hos os.",
        "Skabeloner, du gemmer (dine egne standarddokumenter), opbevares krypteret på din konto, indtil du sletter dem eller din konto. Kun du kan se dem. Gem så vidt muligt skabeloner uden personoplysninger.",
        "IP-adresser til begrænsning af forespørgsler opbevares højst 1 time. Serverlogs opbevares højst 30 dage og indeholder ikke dokumentindhold.",
        "Backup af databasen er krypteret og opbevares højst 30 dage, så slettede oplysninger forsvinder fra backup inden for 30 dage.",
      ],

      "## 5. Hvem modtager oplysningerne",
      `Vi bruger underdatabehandlerne på siden Underdatabehandlere: vores hostingudbyder (${C.hosting}), Brevo (afsendelse af e-mails, Frankrig), SIGNITS (MitID-underskrift og arkivering, Danmark) og, kun hvis afsenderen slår AI-kontrollen til, Google Cloud (Gemini på Vertex AI i en EU-region). Underskrivere ser det dokument, de bliver bedt om at underskrive; med visse indstillinger ser senere underskrivere, hvad tidligere underskrivere har udfyldt.`,
      "Signeringsmails indeholder kun afsenderens navn, dokumentets titel (skjult for adgangskodebeskyttede dokumenter), en neutral tekst og et personligt HTTPS-link. Dokumentet vedhæftes aldrig. Vi bruger ikke sporing af åbninger eller klik i signeringsmails.",

      "## 6. Overførsel uden for EU",
      "Vi tilstræber at holde alle oplysninger i EU/EØS. Hvis en underdatabehandler eller dennes underdatabehandlere behandler oplysninger uden for EU/EØS, sker det efter EU-Kommissionens standardkontraktbestemmelser eller en tilstrækkelighedsafgørelse som EU–US Data Privacy Framework.",

      "## 7. Sikkerhed",
      "Oplysninger sendes over HTTPS, gemte PDF'er er krypterede, adgangskoder gemmes som scrypt-hash, signeringslinks er personlige og kan beskyttes med en adgangskode, og adgang er begrænset til det, der er nødvendigt for at drive tjenesten.",

      "## 8. Dine rettigheder",
      [
        "Indsigt, berigtigelse, sletning, begrænsning, dataportabilitet og indsigelse (GDPR art. 15-21).",
        "Kontohavere kan ændre deres oplysninger og slette deres konto på profilsiden. Skriv til os om alt andet.",
        "Hvis vi behandler dine oplysninger som databehandler (fx som underskriver), sender vi din anmodning videre til afsenderen, som er dataansvarlig.",
        "Du kan klage til Datatilsynet (datatilsynet.dk).",
      ],

      "## 9. Ændringer",
      "Vi offentliggør ændringer her og giver kontohavere besked om væsentlige ændringer på e-mail.",
    ],
  },

  dpa: {
    title: "Databehandleraftale",
    blocks: [
      `Version ${V}. Denne databehandleraftale ("aftalen") er en del af vilkårene for brug og accepteres, når du opretter en konto eller sender en kontrakt som gæst. Den indgås mellem dig som dataansvarlig ("den dataansvarlige") og ${C.name}, CVR ${C.cvr}, ${C.address}, som databehandler ("databehandleren"), og opfylder GDPR artikel 28, stk. 3.`,

      "## 1. Genstand og varighed",
      "Databehandleren behandler personoplysninger på vegne af den dataansvarlige for at levere eidasign: opbevaring af dokumenter sendt til underskrift, afsendelse af anmodninger om underskrift og påmindelser, visning af dokumentet for underskrivere, gennemførelse af underskriften via SIGNITS og, hvis den dataansvarlige slår den til, AI-kontrollen. Aftalen gælder, så længe databehandleren behandler personoplysninger for den dataansvarlige.",

      "## 2. Typer af oplysninger og registrerede",
      {
        table: [
          ["Registrerede", "Personoplysninger"],
          ["Underskrivere", "Navn, e-mailadresse, status og tidspunkter for underskrift, oplysningerne i dokumentet og underskriftsbeviset"],
          ["Personer nævnt i dokumenter", "Alle personoplysninger, den dataansvarlige lægger i dokumenterne"],
          ["Den dataansvarliges brugere", "Afsenderens navn og e-mailadresse"],
        ],
      },
      "Den dataansvarlige må ikke sende følsomme oplysninger (art. 9) eller CPR-numre i dokumenter uden et lovligt grundlag.",

      "## 3. Instruks",
      "Databehandleren behandler kun oplysningerne efter den dataansvarliges dokumenterede instruks, som er vilkårene, denne aftale og den dataansvarliges valg i tjenesten (fx hvilke underskrivere der tilføjes, påmindelser og AI-kontrollen). Databehandleren underretter den dataansvarlige, hvis en instruks efter databehandlerens opfattelse strider mod databeskyttelsesreglerne. Databehandleren bruger ikke oplysningerne til egne formål, herunder træning af AI-modeller.",

      "## 4. Fortrolighed",
      "Alle, som databehandleren giver adgang til oplysningerne, har tavshedspligt.",

      "## 5. Sikkerhed (art. 32)",
      [
        "Kryptering under overførsel (HTTPS) og ved opbevaring (gemte PDF'er krypteret med AES-256-GCM).",
        "Arbejdskopier af PDF'er slettes automatisk, når kontrakten er afsluttet, eller inden for 60 dage.",
        "Personlige signeringslinks dannet med HMAC; kun en hash gemmes. Valgfri adgangskode pr. kontrakt.",
        "Adgangskoder gemt som scrypt-hash; sessioner kan tilbagekaldes; begrænsning af forespørgsler og CSRF-beskyttelse.",
        "Adgang til produktionssystemer er begrænset til de personer, der driver tjenesten.",
        "Backup og krypteringsnøgle opbevares adskilt.",
      ],

      "## 6. Underdatabehandlere",
      "Den dataansvarlige giver generel godkendelse til underdatabehandlerne på siden Underdatabehandlere. Databehandleren varsler nye eller udskiftede underdatabehandlere på siden og på e-mail til kontohavere mindst 30 dage i forvejen. Den dataansvarlige kan gøre indsigelse; kan parterne ikke blive enige, kan den dataansvarlige stoppe med at bruge tjenesten og slette sin konto. Databehandleren pålægger alle underdatabehandlere de samme databeskyttelsesforpligtelser og forbliver ansvarlig for dem.",

      "## 7. Overførsel til tredjelande",
      "Personoplysninger overføres kun uden for EU/EØS efter GDPR kapitel V (en tilstrækkelighedsafgørelse eller EU-Kommissionens standardkontraktbestemmelser).",

      "## 8. Bistand",
      "Under hensyntagen til behandlingens karakter bistår databehandleren den dataansvarlige med anmodninger fra registrerede, sikkerhed, anmeldelse af brud, konsekvensanalyser og forudgående høring (art. 32-36). Anmodninger, som databehandleren modtager fra registrerede, sendes videre til den dataansvarlige.",

      "## 9. Brud på persondatasikkerheden",
      "Databehandleren underretter den dataansvarlige uden unødig forsinkelse og så vidt muligt inden for 48 timer efter at være blevet opmærksom på et brud på persondatasikkerheden, med de oplysninger der er til rådighed, så den dataansvarlige kan overholde sin frist på 72 timer over for tilsynsmyndigheden.",

      "## 10. Sletning og tilbagelevering",
      "Når tjenesten ophører, eller når den dataansvarlige sletter sin konto, sletter databehandleren de personoplysninger, den opbevarer for den dataansvarlige, medmindre EU-ret eller dansk ret kræver opbevaring. Underskrevne kontrakter arkiveret hos SIGNITS følger SIGNITS' opbevaring som en del af signeringstjenesten. Den dataansvarlige kan downloade sine underskrevne dokumenter, før kontoen slettes.",

      "## 11. Revision",
      "Databehandleren stiller de oplysninger til rådighed, der er nødvendige for at påvise overholdelse af aftalen, og giver mulighed for rimelige revisioner udført af den dataansvarlige eller en revisor udpeget af denne, med rimeligt varsel, for den dataansvarliges regning og under fortrolighed.",

      "## 12. Ansvar og forrang",
      "Ansvar følger vilkårene for brug og GDPR art. 82. Ved modstrid i databeskyttelsesspørgsmål har denne aftale forrang for vilkårene.",
    ],
  },

  subprocessors: {
    title: "Underdatabehandlere",
    blocks: [
      `Version ${V}. ${C.name} bruger følgende underdatabehandlere til at levere eidasign. Ændringer varsles her og på e-mail mindst 30 dage i forvejen.`,
      {
        table: [
          ["Underdatabehandler", "Formål", "Oplysninger", "Placering"],
          [C.hosting, "Servere og database", "Alle oplysninger i tjenesten (PDF'er krypteret)", "EU"],
          ["Brevo (Sendinblue SAS)", "Afsendelse af e-mails (anmodninger om underskrift, påmindelser, notifikationer)", "Navne og e-mailadresser på afsendere og underskrivere, kontrakttitler, links. Ingen dokumenter.", "Frankrig (EU)"],
          ["SIGNITS", "MitID-underskrift, underskriftsbevis og arkivering", "Dokumentet, underskrivernes navne og e-mailadresser, titel", "Danmark (EU)"],
          ["Google Cloud (Vertex AI)", "Valgfri AI-kontrol, kun når afsenderen slår den til", "Det returnerede dokument og afsenderens instruktioner", "EU-region"],
        ],
      },
      "MitID bruges af underskrivere til at identificere sig over for SIGNITS. MitID drives af Digitaliseringsstyrelsen og er ikke vores underdatabehandler.",
    ],
  },

  cookies: {
    title: "Cookiepolitik",
    blocks: [
      "eidasign bruger kun cookies og browserlager, der er strengt nødvendige for den tjeneste, du beder om. Vi bruger ingen cookies til statistik, annoncering eller sporing og henter intet fra tredjepartsservere i din browser. Derfor viser vi ikke et cookiebanner (cookiebekendtgørelsens § 4, stk. 2).",
      {
        table: [
          ["Navn", "Type", "Formål", "Levetid"],
          ["session", "Cookie", "Holder dig logget ind, beskytter formularer mod CSRF, husker en låst signeringsside op", "Til du lukker browseren, højst 8 timer"],
          ["remember_token", "Cookie", "Holder dig logget ind, når du vælger \"Husk mig\"", "30 dage"],
          ["eidasign_access", "Cookie", "Kun på private testsider: husker, at du har åbnet adgangslinket", "90 dage"],
          ["Underskriftsindstillinger, sidepanel, valgt mappe", "Lokalt lager", "Husker dine valg i editoren og på dashboardet på denne enhed", "Til du rydder det"],
          ["Genindlæsningsflag", "Sessionslager", "Forhindrer en genindlæsningsløkke efter en opdatering", "Til du lukker fanen"],
        ],
      },
      "Alle cookies er førstepartscookies, HttpOnly og Secure. Du kan til enhver tid slette dem i din browser; så bliver du logget ud.",
    ],
  },
};

export const LEGAL_CONTENT = { en: EN, da: DA };

export const LEGAL_NAV = {
  en: { terms: "Terms", privacy: "Privacy", dpa: "Data Processing Agreement", subprocessors: "Sub-processors", cookies: "Cookies" },
  da: { terms: "Vilkår", privacy: "Privatliv", dpa: "Databehandleraftale", subprocessors: "Underdatabehandlere", cookies: "Cookies" },
};
