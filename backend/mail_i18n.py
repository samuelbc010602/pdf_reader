"""
Mail texts in the languages the site supports.

The language of a contract (contracts.language) is the sender's site
language when the contract was created; every mail for that contract
(signers and the guest access link) uses it.
"""

SUPPORTED_LANGUAGES = ("en", "da", "sv", "no")
DEFAULT_LANGUAGE = "en"


def normalize_language(value):
    value = str(value or "").strip().lower()
    return value if value in SUPPORTED_LANGUAGES else DEFAULT_LANGUAGE


MAIL_TEXTS = {
    # ------------------------------------------------------------------
    "en": {
        # Sender notifications
        "notify_completed_subject": "All signatures collected: {title}",
        "notify_completed_body": "Everyone has signed \"{title}\". You can view and download the signed document and the signature proof.",
        "notify_declined_subject": "Signing declined: {title}",
        "notify_declined_body": "{signer} declined to sign \"{title}\" with MitID. You can send the signing request again, or start over by email, from the signing history.",
        "notify_open_dashboard": "Open your dashboard",
        "notify_guest_link": "Use the private link from the first email you received about this contract to follow it.",
        "unknown_signer": "A signer",

        "greeting": "Hi {name},",
        "regards": "Kind regards\nPDF Editor",
        "regards_html": "Kind regards<br>PDF Editor",

        "signing_subject": "{title} – signature requested [REF:{reference}]",
        "signing_body": (
            "You have received a document to sign.\n\n"
            "Document reference: {reference}\n\n"
            "Download the attached PDF, sign the document and then reply "
            "to this email with the signed PDF attached."
        ),

        "retry_subject_prefix": "Please try again: ",
        "retry_body": (
            "We received your reply, but unfortunately the signature could "
            "not be accepted.\n\n"
            "Reason: {explanation}\n\n"
            "Please try again. Download the attached PDF (it is the original "
            "document), fill it in and sign it, then reply to this email with "
            "the signed PDF attached. Reply with the same document – not a "
            "different file – and leave the subject unchanged.\n\n"
            "Document reference: {reference}\n"
            "Attempt no.: {attempt}"
        ),

        "reminder_subject_prefix": "Reminder: ",
        "reminder_body": (
            "This is a reminder that you have received a document to sign "
            "that has not been signed yet.\n\n"
            "Document reference: {reference}\n\n"
            "Download the attached PDF, sign the document and then reply to "
            "this email with the signed PDF attached. Leave the subject "
            "unchanged."
        ),

        "mitid_subject": "Sign with MitID: {title}",
        "mitid_thanks": "Thank you for your signed document \"{title}\".",
        "mitid_thanks_html": "Thank you for your signed document <strong>{title}</strong>.",
        "mitid_confirm": "Please confirm your signature with MitID here:",
        "mitid_link": "Sign with MitID",

        "access_subject": "Follow your contract: {title}",
        "access_sent": "Your contract \"{title}\" has been sent for signing.",
        "access_sent_html": "Your contract <strong>{title}</strong> has been sent for signing.",
        "access_follow": "You can follow the status, see the signers and download the document here:",
        "access_link": "Open the contract",
        "access_private": "The link is personal – do not share it with others.",

        "retry_reasons": {
            "unreadable": (
                "The PDF file we received could not be opened. The file may "
                "be damaged or not a valid PDF."
            ),
            "encrypted": (
                "The PDF file we received is password protected, so we cannot "
                "read it. Please send the document without a password."
            ),
            "no_pages": "The PDF file we received contains no pages.",
            "empty": (
                "The PDF file we received appears to be empty (no content "
                "could be read from it)."
            ),
            "page_count_mismatch": (
                "The PDF file we received does not have the same number of "
                "pages as the document we sent. Pages must not be added or "
                "removed."
            ),
            "different_document": (
                "The PDF file we received does not appear to be the document "
                "we sent. Reply with the attached PDF, filled in and signed – "
                "not with a different document."
            ),
            "unchanged": (
                "The PDF file we received is identical to the document we "
                "sent. It looks like the document has not been filled in or "
                "signed."
            ),
        },
    },

    # ------------------------------------------------------------------
    "da": {
        # Sender notifications
        "notify_completed_subject": "Alle har underskrevet: {title}",
        "notify_completed_body": "Alle har underskrevet \"{title}\". Du kan se og hente det underskrevne dokument og signeringsbeviset.",
        "notify_declined_subject": "Underskrift afvist: {title}",
        "notify_declined_body": "{signer} har afvist at underskrive \"{title}\" med MitID. Du kan sende underskriftsanmodningen igen eller starte forfra via e-mail fra underskriftshistorikken.",
        "notify_open_dashboard": "Åbn din oversigt",
        "notify_guest_link": "Brug det private link fra den første e-mail, du modtog om kontrakten, for at følge den.",
        "unknown_signer": "En underskriver",

        "greeting": "Hej {name},",
        "regards": "Venlig hilsen\nPDF Editor",
        "regards_html": "Venlig hilsen<br>PDF Editor",

        "signing_subject": "{title} – til underskrift [REF:{reference}]",
        "signing_body": (
            "Du har modtaget et dokument til underskrift.\n\n"
            "Dokumentreference: {reference}\n\n"
            "Download den vedhæftede PDF, underskriv dokumentet og svar "
            "derefter på denne e-mail med den underskrevne PDF vedhæftet."
        ),

        "retry_subject_prefix": "Prøv igen: ",
        "retry_body": (
            "Vi har modtaget dit svar, men underskriften kunne desværre ikke "
            "godkendes.\n\n"
            "Årsag: {explanation}\n\n"
            "Derfor skal du prøve igen. Download den vedhæftede PDF (det er "
            "det oprindelige dokument), udfyld og underskriv den, og svar "
            "derefter på denne e-mail med den underskrevne PDF vedhæftet. "
            "Svar med det samme dokument – ikke en anden fil – og lad "
            "emnefeltet være uændret.\n\n"
            "Dokumentreference: {reference}\n"
            "Forsøg nr.: {attempt}"
        ),

        "reminder_subject_prefix": "Påmindelse: ",
        "reminder_body": (
            "Dette er en påmindelse om, at du har modtaget et dokument til "
            "underskrift, som endnu ikke er underskrevet.\n\n"
            "Dokumentreference: {reference}\n\n"
            "Download den vedhæftede PDF, underskriv dokumentet og svar "
            "derefter på denne e-mail med den underskrevne PDF vedhæftet. "
            "Lad emnefeltet være uændret."
        ),

        "mitid_subject": "Underskriv med MitID: {title}",
        "mitid_thanks": "Tak for dit underskrevne dokument \"{title}\".",
        "mitid_thanks_html": "Tak for dit underskrevne dokument <strong>{title}</strong>.",
        "mitid_confirm": "Bekræft venligst din underskrift med MitID her:",
        "mitid_link": "Underskriv med MitID",

        "access_subject": "Følg din kontrakt: {title}",
        "access_sent": "Din kontrakt \"{title}\" er sendt til underskrift.",
        "access_sent_html": "Din kontrakt <strong>{title}</strong> er sendt til underskrift.",
        "access_follow": "Du kan følge status, se underskrivere og hente dokumentet her:",
        "access_link": "Åbn kontrakten",
        "access_private": "Linket er personligt – del det ikke med andre.",

        "retry_reasons": {
            "unreadable": (
                "Den PDF-fil, vi modtog, kunne ikke åbnes. Filen er muligvis "
                "beskadiget eller ikke en gyldig PDF."
            ),
            "encrypted": (
                "Den PDF-fil, vi modtog, er beskyttet med adgangskode, så vi "
                "kan ikke læse den. Send venligst dokumentet uden adgangskode."
            ),
            "no_pages": "Den PDF-fil, vi modtog, indeholder ingen sider.",
            "empty": (
                "Den PDF-fil, vi modtog, ser ud til at være tom (der kunne "
                "ikke læses noget indhold i den)."
            ),
            "page_count_mismatch": (
                "Den PDF-fil, vi modtog, har ikke det samme antal sider som "
                "det dokument, vi sendte. Der må ikke tilføjes eller fjernes "
                "sider."
            ),
            "different_document": (
                "Den PDF-fil, vi modtog, ser ikke ud til at være det dokument, "
                "vi sendte. Du skal svare med den vedhæftede PDF, udfyldt og "
                "underskrevet – ikke med et andet dokument."
            ),
            "unchanged": (
                "Den PDF-fil, vi modtog, er identisk med det dokument, vi "
                "sendte. Det ser ud til, at dokumentet ikke er blevet udfyldt "
                "eller underskrevet."
            ),
        },
    },

    # ------------------------------------------------------------------
    "sv": {
        # Sender notifications
        "notify_completed_subject": "Alla har skrivit under: {title}",
        "notify_completed_body": "Alla har skrivit under \"{title}\". Du kan visa och ladda ner det undertecknade dokumentet och signeringsbeviset.",
        "notify_declined_subject": "Underskrift avböjd: {title}",
        "notify_declined_body": "{signer} har avböjt att skriva under \"{title}\" med MitID. Du kan skicka begäran om underskrift igen, eller börja om via e-post, från underskriftshistoriken.",
        "notify_open_dashboard": "Öppna din översikt",
        "notify_guest_link": "Använd den privata länken från det första e-postmeddelandet du fick om avtalet för att följa det.",
        "unknown_signer": "En undertecknare",

        "greeting": "Hej {name},",
        "regards": "Vänliga hälsningar\nPDF Editor",
        "regards_html": "Vänliga hälsningar<br>PDF Editor",

        "signing_subject": "{title} – för underskrift [REF:{reference}]",
        "signing_body": (
            "Du har fått ett dokument att skriva under.\n\n"
            "Dokumentreferens: {reference}\n\n"
            "Ladda ner den bifogade PDF-filen, skriv under dokumentet och "
            "svara sedan på det här e-postmeddelandet med den underskrivna "
            "PDF-filen bifogad."
        ),

        "retry_subject_prefix": "Försök igen: ",
        "retry_body": (
            "Vi har tagit emot ditt svar, men underskriften kunde tyvärr inte "
            "godkännas.\n\n"
            "Orsak: {explanation}\n\n"
            "Försök därför igen. Ladda ner den bifogade PDF-filen (det är "
            "originaldokumentet), fyll i och skriv under den och svara sedan "
            "på det här e-postmeddelandet med den underskrivna PDF-filen "
            "bifogad. Svara med samma dokument – inte en annan fil – och "
            "låt ämnesraden vara oförändrad.\n\n"
            "Dokumentreferens: {reference}\n"
            "Försök nr: {attempt}"
        ),

        "reminder_subject_prefix": "Påminnelse: ",
        "reminder_body": (
            "Detta är en påminnelse om att du har fått ett dokument att "
            "skriva under som ännu inte är underskrivet.\n\n"
            "Dokumentreferens: {reference}\n\n"
            "Ladda ner den bifogade PDF-filen, skriv under dokumentet och "
            "svara sedan på det här e-postmeddelandet med den underskrivna "
            "PDF-filen bifogad. Låt ämnesraden vara oförändrad."
        ),

        "mitid_subject": "Skriv under med MitID: {title}",
        "mitid_thanks": "Tack för ditt underskrivna dokument \"{title}\".",
        "mitid_thanks_html": "Tack för ditt underskrivna dokument <strong>{title}</strong>.",
        "mitid_confirm": "Bekräfta din underskrift med MitID här:",
        "mitid_link": "Skriv under med MitID",

        "access_subject": "Följ ditt avtal: {title}",
        "access_sent": "Ditt avtal \"{title}\" har skickats för underskrift.",
        "access_sent_html": "Ditt avtal <strong>{title}</strong> har skickats för underskrift.",
        "access_follow": "Här kan du följa status, se undertecknarna och ladda ner dokumentet:",
        "access_link": "Öppna avtalet",
        "access_private": "Länken är personlig – dela den inte med andra.",

        "retry_reasons": {
            "unreadable": (
                "PDF-filen vi tog emot kunde inte öppnas. Filen kan vara "
                "skadad eller inte en giltig PDF."
            ),
            "encrypted": (
                "PDF-filen vi tog emot är lösenordsskyddad, så vi kan inte "
                "läsa den. Skicka dokumentet utan lösenord."
            ),
            "no_pages": "PDF-filen vi tog emot innehåller inga sidor.",
            "empty": (
                "PDF-filen vi tog emot verkar vara tom (inget innehåll kunde "
                "läsas från den)."
            ),
            "page_count_mismatch": (
                "PDF-filen vi tog emot har inte samma antal sidor som "
                "dokumentet vi skickade. Sidor får inte läggas till eller "
                "tas bort."
            ),
            "different_document": (
                "PDF-filen vi tog emot verkar inte vara dokumentet vi "
                "skickade. Svara med den bifogade PDF-filen, ifylld och "
                "underskriven – inte med ett annat dokument."
            ),
            "unchanged": (
                "PDF-filen vi tog emot är identisk med dokumentet vi "
                "skickade. Det verkar som att dokumentet inte har fyllts i "
                "eller skrivits under."
            ),
        },
    },

    # ------------------------------------------------------------------
    "no": {
        # Sender notifications
        "notify_completed_subject": "Alle har signert: {title}",
        "notify_completed_body": "Alle har signert \"{title}\". Du kan se og laste ned det signerte dokumentet og signeringsbeviset.",
        "notify_declined_subject": "Signering avslått: {title}",
        "notify_declined_body": "{signer} har avslått å signere \"{title}\" med MitID. Du kan sende signeringsforespørselen på nytt, eller starte på nytt via e-post, fra signeringshistorikken.",
        "notify_open_dashboard": "Åpne oversikten din",
        "notify_guest_link": "Bruk den private lenken fra den første e-posten du fikk om kontrakten for å følge den.",
        "unknown_signer": "En signatar",

        "greeting": "Hei {name},",
        "regards": "Vennlig hilsen\nPDF Editor",
        "regards_html": "Vennlig hilsen<br>PDF Editor",

        "signing_subject": "{title} – til signering [REF:{reference}]",
        "signing_body": (
            "Du har mottatt et dokument til signering.\n\n"
            "Dokumentreferanse: {reference}\n\n"
            "Last ned den vedlagte PDF-filen, signer dokumentet og svar "
            "deretter på denne e-posten med den signerte PDF-filen vedlagt."
        ),

        "retry_subject_prefix": "Prøv igjen: ",
        "retry_body": (
            "Vi har mottatt svaret ditt, men signaturen kunne dessverre ikke "
            "godkjennes.\n\n"
            "Årsak: {explanation}\n\n"
            "Prøv derfor igjen. Last ned den vedlagte PDF-filen (det er det "
            "opprinnelige dokumentet), fyll ut og signer den, og svar "
            "deretter på denne e-posten med den signerte PDF-filen vedlagt. "
            "Svar med det samme dokumentet – ikke en annen fil – og la "
            "emnefeltet være uendret.\n\n"
            "Dokumentreferanse: {reference}\n"
            "Forsøk nr.: {attempt}"
        ),

        "reminder_subject_prefix": "Påminnelse: ",
        "reminder_body": (
            "Dette er en påminnelse om at du har mottatt et dokument til "
            "signering som ennå ikke er signert.\n\n"
            "Dokumentreferanse: {reference}\n\n"
            "Last ned den vedlagte PDF-filen, signer dokumentet og svar "
            "deretter på denne e-posten med den signerte PDF-filen vedlagt. "
            "La emnefeltet være uendret."
        ),

        "mitid_subject": "Signer med MitID: {title}",
        "mitid_thanks": "Takk for det signerte dokumentet ditt \"{title}\".",
        "mitid_thanks_html": "Takk for det signerte dokumentet ditt <strong>{title}</strong>.",
        "mitid_confirm": "Bekreft signaturen din med MitID her:",
        "mitid_link": "Signer med MitID",

        "access_subject": "Følg kontrakten din: {title}",
        "access_sent": "Kontrakten din \"{title}\" er sendt til signering.",
        "access_sent_html": "Kontrakten din <strong>{title}</strong> er sendt til signering.",
        "access_follow": "Her kan du følge status, se signatarene og laste ned dokumentet:",
        "access_link": "Åpne kontrakten",
        "access_private": "Lenken er personlig – ikke del den med andre.",

        "retry_reasons": {
            "unreadable": (
                "PDF-filen vi mottok kunne ikke åpnes. Filen kan være skadet "
                "eller ikke en gyldig PDF."
            ),
            "encrypted": (
                "PDF-filen vi mottok er passordbeskyttet, så vi kan ikke lese "
                "den. Send dokumentet uten passord."
            ),
            "no_pages": "PDF-filen vi mottok inneholder ingen sider.",
            "empty": (
                "PDF-filen vi mottok ser ut til å være tom (det kunne ikke "
                "leses noe innhold fra den)."
            ),
            "page_count_mismatch": (
                "PDF-filen vi mottok har ikke samme antall sider som "
                "dokumentet vi sendte. Det må ikke legges til eller fjernes "
                "sider."
            ),
            "different_document": (
                "PDF-filen vi mottok ser ikke ut til å være dokumentet vi "
                "sendte. Svar med den vedlagte PDF-filen, utfylt og signert "
                "– ikke med et annet dokument."
            ),
            "unchanged": (
                "PDF-filen vi mottok er identisk med dokumentet vi sendte. "
                "Det ser ut til at dokumentet ikke er fylt ut eller signert."
            ),
        },
    },
}


def mail_text(language, key, **values):
    """A mail text in `language` (falls back to English), formatted with values."""
    texts = MAIL_TEXTS[normalize_language(language)]
    template = texts.get(key, MAIL_TEXTS[DEFAULT_LANGUAGE][key])
    return template.format(**values) if values else template


def retry_reason_text(language, code):
    """Explanation for a sanity-check reason code (or the free text itself)."""
    reasons = MAIL_TEXTS[normalize_language(language)]["retry_reasons"]
    return reasons.get(code, MAIL_TEXTS[DEFAULT_LANGUAGE]["retry_reasons"].get(code, code))
