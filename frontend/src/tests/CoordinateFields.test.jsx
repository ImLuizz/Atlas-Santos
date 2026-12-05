import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import CoordinateFields, { readCoordinates } from "../features/photos/CoordinateFields";

it("converte Sul e Oeste em valores negativos e bloqueia minutos fora da faixa", () => {
  render(
    <form aria-label="Coordenadas">
      <CoordinateFields />
    </form>
  );
  const values = {
    "Latitude em graus": "23",
    "Latitude em minutos": "56",
    "Latitude em segundos": "03",
    "Longitude em graus": "46",
    "Longitude em minutos": "19",
    "Longitude em segundos": "43",
  };
  for (const [name, value] of Object.entries(values)) {
    fireEvent.input(screen.getByRole("textbox", { name }), { target: { value } });
  }
  const form = screen.getByRole("form", { name: "Coordenadas" });
  const point = readCoordinates(form);
  expect(point.latitude).toBeCloseTo(-23.934166667, 8);
  expect(point.longitude).toBeCloseTo(-46.328611111, 8);

  const minutes = screen.getByRole("textbox", { name: "Latitude em minutos" });
  fireEvent.input(minutes, { target: { value: "60" } });
  expect(readCoordinates(form)).toBeNull();
  expect(minutes).toBeInvalid();
});
