import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

// Messages du serveur traduits — lots 2 et 3 (30/12/2026) : réservations,
// annonces, compte, avis, messagerie, notifications, alertes ; pièces,
// chauffeurs, activités, paiements, abonnements, partenaires, vérification.
const { MESSAGES_CLIENT } = await import("../constants/messagesServeurClient.js");
const { MESSAGES_PARTENAIRES } = await import("../constants/messagesServeurPartenaires.js");
const { MESSAGES_IMPORT_EXPORT } = await import("../constants/messagesServeurImportExport.js");
const LOTS = { ...MESSAGES_CLIENT, ...MESSAGES_PARTENAIRES, ...MESSAGES_IMPORT_EXPORT };
const { MESSAGES_SERVEUR } = await import("../constants/messagesServeur.js");
const { traduireMessage } = await import("../middleware/langueReponse.js");

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const lireDossier = (d) => fs.readdirSync(d).flatMap((f) => {
  const p = path.join(d, f);
  return fs.statSync(p).isDirectory() ? lireDossier(p) : p.endsWith(".js") ? [fs.readFileSync(p, "utf8")] : [];
});

describe("Messages du serveur — lots 2 à 4", () => {
  it("chaque clé est un message réellement renvoyé par le code (sinon la traduction ne s'appliquerait jamais)", () => {
    const code = ["controllers", "middleware", "routes"].flatMap((d) => lireDossier(path.join(racine, d))).join("\n");
    // Dans le source, un guillemet peut être échappé (\") : les deux écritures comptent.
    const absentes = Object.keys(LOTS).filter((k) => !code.includes(k) && !code.includes(JSON.stringify(k).slice(1, -1)));
    expect(absentes).toEqual([]);
  });

  it("jamais les mots interdits (séquestre, entiercement) dans une traduction", () => {
    const tout = JSON.stringify(LOTS);
    expect(tout).not.toMatch(/s[ée]questre|entiercement|escrow|depósito en garantía|托管|ضمان مالي/i);
  });

  it("intégré au dictionnaire, quatre langues non vides", () => {
    for (const [fr, t] of Object.entries(LOTS)) {
      expect(MESSAGES_SERVEUR[fr]).toBe(t);
      for (const l of ["en", "ar", "es", "zh"]) expect(t[l]?.trim(), `${fr} (${l})`).toBeTruthy();
    }
  });

  it("traduit les messages de réservation, de compte et d'alerte", () => {
    expect(traduireMessage("Ce véhicule est déjà réservé sur ces dates.", "en")).toBe("This vehicle is already booked on these dates.");
    expect(traduireMessage("Compte bloqué.", "es")).toBe("Cuenta bloqueada.");
    expect(traduireMessage("Alerte supprimée.", "ar")).toBe("تم حذف التنبيه.");
    expect(traduireMessage("Le panier est vide.", "zh")).toBe("购物车为空。");
    expect(traduireMessage("Cette réservation est déjà payée.", "en")).toBe("This booking is already paid.");
    expect(traduireMessage("Le selfie est obligatoire pour soumettre votre dossier KYC.", "es")).toBe("El selfi es obligatorio para enviar su verificación.");
    expect(traduireMessage("Règlement déclaré. Le vendeur doit maintenant confirmer l'avoir reçu.", "en")).toBe("Payment declared. The seller must now confirm receiving it.");
    expect(traduireMessage("Ce devis a expiré.", "zh")).toBe("该报价已过期。");
    expect(traduireMessage("Le panier est vide.", "fr")).toBe("Le panier est vide.");
  });
});
