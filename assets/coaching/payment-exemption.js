export const PAYMENT_EXEMPTION_LABEL = 'payment_exempt';

const copy = {
 en: {
  label:'Payment exempt',title:'Payment exemption',add:'Add label',remove:'Remove label',retry:'Finish applying label',
  enabled:'This account is free while the label is active. Onboarding and renewals are included. No payment method is needed.',
  pending:'The exemption is being applied. Payment setup is blocked until the existing billing has been stopped.',
  applyTitle:'Add “Payment exempt”?',
  applyBody:'This stops future automatic collections for this account and makes onboarding and renewals free. Existing payments and invoice history stay recorded. An unsettled invoice or payment must be reviewed first.',
  removeTitle:'Remove “Payment exempt”?',
  removeBody:'Free periods will stay free. A new payment authorisation is needed before collections can start again.',
  apply:'Add label',added:'Payment exemption applied.',removed:'Payment exemption removed.',
  contractNotice:'This account is exempt from payment, including onboarding and renewals, while the exemption is active. The prices below are the standard terms. No fees accrue during the exemption, and removing it does not authorise a payment or backdated collection.',
  accept:'I accept the coaching agreement with the payment exemption described above.',
  submit:'Send my coaching offer — no payment required',
  noPayment:'No payment required',openApp:'Open the app',setupRequired:'The exemption has ended. Contact Milan to agree the next steps before setting up payments.',
  changed:'The payment exemption changed. Reload this page before continuing.',
  unsettled:'Review the outstanding invoice or payment in progress before applying this label.'
 },
 de: {
  label:'Zahlungsbefreit',title:'Zahlungsbefreiung',add:'Etikett hinzufügen',remove:'Etikett entfernen',retry:'Etikett fertig anwenden',
  enabled:'Solange das Etikett aktiv ist, ist dieses Konto kostenlos. Das gilt auch für das Onboarding und die Verlängerungen. Eine Zahlungsmethode ist nicht nötig.',
  pending:'Die Zahlungsbefreiung wird eingerichtet. Bis die bisherige Abrechnung gestoppt ist, können keine Zahlungen eingerichtet werden.',
  applyTitle:'„Zahlungsbefreit“ hinzufügen?',
  applyBody:'Damit werden künftige automatische Abbuchungen für dieses Konto gestoppt. Onboarding und Verlängerungen sind kostenlos. Bisherige Zahlungen und Rechnungen bleiben erhalten. Offene Rechnungen oder laufende Zahlungen müssen zuerst geprüft werden.',
  removeTitle:'„Zahlungsbefreit“ entfernen?',
  removeBody:'Kostenlose Zeiträume bleiben kostenlos. Bevor wieder abgebucht werden kann, ist eine neue Zahlungsfreigabe nötig.',
  apply:'Etikett hinzufügen',added:'Zahlungsbefreiung aktiviert.',removed:'Zahlungsbefreiung entfernt.',
  contractNotice:'Dieses Konto ist von Zahlungen befreit, einschließlich Onboarding und Verlängerungen, solange die Befreiung aktiv ist. Die Preise unten sind die regulären Konditionen. Während der Befreiung fallen keine Gebühren an. Das Entfernen erlaubt weder eine Zahlung noch eine nachträgliche Abbuchung.',
  accept:'Ich akzeptiere den Coaching-Vertrag mit der oben beschriebenen Zahlungsbefreiung.',
  submit:'Coaching-Angebot senden — keine Zahlung nötig',
  noPayment:'Keine Zahlung nötig',openApp:'App öffnen',setupRequired:'Die Zahlungsbefreiung ist beendet. Besprich mit Milan die nächsten Schritte, bevor du Zahlungen einrichtest.',
  changed:'Die Zahlungsbefreiung hat sich geändert. Lade die Seite neu, bevor du fortfährst.',
  unsettled:'Prüfe zuerst die offene Rechnung oder die laufende Zahlung, bevor du das Etikett hinzufügst.'
 },
 fr: {
  label:'Exempté de paiement',title:'Exemption de paiement',add:'Ajouter l’étiquette',remove:'Retirer l’étiquette',retry:'Terminer l’application',
  enabled:'Ce compte est gratuit tant que l’étiquette est active, y compris les frais de démarrage et les renouvellements. Aucun moyen de paiement n’est nécessaire.',
  pending:'L’exemption est en cours d’application. Le paiement reste bloqué jusqu’à l’arrêt de la facturation existante.',
  applyTitle:'Ajouter « Exempté de paiement » ?',
  applyBody:'Les prochains prélèvements automatiques de ce compte seront arrêtés. Les frais de démarrage et les renouvellements seront gratuits. Les paiements et factures existants resteront enregistrés. Une facture impayée ou un paiement en cours doit d’abord être vérifié.',
  removeTitle:'Retirer « Exempté de paiement » ?',
  removeBody:'Les périodes gratuites resteront gratuites. Une nouvelle autorisation de paiement sera nécessaire avant tout nouveau prélèvement.',
  apply:'Ajouter l’étiquette',added:'Exemption de paiement activée.',removed:'Exemption de paiement retirée.',
  contractNotice:'Ce compte est exempté de paiement, y compris les frais de démarrage et les renouvellements, tant que l’exemption est active. Les prix ci-dessous sont les conditions habituelles. Aucun frais ne s’accumule pendant l’exemption. Son retrait n’autorise ni un paiement ni un prélèvement rétroactif.',
  accept:'J’accepte le contrat de coaching avec l’exemption de paiement décrite ci-dessus.',
  submit:'Envoyer ma demande de coaching — aucun paiement requis',
  noPayment:'Aucun paiement requis',openApp:'Ouvrir l’app',setupRequired:'L’exemption est terminée. Contacte Milan pour convenir de la suite avant de configurer les paiements.',
  changed:'L’exemption de paiement a changé. Recharge cette page avant de continuer.',
  unsettled:'Vérifie d’abord la facture impayée ou le paiement en cours avant d’ajouter cette étiquette.'
 },
 sr: {
  label:'Bez plaćanja',title:'Oslobađanje od plaćanja',add:'Dodaj oznaku',remove:'Ukloni oznaku',retry:'Dovrši primenu oznake',
  enabled:'Dok je oznaka aktivna, ovaj nalog je besplatan. To važi i za početno uvođenje i za produženja. Ne treba ti način plaćanja.',
  pending:'Oslobađanje od plaćanja je u toku. Plaćanje ne može da se podesi dok se postojeća naplata ne zaustavi.',
  applyTitle:'Dodaj oznaku „Bez plaćanja“?',
  applyBody:'Time se zaustavljaju buduće automatske naplate za ovaj nalog. Početno uvođenje i produženja su besplatni. Dosadašnje uplate i računi ostaju sačuvani. Neplaćene račune ili uplate u obradi treba prvo proveriti.',
  removeTitle:'Ukloni oznaku „Bez plaćanja“?',
  removeBody:'Besplatni periodi ostaju besplatni. Za nove naplate potrebna je nova saglasnost za plaćanje.',
  apply:'Dodaj oznaku',added:'Oslobađanje od plaćanja je uključeno.',removed:'Oslobađanje od plaćanja je uklonjeno.',
  contractNotice:'Ovaj nalog je oslobođen plaćanja, uključujući početno uvođenje i produženja, dok je oslobađanje aktivno. Cene ispod su redovni uslovi. Tokom oslobađanja nema naknada. Uklanjanje oznake ne daje dozvolu za naplatu ni za naknadnu naplatu besplatnih perioda.',
  accept:'Prihvatam ugovor o coachingu uz oslobađanje od plaćanja opisano iznad.',
  submit:'Pošalji ponudu za coaching — bez plaćanja',
  noPayment:'Nije potrebno plaćanje',openApp:'Otvori aplikaciju',setupRequired:'Oslobađanje od plaćanja je završeno. Javi se Milanu da se dogovorite o nastavku pre podešavanja plaćanja.',
  changed:'Oslobađanje od plaćanja je promenjeno. Osveži stranicu pre nego što nastaviš.',
  unsettled:'Prvo proveri neplaćeni račun ili uplatu koja je u obradi, pa dodaj oznaku.'
 }
};
export const paymentExemptionCopy = language => copy[language] || copy.en;
