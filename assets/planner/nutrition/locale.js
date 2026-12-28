import {nutritionAuditRows} from './audit-copy.js';
import {uxTranslationRows} from '../../i18n/ux-copy.js';
import {getLanguage,normalizeLanguage} from '../../i18n/core.js';
import {additionalAppRows} from './additional-copy.js';
import {errorText} from '../../i18n/error-locale.js';

// Only source-owned interface strings are passed to this function. User notes,
// plan names, food names and ingredient data are deliberately left untouched.
export const nutritionTranslations=[
 ['{value} kcal remaining','{value} kcal übrig','{value} kcal restantes','Preostalo {value} kcal'],
 ['{value} kcal over','{value} kcal über dem Ziel','{value} kcal au-dessus de l’objectif','{value} kcal iznad cilja'],
 ["Try again","Erneut versuchen","Réessayer","Pokušaj ponovo"],
 [
  "Nutrition",
  "Ernährung",
  "Nutrition",
  "Ishrana"
 ],
 [
  "Food diary",
  "Ernährungstagebuch",
  "Journal alimentaire",
  "Dnevnik ishrane"
 ],
 [
  "Meal plan",
  "Ernährungsplan",
  "Plan alimentaire",
  "Plan ishrane"
 ],
 [
  "Coach meal plan",
  "Ernährungsplan des Coaches",
  "Plan alimentaire du coach",
  "Plan ishrane trenera"
 ],
 [
  "Coach plan",
  "Coach-Plan",
  "Plan du coach",
  "Plan trenera"
 ],
 [
  "Coach plans",
  "Coach-Pläne",
  "Plans du coach",
  "Planovi trenera"
 ],
 [
  "Personal plan",
  "Persönlicher Plan",
  "Plan personnel",
  "Lični plan"
 ],
 [
  "Personal plans",
  "Persönliche Pläne",
  "Plans personnels",
  "Lični planovi"
 ],
 [
  "No meal plan",
  "Kein Ernährungsplan",
  "Aucun plan alimentaire",
  "Bez plana ishrane"
 ],
 [
  "Personal meal plans",
  "Persönliche Ernährungspläne",
  "Plans alimentaires personnels",
  "Lični planovi ishrane"
 ],
 [
  "Personal meal plan saved",
  "Persönlicher Ernährungsplan gespeichert",
  "Plan alimentaire personnel enregistré",
  "Lični plan ishrane sačuvan"
 ],
 [
  "Save as personal meal plan",
  "Als persönlichen Ernährungsplan speichern",
  "Enregistrer comme plan personnel",
  "Sačuvaj kao lični plan ishrane"
 ],
 [
  "New personal plan",
  "Neuer persönlicher Plan",
  "Nouveau plan personnel",
  "Novi lični plan"
 ],
 [
  "+ New personal plan",
  "+ Neuer persönlicher Plan",
  "+ Nouveau plan personnel",
  "+ Novi lični plan"
 ],
 [
  "Manage personal plans",
  "Persönliche Pläne verwalten",
  "Gérer les plans personnels",
  "Upravljaj ličnim planovima"
 ],
 [
  "My meal plan",
  "Mein Ernährungsplan",
  "Mon plan alimentaire",
  "Moj plan ishrane"
 ],
 [
  "Plan name",
  "Planname",
  "Nom du plan",
  "Naziv plana"
 ],
 [
  "Rename plan",
  "Plan umbenennen",
  "Renommer le plan",
  "Preimenuj plan"
 ],
 [
  "Duplicate plan",
  "Plan duplizieren",
  "Dupliquer le plan",
  "Dupliraj plan"
 ],
 [
  "Delete plan",
  "Plan löschen",
  "Supprimer le plan",
  "Obriši plan"
 ],
 [
  "Delete personal plan",
  "Persönlichen Plan löschen",
  "Supprimer le plan personnel",
  "Obriši lični plan"
 ],
 [
  " (copy)",
  " (Kopie)",
  " (copie)",
  " (kopija)"
 ],
 [
  "Delete ",
  "Löschen: ",
  "Supprimer : ",
  "Obriši: "
 ],
 [
  "? Saved diary days keep their contents.",
  "? Gespeicherte Tage behalten ihre Inhalte.",
  " ? Les journées enregistrées conservent leur contenu.",
  "? Sačuvani dani zadržavaju svoj sadržaj."
 ],
 [
  "Day templates",
  "Tagesvorlagen",
  "Modèles de journée",
  "Šabloni dana"
 ],
 [
  "Day template",
  "Tagesvorlage",
  "Modèle de journée",
  "Šablon dana"
 ],
 [
  "Day name",
  "Tagesname",
  "Nom de la journée",
  "Naziv dana"
 ],
 [
  "Rename day template",
  "Tagesvorlage umbenennen",
  "Renommer le modèle de journée",
  "Preimenuj šablon dana"
 ],
 [
  "Duplicate day template",
  "Tagesvorlage duplizieren",
  "Dupliquer le modèle de journée",
  "Dupliraj šablon dana"
 ],
 [
  "Delete day template",
  "Tagesvorlage löschen",
  "Supprimer le modèle de journée",
  "Obriši šablon dana"
 ],
 [
  "Save day template",
  "Tagesvorlage speichern",
  "Enregistrer le modèle de journée",
  "Sačuvaj šablon dana"
 ],
 [
  "Day template saved",
  "Tagesvorlage gespeichert",
  "Modèle de journée enregistré",
  "Šablon dana sačuvan"
 ],
 [
  "+ Save selected diary day here",
  "+ Ausgewählten Tag hier speichern",
  "+ Enregistrer ici la journée choisie",
  "+ Sačuvaj izabrani dan ovde"
 ],
 [
  "Past meal plans",
  "Frühere Ernährungspläne",
  "Anciens plans alimentaires",
  "Prethodni planovi ishrane"
 ],
 [
  "Restore day’s meal plan",
  "Ernährungsplan des Tages wiederherstellen",
  "Restaurer le plan de la journée",
  "Vrati plan ishrane za taj dan"
 ],
 [
  "Replace the meals for this day with its assigned original meal plan?",
  "Mahlzeiten dieses Tages durch den zugewiesenen ursprünglichen Plan ersetzen?",
  "Remplacer les repas de cette journée par le plan initial qui lui était attribué ?",
  "Zameni obroke ovog dana prvobitno dodeljenim planom ishrane?"
 ],
 [
  "Replace this day’s meals?",
  "Mahlzeiten dieses Tages ersetzen?",
  "Remplacer les repas de cette journée ?",
  "Zameni obroke ovog dana?"
 ],
 [
  "Apply ",
  "Anwenden: ",
  "Appliquer ",
  "Primeni "
 ],
 [
  " to ",
  " auf ",
  " à ",
  " na "
 ],
 [
  "? This replaces the meals saved for that day.",
  "? Dadurch werden die gespeicherten Mahlzeiten dieses Tages ersetzt.",
  " ? Les repas enregistrés pour cette journée seront remplacés.",
  "? Ovim se zamenjuju obroci sačuvani za taj dan."
 ],
 [
  "Clear day",
  "Tag leeren",
  "Vider la journée",
  "Obriši dan"
 ],
 [
  "Remove the meals for ",
  "Mahlzeiten entfernen für ",
  "Supprimer les repas du ",
  "Ukloni obroke za "
 ],
 [
  "Day cleared",
  "Tag geleert",
  "Journée vidée",
  "Dan obrisan"
 ],
 [
  "Use ",
  "Verwenden: ",
  "Utiliser ",
  "Koristi "
 ],
 [
  "for selected day",
  "für den ausgewählten Tag",
  "pour la journée choisie",
  "za izabrani dan"
 ],
 [
  "Today",
  "Heute",
  "Aujourd’hui",
  "Danas"
 ],
 [
  "Today ▦",
  "Heute ▦",
  "Aujourd’hui ▦",
  "Danas ▦"
 ],
 [
  "Day",
  "Tag",
  "Journée",
  "Dan"
 ],
 [
  "Select day",
  "Tag auswählen",
  "Choisir une journée",
  "Izaberi dan"
 ],
 [
  "Select date",
  "Datum auswählen",
  "Choisir une date",
  "Izaberi datum"
 ],
 [
  "Previous day",
  "Vorheriger Tag",
  "Jour précédent",
  "Prethodni dan"
 ],
 [
  "Next day",
  "Nächster Tag",
  "Jour suivant",
  "Sledeći dan"
 ],
 [
  "Previous month",
  "Vorheriger Monat",
  "Mois précédent",
  "Prethodni mesec"
 ],
 [
  "Next month",
  "Nächster Monat",
  "Mois suivant",
  "Sledeći mesec"
 ],
 [
  "Current month",
  "Aktueller Monat",
  "Mois actuel",
  "Trenutni mesec"
 ],
 [
  "Select a day",
  "Tag auswählen",
  "Choisir une journée",
  "Izaberi dan"
 ],
 [
  "Open day",
  "Tag öffnen",
  "Ouvrir la journée",
  "Otvori dan"
 ],
 [
  "Open month",
  "Monat öffnen",
  "Ouvrir le mois",
  "Otvori mesec"
 ],
 [
  "Nutritional History",
  "Ernährungsverlauf",
  "Historique alimentaire",
  "Istorija ishrane"
 ],
 [
  "History metric",
  "Verlaufskennzahl",
  "Indicateur de l’historique",
  "Pokazatelj istorije"
 ],
 [
  "Calendar metric",
  "Kalenderkennzahl",
  "Indicateur du calendrier",
  "Pokazatelj kalendara"
 ],
 [
  "Monthly totals",
  "Monatssummen",
  "Totaux mensuels",
  "Mesečni zbirovi"
 ],
 [
  " days logged",
  " Tage erfasst",
  " jours enregistrés",
  " dana uneto"
 ],
 [
  "Lower",
  "Niedriger",
  "Plus bas",
  "Niže"
 ],
 [
  "Higher",
  "Höher",
  "Plus élevé",
  "Više"
 ],
 [
  "Open calendar",
  "Kalender öffnen",
  "Ouvrir le calendrier",
  "Otvori kalendar"
 ],
 [
  "Select range",
  "Zeitraum auswählen",
  "Choisir une période",
  "Izaberi period"
 ],
 [
  "Selected range",
  "Ausgewählter Zeitraum",
  "Période choisie",
  "Izabrani period"
 ],
 [
  "Decrease duration",
  "Dauer verkürzen",
  "Réduire la durée",
  "Smanji trajanje"
 ],
 [
  "Increase duration",
  "Dauer verlängern",
  "Augmenter la durée",
  "Povećaj trajanje"
 ],
 [
  "Meals",
  "Mahlzeiten",
  "Repas",
  "Obroci"
 ],
 [
  "Ingredients",
  "Zutaten",
  "Ingrédients",
  "Sastojci"
 ],
 [
  "Meal name",
  "Mahlzeitname",
  "Nom du repas",
  "Naziv obroka"
 ],
 [
  "New meal",
  "Neue Mahlzeit",
  "Nouveau repas",
  "Novi obrok"
 ],
 [
  "New Meal",
  "Neue Mahlzeit",
  "Nouveau repas",
  "Novi obrok"
 ],
 [
  "+ New meal",
  "+ Neue Mahlzeit",
  "+ Nouveau repas",
  "+ Novi obrok"
 ],
 [
  "Add meal",
  "Mahlzeit hinzufügen",
  "Ajouter un repas",
  "Dodaj obrok"
 ],
 [
  "+ Add meal",
  "+ Mahlzeit hinzufügen",
  "+ Ajouter un repas",
  "+ Dodaj obrok"
 ],
 [
  "Rename meal",
  "Mahlzeit umbenennen",
  "Renommer le repas",
  "Preimenuj obrok"
 ],
 [
  "Copy meal",
  "Mahlzeit kopieren",
  "Copier le repas",
  "Kopiraj obrok"
 ],
 [
  "Duplicate meal",
  "Mahlzeit duplizieren",
  "Dupliquer le repas",
  "Dupliraj obrok"
 ],
 [
  "Remove meal",
  "Mahlzeit entfernen",
  "Supprimer le repas",
  "Ukloni obrok"
 ],
 [
  "Meal removed",
  "Mahlzeit entfernt",
  "Repas supprimé",
  "Obrok uklonjen"
 ],
 [
  "Meal actions",
  "Mahlzeitaktionen",
  "Actions du repas",
  "Opcije obroka"
 ],
 [
  "Meal options",
  "Mahlzeitoptionen",
  "Options du repas",
  "Opcije obroka"
 ],
 [
  "Remove this meal from this editable copy?",
  "Diese Mahlzeit aus dieser bearbeitbaren Kopie entfernen?",
  "Supprimer ce repas de cette copie modifiable ?",
  "Ukloni ovaj obrok iz ove kopije koju možeš da menjaš?"
 ],
 [
  "Rearrange",
  "Neu anordnen",
  "Réorganiser",
  "Promeni redosled"
 ],
 [
  "Move earlier",
  "Nach vorne verschieben",
  "Déplacer avant",
  "Pomeri ranije"
 ],
 [
  "Move later",
  "Nach hinten verschieben",
  "Déplacer après",
  "Pomeri kasnije"
 ],
 [
  "Actions for ",
  "Aktionen für ",
  "Actions pour ",
  "Opcije za "
 ],
 [
  "Preparation",
  "Zubereitung",
  "Préparation",
  "Priprema"
 ],
 [
  "Meal notes",
  "Mahlzeitnotizen",
  "Notes du repas",
  "Beleške o obroku"
 ],
 [
  "Cooking instructions",
  "Zubereitungshinweise",
  "Consignes de préparation",
  "Uputstva za pripremu"
 ],
 [
  "Preparation & instructions",
  "Zubereitung & Hinweise",
  "Préparation et consignes",
  "Priprema i uputstva"
 ],
 [
  "Notes",
  "Notizen",
  "Notes",
  "Beleške"
 ],
 [
  "Note",
  "Notiz",
  "Note",
  "Beleška"
 ],
 [
  "Your note",
  "Deine Notiz",
  "Ta note",
  "Tvoja beleška"
 ],
 [
  "Coach note",
  "Coach-Notiz",
  "Note du coach",
  "Beleška trenera"
 ],
 [
  "Client note",
  "Kundennotiz",
  "Note du client",
  "Beleška klijenta"
 ],
 [
  "Coach note: ",
  "Coach-Notiz: ",
  "Note du coach : ",
  "Beleška trenera: "
 ],
 [
  "Client note: ",
  "Kundennotiz: ",
  "Note du client : ",
  "Beleška klijenta: "
 ],
 [
  "Ingredient has notes",
  "Zutat hat Notizen",
  "Cet ingrédient a des notes",
  "Sastojak ima beleške"
 ],
 [
  "Edit coach note",
  "Coach-Notiz bearbeiten",
  "Modifier la note du coach",
  "Izmeni belešku trenera"
 ],
 [
  "Edit your note",
  "Deine Notiz bearbeiten",
  "Modifier ta note",
  "Izmeni svoju belešku"
 ],
 [
  "Meal note",
  "Mahlzeitnotiz",
  "Note du repas",
  "Beleška o obroku"
 ],
 [
  "Edit notes",
  "Notizen bearbeiten",
  "Modifier les notes",
  "Izmeni beleške"
 ],
 [
  "Updated notes",
  "Aktualisierte Notizen",
  "Notes mises à jour",
  "Ažurirane beleške"
 ],
 [
  "Modified by you",
  "Von dir geändert",
  "Modifié par toi",
  "Tvoje izmene"
 ],
 [
  "View coach’s original",
  "Original des Coaches ansehen",
  "Voir l’original du coach",
  "Pogledaj original trenera"
 ],
 [
  "Coach’s original",
  "Original des Coaches",
  "Original du coach",
  "Original trenera"
 ],
 [
  "Restore coach’s original",
  "Original des Coaches wiederherstellen",
  "Restaurer l’original du coach",
  "Vrati original trenera"
 ],
 [
  "Food name",
  "Lebensmittelname",
  "Nom de l’aliment",
  "Naziv namirnice"
 ],
 [
  "Foods",
  "Lebensmittel",
  "Aliments",
  "Namirnice"
 ],
 [
  "All foods",
  "Alle Lebensmittel",
  "Tous les aliments",
  "Sve namirnice"
 ],
 [
  "My foods",
  "Meine Lebensmittel",
  "Mes aliments",
  "Moje namirnice"
 ],
 [
  "Search foods",
  "Lebensmittel suchen",
  "Rechercher des aliments",
  "Pretraži namirnice"
 ],
 [
  "Search foods…",
  "Lebensmittel suchen…",
  "Rechercher des aliments…",
  "Pretraži namirnice…"
 ],
 [
  "No foods found.",
  "Keine Lebensmittel gefunden.",
  "Aucun aliment trouvé.",
  "Nema pronađenih namirnica."
 ],
 [
  "Search by food name.",
  "Nach Lebensmittelnamen suchen.",
  "Recherche par nom d’aliment.",
  "Pretraži po nazivu namirnice."
 ],
 [
  "Search results",
  "Suchergebnisse",
  "Résultats de recherche",
  "Rezultati pretrage"
 ],
 [
  "Add food",
  "Lebensmittel hinzufügen",
  "Ajouter un aliment",
  "Dodaj namirnicu"
 ],
 [
  "+ Add food",
  "+ Lebensmittel hinzufügen",
  "+ Ajouter un aliment",
  "+ Dodaj namirnicu"
 ],
 [
  "Edit food",
  "Lebensmittel bearbeiten",
  "Modifier l’aliment",
  "Izmeni namirnicu"
 ],
 [
  "Delete food",
  "Lebensmittel löschen",
  "Supprimer l’aliment",
  "Obriši namirnicu"
 ],
 [
  "Create food",
  "Lebensmittel erstellen",
  "Créer un aliment",
  "Napravi namirnicu"
 ],
 [
  "+ Create food",
  "+ Lebensmittel erstellen",
  "+ Créer un aliment",
  "+ Napravi namirnicu"
 ],
 [
  "Save food",
  "Lebensmittel speichern",
  "Enregistrer l’aliment",
  "Sačuvaj namirnicu"
 ],
 [
  "Food added",
  "Lebensmittel hinzugefügt",
  "Aliment ajouté",
  "Namirnica dodata"
 ],
 [
  "Ingredient removed",
  "Zutat entfernt",
  "Ingrédient supprimé",
  "Sastojak uklonjen"
 ],
 [
  "Ingredient replaced",
  "Zutat ersetzt",
  "Ingrédient remplacé",
  "Sastojak zamenjen"
 ],
 [
  "Destination unavailable",
  "Ziel nicht verfügbar",
  "Destination indisponible",
  "Odredište nije dostupno"
 ],
 [
  "Ingredient unavailable",
  "Zutat nicht verfügbar",
  "Ingrédient indisponible",
  "Sastojak nije dostupan"
 ],
 [
  "Delete this personal ingredient? Existing diary entries keep their saved composition.",
  "Dieses persönliche Lebensmittel löschen? Bereits erfasste Tage behalten ihre gespeicherte Zusammensetzung.",
  "Supprimer cet aliment personnel ? Les entrées du journal conservent leur composition enregistrée.",
  "Obriši ovu ličnu namirnicu? Postojeći unosi zadržavaju sačuvani sastav."
 ],
 [
  "Close food search",
  "Lebensmittelsuche schließen",
  "Fermer la recherche d’aliments",
  "Zatvori pretragu namirnica"
 ],
 [
  "Recently added",
  "Zuletzt hinzugefügt",
  "Ajouts récents",
  "Nedavno dodato"
 ],
 [
  "Frequently added",
  "Häufig hinzugefügt",
  "Ajouts fréquents",
  "Često dodato"
 ],
 [
  "Name A–Z",
  "Name A–Z",
  "Nom A–Z",
  "Naziv A–Z"
 ],
 [
  "Name Z–A",
  "Name Z–A",
  "Nom Z–A",
  "Naziv Z–A"
 ],
 [
  "Sort foods",
  "Lebensmittel sortieren",
  "Trier les aliments",
  "Sortiraj namirnice"
 ],
 [
  "Sort foods: ",
  "Lebensmittel sortieren: ",
  "Trier les aliments : ",
  "Sortiraj namirnice: "
 ],
 [
  "Adding to",
  "Hinzufügen zu",
  "Ajouter à",
  "Dodavanje u"
 ],
 [
  "Adding to ",
  "Hinzufügen zu ",
  "Ajouter à ",
  "Dodavanje u "
 ],
 [
  "Add ",
  "Hinzufügen: ",
  "Ajouter ",
  "Dodaj "
 ],
 [
  "Manage ",
  "Verwalten: ",
  "Gérer ",
  "Upravljaj: "
 ],
 [
  "Quick add",
  "Schnell hinzufügen",
  "Ajout rapide",
  "Brzi unos"
 ],
 [
  "e.g. Homemade sandwich",
  "z. B. selbstgemachtes Sandwich",
  "p. ex. sandwich maison",
  "npr. domaći sendvič"
 ],
 [
  "Enter the nutrition values for the portion you’re adding. Unspecified values remain unavailable.",
  "Gib die Nährwerte der Portion ein, die du hinzufügst. Nicht angegebene Werte bleiben unbekannt.",
  "Saisis les valeurs nutritionnelles de la portion ajoutée. Les valeurs non renseignées restent indisponibles.",
  "Unesi nutritivne vrednosti porcije koju dodaješ. Nenavedene vrednosti ostaju nepoznate."
 ],
 [
  "Nutrition basis unit",
  "Einheit der Nährwertbasis",
  "Unité de référence nutritionnelle",
  "Jedinica nutritivne osnove"
 ],
 [
  "Nutrition basis amount",
  "Menge der Nährwertbasis",
  "Quantité de référence nutritionnelle",
  "Količina nutritivne osnove"
 ],
 [
  "Enter nutrient values for that amount. Leave unavailable values blank.",
  "Gib die Nährwerte für diese Menge ein. Lass unbekannte Werte leer.",
  "Saisis les valeurs pour cette quantité. Laisse les valeurs indisponibles vides.",
  "Unesi nutritivne vrednosti za tu količinu. Nepoznate vrednosti ostavi prazne."
 ],
 [
  "Quantity",
  "Menge",
  "Quantité",
  "Količina"
 ],
 [
  "Quantity of ",
  "Menge von ",
  "Quantité de ",
  "Količina za "
 ],
 [
  "Unit for ",
  "Einheit für ",
  "Unité de ",
  "Jedinica za "
 ],
 [
  "Quantity is too large.",
  "Die Menge ist zu groß.",
  "La quantité est trop élevée.",
  "Količina je prevelika."
 ],
 [
  "Unit",
  "Einheit",
  "Unité",
  "Jedinica"
 ],
 [
  "Grams (g)",
  "Gramm (g)",
  "Grammes (g)",
  "Grami (g)"
 ],
 [
  "Kilograms (kg)",
  "Kilogramm (kg)",
  "Kilogrammes (kg)",
  "Kilogrami (kg)"
 ],
 [
  "Milligrams (mg)",
  "Milligramm (mg)",
  "Milligrammes (mg)",
  "Miligrami (mg)"
 ],
 [
  "Ounces (oz)",
  "Unzen (oz)",
  "Onces (oz)",
  "Unce (oz)"
 ],
 [
  "Pounds (lb)",
  "Pfund (lb)",
  "Livres (lb)",
  "Funte (lb)"
 ],
 [
  "Millilitres (mL)",
  "Milliliter (mL)",
  "Millilitres (mL)",
  "Mililitri (mL)"
 ],
 [
  "Food and permitted alternatives",
  "Lebensmittel und erlaubte Alternativen",
  "Aliment et alternatives autorisées",
  "Namirnica i dozvoljene zamene"
 ],
 [
  "Choose another food…",
  "Anderes Lebensmittel wählen…",
  "Choisir un autre aliment…",
  "Izaberi drugu namirnicu…"
 ],
 [
  "Alternatives",
  "Alternativen",
  "Alternatives",
  "Zamene"
 ],
 [
  "Permitted alternatives",
  "Erlaubte Alternativen",
  "Alternatives autorisées",
  "Dozvoljene zamene"
 ],
 [
  "Set each alternative’s own quantity. Equal weights are not assumed to be equivalent.",
  "Lege die Menge jeder Alternative einzeln fest. Gleiche Gewichte gelten nicht automatisch als gleichwertig.",
  "Définis la quantité propre à chaque alternative. Des poids égaux ne sont pas supposés équivalents.",
  "Odredi količinu svake zamene posebno. Jednake težine se ne smatraju automatski ekvivalentnim."
 ],
 [
  "Add permitted food",
  "Erlaubtes Lebensmittel hinzufügen",
  "Ajouter un aliment autorisé",
  "Dodaj dozvoljenu namirnicu"
 ],
 [
  "The quantity was not changed. Enter a valid amount to try again.",
  "Die Menge wurde nicht geändert. Gib eine gültige Menge ein und versuche es erneut.",
  "La quantité n’a pas été modifiée. Saisis une quantité valide pour réessayer.",
  "Količina nije promenjena. Unesi ispravnu količinu i pokušaj ponovo."
 ],
 [
  " Last valid amount: ",
  " Letzte gültige Menge: ",
  " Dernière quantité valide : ",
  " Poslednja ispravna količina: "
 ],
 [
  "Back",
  "Zurück",
  "Retour",
  "Nazad"
 ],
 [
  "Close",
  "Schließen",
  "Fermer",
  "Zatvori"
 ],
 [
  "Save",
  "Speichern",
  "Enregistrer",
  "Sačuvaj"
 ],
 [
  "Cancel",
  "Abbrechen",
  "Annuler",
  "Otkaži"
 ],
 [
  "Continue",
  "Weiter",
  "Continuer",
  "Nastavi"
 ],
 [
  "Done",
  "Fertig",
  "Terminé",
  "Gotovo"
 ],
 [
  "Edit",
  "Bearbeiten",
  "Modifier",
  "Izmeni"
 ],
 [
  "Remove",
  "Entfernen",
  "Supprimer",
  "Ukloni"
 ],
 [
  "Remove item",
  "Eintrag entfernen",
  "Supprimer l’élément",
  "Ukloni stavku"
 ],
 [
  "Replace",
  "Ersetzen",
  "Remplacer",
  "Zameni"
 ],
 [
  "Undo",
  "Rückgängig",
  "Annuler l’action",
  "Poništi"
 ],
 [
  "More options",
  "Weitere Optionen",
  "Plus d’options",
  "Više opcija"
 ],
 [
  "Actions",
  "Aktionen",
  "Actions",
  "Opcije"
 ],
 [
  "Unavailable",
  "Nicht verfügbar",
  "Indisponible",
  "Nije dostupno"
 ],
 [
  "Optional",
  "Optional",
  "Facultatif",
  "Opciono"
 ],
 [
  "Logged!",
  "Erfasst!",
  "Enregistré !",
  "Uneto!"
 ],
 [
  "Log",
  "Eintragen",
  "Enregistrer",
  "Unesi"
 ],
 [
  "Request",
  "Anfrage",
  "Demande",
  "Zahtev"
 ],
 [
  "Mark as completed",
  "Als abgeschlossen markieren",
  "Marquer comme terminé",
  "Označi kao završeno"
 ],
 [
  "⊙ Day completed",
  "⊙ Tag abgeschlossen",
  "⊙ Journée terminée",
  "⊙ Dan završen"
 ],
 [
  "Modified meal plan",
  "Geänderter Ernährungsplan",
  "Plan alimentaire modifié",
  "Izmenjeni plan ishrane"
 ],
 [
  "Nutrition options",
  "Ernährungsoptionen",
  "Options de nutrition",
  "Opcije ishrane"
 ],
 [
  "Nutrition actions",
  "Ernährungsaktionen",
  "Actions de nutrition",
  "Opcije ishrane"
 ],
 [
  "Daily total",
  "Tagessumme",
  "Total quotidien",
  "Dnevni zbir"
 ],
 [
  "Calories",
  "Kalorien",
  "Calories",
  "Kalorije"
 ],
 [
  "Protein",
  "Protein",
  "Protéines",
  "Proteini"
 ],
 [
  "Carbs",
  "Kohlenhydrate",
  "Glucides",
  "Ugljeni hidrati"
 ],
 [
  "Carbohydrates",
  "Kohlenhydrate",
  "Glucides",
  "Ugljeni hidrati"
 ],
 [
  "Fat",
  "Fett",
  "Lipides",
  "Masti"
 ],
 [
  "Fats",
  "Fette",
  "Lipides",
  "Masti"
 ],
 [
  "Fibre",
  "Ballaststoffe",
  "Fibres",
  "Vlakna"
 ],
 [
  "Intake",
  "Zufuhr",
  "Apport",
  "Unos"
 ],
 [
  "Goal",
  "Ziel",
  "Objectif",
  "Cilj"
 ],
 [
  "Total",
  "Gesamt",
  "Total",
  "Ukupno"
 ],
 [
  "Nutrition analysis",
  "Ernährungsanalyse",
  "Analyse nutritionnelle",
  "Analiza ishrane"
 ],
 [
  "Nutritional breakdown",
  "Nährwertübersicht",
  "Détail nutritionnel",
  "Pregled nutritivnih vrednosti"
 ],
 [
  "Nutritional data",
  "Nährwertdaten",
  "Données nutritionnelles",
  "Nutritivni podaci"
 ],
 [
  "Information about incomplete nutritional data",
  "Informationen zu unvollständigen Nährwertdaten",
  "Informations sur les données nutritionnelles incomplètes",
  "Informacije o nepotpunim nutritivnim podacima"
 ],
 [
  "Nutritional data is unavailable or incomplete for one or more ingredients. Known amounts are shown where available; missing values are never counted as zero.",
  "Für mindestens eine Zutat fehlen Nährwertdaten oder sie sind unvollständig. Bekannte Mengen werden angezeigt; fehlende Werte werden niemals als null gewertet.",
  "Les données nutritionnelles manquent ou sont incomplètes pour au moins un ingrédient. Les quantités connues sont affichées ; les valeurs manquantes ne sont jamais comptées comme nulles.",
  "Nutritivni podaci nedostaju ili su nepotpuni za najmanje jedan sastojak. Poznate količine su prikazane; nedostajuće vrednosti se nikada ne računaju kao nula."
 ],
 [
  "Micronutrients",
  "Mikronährstoffe",
  "Micronutriments",
  "Mikronutrijenti"
 ],
 [
  "Nutrients",
  "Nährstoffe",
  "Nutriments",
  "Nutrijenti"
 ],
 [
  "Calories & macros",
  "Kalorien & Makros",
  "Calories et macros",
  "Kalorije i makronutrijenti"
 ],
 [
  "Show selected nutrients",
  "Ausgewählte Nährstoffe anzeigen",
  "Afficher les nutriments choisis",
  "Prikaži izabrane nutrijente"
 ],
 [
  "Show all nutrients",
  "Alle Nährstoffe anzeigen",
  "Afficher tous les nutriments",
  "Prikaži sve nutrijente"
 ],
 [
  "Trace",
  "Spuren",
  "Traces",
  "Tragovi"
 ],
 [
  "Under ",
  "Unter ",
  "Moins de ",
  "Manje od "
 ],
 [
  "Read more",
  "Mehr lesen",
  "Lire la suite",
  "Pročitaj više"
 ],
 [
  "Read less",
  "Weniger lesen",
  "Réduire",
  "Prikaži manje"
 ],
 [
  "Practical information",
  "Praktische Hinweise",
  "Informations pratiques",
  "Praktične informacije"
 ],
 [
  "What does it do?",
  "Welche Funktion hat es?",
  "Quel est son rôle ?",
  "Čemu služi?"
 ],
 [
  "Recommended intake",
  "Empfohlene Zufuhr",
  "Apport recommandé",
  "Preporučeni unos"
 ],
 [
  "Minerals",
  "Mineralstoffe",
  "Minéraux",
  "Minerali"
 ],
 [
  "Vitamins",
  "Vitamine",
  "Vitamines",
  "Vitamini"
 ],
 [
  "Amino acids",
  "Aminosäuren",
  "Acides aminés",
  "Aminokiseline"
 ],
 [
  "Fatty acids",
  "Fettsäuren",
  "Acides gras",
  "Masne kiseline"
 ],
 [
  "Other nutrients",
  "Weitere Nährstoffe",
  "Autres nutriments",
  "Ostali nutrijenti"
 ],
 [
  "Other constituents",
  "Weitere Bestandteile",
  "Autres constituants",
  "Ostali sastojci"
 ],
 [
  "Protein / amino acids",
  "Protein / Aminosäuren",
  "Protéines / acides aminés",
  "Proteini / aminokiseline"
 ],
 [
  "Amino acid profile",
  "Aminosäureprofil",
  "Profil en acides aminés",
  "Aminokiselinski profil"
 ],
 [
  "Fatty acid profile",
  "Fettsäureprofil",
  "Profil en acides gras",
  "Profil masnih kiselina"
 ],
 [
  "Carbohydrate breakdown",
  "Kohlenhydratübersicht",
  "Détail des glucides",
  "Pregled ugljenih hidrata"
 ],
 [
  "Full amino acid profile",
  "Vollständiges Aminosäureprofil",
  "Profil complet en acides aminés",
  "Potpun aminokiselinski profil"
 ],
 [
  "Full fatty acid profile",
  "Vollständiges Fettsäureprofil",
  "Profil complet en acides gras",
  "Potpun profil masnih kiselina"
 ],
 [
  "Full carbohydrate breakdown",
  "Vollständige Kohlenhydratübersicht",
  "Détail complet des glucides",
  "Potpun pregled ugljenih hidrata"
 ],
 [
  "Not enough data exists for an overview.",
  "Für eine Übersicht fehlen ausreichend Daten.",
  "Les données sont insuffisantes pour une vue d’ensemble.",
  "Nema dovoljno podataka za pregled."
 ],
 [
  "Reference type",
  "Referenztyp",
  "Type de référence",
  "Vrsta referentne vrednosti"
 ],
 [
  "Daily reference",
  "Tagesreferenz",
  "Référence quotidienne",
  "Dnevna referentna vrednost"
 ],
 [
  "Upper limit",
  "Obergrenze",
  "Limite supérieure",
  "Gornja granica"
 ],
 [
  "Population group",
  "Bevölkerungsgruppe",
  "Groupe de population",
  "Grupa stanovništva"
 ],
 [
  "Male",
  "Männlich",
  "Homme",
  "Muško"
 ],
 [
  "Female",
  "Weiblich",
  "Femme",
  "Žensko"
 ],
 [
  "Pregnancy",
  "Schwangerschaft",
  "Grossesse",
  "Trudnoća"
 ],
 [
  "Breastfeeding",
  "Stillzeit",
  "Allaitement",
  "Dojenje"
 ],
 [
  "Source: EFSA",
  "Quelle: EFSA",
  "Source : EFSA",
  "Izvor: EFSA"
 ],
 [
  "Food composition",
  "Lebensmittelzusammensetzung",
  "Composition des aliments",
  "Sastav namirnica"
 ],
 [
  "Food composition data · ",
  "Lebensmittelzusammensetzung · ",
  "Composition des aliments · ",
  "Sastav namirnica · "
 ],
 [
  "About source highlighting",
  "Informationen zur Quellenmarkierung",
  "À propos du surlignage des sources",
  "O označavanju izvora"
 ],
 [
  "Tap the composition line to colour each value and contribution bar by its recorded nutrient source. Blue is Ciqual; red is USDA. Custom, calculated and mixed values are identified separately. Reference values come from EFSA.",
  "Tippe auf die Zusammensetzungszeile, um Werte und Beitragsbalken nach ihrer gespeicherten Nährstoffquelle einzufärben. Blau steht für Ciqual, Rot für USDA. Eigene, berechnete und gemischte Werte sind separat gekennzeichnet. Die Referenzwerte stammen von der EFSA.",
  "Appuie sur la ligne de composition pour colorer chaque valeur et barre selon la source enregistrée. Le bleu correspond à Ciqual, le rouge à l’USDA. Les valeurs personnalisées, calculées et mixtes sont identifiées séparément. Les références proviennent de l’EFSA.",
  "Dodirni red sa sastavom da obojiš vrednosti i trake prema zabeleženom izvoru podataka. Plavo označava Ciqual, crveno USDA. Lične, izračunate i mešovite vrednosti su posebno označene. Referentne vrednosti potiču od EFSA."
 ],
 [
  "Nutrition context",
  "Ernährungskontext",
  "Contexte nutritionnel",
  "Kontekst ishrane"
 ],
 [
  "Sources in this meal",
  "Quellen dieser Mahlzeit",
  "Sources dans ce repas",
  "Izvori u ovom obroku"
 ],
 [
  "Sources",
  "Quellen",
  "Sources",
  "Izvori"
 ],
 [
  "Total in this meal",
  "Gesamt in dieser Mahlzeit",
  "Total dans ce repas",
  "Ukupno u ovom obroku"
 ],
 [
  "Total daily intake",
  "Gesamte Tageszufuhr",
  "Apport quotidien total",
  "Ukupan dnevni unos"
 ],
 [
  "EFSA dietary reference values",
  "EFSA-Referenzwerte für die Nährstoffzufuhr",
  "Valeurs nutritionnelles de référence de l’EFSA",
  "Referentne nutritivne vrednosti EFSA"
 ],
 [
  "EFSA upper limits",
  "EFSA-Obergrenzen",
  "Limites supérieures de l’EFSA",
  "Gornje granice EFSA"
 ],
 [
  "Request changes",
  "Änderungen anfragen",
  "Demander des modifications",
  "Zatraži izmene"
 ],
 [
  "Send request",
  "Anfrage senden",
  "Envoyer la demande",
  "Pošalji zahtev"
 ],
 [
  "Request sent",
  "Anfrage gesendet",
  "Demande envoyée",
  "Zahtev poslat"
 ],
 [
  "What would you like to change?",
  "Was möchtest du ändern?",
  "Que souhaites-tu modifier ?",
  "Šta želiš da promeniš?"
 ],
 [
  "Note to your coach",
  "Nachricht an deinen Coach",
  "Message à ton coach",
  "Poruka tvom treneru"
 ],
 [
  "Finish or delete your recording before sending.",
  "Beende oder lösche deine Aufnahme vor dem Senden.",
  "Termine ou supprime ton enregistrement avant l’envoi.",
  "Završi ili obriši snimak pre slanja."
 ],
 [
  "Tell your coach what you’d like to change about your meal plan.",
  "Sag deinem Coach, was du an deinem Ernährungsplan ändern möchtest.",
  "Explique à ton coach ce que tu souhaites modifier dans ton plan alimentaire.",
  "Reci treneru šta želiš da promeniš u svom planu ishrane."
 ],
 [
  "Your prescribed plan remains unchanged until your coach approves the request.",
  "Dein vorgegebener Plan bleibt unverändert, bis dein Coach die Anfrage genehmigt.",
  "Ton plan prescrit reste inchangé jusqu’à l’approbation du coach.",
  "Tvoj propisani plan ostaje isti dok trener ne odobri zahtev."
 ],
 [
  "Day template: ",
  "Tagesvorlage: ",
  "Modèle de journée : ",
  "Šablon dana: "
 ],
 [
  "Plan notes",
  "Plannotizen",
  "Notes du plan",
  "Beleške plana"
 ],
 [
  "Plan notes: all day templates ⌄",
  "Plannotizen: alle Tagesvorlagen ⌄",
  "Notes du plan : tous les modèles ⌄",
  "Beleške plana: svi šabloni dana ⌄"
 ],
 [
  "Plan notes: this day template ⌄",
  "Plannotizen: diese Tagesvorlage ⌄",
  "Notes du plan : ce modèle ⌄",
  "Beleške plana: ovaj šablon dana ⌄"
 ],
 [
  "This day template",
  "Diese Tagesvorlage",
  "Ce modèle de journée",
  "Ovaj šablon dana"
 ],
 [
  "Plan-wide notes",
  "Notizen für den gesamten Plan",
  "Notes communes au plan",
  "Beleške za ceo plan"
 ],
 [
  "Update plan-wide notes",
  "Notizen für den gesamten Plan ändern",
  "Modifier les notes communes au plan",
  "Izmeni beleške za ceo plan"
 ],
 [
  "This request changes the notes for ",
  "Diese Anfrage ändert die Notizen für ",
  "Cette demande modifie les notes de ",
  "Ovaj zahtev menja beleške za "
 ],
 [
  "Plan notes scope",
  "Geltungsbereich der Plannotizen",
  "Portée des notes du plan",
  "Opseg beležaka plana"
 ],
 [
  "Change request",
  "Änderungsanfrage",
  "Demande de modification",
  "Zahtev za izmenu"
 ],
 [
  "Awaiting coach review",
  "Wartet auf den Coach",
  "En attente du coach",
  "Čeka pregled trenera"
 ],
 [
  "Approved",
  "Genehmigt",
  "Approuvé",
  "Odobreno"
 ],
 [
  "Declined",
  "Abgelehnt",
  "Refusé",
  "Odbijeno"
 ],
 [
  "Withdrawn",
  "Zurückgezogen",
  "Retiré",
  "Povučeno"
 ],
 [
  "Coach’s explanation",
  "Erklärung des Coaches",
  "Explication du coach",
  "Objašnjenje trenera"
 ],
 [
  "Withdraw request",
  "Anfrage zurückziehen",
  "Retirer la demande",
  "Povuci zahtev"
 ],
 [
  "Withdraw this pending request?",
  "Diese offene Anfrage zurückziehen?",
  "Retirer cette demande en attente ?",
  "Povuci ovaj zahtev na čekanju?"
 ],
 [
  "Coach’s publication note",
  "Veröffentlichungsnotiz des Coaches",
  "Note de publication du coach",
  "Beleška trenera uz objavu"
 ],
 [
  "Changes requested",
  "Änderungen angefragt",
  "Modifications demandées",
  "Izmene zatražene"
 ],
 [
  "Changes approved",
  "Änderungen genehmigt",
  "Modifications approuvées",
  "Izmene odobrene"
 ],
 [
  "Request declined",
  "Anfrage abgelehnt",
  "Demande refusée",
  "Zahtev odbijen"
 ],
 [
  "Request withdrawn",
  "Anfrage zurückgezogen",
  "Demande retirée",
  "Zahtev povučen"
 ],
 [
  "Before",
  "Vorher",
  "Avant",
  "Pre"
 ],
 [
  "After",
  "Nachher",
  "Après",
  "Posle"
 ],
 [
  "Modified",
  "Geändert",
  "Modifié",
  "Izmenjeno"
 ],
 [
  "Added ingredient",
  "Hinzugefügte Zutat",
  "Ingrédient ajouté",
  "Dodat sastojak"
 ],
 [
  "Removed ingredient",
  "Entfernte Zutat",
  "Ingrédient supprimé",
  "Uklonjen sastojak"
 ],
 [
  "Replaced ingredient",
  "Ersetzte Zutat",
  "Ingrédient remplacé",
  "Zamenjen sastojak"
 ],
 [
  "Daily plan totals",
  "Tagessummen des Plans",
  "Totaux quotidiens du plan",
  "Dnevni zbirovi plana"
 ],
 [
  "Daily totals after copying",
  "Tagessummen nach dem Kopieren",
  "Totaux quotidiens après copie",
  "Dnevni zbirovi posle kopiranja"
 ],
 [
  "Meal changes",
  "Mahlzeitänderungen",
  "Modifications des repas",
  "Izmene obroka"
 ],
 [
  "Export as PDF",
  "Als PDF exportieren",
  "Exporter en PDF",
  "Izvezi u PDF"
 ],
 [
  "Export day as PDF",
  "Tag als PDF exportieren",
  "Exporter la journée en PDF",
  "Izvezi dan u PDF"
 ],
 [
  "Copy",
  "Kopieren",
  "Copier",
  "Kopiraj"
 ],
 [
  "Copy food",
  "Lebensmittel kopieren",
  "Copier des aliments",
  "Kopiraj namirnice"
 ],
 [
  "Copy from",
  "Kopieren aus",
  "Copier depuis",
  "Kopiraj iz"
 ],
 [
  "Copy to",
  "Kopieren nach",
  "Copier vers",
  "Kopiraj u"
 ],
 [
  "Copy source",
  "Kopierquelle",
  "Source de copie",
  "Izvor kopiranja"
 ],
 [
  "Source",
  "Quelle",
  "Source",
  "Izvor"
 ],
 [
  "Entire day",
  "Gesamter Tag",
  "Journée entière",
  "Ceo dan"
 ],
 [
  "Select all",
  "Alle auswählen",
  "Tout sélectionner",
  "Izaberi sve"
 ],
 [
  "Select ",
  "Auswählen: ",
  "Sélectionner ",
  "Izaberi "
 ],
 [
  "Show ingredients in ",
  "Zutaten anzeigen in ",
  "Afficher les ingrédients de ",
  "Prikaži sastojke u "
 ],
 [
  " ingredients selected",
  " Zutaten ausgewählt",
  " ingrédients choisis",
  " sastojaka izabrano"
 ],
 [
  "Continue · Copy selection",
  "Weiter · Auswahl kopieren",
  "Continuer · Copier la sélection",
  "Nastavi · Kopiraj izabrano"
 ],
 [
  "Review copy",
  "Kopie prüfen",
  "Vérifier la copie",
  "Pregledaj kopiju"
 ],
 [
  " ingredients",
  " Zutaten",
  " ingrédients",
  " sastojaka"
 ],
 [
  "Diary",
  "Tagebuch",
  "Journal",
  "Dnevnik"
 ],
 [
  "Copy day template",
  "Tagesvorlage kopieren",
  "Copier le modèle de journée",
  "Kopiraj šablon dana"
 ],
 [
  "Plan day",
  "Plantag",
  "Journée du plan",
  "Dan plana"
 ],
 [
  "Previous source day",
  "Vorheriger Quelltag",
  "Jour source précédent",
  "Prethodni izvorni dan"
 ],
 [
  "Next source day",
  "Nächster Quelltag",
  "Jour source suivant",
  "Sledeći izvorni dan"
 ],
 [
  "Previous destination day",
  "Vorheriger Zieltag",
  "Jour de destination précédent",
  "Prethodni odredišni dan"
 ],
 [
  "Next destination day",
  "Nächster Zieltag",
  "Jour de destination suivant",
  "Sledeći odredišni dan"
 ],
 [
  "How to copy",
  "Kopierweise",
  "Mode de copie",
  "Način kopiranja"
 ],
 [
  "Create new meal",
  "Neue Mahlzeit erstellen",
  "Créer un nouveau repas",
  "Napravi novi obrok"
 ],
 [
  "Add to existing meal",
  "Zu bestehender Mahlzeit hinzufügen",
  "Ajouter à un repas existant",
  "Dodaj u postojeći obrok"
 ],
 [
  "Create separate meals",
  "Getrennte Mahlzeiten erstellen",
  "Créer des repas séparés",
  "Napravi odvojene obroke"
 ],
 [
  "Add everything to one meal",
  "Alles zu einer Mahlzeit hinzufügen",
  "Tout ajouter à un repas",
  "Dodaj sve u jedan obrok"
 ],
 [
  "Add to corresponding meals",
  "Zu entsprechenden Mahlzeiten hinzufügen",
  "Ajouter aux repas correspondants",
  "Dodaj u odgovarajuće obroke"
 ],
 [
  "Select meal",
  "Mahlzeit auswählen",
  "Choisir un repas",
  "Izaberi obrok"
 ],
 [
  "Previous meal",
  "Vorherige Mahlzeit",
  "Repas précédent",
  "Prethodni obrok"
 ],
 [
  "Next meal",
  "Nächste Mahlzeit",
  "Repas suivant",
  "Sledeći obrok"
 ],
 [
  "New meal · ",
  "Neue Mahlzeit · ",
  "Nouveau repas · ",
  "Novi obrok · "
 ],
 [
  " ingredients added",
  " Zutaten hinzugefügt",
  " ingrédients ajoutés",
  " sastojaka dodato"
 ],
 [
  "Confirm copy",
  "Kopie bestätigen",
  "Confirmer la copie",
  "Potvrdi kopiranje"
 ],
 [
  "Copied",
  "Kopiert",
  "Copié",
  "Kopirano"
 ],
 [
  "Shopping list",
  "Einkaufsliste",
  "Liste de courses",
  "Spisak za kupovinu"
 ],
 [
  "Copy to shopping list",
  "In die Einkaufsliste kopieren",
  "Copier dans la liste de courses",
  "Kopiraj u spisak za kupovinu"
 ],
 [
  "Add to shopping list",
  "Zur Einkaufsliste hinzufügen",
  "Ajouter à la liste de courses",
  "Dodaj u spisak za kupovinu"
 ],
 [
  "Meat & fish",
  "Fleisch & Fisch",
  "Viande et poisson",
  "Meso i riba"
 ],
 [
  "Fruit & vegetables",
  "Obst & Gemüse",
  "Fruits et légumes",
  "Voće i povrće"
 ],
 [
  "Grains & cereals",
  "Getreide & Getreideprodukte",
  "Céréales et produits céréaliers",
  "Žitarice i proizvodi od žitarica"
 ],
 [
  "Dairy & eggs",
  "Milchprodukte & Eier",
  "Produits laitiers et œufs",
  "Mlečni proizvodi i jaja"
 ],
 [
  "Legumes & nuts",
  "Hülsenfrüchte & Nüsse",
  "Légumineuses et fruits à coque",
  "Mahunarke i orašasti plodovi"
 ],
 [
  "Oils & condiments",
  "Öle & Würzmittel",
  "Huiles et condiments",
  "Ulja i začini"
 ],
 [
  "Other",
  "Sonstiges",
  "Autres",
  "Ostalo"
 ],
 [
  "Non-food items",
  "Andere Artikel",
  "Articles non alimentaires",
  "Ostale stvari"
 ],
 [
  "Shopping list is saved on this device. Reconnect to sync.",
  "Die Einkaufsliste ist auf diesem Gerät gespeichert. Verbinde dich erneut, um sie zu synchronisieren.",
  "La liste de courses est enregistrée sur cet appareil. Reconnecte-toi pour la synchroniser.",
  "Spisak za kupovinu je sačuvan na ovom uređaju. Poveži se ponovo radi sinhronizacije."
 ],
 [
  "This source could not be loaded.",
  "Diese Quelle konnte nicht geladen werden.",
  "Cette source n’a pas pu être chargée.",
  "Ovaj izvor nije moguće učitati."
 ],
 [
  "Shopping source",
  "Einkaufsquelle",
  "Source des courses",
  "Izvor spiska za kupovinu"
 ],
 [
  "Close shopping configuration",
  "Einkaufseinstellungen schließen",
  "Fermer la configuration des courses",
  "Zatvori podešavanja kupovine"
 ],
 [
  "Duration",
  "Dauer",
  "Durée",
  "Trajanje"
 ],
 [
  "Custom",
  "Benutzerdefiniert",
  "Personnalisé",
  "Prilagođeno"
 ],
 [
  "Scheduled days",
  "Geplante Tage",
  "Journées prévues",
  "Planirani dani"
 ],
 [
  "Plan days",
  "Plantage",
  "Journées du plan",
  "Dani plana"
 ],
 [
  "Included meals and supplements",
  "Enthaltene Mahlzeiten und Supplemente",
  "Repas et compléments inclus",
  "Uključeni obroci i suplementi"
 ],
 [
  "Include",
  "Einbeziehen",
  "Inclure",
  "Uključi"
 ],
 [
  "Include ",
  "Einbeziehen: ",
  "Inclure ",
  "Uključi "
 ],
 [
  "Loading ingredients…",
  "Zutaten werden geladen…",
  "Chargement des ingrédients…",
  "Učitavanje sastojaka…"
 ],
 [
  "No foods are entered for these dates.",
  "Für diese Tage sind keine Lebensmittel eingetragen.",
  "Aucun aliment n’est enregistré pour ces dates.",
  "Za ove datume nisu unete namirnice."
 ],
 [
  "From",
  "Von",
  "Du",
  "Od"
 ],
 [
  "To",
  "Bis",
  "Au",
  "Do"
 ],
 [
  "Generate checklist",
  "Checkliste erstellen",
  "Créer la liste",
  "Napravi listu"
 ],
 [
  "Uncheck items you already own. Selected alternatives and their quantities are included.",
  "Entferne die Häkchen bei Dingen, die du schon hast. Ausgewählte Alternativen und ihre Mengen sind enthalten.",
  "Décoche les articles que tu as déjà. Les alternatives choisies et leurs quantités sont incluses.",
  "Odznači stvari koje već imaš. Izabrane zamene i njihove količine su uključene."
 ],
 [
  "Copy list",
  "Liste kopieren",
  "Copier la liste",
  "Kopiraj spisak"
 ],
 [
  "Download list",
  "Liste herunterladen",
  "Télécharger la liste",
  "Preuzmi spisak"
 ],
 [
  "Supplements",
  "Supplemente",
  "Compléments",
  "Suplementi"
 ],
 [
  "Daily",
  "Täglich",
  "Chaque jour",
  "Svakodnevno"
 ],
 [
  "Edit supplement",
  "Supplement bearbeiten",
  "Modifier le complément",
  "Izmeni suplement"
 ],
 [
  "Add supplement",
  "Supplement hinzufügen",
  "Ajouter un complément",
  "Dodaj suplement"
 ],
 [
  "+ Add supplement",
  "+ Supplement hinzufügen",
  "+ Ajouter un complément",
  "+ Dodaj suplement"
 ],
 [
  "Supplement name",
  "Supplementname",
  "Nom du complément",
  "Naziv suplementa"
 ],
 [
  "Brand / product",
  "Marke / Produkt",
  "Marque / produit",
  "Brend / proizvod"
 ],
 [
  "Active ingredient",
  "Wirkstoff",
  "Principe actif",
  "Aktivni sastojak"
 ],
 [
  "Prescribed quantity",
  "Vorgegebene Menge",
  "Quantité prescrite",
  "Propisana količina"
 ],
 [
  "Supplement unit",
  "Supplementeinheit",
  "Unité du complément",
  "Jedinica suplementa"
 ],
 [
  "Frequency",
  "Häufigkeit",
  "Fréquence",
  "Učestalost"
 ],
 [
  "Timing (optional)",
  "Einnahmezeit (optional)",
  "Moment de prise (facultatif)",
  "Vreme uzimanja (opciono)"
 ],
 [
  "Description",
  "Beschreibung",
  "Description",
  "Opis"
 ],
 [
  "Instructions",
  "Hinweise",
  "Consignes",
  "Uputstva"
 ],
 [
  "Relevant days",
  "Zutreffende Tage",
  "Jours concernés",
  "Odgovarajući dani"
 ],
 [
  "Save supplement",
  "Supplement speichern",
  "Enregistrer le complément",
  "Sačuvaj suplement"
 ],
 [
  "Supplement overview",
  "Supplementübersicht",
  "Aperçu des compléments",
  "Pregled suplemenata"
 ],
 [
  "Supplement options",
  "Supplementoptionen",
  "Options du complément",
  "Opcije suplementa"
 ],
 [
  "Taken",
  "Eingenommen",
  "Pris",
  "Uzeto"
 ],
 [
  "Not taken",
  "Nicht eingenommen",
  "Non pris",
  "Nije uzeto"
 ],
 [
  " taken",
  " eingenommen",
  " pris",
  " uzeto"
 ],
 [
  "Mark as taken",
  "Als eingenommen markieren",
  "Marquer comme pris",
  "Označi kao uzeto"
 ],
 [
  "Mark as taken ",
  "Als eingenommen markieren: ",
  "Marquer comme pris : ",
  "Označi kao uzeto: "
 ],
 [
  "Untick ",
  "Abwählen: ",
  "Décocher ",
  "Odznači "
 ],
 [
  "Nutrient contributions",
  "Nährstoffbeiträge",
  "Contributions nutritionnelles",
  "Doprinos nutrijenata"
 ],
 [
  "Latest version",
  "Neueste Version",
  "Dernière version",
  "Najnovija verzija"
 ],
 [
  "Version ",
  "Version ",
  "Version ",
  "Verzija "
 ],
 [
  "Change source",
  "Quelle ändern",
  "Changer de source",
  "Promeni izvor"
 ],
 [
  "Supplement source",
  "Supplementquelle",
  "Source du complément",
  "Izvor suplementa"
 ],
 [
  "Timing",
  "Einnahmezeit",
  "Moment de prise",
  "Vreme uzimanja"
 ],
 [
  "Any time",
  "Jederzeit",
  "À tout moment",
  "Bilo kada"
 ],
 [
  "Prescribed",
  "Vorgegeben",
  "Prescrit",
  "Propisano"
 ],
 [
  "Nutritional contribution",
  "Nährstoffbeitrag",
  "Contribution nutritionnelle",
  "Nutritivni doprinos"
 ],
 [
  "Follow your coach’s instructions and the product label. The prescribed amount is shown above.",
  "Halte dich an die Hinweise deines Coaches und das Produktetikett. Die vorgegebene Menge steht oben.",
  "Suis les consignes de ton coach et l’étiquette du produit. La quantité prescrite est indiquée ci-dessus.",
  "Prati uputstva trenera i deklaraciju proizvoda. Propisana količina je prikazana iznad."
 ],
 [
  "This supplement contributes the verified nutrients listed on its product label. The active ingredient and the full compound weight are different quantities.",
  "Dieses Supplement liefert die geprüften Nährstoffe seines Produktetiketts. Wirkstoffmenge und Gesamtgewicht der Verbindung sind unterschiedliche Mengen.",
  "Ce complément apporte les nutriments vérifiés de son étiquette. La quantité de principe actif et le poids total du composé sont distincts.",
  "Ovaj suplement doprinosi proverenim nutrijentima navedenim na deklaraciji. Količina aktivnog sastojka i ukupna težina jedinjenja nisu isto."
 ],
 [
  "Record audio",
  "Audio aufnehmen",
  "Enregistrer un message vocal",
  "Snimi glasovnu poruku"
 ],
 [
  "Upload file",
  "Datei hochladen",
  "Importer un fichier",
  "Otpremi datoteku"
 ],
 [
  "Photo library",
  "Fotomediathek",
  "Photothèque",
  "Biblioteka fotografija"
 ],
 [
  "Take photo",
  "Foto aufnehmen",
  "Prendre une photo",
  "Fotografiši"
 ],
 [
  "Choose file",
  "Datei auswählen",
  "Choisir un fichier",
  "Izaberi datoteku"
 ],
 [
  "Paste from clipboard",
  "Aus Zwischenablage einfügen",
  "Coller depuis le presse-papiers",
  "Nalepi iz privremene memorije"
 ],
 [
  "Voice messages",
  "Sprachnachrichten",
  "Messages vocaux",
  "Glasovne poruke"
 ],
 [
  "Files",
  "Dateien",
  "Fichiers",
  "Datoteke"
 ],
 [
  "Open",
  "Öffnen",
  "Ouvrir",
  "Otvori"
 ],
 [
  "Voice message removed",
  "Sprachnachricht entfernt",
  "Message vocal supprimé",
  "Glasovna poruka uklonjena"
 ],
 [
  "File removed",
  "Datei entfernt",
  "Fichier supprimé",
  "Datoteka uklonjena"
 ],
 [
  "Describe here…",
  "Hier beschreiben…",
  "Décris ici…",
  "Opiši ovde…"
 ],
 [
  "Voice #",
  "Sprachnachricht #",
  "Message vocal n°",
  "Glasovna poruka #"
 ],
 [
  "File #",
  "Datei #",
  "Fichier n°",
  "Datoteka #"
 ],
 [
  "Use a file up to 10 MB.",
  "Verwende eine Datei bis 10 MB.",
  "Utilise un fichier de 10 Mo maximum.",
  "Koristi datoteku do 10 MB."
 ],
 [
  "This file could not be validated. It has not been attached.",
  "Diese Datei konnte nicht geprüft werden. Sie wurde nicht angehängt.",
  "Ce fichier n’a pas pu être vérifié. Il n’a pas été joint.",
  "Ovu datoteku nije moguće proveriti. Nije priložena."
 ],
 [
  "Microphone access is unavailable. Check your browser microphone permission.",
  "Kein Zugriff auf das Mikrofon. Prüfe die Mikrofonberechtigung deines Browsers.",
  "L’accès au microphone est indisponible. Vérifie l’autorisation du navigateur.",
  "Mikrofon nije dostupan. Proveri dozvolu za mikrofon u pregledaču."
 ],
 [
  "Recording unavailable. Reconnect and reopen this check-in.",
  "Aufnahme nicht verfügbar. Verbinde dich erneut und öffne diesen Check-in wieder.",
  "Enregistrement indisponible. Reconnecte-toi et rouvre ce bilan.",
  "Snimak nije dostupan. Poveži se ponovo i otvori ovaj check-in."
 ],
 [
  "Finish or delete this recording before submitting.",
  "Beende oder lösche diese Aufnahme vor dem Absenden.",
  "Termine ou supprime cet enregistrement avant l’envoi.",
  "Završi ili obriši ovaj snimak pre slanja."
 ],
 [
  "Attachment preview",
  "Anhangvorschau",
  "Aperçu de la pièce jointe",
  "Pregled priloga"
 ],
 [
  "Return to preview",
  "Zurück zur Vorschau",
  "Revenir à l’aperçu",
  "Vrati se na pregled"
 ],
 [
  "Fit complete text lines",
  "Vollständige Textzeilen einpassen",
  "Adapter les lignes de texte complètes",
  "Uklopi cele redove teksta"
 ],
 [
  "Page: ",
  "Seite: ",
  "Page : ",
  "Strana: "
 ],
 [
  "Previous page",
  "Vorherige Seite",
  "Page précédente",
  "Prethodna strana"
 ],
 [
  "Next page",
  "Nächste Seite",
  "Page suivante",
  "Sledeća strana"
 ],
 [
  "Download document",
  "Dokument herunterladen",
  "Télécharger le document",
  "Preuzmi dokument"
 ],
 [
  "Plan title",
  "Plantitel",
  "Titre du plan",
  "Naslov plana"
 ],
 [
  "Client nutrition mode",
  "Ernährungsmodus des Kunden",
  "Mode nutrition du client",
  "Režim ishrane klijenta"
 ],
 [
  "Prescribed meal plan",
  "Vorgegebener Ernährungsplan",
  "Plan alimentaire prescrit",
  "Propisani plan ishrane"
 ],
 [
  "Calories & macros targets",
  "Kalorien- & Makroziele",
  "Objectifs de calories et macros",
  "Ciljevi kalorija i makronutrijenata"
 ],
 [
  "Plan instructions language",
  "Sprache der Plankommentare",
  "Langue des consignes du plan",
  "Jezik uputstava plana"
 ],
 [
  "General nutrition instructions (optional)",
  "Allgemeine Ernährungshinweise (optional)",
  "Consignes nutritionnelles générales (facultatif)",
  "Opšta uputstva za ishranu (opciono)"
 ],
 [
  "Nutrition instructions",
  "Ernährungshinweise",
  "Consignes nutritionnelles",
  "Uputstva za ishranu"
 ],
 [
  "Optional supplements",
  "Optionale Supplemente",
  "Compléments facultatifs",
  "Opcioni suplementi"
 ],
 [
  "Nutrients and reference values",
  "Nährstoffe und Referenzwerte",
  "Nutriments et valeurs de référence",
  "Nutrijenti i referentne vrednosti"
 ],
 [
  "Supplement prescriptions",
  "Supplementvorgaben",
  "Prescriptions de compléments",
  "Propisani suplementi"
 ],
 [
  "Add supplement prescription",
  "Supplementvorgabe hinzufügen",
  "Ajouter une prescription de complément",
  "Dodaj propisani suplement"
 ],
 [
  "Client preview",
  "Kundenvorschau",
  "Aperçu client",
  "Pregled za klijenta"
 ],
 [
  "Nutrients & reference values",
  "Nährstoffe & Referenzwerte",
  "Nutriments et valeurs de référence",
  "Nutrijenti i referentne vrednosti"
 ],
 [
  "Find a nutrient",
  "Nährstoff suchen",
  "Rechercher un nutriment",
  "Pronađi nutrijent"
 ],
 [
  "Find a nutrient reference",
  "Nährstoffreferenz suchen",
  "Rechercher une référence nutritionnelle",
  "Pronađi referentnu vrednost nutrijenta"
 ],
 [
  "Common nutrients",
  "Häufige Nährstoffe",
  "Nutriments courants",
  "Uobičajeni nutrijenti"
 ],
 [
  "No matching nutrients.",
  "Keine passenden Nährstoffe.",
  "Aucun nutriment correspondant.",
  "Nema odgovarajućih nutrijenata."
 ],
 [
  "Saved meals",
  "Gespeicherte Mahlzeiten",
  "Repas enregistrés",
  "Sačuvani obroci"
 ],
 [
  "Import saved meal",
  "Gespeicherte Mahlzeit importieren",
  "Importer un repas enregistré",
  "Uvezi sačuvan obrok"
 ],
 [
  "No saved meal templates yet.",
  "Noch keine Mahlzeitvorlagen gespeichert.",
  "Aucun modèle de repas enregistré.",
  "Još nema sačuvanih šablona obroka."
 ],
 [
  "Save meal / recipe",
  "Mahlzeit / Rezept speichern",
  "Enregistrer le repas / la recette",
  "Sačuvaj obrok / recept"
 ],
 [
  "Choose servings",
  "Portionen wählen",
  "Choisir les portions",
  "Izaberi porcije"
 ],
 [
  "Servings to import",
  "Zu importierende Portionen",
  "Portions à importer",
  "Broj porcija za uvoz"
 ],
 [
  "Use servings",
  "Portionen übernehmen",
  "Utiliser les portions",
  "Primeni porcije"
 ],
 [
  "Add day template",
  "Tagesvorlage hinzufügen",
  "Ajouter un modèle de journée",
  "Dodaj šablon dana"
 ],
 [
  "+ Add day template",
  "+ Tagesvorlage hinzufügen",
  "+ Ajouter un modèle de journée",
  "+ Dodaj šablon dana"
 ],
 [
  "Training day",
  "Trainingstag",
  "Jour d’entraînement",
  "Dan treninga"
 ],
 [
  "Day 1",
  "Tag 1",
  "Jour 1",
  "Dan 1"
 ],
 [
  "Rename day",
  "Tag umbenennen",
  "Renommer la journée",
  "Preimenuj dan"
 ],
 [
  "Duplicate day",
  "Tag duplizieren",
  "Dupliquer la journée",
  "Dupliraj dan"
 ],
 [
  "Remove day",
  "Tag entfernen",
  "Supprimer la journée",
  "Ukloni dan"
 ],
 [
  "Remove day template",
  "Tagesvorlage entfernen",
  "Supprimer le modèle de journée",
  "Ukloni šablon dana"
 ],
 [
  "Assign dates & default",
  "Daten & Standard zuweisen",
  "Attribuer les dates et le modèle par défaut",
  "Dodeli datume i podrazumevani šablon"
 ],
 [
  "Plan-wide supplements",
  "Supplemente für den gesamten Plan",
  "Compléments communs au plan",
  "Suplementi za ceo plan"
 ],
 [
  "Add plan-wide supplement",
  "Supplement für gesamten Plan hinzufügen",
  "Ajouter un complément commun au plan",
  "Dodaj suplement za ceo plan"
 ],
 [
  "Assign nutrition days",
  "Ernährungstage zuweisen",
  "Attribuer les journées alimentaires",
  "Dodeli dane ishrane"
 ],
 [
  "Default day",
  "Standardtag",
  "Journée par défaut",
  "Podrazumevani dan"
 ],
 [
  "Use default",
  "Standard verwenden",
  "Utiliser le modèle par défaut",
  "Koristi podrazumevano"
 ],
 [
  "Recurring weekdays",
  "Wiederkehrende Wochentage",
  "Jours de semaine récurrents",
  "Dani u nedelji koji se ponavljaju"
 ],
 [
  "Assignment date",
  "Zuweisungsdatum",
  "Date d’attribution",
  "Datum dodele"
 ],
 [
  "Day to assign",
  "Zuzuweisender Tag",
  "Journée à attribuer",
  "Dan za dodelu"
 ],
 [
  "Add date",
  "Datum hinzufügen",
  "Ajouter une date",
  "Dodaj datum"
 ],
 [
  "Remove date",
  "Datum entfernen",
  "Supprimer la date",
  "Ukloni datum"
 ],
 [
  "Choose a date and day template.",
  "Wähle ein Datum und eine Tagesvorlage.",
  "Choisis une date et un modèle de journée.",
  "Izaberi datum i šablon dana."
 ],
 [
  "Monday",
  "Montag",
  "Lundi",
  "Ponedeljak"
 ],
 [
  "Tuesday",
  "Dienstag",
  "Mardi",
  "Utorak"
 ],
 [
  "Wednesday",
  "Mittwoch",
  "Mercredi",
  "Sreda"
 ],
 [
  "Thursday",
  "Donnerstag",
  "Jeudi",
  "Četvrtak"
 ],
 [
  "Friday",
  "Freitag",
  "Vendredi",
  "Petak"
 ],
 [
  "Saturday",
  "Samstag",
  "Samedi",
  "Subota"
 ],
 [
  "Sunday",
  "Sonntag",
  "Dimanche",
  "Nedelja"
 ],
 [
  "Sun",
  "So",
  "Dim",
  "Ned"
 ],
 [
  "Mon",
  "Mo",
  "Lun",
  "Pon"
 ],
 [
  "Tue",
  "Di",
  "Mar",
  "Uto"
 ],
 [
  "Wed",
  "Mi",
  "Mer",
  "Sre"
 ],
 [
  "Thu",
  "Do",
  "Jeu",
  "Čet"
 ],
 [
  "Fri",
  "Fr",
  "Ven",
  "Pet"
 ],
 [
  "Sat",
  "Sa",
  "Sam",
  "Sub"
 ],
 [
  "Check the highlighted field.",
  "Prüfe das markierte Feld.",
  "Vérifie le champ indiqué.",
  "Proveri označeno polje."
 ],
 [
  "Enter a valid number.",
  "Gib eine gültige Zahl ein.",
  "Saisis un nombre valide.",
  "Unesi ispravan broj."
 ],
 [
  "Enter a number greater than zero and at most 10,000.",
  "Gib eine Zahl größer als null und höchstens 10.000 ein.",
  "Saisis un nombre supérieur à zéro et inférieur ou égal à 10 000.",
  "Unesi broj veći od nule, a najviše 10.000."
 ],
 [
  "Enter a meal name.",
  "Gib einen Mahlzeitnamen ein.",
  "Saisis un nom de repas.",
  "Unesi naziv obroka."
 ],
 [
  "Energy",
  "Energie",
  "Énergie",
  "Energija"
 ],
 [
  "Energy (Jones factors)",
  "Energie (Jones-Faktoren)",
  "Énergie (facteurs de Jones)",
  "Energija (Džounsovi faktori)"
 ],
 [
  "Protein (Jones factors)",
  "Protein (Jones-Faktoren)",
  "Protéines (facteurs de Jones)",
  "Proteini (Džounsovi faktori)"
 ],
 [
  "Water",
  "Wasser",
  "Eau",
  "Voda"
 ],
 [
  "Fructose",
  "Fruktose",
  "Fructose",
  "Fruktoza"
 ],
 [
  "Galactose",
  "Galaktose",
  "Galactose",
  "Galaktoza"
 ],
 [
  "Glucose",
  "Glukose",
  "Glucose",
  "Glukoza"
 ],
 [
  "Lactose",
  "Laktose",
  "Lactose",
  "Laktoza"
 ],
 [
  "Maltose",
  "Maltose",
  "Maltose",
  "Maltoza"
 ],
 [
  "Sucrose",
  "Saccharose",
  "Saccharose",
  "Saharoza"
 ],
 [
  "Starch",
  "Stärke",
  "Amidon",
  "Skrob"
 ],
 [
  "Polyols",
  "Polyole",
  "Polyols",
  "Polioli"
 ],
 [
  "Ash",
  "Asche",
  "Cendres",
  "Pepeo"
 ],
 [
  "Alcohol",
  "Alkohol",
  "Alcool",
  "Alkohol"
 ],
 [
  "Organic acids",
  "Organische Säuren",
  "Acides organiques",
  "Organske kiseline"
 ],
 [
  "Monounsaturated fat",
  "Einfach ungesättigte Fettsäuren",
  "Acides gras mono-insaturés",
  "Mononezasićene masne kiseline"
 ],
 [
  "Polyunsaturated fat",
  "Mehrfach ungesättigte Fettsäuren",
  "Acides gras polyinsaturés",
  "Polinezasićene masne kiseline"
 ],
 [
  "Trans fat",
  "Transfettsäuren",
  "Acides gras trans",
  "Transmasne kiseline"
 ],
 [
  "Cholesterol",
  "Cholesterin",
  "Cholestérol",
  "Holesterol"
 ],
 [
  "Butyric acid (4:0)",
  "Buttersäure (4:0)",
  "Acide butyrique (4:0)",
  "Buterna kiselina (4:0)"
 ],
 [
  "Caproic acid (6:0)",
  "Capronsäure (6:0)",
  "Acide caproïque (6:0)",
  "Kapronska kiselina (6:0)"
 ],
 [
  "Caprylic acid (8:0)",
  "Caprylsäure (8:0)",
  "Acide caprylique (8:0)",
  "Kaprilna kiselina (8:0)"
 ],
 [
  "Capric acid (10:0)",
  "Caprinsäure (10:0)",
  "Acide caprique (10:0)",
  "Kaprinska kiselina (10:0)"
 ],
 [
  "Lauric acid (12:0)",
  "Laurinsäure (12:0)",
  "Acide laurique (12:0)",
  "Laurinska kiselina (12:0)"
 ],
 [
  "Myristic acid (14:0)",
  "Myristinsäure (14:0)",
  "Acide myristique (14:0)",
  "Miristinska kiselina (14:0)"
 ],
 [
  "Palmitic acid (16:0)",
  "Palmitinsäure (16:0)",
  "Acide palmitique (16:0)",
  "Palmitinska kiselina (16:0)"
 ],
 [
  "Stearic acid (18:0)",
  "Stearinsäure (18:0)",
  "Acide stéarique (18:0)",
  "Stearinska kiselina (18:0)"
 ],
 [
  "Oleic acid (18:1 n-9)",
  "Ölsäure (18:1 n-9)",
  "Acide oléique (18:1 n-9)",
  "Oleinska kiselina (18:1 n-9)"
 ],
 [
  "Linoleic acid (18:2 n-6)",
  "Linolsäure (18:2 n-6)",
  "Acide linoléique (18:2 n-6)",
  "Linolna kiselina (18:2 n-6)"
 ],
 [
  "Alpha-linolenic acid (ALA)",
  "Alpha-Linolensäure (ALA)",
  "Acide alpha-linolénique (ALA)",
  "Alfa-linolenska kiselina (ALA)"
 ],
 [
  "Arachidonic acid (20:4 n-6)",
  "Arachidonsäure (20:4 n-6)",
  "Acide arachidonique (20:4 n-6)",
  "Arahidonska kiselina (20:4 n-6)"
 ],
 [
  "Alpha-tocopherol",
  "Alpha-Tocopherol",
  "Alpha-tocophérol",
  "Alfa-tokoferol"
 ],
 [
  "Folate (dietary folate equivalents)",
  "Folat (Nahrungsfolat-Äquivalente)",
  "Folates (équivalents folates alimentaires)",
  "Folati (ekvivalenti folata iz hrane)"
 ],
 [
  "Naturally occurring folate",
  "Natürlich vorkommendes Folat",
  "Folates naturellement présents",
  "Prirodno prisutni folati"
 ],
 [
  "Added folic acid",
  "Zugesetzte Folsäure",
  "Acide folique ajouté",
  "Dodata folna kiselina"
 ],
 [
  "Biotin",
  "Biotin",
  "Biotine",
  "Biotin"
 ],
 [
  "Choline",
  "Cholin",
  "Choline",
  "Holin"
 ],
 [
  "Tryptophan",
  "Tryptophan",
  "Tryptophane",
  "Triptofan"
 ],
 [
  "Threonine",
  "Threonin",
  "Thréonine",
  "Treonin"
 ],
 [
  "Isoleucine",
  "Isoleucin",
  "Isoleucine",
  "Izoleucin"
 ],
 [
  "Leucine",
  "Leucin",
  "Leucine",
  "Leucin"
 ],
 [
  "Lysine",
  "Lysin",
  "Lysine",
  "Lizin"
 ],
 [
  "Methionine",
  "Methionin",
  "Méthionine",
  "Metionin"
 ],
 [
  "Cystine",
  "Cystin",
  "Cystine",
  "Cistin"
 ],
 [
  "Phenylalanine",
  "Phenylalanin",
  "Phénylalanine",
  "Fenilalanin"
 ],
 [
  "Tyrosine",
  "Tyrosin",
  "Tyrosine",
  "Tirozin"
 ],
 [
  "Valine",
  "Valin",
  "Valine",
  "Valin"
 ],
 [
  "Arginine",
  "Arginin",
  "Arginine",
  "Arginin"
 ],
 [
  "Histidine",
  "Histidin",
  "Histidine",
  "Histidin"
 ],
 [
  "Alanine",
  "Alanin",
  "Alanine",
  "Alanin"
 ],
 [
  "Aspartic acid",
  "Asparaginsäure",
  "Acide aspartique",
  "Asparaginska kiselina"
 ],
 [
  "Glutamic acid",
  "Glutaminsäure",
  "Acide glutamique",
  "Glutaminska kiselina"
 ],
 [
  "Glycine",
  "Glycin",
  "Glycine",
  "Glicin"
 ],
 [
  "Proline",
  "Prolin",
  "Proline",
  "Prolin"
 ],
 [
  "Serine",
  "Serin",
  "Sérine",
  "Serin"
 ],
 [
  "Hydroxyproline",
  "Hydroxyprolin",
  "Hydroxyproline",
  "Hidroksiprolin"
 ],
 [
  "Calcium",
  "Kalzium",
  "Calcium",
  "Kalcijum"
 ],
 [
  "Iron",
  "Eisen",
  "Fer",
  "Gvožđe"
 ],
 [
  "Magnesium",
  "Magnesium",
  "Magnésium",
  "Magnezijum"
 ],
 [
  "Potassium",
  "Kalium",
  "Potassium",
  "Kalijum"
 ],
 [
  "Sodium",
  "Natrium",
  "Sodium",
  "Natrijum"
 ],
 [
  "Salt",
  "Salz",
  "Sel",
  "So"
 ],
 [
  "Sugars",
  "Zucker",
  "Sucres",
  "Šećeri"
 ],
 [
  "Saturated fat",
  "Gesättigte Fettsäuren",
  "Acides gras saturés",
  "Zasićene masne kiseline"
 ],
 [
  "Vitamin A (retinol equivalents)",
  "Vitamin A (Retinol-Äquivalente)",
  "Vitamine A (équivalents rétinol)",
  "Vitamin A (ekvivalenti retinola)"
 ],
 [
  "Vitamin C",
  "Vitamin C",
  "Vitamine C",
  "Vitamin C"
 ],
 [
  "Vitamin D",
  "Vitamin D",
  "Vitamine D",
  "Vitamin D"
 ],
 [
  "Vitamin E",
  "Vitamin E",
  "Vitamine E",
  "Vitamin E"
 ],
 [
  "Vitamin K1",
  "Vitamin K1",
  "Vitamine K1",
  "Vitamin K1"
 ],
 [
  "Vitamin K2",
  "Vitamin K2",
  "Vitamine K2",
  "Vitamin K2"
 ],
 [
  "Vitamin B1",
  "Vitamin B1",
  "Vitamine B1",
  "Vitamin B1"
 ],
 [
  "Vitamin B2",
  "Vitamin B2",
  "Vitamine B2",
  "Vitamin B2"
 ],
 [
  "Vitamin B3",
  "Vitamin B3",
  "Vitamine B3",
  "Vitamin B3"
 ],
 [
  "Vitamin B5",
  "Vitamin B5",
  "Vitamine B5",
  "Vitamin B5"
 ],
 [
  "Vitamin B6",
  "Vitamin B6",
  "Vitamine B6",
  "Vitamin B6"
 ],
 [
  "Vitamin B9",
  "Vitamin B9",
  "Vitamine B9",
  "Vitamin B9"
 ],
 [
  "Vitamin B12",
  "Vitamin B12",
  "Vitamine B12",
  "Vitamin B12"
 ],
 [
  "Zinc",
  "Zink",
  "Zinc",
  "Cink"
 ],
 [
  "Selenium",
  "Selen",
  "Sélénium",
  "Selen"
 ],
 [
  "Iodine",
  "Jod",
  "Iode",
  "Jod"
 ],
 [
  "Phosphorus",
  "Phosphor",
  "Phosphore",
  "Fosfor"
 ],
 [
  "Copper",
  "Kupfer",
  "Cuivre",
  "Bakar"
 ],
 [
  "Manganese",
  "Mangan",
  "Manganèse",
  "Mangan"
 ],
 [
  "Chloride",
  "Chlorid",
  "Chlorure",
  "Hloridi"
 ],
 [
  "Retinol",
  "Retinol",
  "Rétinol",
  "Retinol"
 ],
 [
  "Beta-carotene",
  "Beta-Carotin",
  "Bêta-carotène",
  "Beta-karoten"
 ],
 [
  "Vitamin D2",
  "Vitamin D2",
  "Vitamine D2",
  "Vitamin D2"
 ],
 [
  "Vitamin D3",
  "Vitamin D3",
  "Vitamine D3",
  "Vitamin D3"
 ],
 [
  "‹ Nutrition",
  "‹ Ernährung",
  "‹ Nutrition",
  "‹ Ishrana"
 ],
 [
  "Nutrition · ",
  "Ernährung · ",
  "Nutrition · ",
  "Ishrana · "
 ],
 [
  "All meals & supplements ",
  "Alle Mahlzeiten & Supplemente ",
  "Tous les repas et compléments ",
  "Svi obroci i suplementi "
 ],
 [
  "Shopping quantity of ",
  "Einkaufsmenge von ",
  "Quantité à acheter de ",
  "Količina za kupovinu: "
 ],
 [
  "Generate shopping list",
  "Einkaufsliste erstellen",
  "Créer la liste de courses",
  "Napravi spisak za kupovinu"
 ],
 [
  "List copied. Paste it into Notes.",
  "Liste kopiert. Füge sie in Notizen ein.",
  "Liste copiée. Colle-la dans Notes.",
  "Spisak kopiran. Nalepi ga u beleške."
 ],
 [
  "Shopping list copied",
  "Einkaufsliste kopiert",
  "Liste de courses copiée",
  "Spisak za kupovinu kopiran"
 ],
 [
  "Export to Notes",
  "In Notizen exportieren",
  "Exporter vers Notes",
  "Izvezi u beleške"
 ],
 [
  "Share shopping list",
  "Einkaufsliste teilen",
  "Partager la liste de courses",
  "Podeli spisak za kupovinu"
 ],
 [
  "Copy this list and paste it into your preferred app.",
  "Kopiere diese Liste und füge sie in deine bevorzugte App ein.",
  "Copie cette liste et colle-la dans l’application de ton choix.",
  "Kopiraj ovaj spisak i nalepi ga u aplikaciju po izboru."
 ],
 [
  "Shopping list text",
  "Text der Einkaufsliste",
  "Texte de la liste de courses",
  "Tekst spiska za kupovinu"
 ],
 [
  "Group by",
  "Gruppieren nach",
  "Regrouper par",
  "Grupiši po"
 ],
 [
  "▦  Change source & dates",
  "▦  Quelle & Zeitraum ändern",
  "▦  Modifier la source et les dates",
  "▦  Promeni izvor i datume"
 ],
 [
  "↑  Import shopping list",
  "↑  Einkaufsliste importieren",
  "↑  Importer une liste de courses",
  "↑  Uvezi spisak za kupovinu"
 ],
 [
  "↻  Reset checklist",
  "↻  Checkliste zurücksetzen",
  "↻  Réinitialiser la liste",
  "↻  Poništi označene stavke"
 ],
 [
  "↗  Share list",
  "↗  Liste teilen",
  "↗  Partager la liste",
  "↗  Podeli spisak"
 ],
 [
  "▤  Export to Notes",
  "▤  In Notizen exportieren",
  "▤  Exporter vers Notes",
  "▤  Izvezi u beleške"
 ],
 [
  "↓  Export as PDF · Coming later",
  "↓  Als PDF exportieren · Später verfügbar",
  "↓  Exporter en PDF · Bientôt",
  "↓  Izvezi u PDF · Dostupno kasnije"
 ],
 [
  "Shopping list actions",
  "Einkaufslistenaktionen",
  "Actions de la liste de courses",
  "Opcije spiska za kupovinu"
 ],
 [
  "Shopping list options",
  "Einkaufslistenoptionen",
  "Options de la liste de courses",
  "Opcije spiska za kupovinu"
 ],
 [
  "Item removed",
  "Eintrag entfernt",
  "Article supprimé",
  "Stavka uklonjena"
 ],
 [
  "Check ",
  "Abhaken: ",
  "Cocher ",
  "Označi "
 ],
 [
  "Items checked",
  "Abgehakte Einträge",
  "Articles cochés",
  "Označene stavke"
 ],
 [
  " day",
  " Tag",
  " jour",
  " dan"
 ],
 [
  " days",
  " Tage",
  " jours",
  " dana"
 ],
 [
  " of ",
  " von ",
  " sur ",
  " od "
 ],
 [
  " items checked",
  " Einträge abgehakt",
  " articles cochés",
  " stavki označeno"
 ],
 [
  "Reset",
  "Zurücksetzen",
  "Réinitialiser",
  "Poništi"
 ],
 [
  "Your shopping list is empty.",
  "Deine Einkaufsliste ist leer.",
  "Ta liste de courses est vide.",
  "Tvoj spisak za kupovinu je prazan."
 ],
 [
  "+ Add item",
  "+ Eintrag hinzufügen",
  "+ Ajouter un article",
  "+ Dodaj stavku"
 ],
 [
  "▢ Copy",
  "▢ Kopieren",
  "▢ Copier",
  "▢ Kopiraj"
 ],
 [
  "Added to shopping list",
  "Zur Einkaufsliste hinzugefügt",
  "Ajouté à la liste de courses",
  "Dodato u spisak za kupovinu"
 ],
 [
  "Item name",
  "Artikelname",
  "Nom de l’article",
  "Naziv stavke"
 ],
 [
  "Amount",
  "Menge",
  "Quantité",
  "Količina"
 ],
 [
  "Item amount",
  "Artikelmenge",
  "Quantité de l’article",
  "Količina stavke"
 ],
 [
  "Add shopping item",
  "Einkaufsartikel hinzufügen",
  "Ajouter un article à acheter",
  "Dodaj stavku za kupovinu"
 ],
 [
  "Cancel adding item",
  "Hinzufügen abbrechen",
  "Annuler l’ajout",
  "Otkaži dodavanje"
 ],
 [
  "Add custom item",
  "Eigenen Eintrag hinzufügen",
  "Ajouter un article personnalisé",
  "Dodaj prilagođenu stavku"
 ],
 [
  "Custom item name",
  "Name des eigenen Eintrags",
  "Nom de l’article personnalisé",
  "Naziv prilagođene stavke"
 ],
 [
  "Custom item amount",
  "Menge des eigenen Eintrags",
  "Quantité de l’article personnalisé",
  "Količina prilagođene stavke"
 ],
 [
  "Item category",
  "Artikelkategorie",
  "Catégorie de l’article",
  "Kategorija stavke"
 ],
 [
  "Save to My foods",
  "In meinen Lebensmitteln speichern",
  "Enregistrer dans Mes aliments",
  "Sačuvaj u Moje namirnice"
 ],
 [
  "Category",
  "Kategorie",
  "Catégorie",
  "Kategorija"
 ],
 [
  "Add item",
  "Eintrag hinzufügen",
  "Ajouter un article",
  "Dodaj stavku"
 ],
 [
  "+ Add “",
  "+ „",
  "+ Ajouter « ",
  "+ Dodaj „"
 ],
 [
  "” as custom item",
  "“ als eigenen Eintrag hinzufügen",
  " » comme article personnalisé",
  "” kao prilagođenu stavku"
 ],
 [
  "Browse all foods",
  "Alle Lebensmittel durchsuchen",
  "Parcourir tous les aliments",
  "Pregledaj sve namirnice"
 ],
 [
  "Matching foods",
  "Passende Lebensmittel",
  "Aliments correspondants",
  "Odgovarajuće namirnice"
 ],
 [
  "Add items",
  "Einträge hinzufügen",
  "Ajouter les articles",
  "Dodaj stavke"
 ],
 [
  " items added",
  " Einträge hinzugefügt",
  " articles ajoutés",
  " stavki dodato"
 ],
 [
  "Preview",
  "Vorschau",
  "Aperçu",
  "Pregled"
 ],
 [
  "Imported item name",
  "Importierter Artikelname",
  "Nom de l’article importé",
  "Naziv uvezene stavke"
 ],
 [
  "Imported item amount",
  "Importierte Artikelmenge",
  "Quantité de l’article importé",
  "Količina uvezene stavke"
 ],
 [
  "Already checked ",
  "Bereits abgehakt: ",
  "Déjà coché : ",
  "Već označeno: "
 ],
 [
  "Choose a plain .txt file up to 100 KB.",
  "Wähle eine einfache .txt-Datei bis 100 KB.",
  "Choisis un fichier .txt de 100 Ko maximum.",
  "Izaberi običnu .txt datoteku do 100 KB."
 ],
 [
  "Import shopping list",
  "Einkaufsliste importieren",
  "Importer une liste de courses",
  "Uvezi spisak za kupovinu"
 ],
 [
  "Close import",
  "Import schließen",
  "Fermer l’importation",
  "Zatvori uvoz"
 ],
 [
  "▤  Paste from clipboard",
  "▤  Aus Zwischenablage einfügen",
  "▤  Coller depuis le presse-papiers",
  "▤  Nalepi iz privremene memorije"
 ],
 [
  "Paste your list into the text field below.",
  "Füge deine Liste in das Textfeld unten ein.",
  "Colle ta liste dans le champ ci-dessous.",
  "Nalepi svoj spisak u tekstualno polje ispod."
 ],
 [
  "▧  Choose text file",
  "▧  Textdatei auswählen",
  "▧  Choisir un fichier texte",
  "▧  Izaberi tekstualnu datoteku"
 ],
 [
  "✎  Enter list manually",
  "✎  Liste manuell eingeben",
  "✎  Saisir la liste manuellement",
  "✎  Ručno unesi spisak"
 ],
 [
  "Close date range",
  "Zeitraumauswahl schließen",
  "Fermer la sélection de période",
  "Zatvori izbor perioda"
 ],
 [
  "Select month and year",
  "Monat und Jahr auswählen",
  "Choisir le mois et l’année",
  "Izaberi mesec i godinu"
 ],
 [
  "Select date range",
  "Zeitraum auswählen",
  "Choisir une période",
  "Izaberi period"
 ],
 [
  "Year",
  "Jahr",
  "Année",
  "Godina"
 ],
 [
  " unit",
  " Einheit",
  " unité",
  " jedinica"
 ],
 [
  " options",
  " Optionen",
  " options",
  " opcije"
 ],
 [
  "Verified label amounts per one selected unit. Leave unavailable values blank. Enter elemental nutrient amounts separately from compound weight.",
  "Geprüfte Etikettmengen je ausgewählter Einheit. Lass unbekannte Werte leer. Trage elementare Nährstoffmengen getrennt vom Verbindungsgewicht ein.",
  "Quantités vérifiées de l’étiquette par unité choisie. Laisse les valeurs indisponibles vides. Saisis les quantités élémentaires séparément du poids du composé.",
  "Proverene količine sa deklaracije po jednoj izabranoj jedinici. Nepoznate vrednosti ostavi prazne. Unesi količine elementarnih nutrijenata odvojeno od težine jedinjenja."
 ],
 [
  "Find label nutrient",
  "Nährstoff auf Etikett suchen",
  "Rechercher un nutriment de l’étiquette",
  "Pronađi nutrijent sa deklaracije"
 ],
 [
  "Magnesium upper limit applicability",
  "Anwendbarkeit der Magnesium-Obergrenze",
  "Applicabilité de la limite du magnésium",
  "Primena gornje granice magnezijuma"
 ],
 [
  "Magnesium form not verified",
  "Magnesiumverbindung nicht geprüft",
  "Forme de magnésium non vérifiée",
  "Oblik magnezijuma nije proveren"
 ],
 [
  "Verified form covered by EFSA upper limit",
  "Geprüfte Form unter EFSA-Obergrenze",
  "Forme vérifiée soumise à la limite EFSA",
  "Proveren oblik obuhvaćen gornjom granicom EFSA"
 ],
 [
  "Verified form outside this upper limit",
  "Geprüfte Form außerhalb dieser Obergrenze",
  "Forme vérifiée hors de cette limite",
  "Proveren oblik koji nije obuhvaćen ovom granicom"
 ],
 [
  "› Supplements",
  "› Supplemente",
  "› Compléments",
  "› Suplementi"
 ],
 [
  "Supplements taken ",
  "Eingenommene Supplemente ",
  "Compléments pris ",
  "Uzeti suplementi "
 ],
 [
  "View this supplement in ",
  "Dieses Supplement ansehen in ",
  "Voir ce complément dans ",
  "Pogledaj ovaj suplement u "
 ],
 [
  "this plan",
  "diesem Plan",
  "ce plan",
  "ovom planu"
 ],
 [
  "Browse more plans…",
  "Weitere Pläne durchsuchen…",
  "Parcourir d’autres plans…",
  "Pregledaj druge planove…"
 ],
 [
  "Plans",
  "Pläne",
  "Plans",
  "Planovi"
 ],
 [
  " · Consumed:",
  " · Eingenommen:",
  " · Consommé :",
  " · Uneto:"
 ],
 [
  "Consumed ",
  "Eingenommen ",
  "Consommé ",
  "Uneto "
 ],
 [
  "Intake · ",
  "Zufuhr · ",
  "Apport · ",
  "Unos · "
 ],
 [
  "Elemental ",
  "Elementares ",
  "Élémentaire : ",
  "Elementarni "
 ],
 [
  "Image too large.",
  "Das Bild ist zu groß.",
  "L’image est trop volumineuse.",
  "Slika je prevelika."
 ],
 [
  "Name of ",
  "Name von ",
  "Nom de ",
  "Naziv za "
 ],
 [
  "voice message",
  "Sprachnachricht",
  "message vocal",
  "glasovna poruka"
 ],
 [
  "View ",
  "Ansehen: ",
  "Voir ",
  "Pogledaj "
 ],
 [
  "Rename ",
  "Umbenennen: ",
  "Renommer ",
  "Preimenuj "
 ],
 [
  "Edit description of ",
  "Beschreibung bearbeiten: ",
  "Modifier la description de ",
  "Izmeni opis za "
 ],
 [
  "Description of ",
  "Beschreibung von ",
  "Description de ",
  "Opis za "
 ],
 [
  "At ",
  "Bei ",
  "Pour ",
  "Pri "
 ],
 [
  "About ",
  "Über ",
  "À propos de ",
  "O nutrijentu: "
 ],
 [
  "EFSA reference sex",
  "EFSA-Referenzgeschlecht",
  "Sexe de référence EFSA",
  "Pol za referentne vrednosti EFSA"
 ],
 [
  "EFSA age group",
  "EFSA-Altersgruppe",
  "Tranche d’âge EFSA",
  "Starosna grupa EFSA"
 ],
 [
  "Apply EFSA references",
  "EFSA-Referenzen anwenden",
  "Appliquer les références EFSA",
  "Primeni referentne vrednosti EFSA"
 ],
 [
  "Reference ",
  "Referenz ",
  "Référence ",
  "Referentna vrednost "
 ],
 [
  "Reference source / intended group",
  "Referenzquelle / Zielgruppe",
  "Source de référence / groupe concerné",
  "Izvor referentne vrednosti / predviđena grupa"
 ],
 [
  "Planned: ",
  "Geplant: ",
  "Prévu : ",
  "Planirano: "
 ],
 [
  "Total food ",
  "Lebensmittel gesamt ",
  "Total des aliments ",
  "Ukupno hrane "
 ],
 [
  " g · Vegetables ",
  " g · Gemüse ",
  " g · Légumes ",
  " g · Povrće "
 ],
 [
  "Whole recipe: ",
  "Gesamtes Rezept: ",
  "Recette entière : ",
  "Ceo recept: "
 ],
 [
  " serving",
  " Portion",
  " portion",
  " porcija"
 ],
 [
  "Template for ",
  "Vorlage für ",
  "Modèle pour ",
  "Šablon za "
 ],
 [
  "Remove ",
  "Entfernen: ",
  "Supprimer ",
  "Ukloni "
 ],
 [
  "Explicit dates override weekdays; weekdays override the default. Changes are issued with the next plan version.",
  "Einzelne Daten haben Vorrang vor Wochentagen; Wochentage vor dem Standard. Änderungen werden mit der nächsten Planversion veröffentlicht.",
  "Les dates précises priment sur les jours de semaine, qui priment sur le modèle par défaut. Les modifications seront publiées avec la prochaine version du plan.",
  "Pojedinačni datumi imaju prednost nad danima u nedelji, a oni nad podrazumevanim šablonom. Izmene se objavljuju sa sledećom verzijom plana."
 ],
 [
  "Edit references and source metadata. EFSA presets use the selected demographic and retain unknown values rather than inventing a target.",
  "Bearbeite Referenzen und Quellenangaben. EFSA-Vorgaben verwenden die ausgewählte Bevölkerungsgruppe und lassen unbekannte Werte offen.",
  "Modifie les références et leurs sources. Les préréglages EFSA utilisent la population choisie et conservent les valeurs inconnues sans inventer d’objectif.",
  "Izmeni referentne vrednosti i podatke o izvorima. Postavke EFSA koriste izabranu grupu i zadržavaju nepoznate vrednosti umesto da izmišljaju cilj."
 ],
 [
  "Month",
  "Monat",
  "Mois",
  "Mesec"
 ],
 [
  "No grouping",
  "Keine Gruppierung",
  "Aucun regroupement",
  "Bez grupisanja"
 ],
 [
  "Shared ingredients",
  "Gemeinsame Zutaten",
  "Ingrédients communs",
  "Zajednički sastojci"
 ],
 [
  "Other items",
  "Weitere Artikel",
  "Autres articles",
  "Ostale stavke"
 ],
 [
  "Checked… (",
  "Abgehakt… (",
  "Cochés… (",
  "Označeno… ("
 ],
 [
  "item",
  "Eintrag",
  "article",
  "stavka"
 ],
 [
  "items",
  "Einträge",
  "articles",
  "stavke"
 ],
 [
  "Toggle supplement intake",
  "Supplementeinnahme umschalten",
  "Modifier la prise du complément",
  "Promeni unos suplementa"
 ],
 [
  "Use JPG, PNG, WebP, HEIC, DOCX, PDF or TXT files, up to 10 MB each.",
  "Verwende JPG-, PNG-, WebP-, HEIC-, DOCX-, PDF- oder TXT-Dateien mit jeweils höchstens 10 MB.",
  "Utilise des fichiers JPG, PNG, WebP, HEIC, DOCX, PDF ou TXT de 10 Mo maximum chacun.",
  "Koristi JPG, PNG, WebP, HEIC, DOCX, PDF ili TXT datoteke, do 10 MB po datoteci."
 ],
 [
  "Enter a non-negative quantity.",
  "Gib eine nicht negative Menge ein.",
  "Saisis une quantité positive ou nulle.",
  "Unesi količinu koja nije negativna."
 ],
 [
  "Use a decimal or fraction, for example 0.5 or 1/2.",
  "Verwende eine Dezimalzahl oder einen Bruch, zum Beispiel 0,5 oder 1/2.",
  "Utilise un nombre décimal ou une fraction, par exemple 0,5 ou 1/2.",
  "Koristi decimalni broj ili razlomak, na primer 0,5 ili 1/2."
 ],
 [
  "The food catalogue could not be loaded.",
  "Der Lebensmittelkatalog konnte nicht geladen werden.",
  "Le catalogue alimentaire n’a pas pu être chargé.",
  "Katalog namirnica nije moguće učitati."
 ],
 [
  "Calories express the energy supplied by food and drinks.",
  "Kalorien beschreiben die Energie, die Lebensmittel und Getränke liefern.",
  "Les calories expriment l’énergie apportée par les aliments et les boissons.",
  "Kalorije izražavaju energiju koju daju hrana i piće."
 ],
 [
  "Your recorded food amounts determine energy intake. Energy needs vary with body size, activity and goals.",
  "Deine erfassten Lebensmittelmengen bestimmen die Energiezufuhr. Der Bedarf variiert mit Körpergröße, Aktivität und Zielen.",
  "Les quantités enregistrées déterminent l’apport énergétique. Les besoins varient selon le gabarit, l’activité et les objectifs.",
  "Unete količine hrane određuju unos energije. Potrebe za energijom zavise od veličine tela, aktivnosti i ciljeva."
 ],
 [
  "A coach-assigned energy goal is a planning tool. Compare a pattern of days rather than judging one meal.",
  "Ein Energieziel deines Coaches dient der Planung. Vergleiche den Verlauf mehrerer Tage, statt eine einzelne Mahlzeit zu bewerten.",
  "L’objectif énergétique donné par le coach sert à planifier. Observe la tendance sur plusieurs jours plutôt que de juger un repas.",
  "Energetski cilj koji postavi trener služi planiranju. Uporedi obrazac kroz više dana umesto da procenjuješ jedan obrok."
 ],
 [
  "Protein supplies amino acids used to build and maintain body tissues.",
  "Protein liefert Aminosäuren für den Aufbau und Erhalt von Körpergewebe.",
  "Les protéines apportent des acides aminés nécessaires à la construction et à l’entretien des tissus.",
  "Proteini daju aminokiseline koje se koriste za izgradnju i održavanje telesnih tkiva."
 ],
 [
  "Essential amino acids must be supplied by the diet. The amino acid chart uses measured values only; their combined mass is not assumed to equal total protein.",
  "Essenzielle Aminosäuren müssen über die Nahrung zugeführt werden. Die Grafik verwendet nur gemessene Werte; ihre Summe wird nicht mit dem Gesamtprotein gleichgesetzt.",
  "Les acides aminés essentiels doivent venir de l’alimentation. Le graphique utilise uniquement les valeurs mesurées ; leur somme n’est pas supposée égale aux protéines totales.",
  "Esencijalne aminokiseline moraju da se unose hranom. Grafikon koristi samo izmerene vrednosti; njihov zbir se ne smatra jednakim ukupnoj količini proteina."
 ],
 [
  "Protein sources can be spread across meals. Food preparation and the specific product change the composition.",
  "Proteinquellen lassen sich auf mehrere Mahlzeiten verteilen. Zubereitung und konkretes Produkt verändern die Zusammensetzung.",
  "Les sources de protéines peuvent être réparties entre les repas. La préparation et le produit précis modifient la composition.",
  "Izvori proteina mogu da se rasporede kroz obroke. Priprema hrane i konkretan proizvod menjaju sastav."
 ],
 [
  "Carbohydrates include sugars, starch and other carbohydrate constituents.",
  "Kohlenhydrate umfassen Zucker, Stärke und weitere Kohlenhydratbestandteile.",
  "Les glucides comprennent les sucres, l’amidon et d’autres constituants glucidiques.",
  "Ugljeni hidrati uključuju šećere, skrob i druge ugljenohidratne sastojke."
 ],
 [
  "Carbohydrates provide energy. Sugars are part of the carbohydrate total; they are not added to it again.",
  "Kohlenhydrate liefern Energie. Zucker gehört zur Kohlenhydratsumme und wird nicht erneut addiert.",
  "Les glucides fournissent de l’énergie. Les sucres font partie du total des glucides ; ils n’y sont pas ajoutés une seconde fois.",
  "Ugljeni hidrati daju energiju. Šećeri su deo ukupnih ugljenih hidrata i ne dodaju se ponovo."
 ],
 [
  "Fibre is displayed separately. Food composition definitions can vary between databases, so the recorded source is retained.",
  "Ballaststoffe werden separat angezeigt. Definitionen zur Lebensmittelzusammensetzung können zwischen Datenbanken abweichen; deshalb bleibt die erfasste Quelle erhalten.",
  "Les fibres sont affichées séparément. Les définitions de composition peuvent varier selon les bases ; la source enregistrée est donc conservée.",
  "Vlakna su prikazana posebno. Definicije sastava mogu da se razlikuju među bazama, pa se zabeleženi izvor čuva."
 ],
 [
  "Dietary fat supplies energy and includes different fatty acids.",
  "Nahrungsfett liefert Energie und enthält verschiedene Fettsäuren.",
  "Les lipides alimentaires fournissent de l’énergie et comprennent différents acides gras.",
  "Masti iz hrane daju energiju i sadrže različite masne kiseline."
 ],
 [
  "Fatty acids have different structures and roles. Saturated, monounsaturated and polyunsaturated fats are shown within total fat, never added to it again.",
  "Fettsäuren haben unterschiedliche Strukturen und Funktionen. Gesättigte, einfach und mehrfach ungesättigte Fettsäuren sind Teil des Gesamtfetts und werden nicht erneut addiert.",
  "Les acides gras ont des structures et des rôles différents. Les saturés, mono-insaturés et polyinsaturés sont compris dans les lipides totaux, sans y être ajoutés à nouveau.",
  "Masne kiseline imaju različite strukture i uloge. Zasićene, mononezasićene i polinezasićene masti prikazane su u okviru ukupnih masti i ne dodaju se ponovo."
 ],
 [
  "Use the measured composition of the actual food and preparation. An absent constituent is unavailable data rather than a reported zero.",
  "Verwende die gemessene Zusammensetzung des konkreten Lebensmittels und seiner Zubereitung. Ein fehlender Bestandteil bedeutet fehlende Daten, keinen gemeldeten Nullwert.",
  "Utilise la composition mesurée de l’aliment et de sa préparation réels. Un constituant absent correspond à une donnée indisponible, pas à une valeur nulle déclarée.",
  "Koristi izmeren sastav konkretne namirnice i načina pripreme. Nedostajući sastojak znači da podatak nije dostupan, a ne da je prijavljena vrednost nula."
 ],
 [
  "Sodium is an electrolyte involved in fluid balance, nerve signalling and muscle function.",
  "Natrium ist ein Elektrolyt, der am Flüssigkeitshaushalt, an Nervensignalen und an der Muskelfunktion beteiligt ist.",
  "Le sodium est un électrolyte qui participe à l’équilibre hydrique, aux signaux nerveux et au fonctionnement musculaire.",
  "Natrijum je elektrolit koji učestvuje u ravnoteži tečnosti, nervnim signalima i radu mišića."
 ],
 [
  "Most dietary sodium comes from salt in foods and cooking. Sodium and salt are related measurements and must not be added together.",
  "Das meiste Natrium stammt aus Salz in Lebensmitteln und beim Kochen. Natrium und Salz sind verwandte Messgrößen und dürfen nicht addiert werden.",
  "La plupart du sodium provient du sel des aliments et de la cuisine. Sodium et sel sont des mesures liées qui ne doivent pas être additionnées.",
  "Većina natrijuma u ishrani potiče od soli u hrani i pripremi. Natrijum i so su povezane mere i ne smeju da se sabiraju."
 ],
 [
  "A single day cannot establish long-term adequacy. Reference categories describe populations and do not replace an individual prescription.",
  "Ein einzelner Tag zeigt keine langfristige Bedarfsdeckung. Referenzkategorien beschreiben Bevölkerungsgruppen und ersetzen keine individuelle Vorgabe.",
  "Une seule journée ne permet pas de déterminer l’adéquation à long terme. Les références décrivent des populations et ne remplacent pas une prescription individuelle.",
  "Jedan dan ne može da pokaže dugoročnu adekvatnost unosa. Referentne kategorije opisuju stanovništvo i ne zamenjuju individualne preporuke."
 ],
 [
  "Magnesium participates in enzyme activity, muscle and nerve function, and energy metabolism.",
  "Magnesium ist an Enzymaktivität, Muskel- und Nervenfunktion sowie am Energiestoffwechsel beteiligt.",
  "Le magnésium participe à l’activité enzymatique, au fonctionnement musculaire et nerveux et au métabolisme énergétique.",
  "Magnezijum učestvuje u aktivnosti enzima, radu mišića i nerava i metabolizmu energije."
 ],
 [
  "Food magnesium and magnesium supplied by supplements contribute to the same nutrient intake. Compound weight is separate from elemental magnesium.",
  "Magnesium aus Lebensmitteln und Supplementen trägt zur selben Nährstoffzufuhr bei. Das Gewicht der Verbindung ist vom elementaren Magnesium getrennt.",
  "Le magnésium des aliments et celui des compléments contribuent au même apport. Le poids du composé est distinct du magnésium élémentaire.",
  "Magnezijum iz hrane i suplemenata doprinosi istom unosu nutrijenta. Težina jedinjenja je odvojena od količine elementarnog magnezijuma."
 ],
 [
  "The EFSA upper limit applies to particular added magnesium sources; it excludes naturally occurring magnesium in foods. Unknown chemical forms are kept neutral.",
  "Die EFSA-Obergrenze gilt für bestimmte zugesetzte Magnesiumquellen; natürlich vorkommendes Magnesium in Lebensmitteln ist ausgenommen. Unbekannte chemische Formen bleiben neutral.",
  "La limite EFSA concerne certaines sources de magnésium ajouté ; elle exclut le magnésium naturellement présent dans les aliments. Les formes chimiques inconnues restent neutres.",
  "Gornja granica EFSA važi za određene dodate izvore magnezijuma; ne uključuje prirodno prisutan magnezijum u hrani. Nepoznati hemijski oblici ostaju neutralni."
 ],
 [
  "Saturated fatty acids are one part of total dietary fat.",
  "Gesättigte Fettsäuren sind ein Teil des gesamten Nahrungsfetts.",
  "Les acides gras saturés font partie des lipides alimentaires totaux.",
  "Zasićene masne kiseline su deo ukupnih masti u ishrani."
 ],
 [
  "Their amounts vary by food and preparation. They are included within the total fat value.",
  "Ihre Mengen hängen von Lebensmittel und Zubereitung ab. Sie sind im Gesamtfettwert enthalten.",
  "Leurs quantités varient selon l’aliment et sa préparation. Elles sont comprises dans les lipides totaux.",
  "Njihove količine zavise od namirnice i pripreme. Uključene su u ukupnu vrednost masti."
 ],
 [
  "Changing food choices changes the fatty acid profile. No universal daily minimum or upper limit is invented.",
  "Andere Lebensmittel verändern das Fettsäureprofil. Es wird kein universeller täglicher Mindestwert oder Höchstwert erfunden.",
  "Changer les aliments modifie le profil en acides gras. Aucun minimum quotidien ni plafond universel n’est inventé.",
  "Promena izbora namirnica menja profil masnih kiselina. Ne izmišlja se univerzalni dnevni minimum ili gornja granica."
 ],
 [
  "The amounts shown come from the foods and portions in the selected context. Nutrient subtypes remain separate from parent totals to prevent double counting.",
  "Die angezeigten Mengen stammen aus den Lebensmitteln und Portionen im ausgewählten Kontext. Nährstoffuntergruppen bleiben von ihren Obergruppen getrennt, um Doppelzählung zu vermeiden.",
  "Les quantités affichées proviennent des aliments et portions du contexte choisi. Les sous-types restent séparés des totaux parents pour éviter un double comptage.",
  "Prikazane količine potiču od namirnica i porcija u izabranom kontekstu. Podvrste nutrijenata su odvojene od ukupnih vrednosti da se ne bi računale dva puta."
 ],
 [
  "Use the reference category and population that apply. Unavailable data, estimates and known partial amounts are labelled separately. A one-day shortfall is not a diagnosis.",
  "Verwende die passende Referenzkategorie und Bevölkerungsgruppe. Fehlende Daten, Schätzwerte und bekannte Teilmengen sind separat gekennzeichnet. Ein Defizit an einem Tag ist keine Diagnose.",
  "Utilise la référence et la population appropriées. Données indisponibles, estimations et quantités partielles sont identifiées séparément. Un apport insuffisant sur une journée n’est pas un diagnostic.",
  "Koristi odgovarajuću referentnu kategoriju i grupu stanovništva. Nedostupni podaci, procene i poznate delimične količine su posebno označeni. Manji unos tokom jednog dana nije dijagnoza."
 ],
 [
  "{nutrient} is a {kind}.",
  "{nutrient} gehört zur Gruppe: {kind}.",
  "{nutrient} appartient au groupe : {kind}.",
  "{nutrient} pripada grupi: {kind}."
 ],
 [
  "mineral",
  "Mineralstoffe",
  "minéraux",
  "minerali"
 ],
 [
  "vitamin",
  "Vitamine",
  "vitamines",
  "vitamini"
 ],
 [
  "constituent of the amino acid profile",
  "Bestandteile des Aminosäureprofils",
  "constituants du profil en acides aminés",
  "sastojci aminokiselinskog profila"
 ],
 [
  "measured food constituent",
  "gemessene Lebensmittelbestandteile",
  "constituants alimentaires mesurés",
  "izmereni sastojci hrane"
 ],
 [
  "Not established",
  "Nicht festgelegt",
  "Non établi",
  "Nije utvrđeno"
 ],
 [
  "Contribution to {date}’s total",
  "Beitrag zur Gesamtzufuhr für {date}",
  "Contribution au total du {date}",
  "Doprinos ukupnom unosu za {date}"
 ],
 [
  "Play recording",
  "Aufnahme abspielen",
  "Lire l’enregistrement",
  "Pusti snimak"
 ],
 [
  "Pause recording",
  "Aufnahme pausieren",
  "Mettre l’enregistrement en pause",
  "Pauziraj snimak"
 ],
 [
  "Resume recording",
  "Aufnahme fortsetzen",
  "Reprendre l’enregistrement",
  "Nastavi snimanje"
 ],
 [
  "Playback speed ",
  "Wiedergabegeschwindigkeit ",
  "Vitesse de lecture ",
  "Brzina reprodukcije "
 ],
 [
  "Rename recording",
  "Aufnahme umbenennen",
  "Renommer l’enregistrement",
  "Preimenuj snimak"
 ],
 [
  "Download recording",
  "Aufnahme herunterladen",
  "Télécharger l’enregistrement",
  "Preuzmi snimak"
 ],
 [
  "Audio waveform. Tap or drag to seek.",
  "Audiowellenform. Zum Spulen tippen oder ziehen.",
  "Forme d’onde audio. Appuie ou fais glisser pour avancer.",
  "Talasni oblik zvuka. Dodirni ili prevuci da premotaš."
 ],
 [
  "Paused / reviewing",
  "Pausiert / anhören",
  "En pause / réécoute",
  "Pauzirano / preslušavanje"
 ],
 [
  "Delete",
  "Löschen",
  "Supprimer",
  "Obriši"
 ],
 [
  "Send",
  "Senden",
  "Envoyer",
  "Pošalji"
 ],
 [
  "Recording · ",
  "Aufnahme · ",
  "Enregistrement · ",
  "Snimanje · "
 ],
 [
  "Recording",
  "Aufnahme läuft",
  "Enregistrement",
  "Snimanje"
 ],
 [
  "Enter a number from {min} to {max}.",
  "Gib eine Zahl von {min} bis {max} ein.",
  "Saisis un nombre de {min} à {max}.",
  "Unesi broj od {min} do {max}."
 ],
 [
  "Enter a number no greater than {max}.",
  "Gib eine Zahl von höchstens {max} ein.",
  "Saisis un nombre inférieur ou égal à {max}.",
  "Unesi broj koji nije veći od {max}."
 ],
 [
  "Enter a number of at least {min}.",
  "Gib eine Zahl von mindestens {min} ein.",
  "Saisis un nombre supérieur ou égal à {min}.",
  "Unesi broj od najmanje {min}."
 ]
];
const existingSources=new Set(nutritionTranslations.map(row=>row[0]));
nutritionTranslations.push(...additionalAppRows.filter(row=>!existingSources.has(row[0])));
for(const row of uxTranslationRows){const index=nutritionTranslations.findIndex(existing=>existing[0]===row[0]);if(index>=0)nutritionTranslations[index]=row;else nutritionTranslations.push(row);}
for(const row of nutritionAuditRows){const index=nutritionTranslations.findIndex(existing=>existing[0]===row[0]);if(index>=0)nutritionTranslations[index]=row;else nutritionTranslations.push(row);}
const lookup=new Map(nutritionTranslations.map(([en,...values])=>[en,[en,...values]]));
export function nutritionText(text,language=getLanguage()){return lookup.get(text)?.[['en','de','fr','sr'].indexOf(normalizeLanguage(language))]??errorText(text,language);}

export function nutritionMessage(text,values={},language=getLanguage()){return nutritionText(text,language).replace(/\{(\w+)\}/g,(token,key)=>Object.hasOwn(values,key)?String(values[key]):token);}
