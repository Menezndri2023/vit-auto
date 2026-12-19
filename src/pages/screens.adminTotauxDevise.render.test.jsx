import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs } from "../test/renderPage";
import CommissionsSection from "./admin/sections/CommissionsSection.jsx";
import VueEnsembleSection from "./admin/sections/VueEnsembleSection.jsx";

// 19/12 : les totaux Finance passaient par fmtUSD — 192 DH + 24 € devenaient
// « 1 904 DH » (montants pris pour des dollars puis convertis). Zéro conversion :
// un total par devise, côte à côte.

const carte = (libelle) => screen.getByText(libelle).parentElement.textContent;

describe("Admin — totaux Finance devise par devise", () => {
  beforeEach(() => { surveillerErreurs(); simulerApi(); });

  it("Commissions : un total par devise, sans conversion", () => {
    renderPage(<CommissionsSection
      commissions={[]} invoiceMonth="" invoiceYear={2026} loadCommissions={vi.fn()} setInvoiceMonth={vi.fn()} setInvoiceYear={vi.fn()}
      commissionsStats={{ count: 2, parDevise: [
        { devise: "MAD", count: 1, totalCommissions: 192, totalTransactions: 2400 },
        { devise: "EUR", count: 1, totalCommissions: 24, totalTransactions: 300 },
      ] }}
    />);
    const commissions = carte("Commissions générées");
    expect(commissions).toMatch(/192/);
    expect(commissions).toMatch(/24/);
    expect(commissions).toMatch(/·/);
    expect(commissions).not.toMatch(/1[\s.,]?904/);
    expect(carte("Montant total transactions")).not.toMatch(/23[\s.,]?802/);
  });

  it("Vue d'ensemble : chiffre d'affaires par devise", () => {
    renderPage(<VueEnsembleSection
      canSeeTab={() => true} disputedBk={0} ieRequests={[]} ieRequestsTotal={0} maxRev={1}
      pendingActivities={0} pendingCert={0} pendingDrivers={0} pendingIe={0} pendingImp={0} pendingInv={0}
      pendingKyc={0} pendingReports={0} pendingSub={0} pendingSvcReq={0} pendingValidationTotal={0} revByMonth={[]}
      setActiveTab={vi.fn()}
      stats={{ revenue: { parDevise: [{ devise: "MAD", total: 2400, thisMonth: 800 }, { devise: "EUR", total: 300, thisMonth: 0 }] } }}
    />);
    const texte = document.body.textContent;
    expect(texte).toMatch(/2[\s.,]?400/);
    expect(texte).toMatch(/300/);
    expect(texte).not.toMatch(/23[\s.,]?802/);
  });
});
