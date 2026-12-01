import { describe, it, expect, vi } from "vitest";
import { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import ComptesSection from "./ComptesSection";

// Bug réel (2026-12-01) : choisir « Admin » dans la liste du rôle, confirmer,
// recevait « réussi »… et le compte restait client. La valeur choisie était
// lue au clic sur « Confirmer », quand la liste contrôlée (value={u.role])
// était déjà revenue à « client » : c'est « client » qui partait au serveur.
// Ce test vérifie la VALEUR transmise, pas seulement qu'un appel a eu lieu.

const compte = { _id: "u1", firstName: "Vit", lastName: "Global", email: "contact@vit-global.tech", role: "client", isActive: true, country: "MA", createdAt: "2026-12-01T00:00:00Z" };

function Banc({ changeRole }) {
  const [confirm, setConfirm] = useState(null);
  return (
    <>
      <ComptesSection
        COUNTRIES_CONFIG={[]} changeRole={changeRole} deleteUser={() => {}} filteredUsers={[compte]}
        loadMoreUsers={() => {}} openLoyalty={() => {}} openTrustOverview={() => {}} paginate={(l) => l}
        setConfirm={setConfirm} setUserCountry={() => {}} setUserPage={() => {}} setUserRole={() => {}}
        setUserSearch={() => {}} setVitrineModal={() => {}} toggleBlock={() => {}} totalPages={() => 1}
        updatePhone={() => {}} user={{ id: "moi" }} userCountry="all" userCountryOptions={[]} userPage={1}
        userRole="all" userSearch="" users={[compte]} usersTotal={1}
      />
      {confirm && <button onClick={() => { confirm.action(); setConfirm(null); }}>Confirmer</button>}
    </>
  );
}

describe("Comptes : changement de rôle", () => {
  it("transmet le rôle CHOISI, même si la liste est revenue à l'ancien avant la confirmation", () => {
    const changeRole = vi.fn();
    render(<Banc changeRole={changeRole} />);
    const liste = screen.getByDisplayValue("Client");
    fireEvent.change(liste, { target: { value: "admin" } });
    // La liste contrôlée est revenue à « client » au rendu suivant…
    expect(screen.getByDisplayValue("Client")).toBeTruthy();
    fireEvent.click(screen.getByText("Confirmer"));
    // …mais c'est bien « admin » qui part.
    expect(changeRole).toHaveBeenCalledWith("u1", "admin");
  });
});
