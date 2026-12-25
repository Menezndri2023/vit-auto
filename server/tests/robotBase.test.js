import { describe, it, expect } from "vitest";
import { reponseDeBase, langueDuMessage } from "../services/robotBase.js";

// Réponses gratuites du robot WhatsApp (25/12/2026) : base de l'assistant du
// site d'abord, Claude seulement pour le reste.
describe("Robot WhatsApp — base gratuite", () => {
  it("accusés de réception : aucune réponse", () => {
    for (const m of ["ok", "Ok 👍", "👍", "D'accord", "Merci beaucoup", "Bien reçu", "wakha"]) {
      expect(reponseDeBase(m), m).toEqual({ type: "silence" });
    }
  });

  it("question simple : réponse officielle avec liens complets vers le site", () => {
    const r = reponseDeBase("Comment devenir partenaire ?");
    expect(r).toMatchObject({ type: "reponse", intention: "devenir", simple: true, escalate: false });
    expect(r.texte).toContain("Créez un compte partenaire gratuit");
    expect(r.texte).toContain("https://vit-auto.com/register?role=partenaire");
    expect(reponseDeBase("Est-ce que je dois envoyer mon CV ? nous avons une flotte").intention).toBe("societe");
  });

  it("langue du message : anglais, arabe, espagnol ; français par défaut", () => {
    expect(langueDuMessage("How can I rent a car please?")).toBe("en");
    expect(langueDuMessage("كيف أحجز سيارة؟")).toBe("ar");
    expect(langueDuMessage("Hola, quiero alquilar un coche")).toBe("es");
    expect(langueDuMessage("Salam, wach kayn location f Agadir?")).toBe("fr");
    expect(reponseDeBase("How can I rent a car please?").texte).toMatch(/^Choose a vehicle in the catalogue/);
  });

  it("conseiller demandé, problème signalé : réponse + escalade", () => {
    expect(reponseDeBase("Je veux parler à un conseiller")).toMatchObject({ escalate: true, motif: "demande_conseiller" });
    expect(reponseDeBase("J'ai un problème avec le loueur")).toMatchObject({ intention: "probleme", escalate: true, motif: "probleme_signale" });
  });

  it("sa propre réservation, une négociation, hors sujet : la base s'abstient", () => {
    expect(reponseDeBase("Ma réservation n'est pas confirmée")).toBeNull();
    expect(reponseDeBase("J'ai réservé hier, toujours rien")).toBeNull();
    expect(reponseDeBase("Je veux négocier un tarif spécial pour une flotte de 40 véhicules")).toBeNull();
    expect(reponseDeBase("Vous faites des sites web ?")).toBeNull();
  });

  it("plusieurs sujets : piste gardée mais pas « simple » (Claude répondra s'il est là) ; « partenaire » ≠ pièces", () => {
    expect(reponseDeBase("Bonjour, comment réserver une voiture avec chauffeur et quelle caution ?").simple).toBe(false);
    expect(reponseDeBase("Comment payer ?")).toMatchObject({ intention: "paiement", simple: false });
    expect(reponseDeBase("C'est quoi le programme partenaire ?")?.intention).not.toBe("pieces");
  });
});
