import { describe, it, expect, vi } from "vitest";
import { noterOuvertureEspace, usageEspaces } from "../controllers/mesureEspaceController.js";
import MesureEspacePartenaire from "../models/MesureEspacePartenaire.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Mesure d'usage des espaces partenaire (étape 5, 2026-12-09) : base de
// décision avant de réunir ou de masquer une rubrique.

async function ouvrir(user, espace, rubrique) {
  const { req, res } = mockReqRes({ user, body: { espace, rubrique } });
  res.end = vi.fn(() => res);
  await noterOuvertureEspace(req, res);
  expect(res.statusCode).toBe(204);
}

async function lireUsage() {
  const { req, res } = mockReqRes({ query: { jours: "90" } });
  await usageEspaces(req, res);
  return res.body;
}

const rubrique = (u, espace, r) => u.espaces.find((e) => e.espace === espace).rubriques.find((x) => x.rubrique === r);

describe("Mesure d'usage des espaces partenaire", () => {
  it("compte les ouvertures et les partenaires distincts, sans conserver leur identifiant", async () => {
    const a = await createUser({ role: "partenaire" });
    const b = await createUser({ role: "partenaire" });
    await ouvrir(a, "outils-avances", "leads");
    await ouvrir(a, "outils-avances", "leads");
    await ouvrir(b, "outils-avances", "leads");
    await ouvrir(a, "mon-espace", "commandes");

    const u = await lireUsage();
    expect(rubrique(u, "outils-avances", "leads")).toEqual({ rubrique: "leads", ouvertures: 3, partenaires: 2 });
    expect(rubrique(u, "mon-espace", "commandes")).toEqual({ rubrique: "commandes", ouvertures: 1, partenaires: 1 });
    // Une rubrique jamais ouverte apparaît à 0 — c'est l'information recherchée.
    expect(rubrique(u, "espace-pro", "api")).toEqual({ rubrique: "api", ouvertures: 0, partenaires: 0 });
    expect(u.espaces.find((e) => e.espace === "outils-avances").partenaires).toBe(2);

    const brut = JSON.stringify(await MesureEspacePartenaire.find().lean());
    expect(brut).not.toContain(String(a._id));
    expect(brut).not.toContain(a.email);
  });

  it("ignore les admins, les comptes de test et les rubriques inconnues", async () => {
    const admin = await createUser({ role: "admin" });
    const test = await createUser({ role: "partenaire", isTestAccount: true });
    const p = await createUser({ role: "partenaire" });
    await ouvrir(admin, "mon-espace", "finances");
    await ouvrir(test, "mon-espace", "finances");
    await ouvrir(p, "mon-espace", "inexistante");
    await ouvrir(p, "espace-inconnu", "stats");

    expect(await MesureEspacePartenaire.countDocuments()).toBe(0);
    expect(rubrique(await lireUsage(), "mon-espace", "finances").ouvertures).toBe(0);
  });
});
