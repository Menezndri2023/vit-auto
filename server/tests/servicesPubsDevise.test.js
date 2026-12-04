import { describe, it, expect } from "vitest";
import ServiceRequest from "../models/ServiceRequest.js";
import { createRequest, setDecision } from "../controllers/serviceRequestController.js";
import { getAdConfig, validerGrillesPays } from "../services/pricingEngine.js";
import { tarifsImport } from "../utils/tarifsImport.js";
import { conversionDemandeService } from "../utils/demandeServiceDevise.js";
import { arrondirLocal } from "../utils/montantLocal.js";
import { createUser } from "./helpers/fixtures.js";
import { mockReqRes } from "./helpers/mockReqRes.js";

// Lot 5a (exploitant, 2026-12-04, « zéro conversion ») : devis des demandes de
// service dans la devise du pays du client, tarifs publicitaires et frais de
// dossier du crédit auto fixés par pays, dans la devise locale.
const appeler = async (fn, opts) => { const { req, res } = mockReqRes(opts); await fn(req, res); return res; };

describe("grilles par pays : publicités et crédit auto", () => {
  it("tarifs publicitaires : Maroc en DH, France en €, Côte d'Ivoire en FCFA", async () => {
    expect(await getAdConfig("banner", "MA")).toMatchObject({ montant: 100, devise: "MAD" });
    expect(await getAdConfig("seo", "FR")).toMatchObject({ montant: 23, devise: "EUR" });
    expect(await getAdConfig("homepage_feature", "CI")).toMatchObject({ montant: 12000, devise: "XOF" });
    expect(await getAdConfig("inexistant", "MA")).toBeNull();
  });

  it("frais de dossier du crédit auto dans la devise du pays de destination", async () => {
    expect(await tarifsImport("MA")).toMatchObject({ devise: "MAD", credit: { min: 1100, max: 22000 } });
    expect(await tarifsImport("SN")).toMatchObject({ devise: "XOF", credit: { min: 65000, max: 1300000 } });
  });

  it("la validation admin des grilles conserve publicités et crédit auto", () => {
    const { valeur, erreurs } = validerGrillesPays({ MA: { devise: "MAD", publicites: { banner: 120 }, importAssist: { creditMin: 1000, creditMax: 20000 } } });
    expect(erreurs).toEqual([]);
    expect(valeur.MA.publicites).toMatchObject({ banner: 120, seo: null });
    expect(valeur.MA.importAssist).toMatchObject({ creditMin: 1000, creditMax: 20000 });
  });
});

describe("demandes de service dans la devise du client", () => {
  it("client marocain : devis et commission en DH, montant saisi en DH", async () => {
    const client = await createUser({ country: "MA" });
    const admin = await createUser({ role: "admin" });
    let r = await appeler(createRequest, { user: client, body: { category: "garantie", details: { vehicleValue: 150000 } } });
    expect(r.statusCode).toBe(201);
    const id = r.body.request?._id || r.body._id;
    const enBase = await ServiceRequest.findById(id).lean();
    expect(enBase.details).toMatchObject({ vehicleValue: 150000, devise: "MAD" });

    r = await appeler(setDecision, { user: admin, params: { id: String(id) }, body: { status: "approved", quotedAmount: 2500 } });
    expect(r.statusCode).toBe(200);
    expect(r.body.request).toMatchObject({ quotedAmount: 2500, quotedCurrency: "MAD", quotedAmountUSD: null });
  });

  it("migration unique : ancien devis et montants USD repris dans la devise du client", () => {
    const maj = conversionDemandeService(
      { quotedAmountUSD: 100, quotedAmount: null, commission: { rate: 0.1, amount: 10 }, details: { amountUSD: "50", note: "x" } },
      "MAD", 10, arrondirLocal);
    expect(maj.$set).toMatchObject({ quotedAmount: 1000, quotedCurrency: "MAD", quotedAmountUSD: null, "commission.amount": 100, "commission.devise": "MAD", "details.amount": 500, "details.devise": "MAD" });
    expect(maj.$unset).toEqual({ "details.amountUSD": "" });
  });

  it("migration : rien à reprendre pour une demande déjà dans sa devise", () => {
    expect(conversionDemandeService({ quotedAmount: 900, quotedCurrency: "MAD", details: { amount: 900, devise: "MAD" } }, "MAD", 10, arrondirLocal)).toBeNull();
  });
});
