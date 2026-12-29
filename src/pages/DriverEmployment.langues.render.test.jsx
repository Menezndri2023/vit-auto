import { describe, it, expect, afterEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, connecter, utilisateurTest, simulerApi, surveillerErreurs, MOTIFS_DE_PLANTAGE } from "../test/renderPage";

import DriverEmployment from "./DriverEmployment";

// Proposition d'embauche d'un chauffeur dans la langue de l'interface
// (28/12/2026). La confirmation dit ce que fait le serveur : transmission
// directe au chauffeur (aucune validation de VIT AUTO), réponse annoncée par
// notification et e-mail (filet e-mail des notifications, type de transaction).
const chauffeur = {
  _id: "6a720fd86c7c2ebcde959773", firstName: "Isaac", lastName: "Bassono", title: null, experience: 7,
  zone: "Casablanca", ville: "Casablanca", country: "MA", status: "approved", images: [], proposeEmploi: true,
  owner: { _id: "6a691050a0b974306437c94f" },
};
const ouvrir = (lang) => {
  if (lang) localStorage.setItem("vit_lang", lang);
  const client = utilisateurTest("client");
  connecter(client);
  const { fetchSimule } = simulerApi({ user: client, routes: { "/api/drivers": [chauffeur], [`/api/drivers/${chauffeur._id}`]: { driver: chauffeur }, "/api/driver-employment": { request: { _id: "x" } } } });
  const rendu = renderPage(<DriverEmployment />, { route: `/driver-employment/${chauffeur._id}`, path: "/driver-employment/:id" });
  return { fetchSimule, ...rendu };
};
const remplirEtEnvoyer = (container, bouton) => {
  fireEvent.change(container.querySelector('input[type="date"]'), { target: { value: "2027-02-01" } });
  fireEvent.change(container.querySelector('input[type="number"]'), { target: { value: "5000" } });
  fireEvent.click(screen.getByRole("button", { name: bouton }));
};

describe("Proposition d'embauche — langues", () => {
  afterEach(() => localStorage.removeItem("vit_lang"));

  it("en arabe : formulaire traduit, envoi inchangé, confirmation traduite", async () => {
    const erreurs = surveillerErreurs();
    const { container, fetchSimule } = ouvrir("ar");
    expect(await screen.findByText("التوظيف بدوام كامل", { exact: false }, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("سائق محترف")).toBeTruthy();
    expect(screen.getByText(/7 سنوات من الخبرة/)).toBeTruthy();
    expect(screen.getByLabelText("عقد غير محدد المدة")).toBeTruthy();
    expect(screen.getByText("الراتب الشهري المقترح *")).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "عملة الراتب" })).toBeTruthy();
    remplirEtEnvoyer(container, "إرسال عرض التوظيف");
    expect(await screen.findByText("تم إرسال العرض!")).toBeTruthy();
    expect(screen.getByText(/تم إرسال عرض العقد غير محدد المدة الخاص بـ Isaac Bassono مباشرة إلى السائق/)).toBeTruthy();
    const envoi = fetchSimule.mock.calls.find(([u, o]) => String(u).endsWith("/api/driver-employment") && o?.method === "POST");
    expect(JSON.parse(envoi[1].body)).toMatchObject({ contractType: "cdi", startDate: "2027-02-01", proposedSalary: 5000 });
    expect(erreurs.filter((e) => MOTIFS_DE_PLANTAGE.test(e))).toEqual([]);
  });

  it("en français : formulaire identique, confirmation fidèle au circuit réel", async () => {
    const { container } = ouvrir();
    expect(await screen.findByText("Employer à temps plein", { exact: false }, { timeout: 4000 })).toBeTruthy();
    expect(screen.getByText("Chauffeur professionnel")).toBeTruthy();
    expect(screen.getByText(/7 ans d'expérience/)).toBeTruthy();
    expect(screen.getByLabelText("CDI — Durée indéterminée")).toBeTruthy();
    expect(screen.getByText("Salaire mensuel proposé *")).toBeTruthy();
    expect(screen.getByText(/Proposez un contrat CDD ou CDI à ce chauffeur — la plateforme transmet votre proposition/)).toBeTruthy();
    remplirEtEnvoyer(container, "Envoyer la proposition d'embauche");
    expect(await screen.findByText("Proposition envoyée !")).toBeTruthy();
    const texte = screen.getByText(/Votre proposition CDI pour Isaac Bassono/).textContent;
    expect(texte).toBe("Votre proposition CDI pour Isaac Bassono est transmise directement au chauffeur. Vous serez prévenu de sa réponse par notification et e-mail, et vous pouvez la suivre depuis votre tableau de bord.");
    await waitFor(() => expect(texte).not.toMatch(/validation/));
  });
});
