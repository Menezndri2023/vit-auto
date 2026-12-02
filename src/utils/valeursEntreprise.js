import { nomPays } from "../constants/logistique";

// Revue du parcours partenaire (2026-12-02) : le dossier s'ouvrait VIDE alors
// que l'inscription vient de demander le RC, le pays, l'e-mail, le téléphone et
// le nom. Champ vide du dossier → valeur du compte ; une valeur déjà saisie dans
// le dossier n'est jamais remplacée.
export function valeursEntreprise(ci = {}, user = null) {
  const b = user?.business || {};
  const nom = [user?.firstName, user?.lastName].filter(Boolean).join(" ");
  return {
    legalName: ci.legalName || b.companyName || "",
    registrationNumber: ci.registrationNumber || b.rccm || "",
    registrationCountry: ci.registrationCountry || (user?.country ? nomPays(user.country) : ""),
    address: ci.address || b.address || "",
    website: ci.website || "",
    email: ci.email || user?.email || "",
    phone: ci.phone || user?.phone || "",
    whatsapp: ci.whatsapp || "",
    wechat: ci.wechat || "",
    mainContact: ci.mainContact || nom,
    mainContactPosition: ci.mainContactPosition || "",
    incorporationDate: ci.incorporationDate ? ci.incorporationDate.slice(0, 10) : "",
  };
}
