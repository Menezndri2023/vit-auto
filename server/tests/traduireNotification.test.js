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

describe("lot N2 — essais, import-export, logistique (31/12/2026)", () => {
  it("traduit dates longues, heure, adresse et instructions d'un essai confirmé", () => {
    const fr = "Peugeot 208 — mardi 5 janvier 2027 à 14:00 — 12 rue Atlas. Instructions : sonner au portail Retrouvez tous les détails et le contact du service client dans votre espace.";
    expect(traduireTexteNotification(fr, "en"))
      .toBe("Peugeot 208 — Tuesday, 5 January 2027 at 14:00 — 12 rue Atlas. Instructions: sonner au portail Find all the details and customer service contact in your account.");
  });

  it("traduit le créneau et la ville non précisée d'une nouvelle demande d'essai", () => {
    const fr = "VIT-ESS-3 — Clio 5 : Karim (ville non précisée) souhaite essayer le véhicule le mercredi 6 janvier 2027 (Matin). Répondez sous 2 h : Accepter, proposer un autre créneau ou refuser.";
    expect(traduireTexteNotification(fr, "es"))
      .toBe("VIT-ESS-3 — Clio 5: Karim (ciudad no indicada) desea probar el vehículo el miércoles, 6 de enero de 2027 (Mañana). Responda en 2 h: Aceptar, proponer otra franja o rechazar.");
  });

  it("traduit « Motif : » et garde le motif saisi tel quel", () => {
    expect(traduireTexteNotification("Votre annonce \"Hilux 2021\" a été refusée. Motif : photos floues", "en"))
      .toBe("Your listing \"Hilux 2021\" has been declined. Reason: photos floues");
    expect(traduireTexteNotification("Votre candidature a été refusée.", "zh")).toBe("您的申请被拒绝。");
  });

  it("ne traduit pas les textes de l'ancien paiement par entiercement", () => {
    const fr = NOTIFICATIONS_TRADUITES.map(([f]) => f).join("\n");
    expect(fr).not.toMatch(/entiercement|séquestre|Fonds libérés|sécurisé/);
  });
});

describe("lot N3 — finance, réclamations, abonnements (31/12/2026)", () => {
  it("traduit une relance de facture avec montant et date", () => {
    expect(traduireTexteNotification("Rappel : facture FAC-2027-01 à régler avant le 10/01/2027", "ar"))
      .toBe("تذكير: الفاتورة FAC-2027-01 مستحقة قبل 10/01/2027");
  });

  it("traduit la mention sur les fonds d'une réclamation", () => {
    expect(traduireTexteNotification("L'équipe VIT AUTO a ouvert la réclamation REC-4. VIT AUTO ne détient pas les fonds de cette transaction et ne peut pas les récupérer.", "en"))
      .toBe("The VIT AUTO team has opened claim REC-4. VIT AUTO does not hold the funds for this transaction and cannot recover them.");
  });

  it("traduit les mois offerts par parrainage d'un plan actif", () => {
    expect(traduireTexteNotification("✅ Votre plan est actif", "es")).toBe("✅ Su plan está activo");
    expect(traduireTexteNotification("Le plan « Espace Pro » est actif jusqu'au 31/03/2027 (dont 2 mois offerts par parrainage) : classement prioritaire, mises en avant incluses, statistiques et assistance prioritaire.", "en"))
      .toBe("The “Espace Pro” plan is active until 31/03/2027 (including 2 months free through referral): priority ranking, featured placements included, statistics and priority support.");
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
    // Textes composés côté serveur par un choix de mot (ternaire) : le morceau
    // entier n'existe pas tel quel, mais chacun de ses éléments littéraux doit
    // rester dans le code.
    const COMPOSES = {
      "a accepté le devis ": ['"accepté" : "refusé"} le devis'],
      "a refusé le devis ": ['"accepté" : "refusé"} le devis'],
      "marquée comme résolue par le support.": ['"marquée comme résolue" : "clôturée"} par le support.'],
      "clôturée par le support.": ['"marquée comme résolue" : "clôturée"} par le support.'],
      "nouvelles annonces pour votre alerte « ": ['nouvelle${n > 1 ? "s" : ""} annonce${n > 1 ? "s" : ""} pour votre alerte « '],
      "nouvelle annonce pour votre alerte « ": ['nouvelle${n > 1 ? "s" : ""} annonce${n > 1 ? "s" : ""} pour votre alerte « '],
      "la mise en avant s'activera dès le solde reçu.": ['"l\'abonnement" : "la mise en avant"} s\'activera dès le solde reçu.'],
    };
    const absents = NOTIFICATIONS_TRADUITES
      .map(([fr]) => fr.split(/\{\d+\}/).map((s) => s.replace(/^[^\p{L}\p{N}«"'“(]+/u, "")).sort((a, b) => b.length - a.length)[0])
      .filter((morceau) => morceau && !code.includes(morceau) && !(COMPOSES[morceau] || [null]).every((e) => e && code.includes(e)));
    expect(absents).toEqual([]);
  });
});
