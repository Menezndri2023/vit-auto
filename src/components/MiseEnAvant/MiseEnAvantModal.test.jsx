import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import MiseEnAvantModal, { BadgeSponsorise } from "./MiseEnAvantModal.jsx";
import { I18nProvider } from "../../context/I18nContext";

// Fenêtre « Mettre en avant » commune à tous les métiers (lot F3a, 01/01/2027).
const etat = vi.hoisted(() => ({ me: null, appels: [] }));
const auth = vi.hoisted(() => ({
  authFetch: async (url, opts = {}) => {
    etat.appels.push({ url, opts });
    if (url === "/api/subscriptions/me") return { ok: true, json: async () => etat.me };
    if (url.startsWith("/api/subscriptions/boost/disponibilite")) {
      return etat.dispo ? { ok: true, json: async () => etat.dispo } : { ok: false, json: async () => ({}) };
    }
    if (url === "/api/subscriptions/boost" && etat.refus) return { ok: false, json: async () => etat.refus };
    return { ok: true, json: async () => ({ message: "Mise en avant active.", subscription: { boosts: [] } }) };
  },
}));
const toast = vi.hoisted(() => ({ success: () => {}, error: vi.fn() }));
vi.mock("../../context/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("../../context/ToastContext", () => ({ useToast: () => toast }));
vi.mock("../../context/CurrencyContext", () => ({ useCurrency: () => ({ formatLiteral: (m, d) => `${m} ${d === "MAD" ? "DH" : d}` }) }));
vi.mock("../../utils/achatsNumeriques", () => ({ achatsNumeriquesPermis: () => etat.achats !== false }));

const prix = (m) => ({ montant: m, devise: "MAD" });
const reponse = (extra = {}) => ({
  pricing: { boosts: {
    une_7: prix(49), une_15: prix(89), une_30: prix(149),
    accueil_7: prix(99), accueil_15: prix(179), accueil_30: prix(299), pack_une_5: prix(199),
  } },
  includedBoosts: { total: 0, utilises: 0, restants: 0 },
  includedAccueil: { total: 0, utilises: 0, restants: 0 },
  creditsUne: 0,
  ...extra,
});
const ouvrir = (cible, props = {}) => render(
  <I18nProvider><MiseEnAvantModal cible={cible} annonce={{ id: "a1", titre: "Mon annonce" }} onClose={() => {}} {...props} /></I18nProvider>,
);

beforeEach(() => { etat.me = reponse(); etat.appels = []; etat.achats = true; etat.dispo = null; etat.refus = null; toast.error.mockClear(); });
const place = (places, occupees, prochaineDateLibre = null) => ({ places, occupees, libre: occupees < places, prochaineDateLibre });

describe("Fenêtre « Mettre en avant »", () => {
  it("chauffeur : « À la une » seulement, prix du pays, pack proposé", async () => {
    const { container } = ouvrir("chauffeur");
    await screen.findByText("À la une");
    expect(container.querySelector('[data-palier="une_7"]').textContent).toMatch(/49 DH/);
    expect(container.querySelector('[data-palier="une_30"]').textContent).toMatch(/149 DH/);
    expect(container.querySelector('[data-palier^="accueil"]'), "aucune place d'accueil pour un chauffeur").toBeNull();
    expect(container.querySelector("[data-accueil-indispo]")).toBeTruthy();
    expect(container.querySelector("[data-pack]").textContent).toMatch(/199 DH/);
  });

  it("véhicule : les deux niveaux ; « Accueil » 30 jours à 299 DH", async () => {
    const { container } = ouvrir("vehicule");
    await screen.findByText("Accueil");
    expect(container.querySelector('[data-palier="accueil_30"]').textContent).toMatch(/299 DH/);
  });

  it("inclus dans la formule puis crédits du pack : « Incluse » / « Pack » au lieu du prix", async () => {
    etat.me = reponse({ includedBoosts: { total: 4, utilises: 1, restants: 3 } });
    const { container, unmount } = ouvrir("piece");
    await screen.findByText(/Incluses dans votre formule ce mois-ci : 3/);
    expect(container.querySelector('[data-palier="une_7"]').textContent).toMatch(/Incluse/);
    expect(container.querySelector('[data-palier="une_15"]').textContent).toMatch(/89 DH/);
    unmount();
    etat.me = reponse({ creditsUne: 4 });
    const r2 = ouvrir("piece");
    await screen.findByText(/Crédits du pack : 4/);
    expect(r2.container.querySelector('[data-palier="une_7"]').textContent).toMatch(/Pack/);
  });

  it("commande : cible, annonce et palier envoyés au serveur", async () => {
    const onDone = vi.fn();
    const { container } = ouvrir("annonce_ie", { onDone });
    await screen.findByText("À la une");
    fireEvent.click(container.querySelector('[data-palier="une_15"] input'));
    fireEvent.click(screen.getByRole("button", { name: "Confirmer" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    const envoi = etat.appels.find((a) => a.url === "/api/subscriptions/boost");
    expect(JSON.parse(envoi.opts.body)).toMatchObject({ cible: "annonce_ie", annonceId: "a1", tier: "une_15" });
  });

  it("application iOS/Android : aucun achat — seulement l'inclus, pas de pack", async () => {
    etat.achats = false;
    etat.me = reponse({ includedBoosts: { total: 4, utilises: 0, restants: 4 } });
    const { container } = ouvrir("vehicule");
    await screen.findByText(/Dans l'application/);
    expect(container.querySelector('[data-palier="une_7"]')).toBeTruthy();
    expect(container.querySelector('[data-palier="une_15"]')).toBeNull();
    expect(container.querySelector('[data-palier="accueil_7"]')).toBeNull();
    expect(container.querySelector("[data-pack]")).toBeNull();
  });

  it("places limitées (lot F3b) : niveau complet grisé avec la prochaine date libre, places restantes sinon", async () => {
    etat.dispo = { une: place(12, 12, "2027-01-09T10:00:00.000Z"), accueil: place(6, 2), dejaJusquAu: null };
    const { container } = ouvrir("vehicule");
    await screen.findByText("Accueil");
    await waitFor(() => expect(container.querySelector('[data-complet="une"]')).toBeTruthy());
    expect(container.querySelector('[data-complet="une"]').textContent).toMatch(/prochaine place libre le 9 janv\. 2027/);
    expect(container.querySelector('[data-palier^="une_"]'), "durées « À la une » masquées").toBeNull();
    expect(container.querySelector('[data-places="accueil"]').textContent).toBe("Places libres : 4 sur 6.");
    expect(screen.getByRole("button", { name: "Confirmer" }).disabled, "« À la une » 7 j présélectionnée mais complète").toBe(true);
    fireEvent.click(container.querySelector('[data-palier="accueil_7"] input'));
    expect(screen.getByRole("button", { name: "Confirmer" }).disabled).toBe(false);
  });

  it("annonce déjà mise en avant : date affichée, commande impossible", async () => {
    etat.dispo = { une: place(12, 3), accueil: place(6, 0), dejaJusquAu: "2027-01-20T12:00:00.000Z" };
    const { container } = ouvrir("vehicule");
    await waitFor(() => expect(container.querySelector("[data-deja]")).toBeTruthy());
    expect(container.querySelector("[data-deja]").textContent).toMatch(/Mise en avant jusqu'au 20 janv\. 2027/);
    expect(screen.getByRole("button", { name: "Confirmer" }).disabled).toBe(true);
  });

  it("refus « emplacement complet » du serveur : message traduit avec la date", async () => {
    etat.refus = { code: "EMPLACEMENT_COMPLET", message: "…", prochaineDateLibre: "2027-01-12T12:00:00.000Z" };
    ouvrir("chauffeur");
    await screen.findByText("À la une");
    fireEvent.click(screen.getByRole("button", { name: "Confirmer" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error.mock.calls[0][0]).toBe("Toutes les places sont prises : prochaine place libre le 12 janv. 2027.");
  });

  it("badge « Sponsorisé » traduit", () => {
    render(<I18nProvider><BadgeSponsorise /></I18nProvider>);
    expect(screen.getByText("Sponsorisé")).toBeTruthy();
  });
});
