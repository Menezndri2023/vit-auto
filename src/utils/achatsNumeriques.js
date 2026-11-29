import { Capacitor } from "@capacitor/core";

// Règles des boutiques d'applications (Apple 3.1.1, Google Play) : un
// abonnement ou une option NUMÉRIQUE vendu dans une app doit passer par leur
// achat intégré. VIT AUTO vend abonnements et mises en avant par virement :
// décision de l'exploitant (2026-11-29), ils ne s'achètent pas dans les apps
// iOS/Android — seulement sur le site. Les apps n'affichent ni bouton d'achat
// ni lien vers un achat externe ; ce qui est déjà acquis reste utilisable, et
// la mise en avant INCLUSE dans un plan (gratuite) reste disponible.
export const achatsNumeriquesPermis = () => !Capacitor.isNativePlatform();

export const MESSAGE_ACHAT_HORS_APP =
  "Les abonnements et les mises en avant payantes ne s'achètent pas dans l'application.";
