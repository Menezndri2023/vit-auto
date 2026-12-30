import { describe, it, expect, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi } from "../test/renderPage";
import PaymentResult from "./PaymentResult";
import TransitInscription from "./TransitInscription";
import BilletScan from "./BilletScan";
import pln from "../i18n/pagesLien";

// Pages ouvertes depuis un lien (30/12/2026) : retour de paiement, inscription
// Transit sur invitation, billet de séance — traduites, français inchangé.
const choisirLangue = (code) => { try { localStorage.setItem("vit_lang", code); } catch { /* stockage indisponible */ } };
afterEach(() => { try { localStorage.removeItem("vit_lang"); } catch { /* idem */ } });

describe("Pages ouvertes depuis un lien — en arabe", () => {
  it("retour de paiement confirmé", async () => {
    choisirLangue("ar");
    simulerApi({ routes: { "/api/payments/p1/status": { payment: { status: "completed", amount: 500, simulated: true } } } });
    renderPage(<PaymentResult />, { route: "/payment/success?paymentId=p1", path: "/payment/success" });
    expect(await screen.findByText(pln["pln.paiementOk"].ar)).toBeTruthy();
    expect(screen.getByText(pln["pln.sandbox"].ar)).toBeTruthy();
    expect(screen.queryByText("Paiement confirmé")).toBeNull();
  });

  it("inscription Transit, lien invalide", async () => {
    choisirLangue("ar");
    simulerApi({ routes: {} });
    renderPage(<TransitInscription />, { route: "/transit/inscription", path: "/transit/inscription" });
    expect(await screen.findByText(pln["pln.transitInvalide"].ar)).toBeTruthy();
    expect(screen.getByText(pln["pln.transitTitre"].ar)).toBeTruthy();
  });

  it("billet de séance sans connexion", async () => {
    choisirLangue("ar");
    simulerApi({ routes: {} });
    renderPage(<BilletScan />, { route: "/billet/j1", path: "/billet/:jeton" });
    expect(await screen.findByText(pln["pln.billetConnexion"].ar)).toBeTruthy();
    expect(screen.getByText(pln["pln.seConnecter"].ar)).toBeTruthy();
  });
});

describe("Pages ouvertes depuis un lien — le français ne change pas", () => {
  it("retour de paiement non abouti", async () => {
    simulerApi({ routes: { "/api/payments/p2/status": { payment: { status: "failed" } } } });
    renderPage(<PaymentResult />, { route: "/payment/cancel?paymentId=p2", path: "/payment/cancel" });
    expect(await screen.findByText("Paiement non abouti")).toBeTruthy();
    expect(screen.getByText("Mon tableau de bord")).toBeTruthy();
  });
});
