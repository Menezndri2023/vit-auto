import { describe, it, expect } from "vitest";
import mongoose from "mongoose";
import User from "../models/User.js";
import AcceptationConditions from "../models/AcceptationConditions.js";

// ═══════════════════════════════════════════════════════════════════════════
// LES DEUX PIÈGES DU PASSAGE À MONGOOSE 9 (2026-12-09)
// ═══════════════════════════════════════════════════════════════════════════
// 1. Les hooks `pre` ne reçoivent plus `next` : un `next()` y lève « next is
//    not a function » et bloque CHAQUE enregistrement. 38 hooks migrés.
// 2. Les mises à jour en pipeline (tableau) sont refusées par défaut : les
//    points de fidélité et le parrainage n'étaient plus crédités, en silence.

describe("Mongoose 9 — pièges verrouillés", () => {
  it("les mises à jour en pipeline sont autorisées (fidélité, parrainage, stock)", async () => {
    expect(mongoose.get("updatePipeline")).toBe(true);
    const u = await User.create({ firstName: "Test", lastName: "Pipeline", email: `pipeline-${Date.now()}@test.local`, password: "Motdepasse!123", role: "client", loyaltyPoints: 5 });
    await User.updateOne({ _id: u._id }, [{ $set: { loyaltyPoints: { $add: ["$loyaltyPoints", 10] } } }]);
    expect((await User.findById(u._id).lean()).loyaltyPoints).toBe(15);
  });

  it("un hook pre qui lève une erreur bloque toujours l'opération (immuabilité)", async () => {
    await expect(AcceptationConditions.updateOne({}, { $set: { version: 99 } })).rejects.toThrow(/immuable/i);
  });

  it("aucun modèle ne déclare encore un hook pre avec `next`", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const dossier = path.resolve(import.meta.dirname, "../models");
    const fautifs = fs.readdirSync(dossier).filter((f) => f.endsWith(".js"))
      .filter((f) => /\.pre\([^)]*function\s*\(\s*next\b/.test(fs.readFileSync(path.join(dossier, f), "utf8")));
    expect(fautifs).toEqual([]);
  });
});
