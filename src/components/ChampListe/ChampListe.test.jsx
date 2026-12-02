import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { useState } from "react";
import ChampListe from "./ChampListe";

function Banc({ espion }) {
  const [l, setL] = useState([]);
  return <ChampListe aria-label="marques" valeurs={l} onChange={(v) => { setL(v); espion(v); }} />;
}

describe("ChampListe — la virgule tapée ne disparaît plus (2026-12-02)", () => {
  it("on peut saisir deux valeurs", () => {
    const espion = vi.fn();
    const { getByLabelText } = render(<Banc espion={espion} />);
    const champ = getByLabelText("marques");
    fireEvent.change(champ, { target: { value: "Toyota," } });
    expect(champ.value).toBe("Toyota,");
    fireEvent.change(champ, { target: { value: "Toyota, BMW" } });
    expect(espion).toHaveBeenLastCalledWith(["Toyota", "BMW"]);
    fireEvent.blur(champ);
    expect(champ.value).toBe("Toyota, BMW");
  });
});
