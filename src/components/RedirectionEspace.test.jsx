import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { RedirectionEspace, RedirectionTicket, RedirectionEspacePro, RedirectionMaFlotte } from "./RedirectionEspace";
import { REDIRECTIONS_ESPACE } from "../constants/espacePartenaire";

// Lot E (2026-12-10) : adresses lisibles et anciens liens de notifications.
function Ici() { const l = useLocation(); return <p data-testid="ici">{l.pathname + l.search}</p>; }
const aller = (url) => render(
  <MemoryRouter initialEntries={[url]}>
    <Routes>
      {Object.entries(REDIRECTIONS_ESPACE).map(([de, vers]) => <Route key={de} path={de} element={<RedirectionEspace vers={vers} />} />)}
      <Route path="/support/:id" element={<RedirectionTicket />} />
      <Route path="/vendor/pro" element={<RedirectionEspacePro />} />
      <Route path="/espace/outils-pro" element={<RedirectionEspacePro />} />
      <Route path="/partner-pms" element={<RedirectionMaFlotte />} />
      <Route path="*" element={<Ici />} />
    </Routes>
  </MemoryRouter>,
);

describe("redirections de l'espace partenaire", () => {
  it.each([
    ["/espace?tab=finances", "/vendor/dashboard?tab=finances"],
    ["/espace/outils-pro", "/vendor/dashboard?tab=statistiques"],
    ["/espace/dossier", "/vendor/dossier"],
    ["/vendor-dashboard", "/vendor/dashboard"],
    ["/support/abc123", "/vendor/dashboard?tab=assistance&ticket=abc123"],
    // Un seul espace partenaire (01/01/2027) : anciennes pages → onglets de Mon espace.
    ["/vendor/pro", "/vendor/dashboard?tab=statistiques"],
    ["/vendor/pro?onglet=support&ticket=t9", "/vendor/dashboard?tab=assistance&ticket=t9"],
    ["/vendor/pro?onglet=equipe", "/vendor/dashboard?tab=equipe"],
    ["/vendor/pro?onglet=api", "/vendor/dashboard?tab=api"],
    ["/vendor/pro?onglet=outils", "/vendor/dashboard?tab=prospects"],
    ["/partner-pms", "/vendor/dashboard?tab=statistiques"],
    ["/partner-pms?section=leads", "/vendor/dashboard?tab=prospects"],
    ["/partner-pms?section=quotes", "/vendor/dashboard?tab=prospects&vue=devis"],
    ["/partner-pms?section=analytics", "/vendor/dashboard?tab=prospects&vue=resume"],
    ["/partner-pms?section=showroom", "/vendor/dashboard?tab=vitrine"],
    ["/partner-pms?section=performance", "/vendor/dashboard?tab=statistiques"],
    ["/partner-pms?section=company", "/vendor/dashboard?tab=entreprises"],
    ["/partner-pms?section=fleet", "/vendor/dashboard?tab=annonces"],
    ["/partner-pms?section=onboarding", "/profile?onglet=formule"],
    ["/partner-pms?lead=l42", "/vendor/dashboard?tab=prospects&lead=l42"],
  ])("%s → %s", (de, vers) => {
    aller(de);
    expect(screen.getByTestId("ici").textContent).toBe(vers);
  });
});
