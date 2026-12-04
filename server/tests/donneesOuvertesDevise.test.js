import { describe, it, expect } from "vitest";
import InsuranceRequest from "../models/InsuranceRequest.js";
import Quote from "../models/Quote.js";
import Lead from "../models/Lead.js";
import { createRequest as creerAssurance } from "../controllers/insuranceController.js";
import { createQuote, createLead } from "../controllers/pmsController.js";
import { conversionReservationOuverte, conversionAssuranceOuverte, reservationOuverteEnUSD } from "../utils/donneesOuvertesDevise.js";
import { deviseDuPaysConnu } from "../utils/deviseImport.js";
import { arrondirLocal } from "../utils/montantLocal.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Lot 5b-2 (exploitant, 2026-12-04) : les enregistrements clos restent tels
// quels ; seules les données encore OUVERTES en USD sont reprises dans la
// devise du pays, et plus aucune création ne prend le dollar par défaut.
const appeler = async (fn, opts) => { const { req, res } = mockReqRes(opts); await fn(req, res); return res; };

describe("devise du pays, jamais le dollar par défaut", () => {
  it("Maroc en DH, Côte d'Ivoire en FCFA même sans fiche pays, pays inconnu en DH", async () => {
    expect(await deviseDuPaysConnu("MA")).toBe("MAD");
    expect(await deviseDuPaysConnu("CI")).toBe("XOF");
    expect(await deviseDuPaysConnu(null)).toBe("MAD");
  });

  it("demande d'assurance créée dans la devise du pays du client", async () => {
    const client = await createUser({ country: "CI" });
    const r = await appeler(creerAssurance, { user: client, body: { type: "auto", vehicleInfo: "Corolla" } });
    expect(r.statusCode).toBe(201);
    expect((await InsuranceRequest.findOne({ client: client._id }).lean()).devise).toBe("XOF");
  });

  it("lead et devis PMS sans devise choisie → devise du pays du partenaire", async () => {
    const partenaire = await createUser({ role: "partenaire", country: "MA" });
    let r = await appeler(createLead, { user: partenaire, body: { buyer: { name: "A" }, budget: { min: 100000 } } });
    expect(r.statusCode).toBe(201);
    expect((await Lead.findOne({ partnerId: partenaire._id }).lean()).budget.currency).toBe("MAD");
    r = await appeler(createQuote, { user: partenaire, body: { buyer: { name: "A" }, lines: [{ description: "Véhicule", qty: 1, unitPrice: 90000 }] } });
    expect(r.statusCode).toBe(201);
    const devis = await Quote.findOne({ partnerId: partenaire._id }).lean();
    expect(devis.currency).toBe("MAD");
    expect(devis.lines[0].currency).toBe("MAD");
  });

  it("devis PMS : la devise choisie par le partenaire est respectée", async () => {
    const partenaire = await createUser({ role: "partenaire", country: "MA" });
    await appeler(createQuote, { user: partenaire, body: { buyer: { name: "A" }, currency: "EUR", lines: [{ description: "Véhicule", qty: 1, unitPrice: 9000 }] } });
    const devis = await Quote.findOne({ partnerId: partenaire._id }).lean();
    expect(devis.currency).toBe("EUR");
    expect(devis.lines[0].currency).toBe("EUR");
  });
});

describe("migration unique des données ouvertes", () => {
  const ouverte = {
    devise: "USD", status: "pending", isPaid: false, acompteRegleLe: null,
    montantBase: 100, montantOptions: 20, montantTotal: 120, commissionAmount: 12, cautionAmount: 500,
    location: { deliveryFee: 15 }, modalitesPaiement: { acompteMontant: 36 },
  };

  it("réservation pas encore commencée ni réglée : montants convertis, devise du pays", () => {
    const op = conversionReservationOuverte(ouverte, "MAD", 10, arrondirLocal);
    expect(op.$set).toMatchObject({
      devise: "MAD", montantBase: 1000, montantOptions: 200, montantTotal: 1200, commissionAmount: 120,
      cautionAmount: 5000, "location.deliveryFee": 150, "modalitesPaiement.acompteMontant": 360,
    });
  });

  it("échéancier d'une mise à disposition chauffeur converti ligne à ligne", () => {
    const b = { ...ouverte, chauffeur: { contrat: { mensualiteUSD: 300, echeances: [{ numero: 1, montantUSD: 300 }, { numero: 2, montantUSD: 300 }] } } };
    const op = conversionReservationOuverte(b, "XOF", 600, arrondirLocal);
    expect(op.$set["chauffeur.contrat.mensualiteUSD"]).toBe(180000);
    expect(op.$set["chauffeur.contrat.echeances"].map((e) => e.montantUSD)).toEqual([180000, 180000]);
  });

  it("enregistrements clos laissés tels quels : payée, acompte réglé, commencée, terminée, annulée", () => {
    for (const b of [
      { ...ouverte, isPaid: true }, { ...ouverte, acompteRegleLe: new Date() },
      { ...ouverte, status: "in_progress" }, { ...ouverte, status: "completed" }, { ...ouverte, status: "cancelled" },
      { ...ouverte, devise: "MAD" },
    ]) {
      expect(reservationOuverteEnUSD(b)).toBe(false);
      expect(conversionReservationOuverte(b, "MAD", 10, arrondirLocal)).toBeNull();
    }
  });

  it("assurance non payée : prime et commission dans la devise du client ; payée ou refusée : inchangée", () => {
    const op = conversionAssuranceOuverte({ devise: "USD", status: "approved", premium: 80, commission: { amount: 8 } }, "MAD", 10, arrondirLocal);
    expect(op.$set).toEqual({ devise: "MAD", premium: 800, "commission.amount": 80 });
    expect(conversionAssuranceOuverte({ devise: "USD", isPaid: true, premium: 80 }, "MAD", 10, arrondirLocal)).toBeNull();
    expect(conversionAssuranceOuverte({ devise: "USD", status: "rejected" }, "MAD", 10, arrondirLocal)).toBeNull();
  });
});
