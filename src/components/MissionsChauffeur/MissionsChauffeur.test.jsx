import { describe, it, expect, vi } from "vitest";
import { render as rtlRender, screen, fireEvent } from "@testing-library/react";
import { I18nProvider } from "../../context/I18nContext";
import MissionsChauffeur from "./MissionsChauffeur";
import { actionMission, missionsAffichees, tempsRestant } from "./missions";

// « Mes missions » du chauffeur (2026-12-10) : la prochaine mission en grand,
// un seul bouton pour l'étape suivante, mêmes gardes horaires que le serveur.

const render = (ui) => rtlRender(<I18nProvider>{ui}</I18nProvider>);

const MAINTENANT = new Date("2026-12-11T10:00:00Z").getTime();
const dans = (h) => new Date(MAINTENANT + h * 3600e3).toISOString();
const mission = (id, status, h, extra = {}) => ({
  id, type: "chauffeur", status, reference: `VIT-CHAUFF-${id}`,
  chauffeur: { date: dans(h), unite: "heure", quantite: 2, lieuDepart: "Aéroport Mohammed V", destination: "Casablanca centre" },
  clientInfo: { firstName: "Amine", lastName: "Kabbaj" }, ...extra,
});

describe("Mes missions — calculs", () => {
  it("en cours d'abord, puis par heure ; locations, terminées et annulées exclues", () => {
    const l = missionsAffichees([
      mission("b", "confirmed", 5), mission("a", "confirmed", 2), mission("c", "preparing", 1),
      mission("d", "completed", -5), mission("e", "cancelled", 3), { id: "f", type: "location", status: "confirmed" },
    ]);
    expect(l.map((o) => o.id)).toEqual(["c", "a", "b"]);
  });

  it("départ possible 3 h avant, démarrage 1 h avant ; temps restant lisible", () => {
    expect(actionMission(mission("x", "confirmed", 5), MAINTENANT).attente).toBeInstanceOf(Date);
    expect(actionMission(mission("x", "confirmed", 2), MAINTENANT).attente).toBeNull();
    expect(actionMission(mission("x", "preparing", 2), MAINTENANT).attente).toBeInstanceOf(Date);
    expect(actionMission(mission("x", "pending", 50), MAINTENANT).type).toBe("accepter");
    expect(tempsRestant(dans(2.25), MAINTENANT)).toBe("dans 2 h 15");
    expect(tempsRestant(dans(-1 / 3), MAINTENANT)).toBe("depuis 20 min");
    expect(tempsRestant(dans(72), MAINTENANT)).toBe("dans 3 j");
  });
});

describe("Mes missions — écran", () => {
  it("rien à afficher sans mission chauffeur", () => {
    const { container } = render(<MissionsChauffeur orders={[{ id: 1, type: "location", status: "confirmed" }]} />);
    expect(container.textContent).toBe("");
  });

  it("mission dans 2 h : « Je pars chercher le client » actif, itinéraire vers le point de prise en charge, nom du client abrégé", () => {
    const onStatut = vi.fn();
    render(<MissionsChauffeur orders={[mission("m1", "confirmed", 2)]} maintenant={MAINTENANT} onStatut={onStatut} />);
    fireEvent.click(screen.getByText("Je pars chercher le client"));
    expect(onStatut).toHaveBeenCalledWith(expect.objectContaining({ id: "m1" }), "preparing");
    expect(screen.getByText("Itinéraire").closest("a").getAttribute("href")).toContain(encodeURIComponent("Aéroport Mohammed V"));
    expect(screen.getByText(/Client : Amine K$/)).toBeTruthy();
  });

  it("mission demain : bouton grisé avec l'heure d'ouverture ; nouvelle demande : « Accepter la mission »", () => {
    const onAccepter = vi.fn();
    render(<MissionsChauffeur orders={[mission("m2", "confirmed", 24), mission("m3", "pending", 30)]} maintenant={MAINTENANT} onAccepter={onAccepter} />);
    expect(screen.getByText("Je pars chercher le client").closest("button").disabled).toBe(true);
    expect(screen.getByRole("note").textContent).toMatch(/Disponible à partir du/);
    fireEvent.click(screen.getByText("Accepter la mission"));
    expect(onAccepter).toHaveBeenCalledWith("m3");
  });

  it("client à bord : itinéraire vers la destination ; « Terminer la mission » ouvre la commande", () => {
    const onOuvrir = vi.fn();
    render(<MissionsChauffeur orders={[mission("m4", "in_progress", -0.5)]} maintenant={MAINTENANT} onOuvrir={onOuvrir} />);
    expect(screen.getByText("Itinéraire").closest("a").getAttribute("href")).toContain(encodeURIComponent("Casablanca centre"));
    fireEvent.click(screen.getByText("Terminer la mission"));
    expect(onOuvrir).toHaveBeenCalledWith("m4");
  });
});
