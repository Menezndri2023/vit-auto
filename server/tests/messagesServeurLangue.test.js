import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { MESSAGES_SERVEUR, LANGUES_MESSAGES } from "../constants/messagesServeur.js";
import { traduireMessage, langueDe } from "../middleware/langueReponse.js";

// Messages du serveur dans la langue de l'utilisateur (30/12/2026) : l'en-tête
// X-Langue choisit la langue, un message inconnu reste en français.
let app;
// Chargement du serveur complet : délai large (≈ 30 s à froid sur la machine de vérification).
beforeAll(async () => { ({ default: app } = await import("../server.js")); }, 120000);

describe("dictionnaire des messages du serveur", () => {
  it("chaque message a ses quatre traductions, non vides et différentes de la clé", () => {
    for (const [fr, trad] of Object.entries(MESSAGES_SERVEUR)) {
      for (const l of LANGUES_MESSAGES) {
        expect(trad[l], `${l} manquant pour « ${fr} »`).toBeTruthy();
        expect(trad[l].trim()).not.toBe("");
      }
      expect(trad.ar, `arabe identique au français pour « ${fr} »`).not.toBe(fr);
    }
  });

  it("langue inconnue ou absente = français ; message inconnu = inchangé", () => {
    expect(langueDe({ get: () => "de" })).toBe("fr");
    expect(langueDe({ get: () => undefined })).toBe("fr");
    expect(langueDe({ get: () => "EN" })).toBe("en");
    expect(traduireMessage("Message que personne n'a traduit.", "en")).toBe("Message que personne n'a traduit.");
    expect(traduireMessage("Erreur serveur.", "fr")).toBe("Erreur serveur.");
  });
});

describe("réponses de l'API traduites", () => {
  it("connexion refusée : anglais avec X-Langue: en, français sans en-tête", async () => {
    const corps = { identifier: `inconnu.${Date.now()}@example.test`, password: "Cheval-Bleu-Riviere-42" };
    const en = await request(app).post("/api/auth/login").set("X-Langue", "en").send(corps);
    expect(en.status).toBe(401);
    expect(en.body.message).toBe("Invalid credentials.");
    const fr = await request(app).post("/api/auth/login").send(corps);
    expect(fr.body.message).toBe("Identifiants invalides.");
  });

  it("validation : mot de passe trop courant en arabe, message et détail du champ", async () => {
    const r = await request(app).post("/api/auth/register").set("X-Langue", "ar").send({
      firstName: "Salma", lastName: "B", email: `courant.${Date.now()}@example.test`, password: "password123",
      country: "MA", majeur: true, consentement: true,
    });
    expect(r.status).toBe(422);
    const attendu = MESSAGES_SERVEUR["Ce mot de passe est trop courant : les pirates l'essaient en premier. Choisissez-en un autre (une phrase ou un mélange de mots et de chiffres)."].ar;
    expect(r.body.message).toBe(attendu);
    expect(r.body.details.some((e) => e.message === attendu)).toBe(true);
    expect(r.body.error).toBe(MESSAGES_SERVEUR["Données invalides"].ar);
  });

  it("l'application mobile (autre origine) peut envoyer X-Langue : contrôle préalable accepté", async () => {
    const r = await request(app).options("/api/auth/login")
      .set("Origin", "capacitor://localhost")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "content-type,x-langue");
    expect(r.status).toBeLessThan(300);
    expect(String(r.headers["access-control-allow-headers"]).toLowerCase()).toContain("x-langue");
  });
});
