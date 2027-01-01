import { describe, it, expect, afterEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import VendorPublish from "./VendorPublish";
import { ecrirePrefill, clePrefill } from "../utils/brouillonImport";

// Import d'annonces export (lot I3, 31/12/2026) : « Publier cette ligne »
// dépose la ligne refusée ; Publier › Import/Export ouvre alors le formulaire
// d'annonce export pré-rempli, et la reprise est effacée.
afterEach(() => { try { localStorage.clear(); } catch { /* stockage indisponible */ } });

describe("Publier › Import/Export — annonce pré-remplie depuis un import", () => {
  it("ouvre le formulaire d'annonce export avec la ligne du fichier", async () => {
    const u = utilisateurTest("partenaire", { id: "u-export", isFounder: true, peutPublier: true, partnerActivity: "exportateur" });
    try { localStorage.setItem("vit-auto-user", JSON.stringify(u)); } catch { /* stockage indisponible */ }
    connecter(u);
    simulerApi({ user: u, routes: {
      "/api/import-export/importer-profile": { profile: { status: "verified" } },
      "/api/import-export/listings/mine": { listings: [] },
      "/api/partner/businesses": { businesses: [] },
    } });
    ecrirePrefill("export", "u-export", { title: "Peugeot 3008 GT", make: "Peugeot", model: "3008", year: 2021, sourceCountry: "FR", currency: "EUR", photos: ["https://exemple.test/x.jpg"] });
    renderPage(<VendorPublish />, { route: "/vendor/publish", path: "/vendor/publish" });
    expect(await screen.findByDisplayValue("Peugeot 3008 GT", undefined, { timeout: 8000 })).toBeTruthy();
    expect(screen.getByDisplayValue("Peugeot")).toBeTruthy();
    expect(screen.getByDisplayValue("3008")).toBeTruthy();
    await waitFor(() => expect(localStorage.getItem(clePrefill("export", "u-export"))).toBeNull());
    // Aucun champ hors liste (les photos restent à ajouter à la main).
    expect(document.body.innerHTML).not.toMatch(/exemple\.test/);
  }, 30000);
});
