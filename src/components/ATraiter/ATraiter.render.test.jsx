import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ATraiter from "./ATraiter";
import { I18nProvider } from "../../context/I18nContext";
import { tempsRestant } from "../../utils/tempsRestant";

const dans = (min) => new Date(Date.now() + min * 60000).toISOString();
const DEMANDES = [
  { type: "reservation", id: "b1", reference: "VIT-LOC-1", libelle: "Location", titre: "Dacia Duster", client: "Salma B.", expireLe: dans(20), accepter: "direct", refuser: "motif", lien: "/vendor/dashboard?tab=commandes" },
  { type: "import_export", id: "t1", libelle: "Réservation import-export", titre: "Hilux 2022", expireLe: null, accepter: "direct", refuser: "motif", lien: "/import-export/transaction/t1" },
  { type: "essai", id: "l1", libelle: "Demande d'essai", titre: "Kia Sportage", accepter: "ouvrir", refuser: "ouvrir", lien: "/vendor/dashboard?tab=opportunites" },
];

function monter(props = {}, demandes = DEMANDES) {
  const fetchMock = vi.fn(async (url) => ({
    ok: true,
    json: async () => (String(url).includes("a-traiter") ? { demandes } : { message: "ok" }),
  }));
  vi.stubGlobal("fetch", fetchMock);
  const cb = { onAccepterReservation: vi.fn(), onRefuserReservation: vi.fn(), onOuvrirOnglet: vi.fn(), onCompte: vi.fn(), toastSuccess: vi.fn(), toastError: vi.fn() };
  render(<I18nProvider><MemoryRouter><ATraiter token="jeton" {...cb} {...props} /></MemoryRouter></I18nProvider>);
  return { fetchMock, cb };
}

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

describe("tempsRestant", () => {
  it("compte à rebours, urgent sous 30 min, délai dépassé", () => {
    const t0 = Date.parse("2026-12-22T10:00:00Z");
    expect(tempsRestant("2026-12-22T11:45:00Z", t0)).toEqual({ texte: "Expire dans 1 h 45", urgent: false });
    expect(tempsRestant("2026-12-22T10:20:00Z", t0)).toEqual({ texte: "Expire dans 20 min", urgent: true });
    expect(tempsRestant("2026-12-22T09:00:00Z", t0)).toEqual({ texte: "Délai dépassé", urgent: true });
    expect(tempsRestant(null, t0)).toBeNull();
  });
});

describe("<ATraiter>", () => {
  it("liste les demandes avec le délai et remonte leur nombre", async () => {
    const { cb } = monter();
    expect(await screen.findByTestId("a-traiter")).toBeInTheDocument();
    expect(screen.getByTestId("a-traiter-reservation")).toHaveTextContent("Location · VIT-LOC-1");
    expect(screen.getByTestId("a-traiter-reservation")).toHaveTextContent(/Expire dans 2\d min/);
    expect(cb.onCompte).toHaveBeenCalledWith(3);
  });

  it("réservation : Accepter et Refuser passent par les actions du tableau de bord", async () => {
    const { cb } = monter();
    const ligne = await screen.findByTestId("a-traiter-reservation");
    fireEvent.click(ligne.querySelector("button"));
    await waitFor(() => expect(cb.onAccepterReservation).toHaveBeenCalledWith("b1"));
    fireEvent.click(screen.getAllByRole("button", { name: "Refuser" })[0]);
    expect(cb.onRefuserReservation).toHaveBeenCalledWith("b1");
  });

  it("import-export : le refus exige un motif, puis appelle l'annulation", async () => {
    const { fetchMock, cb } = monter();
    await screen.findByTestId("a-traiter-import_export");
    fireEvent.click(screen.getAllByRole("button", { name: "Refuser" })[1]);
    const confirmer = screen.getByRole("button", { name: "Confirmer le refus" });
    expect(confirmer).toBeDisabled();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "Véhicule plus disponible" } });
    fireEvent.click(confirmer);
    await waitFor(() => expect(cb.toastSuccess).toHaveBeenCalled());
    const appel = fetchMock.mock.calls.find(([u]) => u === "/api/import-export/transactions/t1/cancel");
    expect(appel[1].method).toBe("PATCH");
    expect(JSON.parse(appel[1].body)).toEqual({ reason: "Véhicule plus disponible" });
  });

  it("essai : « Répondre » ouvre l'onglet concerné", async () => {
    const { cb } = monter();
    await screen.findByTestId("a-traiter-essai");
    fireEvent.click(screen.getByRole("button", { name: /Répondre/ }));
    expect(cb.onOuvrirOnglet).toHaveBeenCalledWith("opportunites");
  });

  it("rien en attente : message rassurant", async () => {
    monter({}, []);
    expect(await screen.findByTestId("a-traiter-vide")).toHaveTextContent("Aucune demande en attente");
  });

  // Audit des langues (30/12/2026) : composé dans la langue de la page à
  // partir des clés envoyées par le serveur ; le motif part en français.
  it("en arabe : libellés, titre par défaut, date et motifs traduits", async () => {
    localStorage.setItem("vit_lang", "ar");
    const ar = [
      { type: "essai", id: "l2", libelle: "Demande d'essai", titre: "Votre véhicule", detail: "Souhaité le 2027-01-02", client: "Client",
        cles: { libelle: "essai", titre: "vehicule", souhaite: "2027-01-02" }, accepter: "ouvrir", refuser: "ouvrir", lien: "/vendor/dashboard?tab=opportunites" },
      { type: "import_export", id: "t2", libelle: "Réservation import-export", titre: "Hilux 2022", cles: { libelle: "ie", titre: null },
        expireLe: null, accepter: "direct", refuser: "motif", lien: "/import-export/transaction/t2" },
    ];
    const { fetchMock } = monter({}, ar);
    expect(await screen.findByText("بانتظار المعالجة")).toBeInTheDocument();
    expect(screen.getByText("طلب تجربة قيادة")).toBeInTheDocument();
    expect(screen.getByText("مركبتك")).toBeInTheDocument();
    expect(screen.getByText("عميل · التاريخ المطلوب: 2027-01-02")).toBeInTheDocument();
    expect(screen.queryByText(/Demande d'essai|Votre véhicule|Souhaité|À traiter/)).toBeNull();
    fireEvent.click(screen.getAllByText("رفض")[0]);
    const choix = screen.getByRole("combobox");
    expect(screen.getByRole("option", { name: "المركبة لم تعد متاحة" })).toBeInTheDocument();
    fireEvent.change(choix, { target: { value: "Véhicule plus disponible" } });
    fireEvent.click(screen.getByText("تأكيد الرفض"));
    await waitFor(() => expect(fetchMock.mock.calls.some(([u, o]) => String(u).includes("/cancel") && JSON.parse(o.body).reason === "Véhicule plus disponible")).toBe(true));
  });
});
