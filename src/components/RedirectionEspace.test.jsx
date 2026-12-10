import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import { RedirectionEspace, RedirectionTicket } from "./RedirectionEspace";
import { REDIRECTIONS_ESPACE } from "../constants/espacePartenaire";

// Lot E (2026-12-10) : adresses lisibles et anciens liens de notifications.
function Ici() { const l = useLocation(); return <p data-testid="ici">{l.pathname + l.search}</p>; }
const aller = (url) => render(
  <MemoryRouter initialEntries={[url]}>
    <Routes>
      {Object.entries(REDIRECTIONS_ESPACE).map(([de, vers]) => <Route key={de} path={de} element={<RedirectionEspace vers={vers} />} />)}
      <Route path="/support/:id" element={<RedirectionTicket />} />
      <Route path="*" element={<Ici />} />
    </Routes>
  </MemoryRouter>,
);

describe("redirections de l'espace partenaire", () => {
  it.each([
    ["/espace?tab=finances", "/vendor/dashboard?tab=finances"],
    ["/espace/outils-pro", "/vendor/pro"],
    ["/espace/dossier", "/vendor/dossier"],
    ["/vendor-dashboard", "/vendor/dashboard"],
    ["/support/abc123", "/vendor/pro?onglet=support&ticket=abc123"],
  ])("%s → %s", (de, vers) => {
    aller(de);
    expect(screen.getByTestId("ici").textContent).toBe(vers);
  });
});
