import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ATraiter from "./ATraiter";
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
  render(<MemoryRouter><ATraiter token="jeton" {...cb} {...props} /></MemoryRouter>);
  return { fetchMock, cb };
}

afterEach(() => vi.unstubAllGlobals());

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
});
