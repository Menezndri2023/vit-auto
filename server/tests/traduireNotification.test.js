import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";
import { NOTIFICATIONS_TRADUITES } from "../constants/notificationsTraduites.js";
import { traduireTexteNotification, traduireNotification } from "../utils/traduireNotification.js";

// Notifications traduites à la lecture (30/12/2026) — voir utils/traduireNotification.js.
describe("traduireTexteNotification", () => {
  it("traduit un titre fixe en gardant le pictogramme de tête", () => {
    expect(traduireTexteNotification("✅ Réservation confirmée", "en")).toBe("✅ Booking confirmed");
    expect(traduireTexteNotification("⏰ Rappel — réservation en attente", "es")).toBe("⏰ Recordatorio: reserva pendiente");
  });

  it("recopie les valeurs variables dans la traduction", () => {
    expect(traduireTexteNotification("Votre réservation VIT-LOC-42 est confirmée.", "en")).toBe("Your booking VIT-LOC-42 is confirmed.");
    expect(traduireTexteNotification("Réservation VIT-9 expire dans 15 minutes sans réponse de votre part.", "ar"))
      .toBe("ينتهي الحجز VIT-9 خلال 15 دقيقة دون رد منك.");
    expect(traduireTexteNotification("Salma a laissé un avis 5/5 sur votre annonce.", "zh")).toBe("Salma 对您的信息给出了 5/5 的评价。");
  });

  it("laisse intact un texte inconnu, le français et une langue inconnue", () => {
    expect(traduireTexteNotification("Message libre écrit par l'équipe", "en")).toBe("Message libre écrit par l'équipe");
    expect(traduireTexteNotification("✅ Réservation confirmée", "fr")).toBe("✅ Réservation confirmée");
    expect(traduireTexteNotification("✅ Réservation confirmée", "de")).toBe("✅ Réservation confirmée");
    expect(traduireTexteNotification(null, "en")).toBeNull();
  });

  it("traduit titre et message d'un document sans le modifier", () => {
    const doc = { _id: "n1", titre: "❌ Réservation expirée", message: "Votre réservation VIT-1 a expiré faute de réponse du partenaire. Nous vous invitons à réserver un autre véhicule.", lu: false };
    const t = traduireNotification(doc, "en");
    expect(t).toMatchObject({ _id: "n1", lu: false, titre: "❌ Booking expired" });
    expect(t.message).toBe("Your booking VIT-1 expired because the partner did not reply. We invite you to book another vehicle.");
    expect(doc.titre).toBe("❌ Réservation expirée");
    expect(traduireNotification(doc, "fr")).toBe(doc);
  });
});

describe("dictionnaire des notifications", () => {
  it("chaque traduction porte exactement les valeurs variables du français", () => {
    const reperes = (s) => (s.match(/\{\d+\}/g) || []).sort().join(",");
    for (const [fr, ...trads] of NOTIFICATIONS_TRADUITES) {
      expect(trads).toHaveLength(4);
      for (const t of trads) {
        expect(t, fr).toBeTruthy();
        expect(reperes(t), `${fr} → ${t}`).toBe(reperes(fr));
      }
    }
  });

  it("aucun modèle trop général (texte fixe d'au moins 8 caractères)", () => {
    for (const [fr] of NOTIFICATIONS_TRADUITES) {
      expect(fr.replace(/\{\d+\}/g, "").replace(/[^\p{L}]/gu, "").length, fr).toBeGreaterThanOrEqual(8);
    }
  });

  it("chaque modèle correspond à un texte réellement écrit par le serveur", () => {
    // Le plus long morceau fixe de chaque modèle doit figurer dans le code : un
    // texte reformulé côté serveur sans mise à jour d'ici échoue ICI.
    const sources = [];
    (function marcher(d) {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (/node_modules|tests|constants[\\/]notificationsTraduites/.test(p)) continue;
        if (statSync(p).isDirectory()) marcher(p); else if (p.endsWith(".js")) sources.push(readFileSync(p, "utf8"));
      }
    })(join(process.cwd()));
    const code = sources.join("\n").replace(/\\"/g, "\"").replace(/\\'/g, "'");
    const absents = NOTIFICATIONS_TRADUITES
      .map(([fr]) => fr.split(/\{\d+\}/).map((s) => s.replace(/^[^\p{L}\p{N}«"'“(]+/u, "")).sort((a, b) => b.length - a.length)[0])
      .filter((morceau) => morceau && !code.includes(morceau));
    expect(absents).toEqual([]);
  });
});
