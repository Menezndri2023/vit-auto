import { describe, it, expect } from "vitest";
import { delaiReponsePartenaire, MIN_REPONSES } from "../services/delaiReponse.js";
import Booking from "../models/Booking.js";
import { createUser, createVehicleDoc } from "./helpers/fixtures.js";

// Badge « Répond en général … » étendu à tous les métiers (2026-12-17) :
// médiane des réponses du partenaire sur ses réservations, rien sous
// MIN_REPONSES réponses mesurées.

const MIN = 60 * 1000;
const infos = { firstName: "Client", lastName: "Test", email: "client@vitauto-fixtures.fr", passportNumber: "P1234567" };

async function reponse(vehicle, client, minutes) {
  const cree = new Date(Date.now() - 3 * 864e5);
  return Booking.create({
    type: "location", client: client._id, clientInfo: infos, vehicle: vehicle._id, status: "confirmed",
    adminValidation: { status: "approved" }, montantTotal: 900, devise: "MAD",
    createdAt: cree, partnerRespondedAt: new Date(cree.getTime() + minutes * MIN),
  });
}

describe("Délai de réponse d'un partenaire, tous métiers", () => {
  it("rien tant qu'il n'y a pas assez de réponses", async () => {
    const p = await createUser({ role: "partenaire" });
    const c = await createUser({ role: "client" });
    const v = await createVehicleDoc({ owner: p._id });
    for (let i = 0; i < MIN_REPONSES - 1; i++) await reponse(v, c, 10);
    expect(await delaiReponsePartenaire(p._id)).toBeNull();
  });

  it("médiane des réponses d'un loueur, « répond vite » sous une heure", async () => {
    const p = await createUser({ role: "partenaire" });
    const c = await createUser({ role: "client" });
    const v = await createVehicleDoc({ owner: p._id });
    await reponse(v, c, 10);
    await reponse(v, c, 30);
    await reponse(v, c, 2000); // une demande oubliée ne fausse pas la médiane
    const d = await delaiReponsePartenaire(p._id);
    expect(d).toMatchObject({ medianeMinutes: 30, reponses: 3, repondVite: true, libelle: "en moins d'une heure" });
  });

  it("ne compte pas les réservations d'un autre partenaire", async () => {
    const p = await createUser({ role: "partenaire" });
    const autre = await createUser({ role: "partenaire" });
    const c = await createUser({ role: "client" });
    const vAutre = await createVehicleDoc({ owner: autre._id });
    for (let i = 0; i < 3; i++) await reponse(vAutre, c, 5);
    await createVehicleDoc({ owner: p._id });
    expect(await delaiReponsePartenaire(p._id)).toBeNull();
  });
});
