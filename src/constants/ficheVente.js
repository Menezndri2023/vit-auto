// Champs facultatifs de la fiche vente (22/12/2026) — mêmes clés et même
// contrôle que server/utils/ficheVente.js. Partagés entre la publication
// (VendorSubmit) et la modification d'annonce (VendorDashboard).
export const EQUIPEMENTS_VENTE = [
  ["gps", "GPS / navigation"], ["camera_recul", "Caméra de recul"], ["radar_recul", "Radar de recul"],
  ["bluetooth", "Bluetooth / CarPlay"], ["regulateur", "Régulateur de vitesse"], ["toit_ouvrant", "Toit ouvrant"],
  ["sieges_cuir", "Sièges en cuir"], ["jantes_alliage", "Jantes en alliage"], ["demarrage_sans_cle", "Démarrage sans clé"],
  ["ecran_tactile", "Écran tactile"],
];
// 17 caractères, sans I, O ni Q (norme ISO 3779).
export const RE_VIN = /^[A-HJ-NPR-Z0-9]{17}$/;
export const normaliserVin = (v) => String(v || "").toUpperCase().replace(/[\s-]/g, "");
