// ==================== CONDITIONS D'UTILISATION ====================
// Changer TERMS_VERSION quand le texte des conditions (index.html, #terms-modal) change : tous les comptes devront les accepter à nouveau.
const TERMS_VERSION = "2026-12-16b";
// Coordonnées affichées à l'article 13 des conditions. Renseigner l'une ou l'autre (laisser vide pour ne rien afficher).
const CONTACT = { whatsapp: "+223 78 33 96 89", whatsappDigits: "22378339689", payNumber: "+223 78 33 96 89", email: "businessshopfy78@gmail.com" };

// ==================== SUGGESTIONS « VILLE » ET « LYCÉE » (inscription) ====================
// Ce ne sont que des suggestions : l'élève peut toujours écrire autre chose. Rien n'est inventé :
//  - villes : régions du Mali et chefs-lieux de cercle (Wikipédia « Cercles of Mali » / « Regions of Mali »), plus Sévaré, Markala, Fana, Kalabancoro et Ouélessébougou (cartes du Mali) ;
//  - lycées : annuaire maliatlas.com (rubrique « Lycées et collèges »), Wikipédia, expat.com et OpenStreetMap, uniquement ceux dont la ville est indiquée.
// Liste NON exhaustive : à compléter ici quand l'administration confirme un nom (v = ville du lycée).
const MALI_VILLES = [
  "Bamako", "Abéïbara", "Ansongo", "Bafoulabé", "Banamba", "Bandiagara", "Bankass", "Barouéli", "Bla", "Bougouni", "Bourem",
  "Diéma", "Diré", "Djenné", "Dioïla", "Douentza", "Fana", "Gao", "Goundam", "Gourma-Rharous", "Kadiolo", "Kalabancoro",
  "Kangaba", "Kati", "Kayes", "Kéniéba", "Kidal", "Kita", "Kolokani", "Kolondiéba", "Koro", "Koulikoro", "Koutiala",
  "Macina", "Markala", "Ménaka", "Mopti", "Nara", "Niafunké", "Niono", "Nioro du Sahel", "Ouélessébougou", "San",
  "Ségou", "Sévaré", "Sikasso", "Taoudénit", "Tessalit", "Tin-Essako", "Tombouctou", "Tominian", "Ténenkou",
  "Yanfolila", "Yélimané", "Yorosso", "Youwarou"
];
const MALI_LYCEES = [
  { n: "Lycée Askia Mohamed", v: "Bamako" },
  { n: "Lycée Technique de Bamako", v: "Bamako" },
  { n: "Lycée Français Liberté", v: "Bamako" },
  { n: "Lycée Sankoré", v: "Bamako" },
  { n: "Lycée Aminata Ba", v: "Bamako" },
  { n: "Lycée Birgo", v: "Bamako" },
  { n: "Lycée Biya", v: "Bamako" },
  { n: "Lycée Bouillagui Fadiga", v: "Bamako" },
  { n: "Lycée Centre Culturel Islamique", v: "Bamako" },
  { n: "Lycée Chaîne Grise Mgr de Montclos", v: "Bamako" },
  { n: "Lycée Cheick Anta Diop", v: "Bamako" },
  { n: "Lycée Classique Moderne", v: "Bamako" },
  { n: "Lycée Complexe pour l'Amitié, la Solidarité et l'Excellence", v: "Bamako" },
  { n: "Lycée de Badalabougou", v: "Bamako" },
  { n: "Lycée de l'École de la Vie", v: "Bamako" },
  { n: "Lycée Dramane Diallo", v: "Bamako" },
  { n: "Lycée du Progrès", v: "Bamako" },
  { n: "Lycée d'Excellence", v: "Bamako" },
  { n: "Lycée Filly Dabo Sissoko", v: "Bamako" },
  { n: "Lycée Frahan Marie Thérèse", v: "Bamako" },
  { n: "Lycée Gandiamory Keita", v: "Bamako" },
  { n: "Lycée Ibrahima Ly", v: "Bamako" },
  { n: "Lycée Kankou Moussa", v: "Bamako" },
  { n: "Lycée Kounary", v: "Bamako" },
  { n: "Lycée La Fontaine du Savoir", v: "Bamako" },
  { n: "Lycée La Lanterne", v: "Bamako" },
  { n: "Lycée Lahadou Idrissa Touré", v: "Bamako" },
  { n: "Lycée Lassana Sylla", v: "Bamako" },
  { n: "Lycée Ba Marietou Diabaté", v: "Kati" },
  { n: "Lycée Dougoukolo Konaré", v: "Kayes" },
  { n: "Lycée Cabral", v: "Ségou" }
];

// ==================== DONNÉES PÉDAGOGIQUES & BASE INITIALE MON BAC ====================

// Date du Baccalauréat (AAAA-MM-JJ) : quand elle est publiée, la renseigner ici pour activer le compte à rebours de « Mon parcours ». Vide = pas de compte à rebours.
const BAC_DATE = "";
// Promotion « corrigés gratuits pour tous » : fin le 31 décembre 2026 à minuit (UTC = heure du Mali). La base ferme les essais à la même date (migration 0010).
// Après cette date, le site n'annonce plus la promotion (voir applyPromoCopy dans app.js).
const PROMO_FIN = "2027-01-01T00:00:00Z";
// Bandeau d'annonces défilantes (haut de la page de connexion et de l'espace élève). Une annonce disparaît toute seule à sa date « fin » (AAAA-MM-JJTHH:MM:SSZ ; vide = sans fin).
// Pour changer ou ajouter une annonce, modifier cette liste ; pour tout retirer, mettre [].
// v52 (18 décembre 2026) : bandeau retiré à la demande du propriétaire. Ancienne annonce, à remettre ici si besoin :
//   { texte: "🎁 Corrigés gratuits pour tous jusqu'au 31 décembre 2026 — ensuite, le Pass Annuel : 1 000 FCFA pour 12 mois.", fin: PROMO_FIN }
const ANNONCES = [];

const INITIAL_ANNALES = []; // les sujets sont dans catalogue.js (PDF hébergés)

const INITIAL_EXERCISES = []; // les sujets sont dans catalogue.js (PDF hébergés)

// Comptes et paiements : MON BAC démarre vide. Les inscrits réels sont ajoutés par l"inscription (sur l"appareil de l"élève).
const INITIAL_STUDENTS = [];

const INITIAL_TRANSACTIONS = [];

// Anciens faux comptes et faux paiements de démonstration (versions précédentes) : ils sont retirés au chargement.
const DEMO_STUDENT_IDS = ["stu-1", "stu-2", "stu-3", "stu-4", "stu-5", "stu-6", "stu-7", "stu-8", "stu-9", "stu-10"];
const DEMO_TX_REFS = ["TX-MB-9041", "TX-MB-9042", "TX-MB-9043", "TX-MB-9044", "TX-MB-9045", "TX-MB-9046", "TX-MB-9047"];

// Coefficient et durée de l'épreuve par série et par matière (utilisés par le chronomètre).
// Mathématiques : relevés dans l'en-tête des épreuves récentes du Bac malien (durée en minutes).
// Pour une autre matière, l'administrateur peut saisir le coefficient en ajoutant le sujet.
const EXAM_SPECS = {
  TSE:     { "Mathématiques": { coef: 4, minutes: 240 } },
  STI:     { "Mathématiques": { coef: 4, minutes: 240 } },
  TSEXP:   { "Mathématiques": { coef: 3, minutes: 180 } },
  TSECO:   { "Mathématiques": { coef: 3, minutes: 180 } },
  TSS:     { "Mathématiques": { coef: 1, minutes: 120 } },
  TLL:     { "Mathématiques": { coef: 1, minutes: 120 } },
  TAL:     { "Mathématiques": { coef: 1, minutes: 120 } },
  STG:     { "Mathématiques": { coef: 2, minutes: 180 }, "Mathématiques financières": { coef: 2, minutes: 120 } },
  "BAC-PRO": { "Mathématiques": { coef: 2, minutes: 180 } }
};

// ==================== ACCÈS ADMINISTRATION ====================
// Ni l'identifiant ni le mot de passe de l'administrateur ne sont écrits ici : seules leurs empreintes
// (PBKDF2-SHA256, avec sel) le sont. Pour changer d'identifiant ou de mot de passe, demande de nouvelles empreintes.
const ADMIN_AUTH = { idSalt: "", idIter: 1, idHash: "", pwSalt: "", pwIter: 1, pwHash: "" }; // mode serveur : l'admin est un compte Supabase

// Séries du Bac (liste sans sujet)
const SERIES_LIST = [
  { code: "TSECO", name: "Sciences économiques" },
  { code: "TSE", name: "Sciences exactes" },
  { code: "TSEXP", name: "Sciences expérimentales" },
  { code: "TSS", name: "Sciences sociales" },
  { code: "TLL", name: "Langues et littérature" },
  { code: "TAL", name: "Arts et littérature" },
  { code: "STG", name: "Sciences et techniques de gestion" },
  { code: "STI", name: "Sciences et techniques industrielles" },
  { code: "BAC-PRO", name: "Baccalauréat professionnel" },
];
