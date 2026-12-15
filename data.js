// ==================== CONDITIONS D'UTILISATION ====================
// Changer TERMS_VERSION quand le texte des conditions (index.html, #terms-modal) change : tous les comptes devront les accepter à nouveau.
const TERMS_VERSION = "2026-12-05";
// Coordonnées affichées à l'article 13 des conditions. Renseigner l'une ou l'autre (laisser vide pour ne rien afficher).
const CONTACT = { whatsapp: "+223 78 33 96 89", whatsappDigits: "22378339689", payNumber: "+223 78 33 96 89", email: "businessshopfy78@gmail.com" };

// ==================== DONNÉES PÉDAGOGIQUES & BASE INITIALE MON BAC ====================

// Date du Baccalauréat (AAAA-MM-JJ) : quand elle est publiée, la renseigner ici pour activer le compte à rebours de « Mon parcours ». Vide = pas de compte à rebours.
const BAC_DATE = "";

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
