import {getLanguage,normalizeLanguage} from './core.js';
export const statusRows = {
 "invalid": ["Invalid", "Ungültig", "Non valide", "Nevažeće"],
 "new": [
  "New",
  "Neu",
  "Nouveau",
  "Novo"
 ],
 "contacted": [
  "Contacted",
  "Kontaktiert",
  "Contacté",
  "Kontaktirano"
 ],
 "replied": [
  "Replied",
  "Beantwortet",
  "Répondu",
  "Odgovoreno"
 ],
 "archived": [
  "Archived",
  "Archiviert",
  "Archivé",
  "Arhivirano"
 ],
 "confirmed": [
  "Confirmed",
  "Bestätigt",
  "Confirmé",
  "Potvrđeno"
 ],
 "pending": [
  "Pending",
  "Ausstehend",
  "En attente",
  "Na čekanju"
 ],
 "cancelled": [
  "Cancelled",
  "Abgesagt",
  "Annulé",
  "Otkazano"
 ],
 "expired": [
  "Expired",
  "Abgelaufen",
  "Expiré",
  "Isteklo"
 ],
 "revoked": [
  "Revoked",
  "Widerrufen",
  "Révoqué",
  "Opozvano"
 ],
 "not_sent": [
  "Not sent",
  "Nicht gesendet",
  "Non envoyé",
  "Nije poslato"
 ],
 "complete": [
  "Completed",
  "Erledigt",
  "Terminé",
  "Završeno"
 ],
 "completed": [
  "Completed",
  "Erledigt",
  "Terminé",
  "Završeno"
 ],
 "active": [
  "Active",
  "Aktiv",
  "Actif",
  "Aktivan"
 ],
 "left": [
  "Left",
  "Beendet",
  "Parti",
  "Završio"
 ],
 "onboarding": [
  "Onboarding",
  "Einstieg",
  "Démarrage",
  "Početak saradnje"
 ],
 "email": [
  "Email",
  "E-Mail",
  "E-mail",
  "Mejl"
 ],
 "whatsapp": [
  "WhatsApp",
  "WhatsApp",
  "WhatsApp",
  "WhatsApp"
 ],
 "whatsapp_manual": [
  "Manual WhatsApp",
  "Manuelles WhatsApp",
  "WhatsApp manuel",
  "Ručni WhatsApp"
 ],
 "bank_transfer": [
  "Bank transfer",
  "Überweisung",
  "Virement bancaire",
  "Uplata na račun"
 ],
 "sepa_debit": [
  "SEPA Direct Debit",
  "SEPA-Lastschrift",
  "Prélèvement SEPA",
  "SEPA direktno zaduženje"
 ],
 "card": [
  "Card",
  "Karte",
  "Carte",
  "Kartica"
 ],
 "open": [
  "Open",
  "Offen",
  "Ouvert",
  "Otvoreno"
 ],
 "paid": [
  "Paid",
  "Bezahlt",
  "Payé",
  "Plaćeno"
 ],
 "draft": [
  "Draft",
  "Entwurf",
  "Brouillon",
  "Nacrt"
 ],
 "unpaid": [
  "Unpaid",
  "Unbezahlt",
  "Impayé",
  "Neplaćeno"
 ],
 "past_due": [
  "Overdue",
  "Überfällig",
  "En retard",
  "Kasni"
 ],
 "processing": [
  "Processing",
  "Wird verarbeitet",
  "En cours de traitement",
  "Obrađuje se"
 ],
 "not_required": [
  "Not required",
  "Nicht erforderlich",
  "Non requis",
  "Nije potrebno"
 ],
 "unverified": [
  "Unverified",
  "Unbestätigt",
  "Non vérifié",
  "Nepotvrđeno"
 ],
 "scheduled": [
  "Scheduled",
  "Geplant",
  "Prévu",
  "Zakazano"
 ],
 "cancelled_by_client": [
  "Cancelled",
  "Abgesagt",
  "Annulé",
  "Otkazano"
 ],
 "canceled": [
  "Cancelled",
  "Abgesagt",
  "Annulé",
  "Otkazano"
 ],
 "trialing": [
  "Trial",
  "Probephase",
  "Essai",
  "Probni period"
 ],
 "paused": [
  "Paused",
  "Pausiert",
  "En pause",
  "Pauzirano"
 ],
 "succeeded": [
  "Succeeded",
  "Erfolgreich",
  "Réussi",
  "Uspelo"
 ],
 "failed": [
  "Failed",
  "Fehlgeschlagen",
  "Échoué",
  "Neuspešno"
 ],
 "payment_failed": [
  "Payment failed",
  "Zahlung fehlgeschlagen",
  "Échec du paiement",
  "Plaćanje nije uspelo"
 ],
 "uncollectible": [
  "Uncollectible",
  "Uneinbringlich",
  "Irrécouvrable",
  "Nenaplativo"
 ],
 "void": [
  "Void",
  "Storniert",
  "Annulé",
  "Stornirano"
 ],
 "incomplete": [
  "Incomplete",
  "Unvollständig",
  "Incomplet",
  "Nepotpuno"
 ],
 "incomplete_expired": [
  "Expired setup",
  "Einrichtung abgelaufen",
  "Configuration expirée",
  "Podešavanje je isteklo"
 ],
 "refunded": [
  "Refunded",
  "Erstattet",
  "Remboursé",
  "Vraćeno"
 ],
 "disputed": [
  "Disputed",
  "Angefochten",
  "Contesté",
  "Osporeno"
 ],
 "sent": [
  "Sent",
  "Gesendet",
  "Envoyé",
  "Poslato"
 ],
 "done": [
  "Done",
  "Erledigt",
  "Terminé",
  "Završeno"
 ],
 "skipped": [
  "Skipped",
  "Übersprungen",
  "Passé",
  "Preskočeno"
 ]
};
Object.assign(statusRows,{approved:['Approved','Freigegeben','Accepté','Odobreno'],pending:['Pending','Ausstehend','En attente','Na čekanju'],declined:['Declined','Abgelehnt','Refusé','Odbijeno'],recorded:['Recorded','Erfasst','Enregistré','Zabeleženo'],undone:['Undone','Rückgängig gemacht','Annulé','Poništeno']});
export function statusText(code,language=getLanguage()){const source=typeof code==='string'?code:'';return Object.hasOwn(statusRows,source)?statusRows[source][['en','de','fr','sr'].indexOf(normalizeLanguage(language))]:source.replaceAll('_',' ');}
