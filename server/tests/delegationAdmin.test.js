import { describe, it, expect, vi } from "vitest";
import { prendre, confier, liberer, mesDossiers, dossiersDeFile, DelegationError } from "../services/delegationAdmin.js";
import PriseEnCharge from "../models/PriseEnCharge.js";
import Driver from "../models/Driver.js";
import Notification from "../models/Notification.js";
import { createUser, createDriverDoc } from "./helpers/fixtures.js";

// Lot 3 délégation (2026-12-10) : « je prends en charge » / « confier à… ».
// Seul l'admin général confie, reprend ou libère le dossier d'un autre.

const OPS = ["bookings", "catalogue", "partners", "moderation", "kyc", "users"];
const rejet = async (p) => { try { await p; } catch (e) { return e; } throw new Error("aurait dû échouer"); };

async function contexte() {
  const owner = await createUser({ role: "partenaire" });
  const fiche = await createDriverDoc({ owner: owner._id, status: "pending", firstName: "Karim", lastName: "Alaoui" });
  const nadia = await createUser({ role: "admin", firstName: "Nadia", lastName: "Ops", adminScope: OPS });
  const omar = await createUser({ role: "admin", firstName: "Omar", lastName: "Ops", adminScope: OPS });
  const support = await createUser({ role: "admin", firstName: "Sami", lastName: "Support", adminScope: ["support", "moderation"] });
  const direction = await createUser({ role: "admin", firstName: "Dir", lastName: "Gen", adminScope: [] });
  return { fiche, nadia, omar, support, direction };
}

describe("Délégation des dossiers admin", () => {
  it("un admin des Opérations prend un dossier ; un collègue ne peut pas le lui prendre ; la Direction le reprend", async () => {
    const { fiche, nadia, omar, direction } = await contexte();
    await prendre(nadia, "chauffeurs", fiche._id);
    const e = await rejet(prendre(omar, "chauffeurs", fiche._id));
    expect(e).toBeInstanceOf(DelegationError);
    expect(e).toMatchObject({ status: 409, code: "DEJA_PRIS" });
    expect(e.message).toContain("Nadia Ops");
    await prendre(direction, "chauffeurs", fiche._id);
    expect(String((await PriseEnCharge.findOne({ ref: fiche._id }).lean()).admin)).toBe(String(direction._id));
  });

  it("hors poste : le Support ne prend pas un chauffeur, et ne voit pas la file", async () => {
    const { fiche, support } = await contexte();
    expect(await rejet(prendre(support, "chauffeurs", fiche._id))).toMatchObject({ status: 403, code: "HORS_POSTE" });
    expect(await rejet(dossiersDeFile(support, "chauffeurs"))).toMatchObject({ status: 403 });
  });

  it("confier : Direction seulement, vers un admin qui couvre le domaine ; l'admin désigné est prévenu dans l'application", async () => {
    const { fiche, nadia, omar, support, direction } = await contexte();
    expect(await rejet(confier(nadia, "chauffeurs", fiche._id, omar._id))).toMatchObject({ status: 403, code: "DIRECTION_SEULEMENT" });
    expect(await rejet(confier(direction, "chauffeurs", fiche._id, support._id))).toMatchObject({ status: 409, code: "HORS_POSTE_CIBLE" });
    await confier(direction, "chauffeurs", fiche._id, omar._id, "Vérifier le permis");
    const p = await PriseEnCharge.findOne({ ref: fiche._id }).lean();
    expect(String(p.admin)).toBe(String(omar._id));
    expect(String(p.confiePar)).toBe(String(direction._id));
    const n = await vi.waitFor(async () => {
      const x = await Notification.findOne({ user: omar._id, titre: "📌 Dossier qui vous est confié" }).lean();
      if (!x) throw new Error("pas encore");
      return x;
    }, { timeout: 5000, interval: 50 });
    expect(n).toMatchObject({ type: "info", lien: "/admin?tab=mon_poste" });
    expect(n.message).toContain("Vérifier le permis");

    const file = await dossiersDeFile(direction, "chauffeurs");
    const d = file.dossiers.find((x) => x._id === String(fiche._id));
    expect(d).toMatchObject({ libelle: "Karim Alaoui", priseEnCharge: { admin: { nom: "Omar Ops" }, confiePar: "Dir Gen", moi: false } });
  });

  it("libérer : le titulaire ou la Direction ; un collègue non", async () => {
    const { fiche, nadia, omar, direction } = await contexte();
    const p = await prendre(nadia, "chauffeurs", fiche._id);
    expect(await rejet(liberer(omar, p._id))).toMatchObject({ status: 403 });
    await liberer(direction, p._id);
    expect(await PriseEnCharge.countDocuments({ ref: fiche._id })).toBe(0);
  });

  it("« Mes dossiers » : le dossier traité disparaît de lui-même ; la Direction voit la répartition", async () => {
    const { fiche, nadia, direction } = await contexte();
    await prendre(nadia, "chauffeurs", fiche._id);
    let r = await mesDossiers(nadia);
    expect(r.miens).toHaveLength(1);
    expect(r.miens[0]).toMatchObject({ file: "chauffeurs", tab: "chauffeurs", libelle: "Karim Alaoui" });
    const dir = await mesDossiers(direction);
    expect(dir.repartition.find((x) => x.admin.nom === "Nadia Ops").n).toBe(1);

    await Driver.updateOne({ _id: fiche._id }, { $set: { status: "approved" } });
    r = await mesDossiers(nadia);
    expect(r.miens).toHaveLength(0);
    expect(await PriseEnCharge.countDocuments({ ref: fiche._id })).toBe(0);
    expect(await rejet(prendre(nadia, "chauffeurs", fiche._id))).toMatchObject({ code: "DEJA_TRAITE" });
  });
});
