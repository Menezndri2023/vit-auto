import { describe, it, expect, beforeEach, vi } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderPage, simulerApi, surveillerErreurs } from "../test/renderPage";
import { ConversationWhatsApp } from "./admin/sections/CrmSuivi.jsx";

// Fiche CRM : conversation WhatsApp du numéro de prospection (21/12/2026).
// Réponse libre seulement dans les 24 h qui suivent le dernier message du
// prospect, jamais vers un désinscrit.

const MAINTENANT = new Date("2026-12-22T12:00:00Z").getTime();
const echanges = [
  { _id: "1", date: "2026-12-22T11:00:00Z", canal: "whatsapp", resume: "Message WhatsApp de présentation envoyé (campagne de recrutement).", sens: "sortant" },
  { _id: "2", date: "2026-12-22T11:30:00Z", canal: "whatsapp", resume: "Réponse WhatsApp du prospect : « Comment ça marche ? »", sens: "entrant" },
  { _id: "3", date: "2026-12-22T11:40:00Z", canal: "phone", resume: "Appel sans réponse" },
];
const crm = (campagne) => ({ _id: "c1", echanges, campagne: { whatsappAt: "2026-12-22T11:00:00Z", ...campagne } });

describe("CRM — conversation WhatsApp de la fiche", () => {
  beforeEach(() => { surveillerErreurs(); });

  it("absente si le prospect n'a pas reçu le message de la campagne", () => {
    const { container } = renderPage(<ConversationWhatsApp crm={{ _id: "c1", echanges, campagne: {} }} headers={{}} notifier={() => {}} onEnvoye={() => {}} />);
    expect(container.querySelector('[aria-label="Conversation WhatsApp"]')).toBeNull();
  });

  it("fenêtre ouverte : bulles WhatsApp seulement, réponse envoyée à la bonne adresse", async () => {
    const { fetchSimule } = simulerApi({ routes: { "/whatsapp/repondre": { envoye: true } } });
    const toast = vi.fn(); const recharge = vi.fn();
    renderPage(<ConversationWhatsApp crm={crm({ whatsappReponseAt: "2026-12-22T11:30:00Z" })} headers={{}} notifier={toast} onEnvoye={recharge} maintenant={MAINTENANT} />);
    expect(screen.getByText("Comment ça marche ?")).toBeTruthy();
    expect(screen.queryByText("Appel sans réponse")).toBeNull();
    expect(screen.getByText(/Réponse possible jusqu'au/)).toBeTruthy();
    const bouton = screen.getByRole("button", { name: "Envoyer sur WhatsApp" });
    expect(bouton.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("Réponse WhatsApp"), { target: { value: "Inscrivez-vous sur vit-auto.com/partenaires" } });
    fireEvent.click(bouton);
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Réponse envoyée sur WhatsApp", "success"));
    const [url, options] = fetchSimule.mock.calls.find(([u]) => String(u).includes("/whatsapp/repondre"));
    expect(url).toBe("/api/partner-crm/admin/c1/whatsapp/repondre");
    expect(JSON.parse(options.body)).toEqual({ texte: "Inscrivez-vous sur vit-auto.com/partenaires" });
    expect(recharge).toHaveBeenCalled();
  });

  it("plus de 24 h, aucune réponse, désinscrit : pas de champ, consigne affichée", () => {
    const vieux = renderPage(<ConversationWhatsApp crm={crm({ whatsappReponseAt: "2026-12-21T10:00:00Z" })} headers={{}} notifier={() => {}} onEnvoye={() => {}} maintenant={MAINTENANT} />);
    expect(screen.getByText(/Plus de 24 h/)).toBeTruthy();
    expect(screen.queryByLabelText("Réponse WhatsApp")).toBeNull();
    vieux.unmount();

    const muet = renderPage(<ConversationWhatsApp crm={crm({})} headers={{}} notifier={() => {}} onEnvoye={() => {}} maintenant={MAINTENANT} />);
    expect(screen.getByText(/n'a pas encore répondu/)).toBeTruthy();
    muet.unmount();

    renderPage(<ConversationWhatsApp crm={crm({ whatsappReponseAt: "2026-12-22T11:30:00Z", desinscritAt: "2026-12-22T11:35:00Z" })} headers={{}} notifier={() => {}} onEnvoye={() => {}} maintenant={MAINTENANT} />);
    expect(screen.getByText(/demandé l'arrêt/)).toBeTruthy();
    expect(screen.queryByLabelText("Réponse WhatsApp")).toBeNull();
  });
});
