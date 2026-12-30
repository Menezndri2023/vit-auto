import { langueDuChemin } from "../i18n/langueUrl";

// Devise de la marque dans les cinq langues (30/12/2026). Hors du système de
// traduction parce que l'écran d'ouverture s'affiche AVANT le fournisseur de
// langue : la langue est lue dans l'adresse (/en/…, /ar/…), le français sinon.
export const DEVISE_MARQUE = {
  fr: "Achetez. Louez. Roulez.",
  en: "Buy. Rent. Drive.",
  ar: "اشترِ. استأجر. انطلق.",
  es: "Compra. Alquila. Conduce.",
  zh: "购买 · 租赁 · 出行",
};

export const deviseMarque = (lang) => {
  const l = lang || (typeof window !== "undefined" ? langueDuChemin(window.location.pathname) : null);
  return DEVISE_MARQUE[l] || DEVISE_MARQUE.fr;
};
