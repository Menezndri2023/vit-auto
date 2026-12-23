import { describe, it, expect } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import Logistique from "./Logistique";

// Demande logistique en 3 étapes (lot 4c, 23/12/2026) : quoi et trajet →
// détails et contact (repris du compte) → récapitulatif → envoyer.
const saisir = (id, v) => fireEvent.change(document.getElementById(id), { target: { value: v } });

describe("Demande logistique — 3 étapes", () => {
  it("contrôle par étape, contact pré-rempli, récapitulatif puis envoi", async () => {
    const client = utilisateurTest("client", { phone: "+212600000000", email: "salma@example.test" });
    connecter(client);
    const { fetchSimule } = simulerApi({ user: client, routes: {
      "/api/logistique/commandes-rattachables": { commandes: [] },
      "/api/logistique/demandes": { demandes: [], demande: { _id: "d1" } },
    } });
    renderPage(<Logistique />, { route: "/logistique" });

    expect((await screen.findByTestId("log-etape")).textContent).toBe("Étape 1 sur 3 — Quoi et trajet");
    expect(document.getElementById("log-tel")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Suivant →" }));
    expect(screen.getAllByRole("alert").some((a) => /pays de départ/.test(a.textContent))).toBe(true);
    expect(screen.getByTestId("log-etape").textContent).toMatch(/Étape 1 sur 3/);

    saisir("log-dep-pays", "FR"); saisir("log-dep-ville", "Marseille");
    saisir("log-arr-pays", "MA"); saisir("log-arr-ville", "Casablanca");
    saisir("log-marque", "Peugeot"); saisir("log-modele", "3008");
    fireEvent.click(screen.getByRole("button", { name: "Suivant →" }));

    expect(screen.getByTestId("log-etape").textContent).toBe("Étape 2 sur 3 — Détails et contact");
    expect(document.getElementById("log-tel").value).toBe("+212600000000");
    expect(document.getElementById("log-mail").value).toBe("salma@example.test");
    saisir("log-mode", "maritime");
    fireEvent.click(screen.getByRole("button", { name: "Voir le récapitulatif →" }));

    const recap = screen.getByTestId("recap-logistique").textContent;
    expect(recap).toMatch(/Marseille \(.+\) → Casablanca \(.+\)/);
    expect(recap).toContain("Peugeot 3008");
    expect(recap).toContain("+212600000000 · salma@example.test");
    expect(recap).toMatch(/Ce qui se passe ensuite/);
    fireEvent.click(screen.getByRole("button", { name: "Envoyer la demande" }));

    await waitFor(() => expect(fetchSimule.mock.calls.some(([u, o]) => u === "/api/logistique/demandes" && o?.method === "POST")).toBe(true));
    const [, o] = fetchSimule.mock.calls.find(([u, o2]) => u === "/api/logistique/demandes" && o2?.method === "POST");
    expect(JSON.parse(o.body)).toMatchObject({
      brouillon: false, typeBesoin: "vehicule", modeSouhaite: "maritime",
      depart: { pays: "FR", ville: "Marseille" }, arrivee: { pays: "MA", ville: "Casablanca" },
      contact: { telephone: "+212600000000", email: "salma@example.test" },
      marchandise: { vehicule: { marque: "Peugeot", modele: "3008" } },
    });
  });
});
