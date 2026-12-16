import { describe, it, expect } from "vitest";
import { normaliserFicheChauffeur } from "../utils/ficheChauffeur.js";

// Application mobile d'avant le 12/12 (capture de l'exploitant, 2026-12-16) :
// son formulaire n'envoie ni les jours de disponibilité ni ce que comprend le
// prix — toute publication chauffeur y était refusée par le serveur. Ces deux
// champs ABSENTS désignent l'ancien formulaire : fiche acceptée, marquée à
// compléter (l'administration valide chaque chauffeur avant publication).
const base = { heuresParJournee: 8 };

describe("Fiche chauffeur — ancienne application", () => {
  it("ni jours ni contenu du prix envoyés : acceptée, marquée à compléter", () => {
    const r = normaliserFicheChauffeur(base, { exiger: true });
    expect(r.error).toBeNull();
    expect(r.champs.ficheACompleter).toEqual(["horaires", "inclus"]);
  });

  it("formulaire actuel avec des jours vides : toujours refusé", () => {
    const r = normaliserFicheChauffeur({ ...base, horaires: { jours: [] }, inclus: { carburant: true, peage: true, parking: true } }, { exiger: true });
    expect(r.error).toBe("Indiquez au moins un jour de disponibilité.");
  });

  it("formulaire actuel sans contenu du prix : toujours refusé", () => {
    const r = normaliserFicheChauffeur({ ...base, horaires: { jours: ["lun"] } }, { exiger: true });
    expect(r.error).toMatch(/Précisez ce que comprend votre prix/);
  });

  it("formulaire actuel complet : accepté, rien à compléter", () => {
    const r = normaliserFicheChauffeur({ ...base, horaires: { jours: ["lun", "sam"], debut: "08:00", fin: "20:00" }, inclus: { carburant: true, peage: false, parking: true } }, { exiger: true });
    expect(r.error).toBeNull();
    expect(r.champs.ficheACompleter).toBeUndefined();
    expect(r.champs.horaires.jours).toEqual(["lun", "sam"]);
  });

  it("modification (sans exigence) : jamais de marquage ajouté", () => {
    const r = normaliserFicheChauffeur({ title: "x" }, { exiger: false });
    expect(r.error).toBeNull();
    expect(r.champs.ficheACompleter).toBeUndefined();
  });
});
