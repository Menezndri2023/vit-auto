import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";
import ActivitesSection from "./admin/sections/ActivitesSection.jsx";

// Publication directe (exploitant, 2026-12-16) : une activité d'un partenaire
// vérifié paraît dès l'envoi ; l'admin la contrôle APRÈS coup. Les activités
// publiées depuis moins de 7 jours viennent donc en tête, marquées « Nouveau ».

const activite = (over) => ({
  _id: "a1", title: "Quad", activityType: "quad", price: 500, prixDevise: "MAD", priceUnit: "per_person",
  owner: { firstName: "Karim" }, status: "approved", ...over,
});

function rendre(activeActivities) {
  const props = {
    COUNTRIES_CONFIG: [], activeActivities, activityRejectModal: null, activityRejectReason: "", activityTransferForm: {},
    activityTransferModal: null, activityTransferSaving: false, bookings: [], deactivateActiveActivity: vi.fn(),
    fmtUSD: (n) => `${n} $`, handleRejectActivity: vi.fn(), loadAll: vi.fn(), openActivityTransfer: vi.fn(),
    pendingActivities: 0, pendingActivitiesList: [], searchActivityTransferOwners: vi.fn(), setActivityRejectModal: vi.fn(),
    setActivityRejectReason: vi.fn(), setActivityTransferForm: vi.fn(), setActivityTransferModal: vi.fn(), setConfirm: vi.fn(),
    submitActivityTransfer: vi.fn(), updateActivityStatus: vi.fn(),
  };
  simulerApi();
  renderPage(<ActivitesSection {...props} />);
}

describe("Admin — onglet Activités (publication directe)", () => {
  let erreurs;
  beforeEach(() => { erreurs = surveillerErreurs(); });

  it("une activité publiée depuis moins de 7 jours vient en tête, marquée « Nouveau »", () => {
    const hier = new Date(Date.now() - 86400000).toISOString();
    rendre([
      activite({ _id: "ancienne", title: "Surf ancien" }),
      activite({ _id: "nouvelle", title: "Jet-ski nouveau", publieAutoLe: hier }),
    ]);
    expect(screen.getByText(/Activités actives \(2 dont 1 nouvelle\)/)).toBeTruthy();
    const titres = screen.getAllByText(/^(Surf ancien|Jet-ski nouveau)$/).map((n) => n.textContent);
    expect(titres).toEqual(["Jet-ski nouveau", "Surf ancien"]);
    expect(screen.getByText("Nouveau")).toBeTruthy();
    expect(screen.getByText(/publiée dès l'envoi/)).toBeTruthy();
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("une publication de plus de 7 jours n'est plus marquée « Nouveau »", () => {
    rendre([activite({ publieAutoLe: new Date(Date.now() - 10 * 86400000).toISOString() })]);
    expect(screen.queryByText("Nouveau")).toBeNull();
    expect(screen.getByText(/Activités actives \(1\)/)).toBeTruthy();
  });
});
