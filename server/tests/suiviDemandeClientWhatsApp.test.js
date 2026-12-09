import { describe, it, expect } from "vitest";
import { messageSuiviClient } from "../services/salesLeadNotifier.js";

// Le client d'une demande d'essai est prévenu sur WhatsApp par le modèle
// approuvé « suivi_demande_client » (2026-12-08) — le texte libre était
// refusé par Meta hors de la fenêtre de 24 h.

const lead = (client) => ({ reference: "SL-20261208-004", clientAccessToken: "jeton123", client });

describe("WhatsApp client : modèle suivi_demande_client", () => {
  it("3 variables sur une ligne, bouton vers le suivi (invité : avec jeton)", () => {
    const m = messageSuiviClient(
      lead({ firstName: "Karim", country: "MA" }),
      "VIT AUTO — Votre essai est confirmé ✅\nPeugeot 208\nsamedi 12 décembre à 10 h\nDétails :",
      "0612345678",
    );
    expect(m.template).toBe("suivi_demande_client");
    expect(m.language).toBe("fr");
    expect(m.pays).toBe("MA");
    expect(m.text).toBeUndefined();
    const [c1, c2, c3] = m.components[0].parameters.map((p) => p.text);
    expect(c1).toBe("Karim");
    expect(c2).toBe("Votre essai est confirmé ✅ · Peugeot 208 · samedi 12 décembre à 10 h · Détails");
    expect(c2).not.toMatch(/\n|\s{2,}/);
    expect(c3).toBe("SL-20261208-004");
    expect(m.components[1]).toEqual({ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "essai/SL-20261208-004?t=jeton123" }] });
  });

  it("client connecté : lien sans jeton ; prénom absent : jamais de variable vide", () => {
    const m = messageSuiviClient(lead({ userId: "6b185e0e6465853a218fbf6e" }), "Demande bien reçue. Suivi :", "+33612345678");
    expect(m.components[0].parameters[0].text).toBe("—");
    expect(m.components[0].parameters[1].text).toBe("Demande bien reçue. Suivi");
    expect(m.components[1].parameters[0].text).toBe("essai/SL-20261208-004");
    expect(m.userId).toBe("6b185e0e6465853a218fbf6e");
  });
});
