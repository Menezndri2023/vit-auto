import { describe, it, expect, vi } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, connecter, utilisateurTest } from "../test/renderPage";
import VendorSubmit from "./VendorSubmit";

// Capture de l'exploitant (2026-12-16) : « Publier l'annonce » d'un profil
// chauffeur répondait « Indiquez au moins un jour de disponibilité. » — refus
// du SERVEUR. Un ancien brouillon (sans jours) restauré ouvrait directement la
// dernière étape, que seule l'étape affichée était contrôlée. La publication
// contrôle maintenant toutes les étapes et ramène à celle qui est incomplète,
// sans rien envoyer.
describe("Publication d'un brouillon chauffeur incomplet", () => {
  it("ramène à l'étape des disponibilités, sans appel au serveur", async () => {
    const p = utilisateurTest("partenaire", { id: "u-brouillon", kycStatus: "VERIFIE", partnerActivity: "chauffeur" });
    localStorage.setItem("vit_vendor_draft_v1_u-brouillon", JSON.stringify({
      step: 7, adType: "chauffeur", formatSaisie: 2, tarifEntry: "300",
      identity: { typePubliant: "particulier", prenom: "Brahim", nom: "Test", telephone: "+212600000000", ville: "Marrakech", adresse: "Gueliz" },
      // Ancien brouillon : aucun jour coché.
      driver: { firstName: "Brahim", lastName: "Test", title: "Chauffeur", experience: "10 ans", permisCategorie: ["B"],
        ville: "Marrakech", disponibilite: "Temps plein", horaires: { jours: [], debut: "08:00", fin: "20:00", nuit: false },
        tarif: 300, heuresParJournee: 8, inclus: { carburant: true, peage: true, parking: true }, description: "Chauffeur expérimenté, ponctuel" },
    }));
    connecter(p);
    const { appels } = simulerApi({ user: p });
    const envois = [];
    const fetchSimule = globalThis.fetch;
    globalThis.fetch = vi.fn(async (url, opts) => {
      if (String(url).includes("/api/drivers") && opts?.method === "POST") envois.push(url);
      return fetchSimule(url, opts);
    });
    try {
      renderPage(<VendorSubmit />, { route: "/vendor/submit", path: "/vendor/submit" });
      const publier = await screen.findByRole("button", { name: /Publier mon profil/ }, { timeout: 5000 });
      fireEvent.click(publier);
      expect(await screen.findByText("Cochez au moins un jour de disponibilité")).toBeTruthy();
      await waitFor(() => expect(screen.queryByRole("button", { name: /Envoyer mon profil/ })).toBeNull());
      expect(screen.getByText(/Étape 2 sur 4 — Zone et disponibilité/)).toBeTruthy(); // ancienne étape 4 → page 2 (22/12/2026)
      expect(envois).toHaveLength(0);
      expect(appels.length).toBeGreaterThan(0);
    } finally {
      globalThis.fetch = fetchSimule;
      localStorage.clear();
    }
  });
});

// Lot I1 (31/12/2026) : une ligne refusée à l'import de flotte écrit ce
// brouillon ; le formulaire s'ouvre avec les valeurs du fichier.
describe("Publication pré-remplie depuis une ligne d'import", () => {
  it("le brouillon écrit par l'import remplit le formulaire", async () => {
    const { ecrireBrouillonPublication } = await import("../utils/brouillonImport");
    const p = utilisateurTest("partenaire", { id: "u-import", kycStatus: "VERIFIE", partnerActivity: "loueur" });
    expect(ecrireBrouillonPublication("u-import", { marque: "Kia", modele: "Picanto", annee: 2022, pricePerDay: 250, ville: "Rabat" })).toBe(true);
    connecter(p);
    simulerApi({ user: p });
    try {
      renderPage(<VendorSubmit />, { route: "/vendor/submit", path: "/vendor/submit" });
      expect(await screen.findByDisplayValue("Kia", undefined, { timeout: 5000 })).toBeTruthy();
      expect(screen.getByDisplayValue("Picanto")).toBeTruthy();
    } finally {
      localStorage.clear();
    }
  });
});

// Lot I4 (01/01/2027) : une ligne d'import de chauffeurs à compléter écrit le
// brouillon du formulaire chauffeur ; il s'ouvre avec les valeurs du fichier.
describe("Profil chauffeur pré-rempli depuis une ligne d'import", () => {
  it("le brouillon écrit par l'import remplit le formulaire chauffeur", async () => {
    const { ecrireBrouillonChauffeur } = await import("../utils/brouillonImport");
    const p = utilisateurTest("partenaire", { id: "u-import-drv", kycStatus: "VERIFIE", partnerActivity: "chauffeur", entityType: "entreprise", sellerType: "entreprise" });
    expect(ecrireBrouillonChauffeur("u-import-drv", {
      driver: { firstName: "Karim", lastName: "Idrissi", title: "Chauffeur week-end", ville: "Rabat", experience: "3 ans", experienceAnnees: 3,
        horaires: { jours: ["sam", "dim"], debut: "09:00", fin: "18:00", nuit: false }, tarif: "" },
      tarifEntry: "",
    })).toBe(true);
    connecter(p);
    simulerApi({ user: p });
    try {
      renderPage(<VendorSubmit />, { route: "/vendor/submit", path: "/vendor/submit" });
      expect(await screen.findByDisplayValue("Karim", undefined, { timeout: 5000 })).toBeTruthy();
      expect(screen.getByDisplayValue("Idrissi")).toBeTruthy();
      expect(screen.getByDisplayValue("Chauffeur week-end")).toBeTruthy();
    } finally {
      localStorage.clear();
    }
  });
});
