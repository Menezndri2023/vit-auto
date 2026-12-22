import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ReponseReservation from "./ReponseReservation";

const A_TRAITER = {
  etat: "a_traiter", reference: "VIT-LOC-1", titre: "Dacia Duster", client: "Salma B.", detail: "Du 2027-09-01 au 2027-09-04",
  expireLe: new Date(Date.now() + 90 * 60000).toISOString(),
  motifs: [{ code: "vehicule_indisponible", libelle: "Véhicule devenu indisponible" }, { code: "autre", libelle: "Autre raison" }],
};

function monter(url, etat = A_TRAITER, reponse = { ok: true, body: { ok: true } }) {
  const fetchMock = vi.fn(async (u, opts) => (opts?.method === "POST"
    ? { ok: reponse.ok, json: async () => reponse.body }
    : { ok: true, json: async () => etat }));
  vi.stubGlobal("fetch", fetchMock);
  render(<MemoryRouter initialEntries={[url]}><ReponseReservation /></MemoryRouter>);
  return fetchMock;
}
const posts = (f) => f.mock.calls.filter(([, o]) => o?.method === "POST");

afterEach(() => vi.unstubAllGlobals());

describe("<ReponseReservation>", () => {
  it("ouvrir le lien n'envoie aucune réponse ; confirmer accepte", async () => {
    const f = monter("/reponse-reservation?j=JETON&choix=accepter");
    expect(await screen.findByTestId("resume-demande")).toHaveTextContent("Dacia Duster");
    expect(screen.getByText(/Expire dans 1 h 30|Expire dans 1 h 29/)).toBeInTheDocument();
    expect(posts(f)).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Confirmer l'acceptation" }));
    expect(await screen.findByRole("heading", { name: "Réservation acceptée" })).toBeInTheDocument();
    expect(JSON.parse(posts(f)[0][1].body)).toEqual({ j: "JETON", choix: "accepter" });
  });

  it("refuser : choix pré-sélectionné par le lien, motif obligatoire", async () => {
    const f = monter("/reponse-reservation?j=JETON&choix=refuser");
    const bouton = await screen.findByRole("button", { name: "Confirmer le refus" });
    expect(bouton).toBeDisabled();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "vehicule_indisponible" } });
    fireEvent.click(bouton);
    await screen.findByRole("heading", { name: "Réservation refusée" });
    expect(JSON.parse(posts(f)[0][1].body)).toEqual({ j: "JETON", choix: "refuser", motif: "vehicule_indisponible" });
  });

  it("demande déjà traitée : aucun bouton de réponse", async () => {
    monter("/reponse-reservation?j=JETON", { ...A_TRAITER, etat: "deja_traitee", statut: "confirmed", motifs: undefined });
    expect(await screen.findByRole("heading", { name: "Demande déjà traitée" })).toBeInTheDocument();
    expect(screen.getByText("Elle a été acceptée.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Confirmer/ })).toBeNull();
  });

  it("refus du serveur (traitée entre-temps) : message et état mis à jour", async () => {
    monter("/reponse-reservation?j=JETON", A_TRAITER, { ok: false, body: { message: "Cette demande a déjà été traitée.", etat: { ...A_TRAITER, etat: "deja_traitee", statut: "cancelled" } } });
    fireEvent.click(await screen.findByRole("button", { name: "Confirmer l'acceptation" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Demande déjà traitée" })).toBeInTheDocument());
  });

  it("lien sans jeton : invalide, sans appel", async () => {
    const f = monter("/reponse-reservation");
    expect(await screen.findByRole("heading", { name: "Lien invalide" })).toBeInTheDocument();
    expect(f).not.toHaveBeenCalled();
  });
});
