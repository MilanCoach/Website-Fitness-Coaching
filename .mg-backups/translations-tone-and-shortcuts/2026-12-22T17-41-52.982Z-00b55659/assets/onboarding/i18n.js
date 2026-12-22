import {getLanguage,setLanguage,normalizeLanguage,languageHref} from '../i18n/core.js';
import {questionnaireRows} from './questionnaire-copy.js';
import {onboardingFlowRows} from './flow-copy.js';
import {contractInterfaceRows} from './contract-ui-copy.js';
import {countryLabel,exactCountry} from './countries.js';

// Exact interface phrases only. Contract clauses, saved answers and signed receipts
// retain their source wording; the interface language never changes consent data.
export const onboardingRows=[...questionnaireRows,...onboardingFlowRows,...contractInterfaceRows,
 ['Client documents','Kundendokumente','Documents client','Dokumenti klijenta'],
 ['Coaching feedback','Coaching-Feedback','Retour sur le coaching','Utisci o treningu'],
 ['Terms and Conditions','Allgemeine Geschäftsbedingungen','Conditions générales','Opšti uslovi'],
 ['Document language','Dokumentsprache','Langue du document','Jezik dokumenta'],
 ['Interface language','Sprache der Oberfläche','Langue de l’interface','Jezik interfejsa'],
 ['Contract terms are currently in English.','Die Vertragsbedingungen sind derzeit auf Englisch.','Les clauses du contrat sont actuellement en anglais.','Uslovi ugovora su trenutno na engleskom.'],
 ['Skip to document','Zum Dokument','Aller au document','Pređi na dokument'],
 ['Skip to your details','Zu deinen Angaben','Aller à tes coordonnées','Pređi na svoje podatke'],
 ['Open menu','Menü öffnen','Ouvrir le menu','Otvori meni'],
 ['Return','Zurück','Retour','Nazad'],
 ['Continue','Weiter','Continuer','Nastavi'],
 ['Loading','Wird geladen','Chargement','Učitavanje'],
 ['Full legal name','Vollständiger amtlicher Name','Nom légal complet','Puno ime i prezime'],
 ['Full name','Vollständiger Name','Nom complet','Ime i prezime'],
 ['Date of birth','Geburtsdatum','Date de naissance','Datum rođenja'],
 ['Street and house number','Straße und Hausnummer','Rue et numéro','Ulica i broj'],
 ['Postcode','Postleitzahl','Code postal','Poštanski broj'],
 ['City','Ort','Ville','Grad'],
 ['Country of residence','Wohnsitzland','Pays de résidence','Država prebivališta'],
 ['Telephone number','Telefonnummer','Numéro de téléphone','Broj telefona'],
 ['WhatsApp number','WhatsApp-Nummer','Numéro WhatsApp','WhatsApp broj'],
 ['Coaching language','Coaching-Sprache','Langue du coaching','Jezik razgovora sa trenerom'],
 ['Same as telephone number','Wie die Telefonnummer','Identique au numéro de téléphone','Isti kao broj telefona'],
 ['Start typing a country','Land eingeben','Commence à saisir un pays','Počni da kucaš naziv države'],
 ['Select a country from the suggestions.','Wähle ein Land aus den Vorschlägen.','Choisis un pays dans les suggestions.','Izaberi državu iz predloga.'],
 ['Enter a valid telephone number with its country code.','Gib eine gültige Telefonnummer mit Ländervorwahl ein.','Saisis un numéro de téléphone valide avec l’indicatif du pays.','Unesi ispravan broj telefona sa pozivnim brojem države.'],
 ['Please complete this field.','Bitte fülle dieses Feld aus.','Merci de remplir ce champ.','Popuni ovo polje.'],
 ['Please check this value.','Bitte prüfe diese Angabe.','Vérifie cette valeur.','Proveri ovu vrednost.'],
 ['Coaching is available from age 16. Clients under 18 need separate guardian approval.','Coaching ist ab 16 Jahren möglich. Unter 18 ist eine gesonderte Zustimmung der Sorgeberechtigten erforderlich.','Le coaching est accessible à partir de 16 ans. Avant 18 ans, un accord séparé du représentant légal est nécessaire.','Trening je dostupan od 16. godine. Za mlađe od 18 godina potrebna je posebna saglasnost staratelja.'],
 ['Guardian details','Angaben zu Sorgeberechtigten','Coordonnées du représentant légal','Podaci staratelja'],
 ['Guardian full name','Vollständiger Name der sorgeberechtigten Person','Nom complet du représentant légal','Ime i prezime staratelja'],
 ['Guardian email','E-Mail der sorgeberechtigten Person','E-mail du représentant légal','Imejl staratelja'],
 ['Because you are under 18, a separate approval link will be sent to your guardian. Every required approval and authority check must be complete before Milan accepts your offer.','Da du unter 18 bist, erhält deine sorgeberechtigte Person einen eigenen Link zur Zustimmung. Alle erforderlichen Zustimmungen und Nachweise der Vertretungsberechtigung müssen vorliegen, bevor Milan dein Angebot annimmt.','Comme tu as moins de 18 ans, ton représentant légal recevra un lien d’approbation séparé. Tous les accords nécessaires et la vérification de son autorité doivent être terminés avant que Milan accepte ton offre.','Pošto imaš manje od 18 godina, staratelj će dobiti poseban link za saglasnost. Sve potrebne saglasnosti i provera ovlašćenja moraju biti završene pre nego što Milan prihvati tvoju ponudu.'],
 ['Overview','Überblick','Vue d’ensemble','Pregled'],
 ['Your details','Deine Angaben','Tes coordonnées','Tvoji podaci'],
 ['Coaching terms','Coaching-Bedingungen','Conditions de coaching','Uslovi treninga'],
 ['Privacy','Datenschutz','Confidentialité','Privatnost'],
 ['Privacy & confidentiality','Datenschutz & Vertraulichkeit','Protection des données et confidentialité','Privatnost i poverljivost'],
 ['Your choices','Deine Entscheidungen','Tes choix','Tvoji izbori'],
 ['Withdrawal','Widerruf','Rétractation','Odustanak'],
 ['Your order','Deine Bestellung','Ta commande','Tvoja porudžbina'],
 ['Personal coaching · Our agreement','Persönliches Coaching · Unsere Vereinbarung','Coaching individuel · Notre accord','Individualni trening · Naš dogovor'],
 ['Your coaching contract.','Dein Coaching-Vertrag.','Ton contrat de coaching.','Tvoj ugovor o treningu.'],
 ['Take your time—read the agreement at your own pace. Your draft stays in this tab and isn’t sent as you type. If anything is unclear, message me before placing your order.','Nimm dir Zeit und lies die Vereinbarung in Ruhe durch. Dein Entwurf bleibt in diesem Tab und wird beim Tippen nicht gesendet. Schreib mir vor der Bestellung, falls etwas unklar ist.','Prends le temps de lire cet accord à ton rythme. Ton brouillon reste dans cet onglet et n’est pas envoyé pendant que tu écris. Si quelque chose n’est pas clair, écris-moi avant de passer commande.','Odvoji vreme i pročitaj ugovor svojim tempom. Nacrt ostaje u ovoj kartici i ne šalje se dok kucaš. Ako ti nešto nije jasno, piši mi pre nego što pošalješ porudžbinu.'],
 ['In this agreement','In dieser Vereinbarung','Dans cet accord','U ovom ugovoru'],
 ['If you have any questions:','Wenn du Fragen hast:','Si tu as des questions :','Ako imaš pitanja:'],
 ['Show an example explanation','Beispielerklärung anzeigen','Afficher un exemple d’explication','Prikaži primer objašnjenja'],
 ['Show explanation','Erklärung anzeigen','Afficher l’explication','Prikaži objašnjenje'],
 ['At a glance','Auf einen Blick','En un coup d’œil','Na prvi pogled'],
 ['The main points summarised','Die wichtigsten Punkte zusammengefasst','Les points essentiels en bref','Najvažnije ukratko'],
 ['Agreed start','Vereinbarter Beginn','Début convenu','Dogovoreni početak'],
 ['Price per 30 days','Preis pro 30 Tage','Prix pour 30 jours','Cena za 30 dana'],
 ['Have a referral code?','Hast du einen Empfehlungscode?','Tu as un code de parrainage ?','Imaš kod za preporuku?'],
 ['Referral code','Empfehlungscode','Code de parrainage','Kod za preporuku'],
 ['Apply','Anwenden','Appliquer','Primeni'],
 ['Referral saved. I confirm this is a genuine recommendation.','Empfehlung gespeichert. Ich bestätige, dass es sich um eine echte Empfehlung handelt.','Parrainage enregistré. Je confirme qu’il s’agit d’une véritable recommandation.','Preporuka je sačuvana. Potvrđujem da je preporuka stvarna.'],
 ['These details will appear on your contract. Please use your full legal name and residential address.','Diese Angaben erscheinen in deinem Vertrag. Verwende bitte deinen vollständigen amtlichen Namen und deine Wohnanschrift.','Ces coordonnées figureront dans ton contrat. Utilise ton nom légal complet et ton adresse de résidence.','Ovi podaci će biti navedeni u ugovoru. Koristi puno ime i prezime i adresu prebivališta.'],
 ['Review & place your order','Prüfen & Bestellung absenden','Vérifier et passer commande','Pregledaj i pošalji porudžbinu'],
 ['Check the terms below, then make your confirmations. Your contract starts only when my acceptance email reaches you.','Prüfe die folgenden Bedingungen und gib dann deine Bestätigungen ab. Der Vertrag kommt erst zustande, wenn meine Annahme-E-Mail bei dir eingeht.','Vérifie les conditions ci-dessous, puis donne tes confirmations. Le contrat n’est conclu que lorsque tu reçois mon e-mail d’acceptation.','Proveri uslove ispod, pa potvrdi svoje izbore. Ugovor nastaje tek kada ti stigne moj imejl sa prihvatanjem.'],
 ['Your proposed agreement','Deine vorgeschlagene Vereinbarung','Ton projet d’accord','Predlog tvog ugovora'],
 ['Agreed price','Vereinbarter Preis','Prix convenu','Dogovorena cena'],
 ['First cycle’s coaching','Coaching im ersten Zyklus','Coaching du premier cycle','Trening u prvom ciklusu'],
 ['Included onboarding','Enthaltenes Onboarding','Mise en place incluse','Uključeno uvođenje'],
 ['Initial commitment','Anfängliche Laufzeit','Engagement initial','Početno trajanje'],
 ['Afterwards','Danach','Ensuite','Nakon toga'],
 ['One 30-day cycle','Ein 30-Tage-Zyklus','Un cycle de 30 jours','Jedan ciklus od 30 dana'],
 ['Continues every 30 days','Verlängert sich alle 30 Tage','Se poursuit tous les 30 jours','Nastavlja se svakih 30 dana'],
 ['Download withdrawal form · PDF ↓','Widerrufsformular herunterladen · PDF ↓','Télécharger le formulaire de rétractation · PDF ↓','Preuzmi obrazac za odustanak · PDF ↓'],
 ['Questions? Message me ↗','Fragen? Schreib mir ↗','Une question ? Écris-moi ↗','Imaš pitanja? Piši mi ↗'],
 ['Print agreement','Vereinbarung drucken','Imprimer l’accord','Odštampaj ugovor'],
 ['Please enable JavaScript to review the proposed contract and prepare your offer copy.','Aktiviere JavaScript, um den Vertragsentwurf zu prüfen und deine Angebotskopie vorzubereiten.','Active JavaScript pour consulter le projet de contrat et préparer la copie de ton offre.','Uključi JavaScript da pregledaš predlog ugovora i pripremiš kopiju svoje ponude.'],
 ['How was coaching for you?','Wie war das Coaching für dich?','Comment s’est passé le coaching pour toi ?','Kako ti je bilo na treningu?'],
 ['Thank you for taking the time.','Danke, dass du dir Zeit genommen hast.','Merci d’avoir pris le temps.','Hvala što si izdvojio vreme.'],
 ['Your feedback has reached me.','Dein Feedback ist bei mir angekommen.','J’ai bien reçu ton retour.','Dobio sam tvoje utiske.'],
 ['Coaching experience rating','Bewertung des Coachings','Note de ton expérience de coaching','Ocena iskustva sa trenerom'],
 ['I’d like to hear how it was for you.','Ich würde gerne hören, wie es für dich war.','J’aimerais savoir comment ça s’est passé pour toi.','Voleo bih da čujem kako ti je bilo.'],
 ['Not good','Nicht gut','Pas bien','Loše'],
 ['Very good','Sehr gut','Très bien','Veoma dobro'],
 ['What would you like me to know?','Was möchtest du mir mitteilen?','Qu’aimerais-tu me dire ?','Šta želiš da mi kažeš?'],
 ['Why have you decided to stop?','Warum hast du dich entschieden aufzuhören?','Pourquoi as-tu décidé d’arrêter ?','Zašto si odlučio da prestaneš?'],
 ['Send feedback','Feedback senden','Envoyer mon retour','Pošalji utiske'],
 ['Add a rating or a message before sending.','Gib vor dem Senden eine Bewertung oder Nachricht ein.','Ajoute une note ou un message avant d’envoyer.','Dodaj ocenu ili poruku pre slanja.'],
 ['Feedback link unavailable','Feedback-Link nicht verfügbar','Lien de retour indisponible','Link za utiske nije dostupan'],
 ['This feedback link is unavailable.','Dieser Feedback-Link ist nicht verfügbar.','Ce lien de retour n’est pas disponible.','Ovaj link za utiske nije dostupan.'],
 ['You can reply to the email instead.','Du kannst stattdessen auf die E-Mail antworten.','Tu peux répondre à l’e-mail à la place.','Možeš da odgovoriš na imejl.'],
 ['Opening your feedback page…','Deine Feedback-Seite wird geöffnet…','Ouverture de ta page de retour…','Otvaranje stranice za utiske…'],
 ['Confirm your notice','Mitteilung bestätigen','Confirmer ta demande','Potvrdi obaveštenje'],
 ['Confirm my identity','Meine Identität bestätigen','Confirmer mon identité','Potvrdi moj identitet'],
 ['Your cancellation is processed','Deine Kündigung wurde bearbeitet','Ta résiliation a été traitée','Otkazivanje je obrađeno'],
 ['Your identity is confirmed','Deine Identität ist bestätigt','Ton identité est confirmée','Tvoj identitet je potvrđen'],
 ['Your notice has already been received. Confirm your identity through this private email link so account changes can be processed.','Deine Mitteilung ist bereits eingegangen. Bestätige deine Identität über diesen privaten E-Mail-Link, damit die Änderungen am Konto bearbeitet werden können.','Ta demande a déjà été reçue. Confirme ton identité via ce lien privé reçu par e-mail pour permettre le traitement des modifications de ton compte.','Tvoje obaveštenje je već primljeno. Potvrdi identitet putem ovog privatnog linka iz imejla da bi izmene na nalogu mogle da se obrade.'],
 ['Cancel coaching','Coaching kündigen','Résilier le coaching','Otkaži saradnju'],
 ['Withdraw from contract','Vertrag widerrufen','Se rétracter du contrat','Odustani od ugovora'],
 ['Your notice is received when you submit it. You can save the receipt immediately and will receive an email confirmation.','Deine Mitteilung geht mit dem Absenden ein. Du kannst den Beleg sofort speichern und erhältst eine Bestätigung per E-Mail.','Ta demande est reçue dès son envoi. Tu peux enregistrer le reçu immédiatement et tu recevras une confirmation par e-mail.','Obaveštenje je primljeno čim ga pošalješ. Potvrdu prijema možeš odmah da sačuvaš, a dobićeš je i imejlom.'],
 ['Registered email','Registrierte E-Mail-Adresse','E-mail enregistré','Registrovani imejl'],
 ['Contract reference or description','Vertragsnummer oder Beschreibung','Référence ou description du contrat','Oznaka ili opis ugovora'],
 ['Your contract reference or “1:1 fitness coaching”','Deine Vertragsnummer oder „1:1 Fitness-Coaching“','La référence de ton contrat ou « coaching sportif individuel »','Oznaka tvog ugovora ili „individualni fitnes trening“'],
 ['Notice type','Art der Mitteilung','Type de demande','Vrsta obaveštenja'],
 ['Ordinary','Ordentlich','Ordinaire','Redovno'],
 ['Extraordinary','Außerordentlich','Extraordinaire','Vanredno'],
 ['Reason for extraordinary cancellation','Grund der außerordentlichen Kündigung','Motif de la résiliation extraordinaire','Razlog vanrednog otkazivanja'],
 ['Explain the reason for the earlier ending','Erläutere den Grund für die vorzeitige Beendigung','Explique la raison de cette fin anticipée','Objasni razlog ranijeg prekida'],
 ['Requested final date','Gewünschtes Enddatum','Date de fin souhaitée','Željeni datum završetka'],
 ['Leave the date blank to cancel at the earliest possible date under your contract.','Lass das Datum frei, um zum frühestmöglichen Termin gemäß deinem Vertrag zu kündigen.','Laisse la date vide pour résilier à la première date possible selon ton contrat.','Ostavi datum prazan za otkazivanje u najranijem mogućem roku prema ugovoru.'],
 ['If the remaining period is covered by an agreed pause, I confirm that I will not resume coaching.','Falls der verbleibende Zeitraum durch eine vereinbarte Pause abgedeckt ist, bestätige ich, dass ich das Coaching nicht wieder aufnehme.','Si la période restante est couverte par une pause convenue, je confirme que je ne reprendrai pas le coaching.','Ako je preostali period pokriven dogovorenom pauzom, potvrđujem da neću nastaviti saradnju.'],
 ['Cancel now','Jetzt kündigen','Résilier maintenant','Otkaži sada'],
 ['Withdraw now','Jetzt widerrufen','Me rétracter maintenant','Odustani sada'],
 ['Your withdrawal has been received','Dein Widerruf ist eingegangen','Ta rétractation a été reçue','Tvoj odustanak je primljen'],
 ['Your cancellation has been received','Deine Kündigung ist eingegangen','Ta résiliation a été reçue','Tvoje otkazivanje je primljeno'],
 ['Your notice is recorded. Check your email for the receipt and any identity confirmation. You can download your receipt now.','Deine Mitteilung ist erfasst. Prüfe deine E-Mails auf den Beleg und eine mögliche Identitätsbestätigung. Du kannst den Beleg jetzt herunterladen.','Ta demande est enregistrée. Consulte tes e-mails pour le reçu et une éventuelle confirmation d’identité. Tu peux télécharger ton reçu maintenant.','Tvoje obaveštenje je zabeleženo. Proveri imejl za potvrdu prijema i eventualnu potvrdu identiteta. Potvrdu prijema možeš sada da preuzmeš.'],
 ['Download confirmation','Bestätigung herunterladen','Télécharger la confirmation','Preuzmi potvrdu'],
 ['Notice received','Mitteilung eingegangen','Demande reçue','Obaveštenje primljeno'],
 ['Your billing details','Deine Zahlungsdaten','Tes coordonnées de facturation','Tvoji podaci za naplatu'],
 ['Open secure billing portal','Sicheres Zahlungsportal öffnen','Ouvrir le portail de facturation sécurisé','Otvori bezbedni portal za naplatu'],
 ['Use the private billing link sent to you.','Verwende den privaten Zahlungslink, den du erhalten hast.','Utilise le lien privé de facturation qui t’a été envoyé.','Koristi privatni link za naplatu koji ti je poslat.'],
 ['Billing portal unavailable.','Zahlungsportal nicht verfügbar.','Portail de facturation indisponible.','Portal za naplatu nije dostupan.'],
 ['Update your payment and billing details, and view or download invoices securely through Stripe.','Ändere deine Zahlungs- und Rechnungsdaten und sieh Rechnungen sicher über Stripe ein oder lade sie herunter.','Modifie tes coordonnées de paiement et de facturation, puis consulte ou télécharge tes factures en toute sécurité via Stripe.','Ažuriraj podatke za plaćanje i naplatu i bezbedno pregledaj ili preuzmi račune putem Stripe-a.'],
 ['Request a coaching pause','Coaching-Pause anfragen','Demander une pause de coaching','Zatraži pauzu u saradnji'],
 ['Pause begins','Beginn der Pause','Début de la pause','Početak pauze'],
 ['Pause ends','Ende der Pause','Fin de la pause','Kraj pauze'],
 ['Additional details','Weitere Angaben','Précisions supplémentaires','Dodatni detalji'],
 ['Practical details or an existing agreement; no diagnosis is needed.','Praktische Angaben oder eine bestehende Vereinbarung; eine Diagnose ist nicht erforderlich.','Précisions pratiques ou accord existant ; aucun diagnostic n’est nécessaire.','Praktični detalji ili postojeći dogovor; dijagnoza nije potrebna.'],
 ['I would like to discuss an individual arrangement.','Ich möchte eine individuelle Regelung besprechen.','J’aimerais discuter d’un arrangement individuel.','Želim da razgovaram o posebnom dogovoru.'],
 ['Send pause request','Pausenanfrage senden','Envoyer la demande de pause','Pošalji zahtev za pauzu'],
 ['Your coaching pause','Deine Coaching-Pause','Ta pause de coaching','Tvoja pauza u saradnji'],
 ['Your request has been received','Deine Anfrage ist eingegangen','Ta demande a été reçue','Tvoj zahtev je primljen'],
 ['Milan will confirm the dates and any fee adjustment. A request alone does not pause coaching or change your billing dates.','Milan bestätigt die Termine und eine mögliche Gebührenanpassung. Die Anfrage allein pausiert das Coaching nicht und ändert deine Zahlungstermine nicht.','Milan confirmera les dates et tout ajustement de tarif. Une demande seule ne suspend pas le coaching et ne modifie pas tes dates de facturation.','Milan će potvrditi datume i eventualnu promenu naknade. Sam zahtev ne pauzira saradnju i ne menja datume naplate.'],
 ['Choose month','Monat wählen','Choisir un mois','Izaberi mesec'],
 ['Choose date','Datum wählen','Choisir une date','Izaberi datum'],
 ['Calendar year','Kalenderjahr','Année du calendrier','Kalendarska godina'],
 ['Previous month','Vorheriger Monat','Mois précédent','Prethodni mesec'],
 ['Next month','Nächster Monat','Mois suivant','Sledeći mesec'],
 ['Select','Auswählen','Sélectionner','Izaberi'],
 ['Choose a date, then select to confirm.','Wähle ein Datum und bestätige mit „Auswählen“.','Choisis une date, puis confirme avec « Sélectionner ».','Izaberi datum, pa potvrdi dugmetom „Izaberi“.'],
 ['Your coaching contract','Dein Coaching-Vertrag','Ton contrat de coaching','Tvoj ugovor o treningu'],
 ['Your onboarding questionnaire','Dein Eingangsfragebogen','Ton questionnaire initial','Tvoj početni upitnik'],
 ['Guardian approval','Zustimmung der Sorgeberechtigten','Accord du représentant légal','Saglasnost staratelja'],
 ['More information','Weitere Informationen','Plus d’informations','Više informacija'],
 ['Download','Herunterladen','Télécharger','Preuzmi'],
 ['Save','Speichern','Enregistrer','Sačuvaj'],
 ['Remove','Entfernen','Supprimer','Ukloni'],
 ['Your draft is saved on this device.','Dein Entwurf ist auf diesem Gerät gespeichert.','Ton brouillon est enregistré sur cet appareil.','Nacrt je sačuvan na ovom uređaju.'],
 ['Saving…','Wird gespeichert…','Enregistrement…','Čuvanje…'],
 ['Saved','Gespeichert','Enregistré','Sačuvano'],
 ['Submitting…','Wird gesendet…','Envoi…','Slanje…']
];
const index={en:0,de:1,fr:2,sr:3},lookup=new Map(onboardingRows.map(row=>[row[0],row]));
const reverse=new Map();for(const row of onboardingRows)for(const text of row)if(!reverse.has(text))reverse.set(text,row[0]);
export function onboardingText(text,language=getLanguage()){
 const raw=String(text??''),canonical=reverse.get(raw)||raw,row=lookup.get(canonical),at=index[normalizeLanguage(language)]??0;
 if(row)return row[at];
 const integer=canonical.match(/^Enter a whole number from (\d+) to (\d+)\.$/);if(integer)return ['Enter a whole number from '+integer[1]+' to '+integer[2]+'.','Gib eine ganze Zahl von '+integer[1]+' bis '+integer[2]+' ein.','Saisis un nombre entier de '+integer[1]+' à '+integer[2]+'.','Unesi ceo broj od '+integer[1]+' do '+integer[2]+'.'][at];
 const progress=canonical.match(/^(\d+) of (\d+)( · (.+))?$/);if(progress)return progress[1]+' '+['of','von','sur','od'][at]+' '+progress[2]+(progress[4]?' · '+onboardingText(progress[4],language):'');
 const rating=canonical.match(/^(\d+) out of 5$/);if(rating)return rating[1]+' '+['out of','von','sur','od'][at]+' 5';
 const verification=canonical.match(/^Confirm that (.+) is your WhatsApp number\.$/);if(verification)return ['Confirm that ','Bestätige, dass ','Confirme que ','Potvrdi da je '][at]+verification[1]+[' is your WhatsApp number.',' deine WhatsApp-Nummer ist.',' est ton numéro WhatsApp.',' tvoj WhatsApp broj.'][at];
 const ending=canonical.match(/^Your coaching contract ends on (.+)\. A confirmation is being sent to your registered email\.$/);if(ending)return ['Your coaching contract ends on ','Dein Coaching-Vertrag endet am ','Ton contrat de coaching se termine le ','Tvoj ugovor o treningu završava se '][at]+ending[1]+['. A confirmation is being sent to your registered email.','. Eine Bestätigung wird an deine registrierte E-Mail-Adresse gesendet.','. Une confirmation est envoyée à ton e-mail enregistré.','. Potvrda se šalje na registrovani imejl.'][at];
 const consent=canonical.match(/^I have read the proposed coaching contract and confidentiality terms and offer to enter into them\. If Milan accepts by email, I agree to pay (.+) from the agreed coaching start date, with coaching continuing until cancelled\.$/);if(consent)return [canonical,'Ich habe den vorgeschlagenen Coaching-Vertrag und die Vertraulichkeitsbedingungen gelesen und biete an, diese abzuschließen. Falls Milan per E-Mail annimmt, verpflichte ich mich, ab dem vereinbarten Coaching-Beginn '+consent[1].replace('30 days','30 Tage')+' zu zahlen; das Coaching läuft bis zur Kündigung weiter.','J’ai lu le projet de contrat de coaching et les clauses de confidentialité et propose de les conclure. Si Milan accepte par e-mail, je m’engage à payer '+consent[1].replace('30 days','30 jours')+' à partir de la date de début convenue, le coaching se poursuivant jusqu’à résiliation.','Pročitao sam predlog ugovora o treningu i odredbe o poverljivosti i nudim njihovo zaključenje. Ako Milan prihvati imejlom, pristajem da plaćam '+consent[1].replace('30 days','30 dana')+' od dogovorenog početka, a saradnja se nastavlja do otkazivanja.'][at];
 const support=canonical.match(/^Coaching through the app and WhatsApp, with a substantive response within (\d+) hours\.$/);if(support)return ['Coaching through the app and WhatsApp, with a substantive response within '+support[1]+' hours.','Coaching über die App und WhatsApp mit einer inhaltlichen Antwort innerhalb von '+support[1]+' Stunden.','Coaching via l’app et WhatsApp, avec une réponse de fond sous '+support[1]+' heures.','Podrška putem aplikacije i WhatsApp-a, sa sadržajnim odgovorom u roku od '+support[1]+' sati.'][at];
 const order=canonical.match(/^Order with obligation to pay — (.+)$/);if(order)return ['Order with obligation to pay — ','Zahlungspflichtig bestellen — ','Commander avec obligation de paiement — ','Poruči uz obavezu plaćanja — '][at]+order[1].replace('30 days',['30 days','30 Tage','30 jours','30 dana'][at]);
 const info=canonical.match(/^Information about (.+)$/);if(info)return ['Information about ','Informationen zu ','Informations sur ','Informacije o '][at]+onboardingText(info[1],language);
 const calendar=canonical.match(/^Open calendar for (.+)$/);if(calendar)return ['Open calendar for ','Kalender öffnen für ','Ouvrir le calendrier pour ','Otvori kalendar za '][at]+onboardingText(calendar[1],language);
 return raw;
}
const linkSources=new WeakMap();
export function updateOnboardingLinks(root,language=getLanguage()){for(const link of root.querySelectorAll('a[href]')){const raw=link.getAttribute('href');if(!raw||raw.startsWith('#')||link.hasAttribute('download'))continue;const old=linkSources.get(link),source=old&&raw===old.last?old.source:raw,last=languageHref(source,language);linkSources.set(link,{source,last});if(raw!==last)link.setAttribute('href',last);}}
const protectedContent='script,style,noscript,textarea,input,pre,[contenteditable],[data-preserve-language],[data-contract-template],[data-contract-text],.clause,.provider-line,.legal-body,.download-row>span,.referral-full-terms p,#review-answers dd,[data-reviewer-ui]';
export function installOnboardingI18n(root,{lifecycle}={}){
 const document=root.ownerDocument||root,win=document.defaultView,texts=new WeakMap(),attrs=new WeakMap();let scheduled=false,stopped=false,titleMemory=null;
 const blocked=node=>!node||node.closest(protectedContent)||document.body?.dataset.document==='questionnaire';
 function refresh(){scheduled=false;if(stopped||!root.isConnected&&root!==document)return;const language=getLanguage();const rawTitle=document.title,sourceTitle=titleMemory&&rawTitle===titleMemory.last?titleMemory.source:rawTitle,titleParts=sourceTitle.match(/^(.*?)(\s+[|·]\s+Milan Grubor.*)$/),lastTitle=titleParts?onboardingText(titleParts[1],language)+titleParts[2]:onboardingText(sourceTitle,language);titleMemory={source:sourceTitle,last:lastTitle};if(rawTitle!==lastTitle)document.title=lastTitle;updateOnboardingLinks(root,language);if(document.body?.dataset.document==='questionnaire')return;const walker=document.createTreeWalker(root,win.NodeFilter.SHOW_TEXT);let node;
  while(node=walker.nextNode()){if(blocked(node.parentElement)||!node.nodeValue.trim())continue;const raw=node.nodeValue,old=texts.get(node),source=old&&raw===old.last?old.source:raw,parts=source.match(/^(\s*)([\s\S]*?)(\s*)$/),last=parts[1]+onboardingText(parts[2],language)+parts[3];texts.set(node,{source,last});if(raw!==last)node.nodeValue=last;}
  for(const node of root.querySelectorAll('[aria-label],[placeholder],[title]')){if(node.closest('script,style,pre,[data-preserve-language],[data-contract-template],[data-contract-text],.clause,.legal-body')||node.closest('textarea')&&node!==node.closest('textarea'))continue;const memory=attrs.get(node)||{};
   for(const name of ['aria-label','placeholder','title']){const raw=node.getAttribute(name);if(raw===null)continue;const old=memory[name],source=old&&raw===old.last?old.source:raw,last=onboardingText(source,language);memory[name]={source,last};if(raw!==last)node.setAttribute(name,last);}attrs.set(node,memory);}
 }
 const schedule=()=>{if(!scheduled&&!stopped){scheduled=true;queueMicrotask(refresh);}};
 const observer=new win.MutationObserver(schedule);observer.observe(root,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['aria-label','placeholder','title']});
 const sync=event=>{const language=event?.detail?.language||getLanguage();for(const select of root.querySelectorAll('#language,#document-language,[data-onboarding-language]'))select.value=language;for(const input of root.querySelectorAll('[data-country-input]'))if(input.dataset.countryCode&&exactCountry(input.value)?.code===input.dataset.countryCode)input.value=countryLabel(input.dataset.countryCode,language);schedule();};win.addEventListener('mg:languagechange',sync);sync();refresh();
 const cleanup=()=>{stopped=true;observer.disconnect();win.removeEventListener('mg:languagechange',sync);};if(lifecycle)lifecycle.listen(win,'pagehide',cleanup,{once:true});return {refresh,cleanup};
}
export function bindOnboardingLanguage(select,{lifecycle,onChange}={}){
 if(!select)return;select.replaceChildren();for(const [code,label]of [['en','English'],['de','Deutsch'],['fr','Français'],['sr','Srpski']]){const option=select.ownerDocument.createElement('option');option.value=code;option.textContent=label;select.append(option);}select.value=getLanguage();const updateLabel=language=>{const label=select.closest('label')?.querySelector('.sr-only');if(label)label.textContent=onboardingText('Interface language',language);};updateLabel(getLanguage());
 const listen=lifecycle?.listen||((target,...args)=>target.addEventListener(...args));listen(select,'change',()=>{setLanguage(select.value);onChange?.(select.value);});listen(select.ownerDocument.defaultView,'mg:languagechange',event=>{select.value=event.detail.language;updateLabel(event.detail.language);});
}
