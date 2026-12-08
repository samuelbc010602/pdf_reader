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
        "notify_declined_body": "{signer} declined to sign \"{title}\" with MitID. You can send the MitID request again, or ask them to sign the document again, from the signing history.",
        "notify_open_dashboard": "Open your dashboard",
        "notify_guest_link": "Use the private link from the first email you received about this contract to follow it.",
        "unknown_signer": "A signer",

        "greeting": "Hi {name},",
        "regards": "Kind regards\neidasign",
        "regards_html": "Kind regards<br>eidasign",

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

        "link_subject": "{title} – please sign",
        "link_body": "{sender} has sent you \"{title}\" to sign.",
        "link_reminder_body": "A reminder: {sender} is still waiting for your signature on \"{title}\".",
        "link_steps": "Open the document with the button below. You can sign it directly in your browser, or upload a PDF you have already signed. Afterwards you confirm your signature with MitID.",
        "link_password_note": "The document is protected with a password. If you have not received it, ask {sender}.",
        "link_private": "The link is personal – do not forward it.",
        "privacy_note": "You receive this email because {sender} asked you to sign a document with eidasign. How we process your name, email address and signature: {url}",
        "reset_subject": "Reset your eidasign password",
        "reset_body": "We received a request to reset the password for your eidasign account. The link works once and expires in 60 minutes.",
        "reset_button": "Choose a new password",
        "reset_ignore": "If you did not ask for this, you can ignore this email. Your password stays the same.",
        "link_button": "Open and sign the document",

        "link_subject_private": "Document to sign from {sender}",
        "link_body_private": "{sender} has sent you a document to sign.",
        "link_reminder_body_private": "A reminder: {sender} is still waiting for your signature.",
        "mitid_subject": "Sign with MitID: {title}",
        "mitid_thanks": "Thank you for your signed document \"{title}\".",
        "mitid_thanks_html": "Thank you for your signed document <strong>{title}</strong>.",
        "mitid_confirm": "Please confirm your signature with MitID here:",
        "mitid_link": "Sign with MitID",
        "mitid_same_link": "This is the same MitID link that was shown on the signing page after you sent the document. If you have already signed with MitID there, you can ignore this email.",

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
        "notify_declined_body": "{signer} har afvist at underskrive \"{title}\" med MitID. Du kan sende MitID-anmodningen igen eller bede dem underskrive dokumentet igen fra underskriftshistorikken.",
        "notify_open_dashboard": "Åbn din oversigt",
        "notify_guest_link": "Brug det private link fra den første e-mail, du modtog om kontrakten, for at følge den.",
        "unknown_signer": "En underskriver",

        "greeting": "Hej {name},",
        "regards": "Venlig hilsen\neidasign",
        "regards_html": "Venlig hilsen<br>eidasign",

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

        "link_subject": "{title} – underskriv venligst",
        "link_body": "{sender} har sendt dig \"{title}\" til underskrift.",
        "link_reminder_body": "En påmindelse: {sender} venter stadig på din underskrift på \"{title}\".",
        "link_steps": "Åbn dokumentet med knappen nedenfor. Du kan underskrive direkte i din browser eller uploade en PDF, du allerede har underskrevet. Bagefter bekræfter du din underskrift med MitID.",
        "link_password_note": "Dokumentet er beskyttet med en adgangskode. Har du ikke fået den, så spørg {sender}.",
        "link_private": "Linket er personligt – videresend det ikke.",
        "privacy_note": "Du modtager denne mail, fordi {sender} har bedt dig underskrive et dokument med eidasign. Sådan behandler vi dit navn, din e-mailadresse og din underskrift: {url}",
        "reset_subject": "Nulstil din adgangskode til eidasign",
        "reset_body": "Vi har modtaget en anmodning om at nulstille adgangskoden til din eidasign-konto. Linket virker én gang og udløber om 60 minutter.",
        "reset_button": "Vælg en ny adgangskode",
        "reset_ignore": "Har du ikke bedt om dette, kan du se bort fra denne mail. Din adgangskode forbliver den samme.",
        "link_button": "Åbn og underskriv dokumentet",

        "link_subject_private": "Dokument til underskrift fra {sender}",
        "link_body_private": "{sender} har sendt dig et dokument til underskrift.",
        "link_reminder_body_private": "En påmindelse: {sender} venter stadig på din underskrift.",
        "mitid_subject": "Underskriv med MitID: {title}",
        "mitid_thanks": "Tak for dit underskrevne dokument \"{title}\".",
        "mitid_thanks_html": "Tak for dit underskrevne dokument <strong>{title}</strong>.",
        "mitid_confirm": "Bekræft venligst din underskrift med MitID her:",
        "mitid_link": "Underskriv med MitID",
        "mitid_same_link": "Det er det samme MitID-link, som blev vist på underskriftssiden, efter du sendte dokumentet. Har du allerede underskrevet med MitID dér, kan du se bort fra denne e-mail.",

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
        "notify_declined_body": "{signer} har avböjt att skriva under \"{title}\" med MitID. Du kan skicka MitID-begäran igen, eller be dem skriva under dokumentet igen, från underskriftshistoriken.",
        "notify_open_dashboard": "Öppna din översikt",
        "notify_guest_link": "Använd den privata länken från det första e-postmeddelandet du fick om avtalet för att följa det.",
        "unknown_signer": "En undertecknare",

        "greeting": "Hej {name},",
        "regards": "Vänliga hälsningar\neidasign",
        "regards_html": "Vänliga hälsningar<br>eidasign",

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

        "link_subject": "{title} – vänligen skriv under",
        "link_body": "{sender} har skickat \"{title}\" till dig för underskrift.",
        "link_reminder_body": "En påminnelse: {sender} väntar fortfarande på din underskrift av \"{title}\".",
        "link_steps": "Öppna dokumentet med knappen nedan. Du kan skriva under direkt i webbläsaren eller ladda upp en PDF som du redan har skrivit under. Därefter bekräftar du din underskrift med e-legitimation.",
        "link_password_note": "Dokumentet är skyddat med ett lösenord. Om du inte har fått det, fråga {sender}.",
        "link_private": "Länken är personlig – vidarebefordra den inte.",
        "privacy_note": "Du får det här mejlet eftersom {sender} har bett dig skriva under ett dokument med eidasign. Så behandlar vi ditt namn, din e-postadress och din underskrift: {url}",
        "reset_subject": "Återställ ditt lösenord till eidasign",
        "reset_body": "Vi har fått en begäran om att återställa lösenordet till ditt eidasign-konto. Länken fungerar en gång och slutar gälla om 60 minuter.",
        "reset_button": "Välj ett nytt lösenord",
        "reset_ignore": "Om du inte har bett om detta kan du bortse från det här mejlet. Ditt lösenord förblir detsamma.",
        "link_button": "Öppna och skriv under dokumentet",

        "link_subject_private": "Dokument att skriva under från {sender}",
        "link_body_private": "{sender} har skickat ett dokument till dig för underskrift.",
        "link_reminder_body_private": "En påminnelse: {sender} väntar fortfarande på din underskrift.",
        "mitid_subject": "Skriv under med MitID: {title}",
        "mitid_thanks": "Tack för ditt underskrivna dokument \"{title}\".",
        "mitid_thanks_html": "Tack för ditt underskrivna dokument <strong>{title}</strong>.",
        "mitid_confirm": "Bekräfta din underskrift med MitID här:",
        "mitid_link": "Skriv under med MitID",
        "mitid_same_link": "Det är samma MitID-länk som visades på signeringssidan efter att du skickade dokumentet. Om du redan har skrivit under med MitID där kan du bortse från detta mejl.",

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
        "notify_declined_body": "{signer} har avslått å signere \"{title}\" med MitID. Du kan sende MitID-forespørselen på nytt, eller be dem signere dokumentet på nytt, fra signeringshistorikken.",
        "notify_open_dashboard": "Åpne oversikten din",
        "notify_guest_link": "Bruk den private lenken fra den første e-posten du fikk om kontrakten for å følge den.",
        "unknown_signer": "En signatar",

        "greeting": "Hei {name},",
        "regards": "Vennlig hilsen\neidasign",
        "regards_html": "Vennlig hilsen<br>eidasign",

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

        "link_subject": "{title} – vennligst signer",
        "link_body": "{sender} har sendt deg \"{title}\" for signering.",
        "link_reminder_body": "En påminnelse: {sender} venter fortsatt på signaturen din på \"{title}\".",
        "link_steps": "Åpne dokumentet med knappen nedenfor. Du kan signere direkte i nettleseren eller laste opp en PDF du allerede har signert. Etterpå bekrefter du signaturen med eID.",
        "link_password_note": "Dokumentet er beskyttet med et passord. Hvis du ikke har fått det, spør {sender}.",
        "link_private": "Lenken er personlig – ikke videresend den.",
        "privacy_note": "Du mottar denne e-posten fordi {sender} har bedt deg signere et dokument med eidasign. Slik behandler vi navnet ditt, e-postadressen din og signaturen din: {url}",
        "reset_subject": "Tilbakestill passordet ditt til eidasign",
        "reset_body": "Vi har mottatt en forespørsel om å tilbakestille passordet til eidasign-kontoen din. Lenken virker én gang og utløper om 60 minutter.",
        "reset_button": "Velg et nytt passord",
        "reset_ignore": "Hvis du ikke har bedt om dette, kan du se bort fra denne e-posten. Passordet ditt forblir det samme.",
        "link_button": "Åpne og signer dokumentet",

        "link_subject_private": "Dokument til signering fra {sender}",
        "link_body_private": "{sender} har sendt deg et dokument for signering.",
        "link_reminder_body_private": "En påminnelse: {sender} venter fortsatt på signaturen din.",
        "mitid_subject": "Signer med MitID: {title}",
        "mitid_thanks": "Takk for det signerte dokumentet ditt \"{title}\".",
        "mitid_thanks_html": "Takk for det signerte dokumentet ditt <strong>{title}</strong>.",
        "mitid_confirm": "Bekreft signaturen din med MitID her:",
        "mitid_link": "Signer med MitID",
        "mitid_same_link": "Dette er den samme MitID-lenken som ble vist på signeringssiden etter at du sendte dokumentet. Hvis du allerede har signert med MitID der, kan du se bort fra denne e-posten.",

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
