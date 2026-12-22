import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import RegistreVerification from "./RegistreVerification.jsx";

// Lot C2 (22/12/2026) : l'admin voit les contrôles automatiques du registre
// (vert / rouge / à regarder), ce que dit le registre officiel, et décide.
const pvDetail = {
  userId: { _id: "u1", firstName: "Claire", lastName: "Martin" },
  documents: { rccmDoc: "https://ik.imagekit.io/vitauto/docs/kbis.pdf" },
  registre: {
    siren: "552081317", denomination: "Vit Location", pdf: { producteur: "Infogreffe" },
    verification: {
      statut: "a_controler", le: "2026-12-22T10:00:00Z",
      controles: [
        { code: "officiel", libelle: "Entreprise confirmée par le registre officiel (INSEE / RNE)", ok: true, detail: "VIT LOCATION — NICE" },
        { code: "representant", libelle: "Le déposant est dirigeant de l'entreprise (identité vérifiée)", ok: false, detail: "Claire Martin ne figure pas parmi les dirigeants inscrits." },
        { code: "lecture", libelle: "Numéro lu sur le document", ok: null, detail: "PDF : lecture non effectuée (à regarder)." },
      ],
      officiel: { denomination: "VIT LOCATION", commune: "NICE", actif: true, dirigeants: [{ nom: "DURAND", prenoms: "PAUL", qualite: "Gérant" }] },
    },
  },
};

afterEach(() => { vi.restoreAllMocks(); });

describe("Admin — vérification du registre", () => {
  it("affiche le statut, les contrôles et le registre officiel", () => {
    render(<RegistreVerification pvDetail={pvDetail} headers={{}} onMaj={() => {}} showToast={() => {}} />);
    const bloc = screen.getByTestId("registre-verification");
    expect(bloc.textContent).toMatch(/À contrôler/);
    expect(bloc.textContent).toMatch(/SIREN552081317/);
    expect(within(screen.getByTestId("controle-representant")).getByLabelText("Non conforme")).toBeInTheDocument();
    expect(within(screen.getByTestId("controle-officiel")).getByLabelText("Conforme")).toBeInTheDocument();
    expect(within(screen.getByTestId("controle-lecture")).getByLabelText("À regarder")).toBeInTheDocument();
    expect(bloc.textContent).toMatch(/Dirigeants : PAUL DURAND \(Gérant\)/);
    expect(screen.getByRole("link", { name: /Ouvrir le document déposé/ }).getAttribute("href")).toBe(pvDetail.documents.rccmDoc);
  });

  it("refuser sans motif : bloqué ; avec motif : décision envoyée et dossier mis à jour", async () => {
    const showToast = vi.fn();
    const onMaj = vi.fn();
    const espion = vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, status: 200, json: async () => ({ success: true, verification: { registre: { verification: { statut: "refuse" } } } }) });
    render(<RegistreVerification pvDetail={pvDetail} headers={{ Authorization: "Bearer t" }} onMaj={onMaj} showToast={showToast} />);
    fireEvent.click(screen.getByRole("button", { name: "Refuser" }));
    expect(espion).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(expect.stringMatching(/motif/), "error");

    fireEvent.change(screen.getByLabelText("Motif de la décision"), { target: { value: "Gérant différent" } });
    fireEvent.click(screen.getByRole("button", { name: "Refuser" }));
    await waitFor(() => expect(onMaj).toHaveBeenCalled());
    const [url, options] = espion.mock.calls[0];
    expect(url).toBe("/api/partner-verif/admin/u1/registre");
    expect(JSON.parse(options.body)).toEqual({ decision: "refuser", motif: "Gérant différent" });
  });

  it("dépôt ancien sans numéro : contrôle manuel annoncé, pas de relance automatique", () => {
    render(<RegistreVerification pvDetail={{ userId: "u2", documents: { rccmDoc: "https://x.test/rc.jpg" } }} headers={{}} onMaj={() => {}} showToast={() => {}} />);
    expect(screen.getByText(/Aucun numéro saisi/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Relancer la vérification/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Valider le registre" })).toBeInTheDocument();
  });
});
