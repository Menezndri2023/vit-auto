import { describe, it, expect } from "vitest";
import { monPoste, FILES_ADMIN } from "../services/monPoste.js";
import Driver from "../models/Driver.js";
import { createUser, createDriverDoc } from "./helpers/fixtures.js";

// Lot 2 « Mon poste » (2026-12-10) : chaque administrateur ne voit que les
// files de ses domaines ; l'admin général voit tout, plus la charge par poste.

describe("Mon poste — accueil admin par poste", () => {
  it("Support : seulement ses files (assistance, signalements), jamais les chauffeurs ni la finance", async () => {
    const support = await createUser({ role: "admin", adminScope: ["support", "moderation"] });
    const r = await monPoste(support);
    expect(r.poste).toMatchObject({ cle: "support", label: "Support client" });
    expect(r.files.map((f) => f.domaine).every((d) => ["support", "moderation"].includes(d))).toBe(true);
    expect(r.files.map((f) => f.cle)).toEqual(expect.arrayContaining(["assistance", "signalements"]));
    expect(r.charge).toBeUndefined();
  });

  it("Opérations : chauffeur en attente compté, avec ancienneté et retard au-delà de 24 h ; la démo ne compte pas", async () => {
    const owner = await createUser({ role: "partenaire" });
    const vieux = await createDriverDoc({ owner: owner._id, status: "pending" });
    await Driver.collection.updateOne({ _id: vieux._id }, { $set: { createdAt: new Date(Date.now() - 30 * 3600e3) } });
    await createDriverDoc({ owner: owner._id, status: "pending" });
    await createDriverDoc({ owner: owner._id, status: "pending", demo: true });
    const ops = await createUser({ role: "admin", adminScope: ["bookings", "catalogue", "partners", "moderation", "kyc", "users"] });
    const r = await monPoste(ops);
    expect(r.poste.cle).toBe("operations_conformite");
    const f = r.files.find((x) => x.cle === "chauffeurs");
    expect(f).toMatchObject({ n: 2, enRetard: 1, tab: "chauffeurs", delaiH: 24 });
    expect(new Date(f.plusAncien).getTime()).toBeLessThan(Date.now() - 29 * 3600e3);
    expect(r.files[0].enRetard).toBeGreaterThan(0); // le retard passe en tête
    expect(r.files.some((x) => x.domaine === "finance" || x.domaine === "super_admin")).toBe(false);
  });

  it("Lecture seule : aucune file à traiter ; admin général : toutes les files + charge par poste et titulaires", async () => {
    const lecteur = await createUser({ role: "admin", adminScope: ["lecture_seule"] });
    expect((await monPoste(lecteur)).files).toEqual([]);

    await createUser({ role: "admin", firstName: "Sara", lastName: "Finances", adminScope: ["finance"] });
    const general = await createUser({ role: "admin", adminScope: [] });
    const r = await monPoste(general);
    expect(r.poste.cle).toBe("direction");
    expect(r.files).toHaveLength(FILES_ADMIN.length);
    const finance = r.charge.find((c) => c.cle === "finance");
    expect(finance.titulaires).toContain("Sara Finances");
    expect(r.charge.find((c) => c.cle === "import_export").titulaires).toEqual([]);
    expect(r.charge.map((c) => c.cle)).not.toContain("direction");
  });
});
