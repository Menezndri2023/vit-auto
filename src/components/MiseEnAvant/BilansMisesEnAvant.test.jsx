import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import BilansMisesEnAvant from "./BilansMisesEnAvant.jsx";
import { I18nProvider } from "../../context/I18nContext";

// Bilan des mises en avant dans Statistiques (lot F3b, 02/01/2027).
const etat = vi.hoisted(() => ({ bilans: [] }));
vi.mock("../../context/AuthContext", () => ({
  useAuth: () => ({ authFetch: async () => ({ ok: true, json: async () => ({ bilans: etat.bilans }) }) }),
}));

const ouvrir = () => render(<I18nProvider><BilansMisesEnAvant /></I18nProvider>);

beforeEach(() => { etat.bilans = []; });

describe("Bilan des mises en avant", () => {
  it("rien du tout tant qu'aucune mise en avant n'a été faite", async () => {
    const { container } = ouvrir();
    await new Promise((r) => setTimeout(r, 20));
    expect(container.querySelector("[data-bilans-mea]")).toBeNull();
  });

  it("chiffres réels par mise en avant : visites, affichages, demandes et point de comparaison", async () => {
    etat.bilans = [
      { id: "b1", titre: "Dacia Logan", palier: "accueil_15", niveau: "accueil", libelle: "« Accueil » 15 jours", debut: "2027-01-02T12:00:00Z", fin: "2027-01-17T12:00:00Z", enCours: true, chiffres: { vues: 42, affichages: 1310, demandes: 3, demandesAvant: 1 } },
      { id: "b2", titre: null, palier: "7d", niveau: null, libelle: "7 jours", debut: "2026-12-01T00:00:00Z", fin: "2026-12-08T00:00:00Z", enCours: false, chiffres: null },
    ];
    const { container } = ouvrir();
    await screen.findByText("Bilan de vos mises en avant");
    const b1 = container.querySelector('[data-bilan="b1"]');
    expect(b1.textContent).toMatch(/Dacia Logan/);
    expect(b1.textContent).toMatch(/Accueil · 15 jours/);
    expect(b1.textContent).toMatch(/en cours/);
    expect(b1.querySelector("[data-vues]").textContent).toBe("42");
    expect(b1.querySelector("[data-affichages]").textContent).toBe("1310");
    expect(b1.querySelector("[data-demandes]").textContent).toBe("3");
    expect(b1.textContent).toMatch(/Avant : 1/);
    const b2 = container.querySelector('[data-bilan="b2"]');
    await waitFor(() => expect(b2.querySelector("[data-non-mesure]")).toBeTruthy());
    expect(b2.textContent).toMatch(/Annonce supprimée/);
    expect(b2.textContent).toMatch(/7 jours/);
  });
});
