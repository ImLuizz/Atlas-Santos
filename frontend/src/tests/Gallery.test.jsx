import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { Gallery } from "../features/photos/PhotoWorkspace";

const photos = [
  { id: "portrait", caption: "Retrato vertical" },
  { id: "wide", caption: "Paisagem horizontal" },
  { id: "square", caption: "Quadrado" },
];
const resource = { data: photos };
function dimensions(name, naturalWidth, naturalHeight) {
  const image = screen.getByRole("img", { name });
  Object.defineProperties(image, {
    naturalWidth: { value: naturalWidth },
    naturalHeight: { value: naturalHeight },
  });
  fireEvent.load(image);
}
it("usa a proporção real e separa galeria vertical, horizontal e quadrada", () => {
  render(<Gallery resource={resource} photos={photos} />);
  const controls = within(screen.getByRole("group", { name: "Orientação das fotos" }));
  expect(controls.getByRole("button", { name: "Horizontais" })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  fireEvent.click(controls.getByRole("button", { name: "Todas" }));
  dimensions("Retrato vertical", 800, 1200);
  dimensions("Paisagem horizontal", 1200, 800);
  dimensions("Quadrado", 800, 800);
  fireEvent.click(controls.getByRole("button", { name: "Verticais" }));
  expect(screen.getByRole("img", { name: "Retrato vertical" })).toBeVisible();
  expect(screen.queryByRole("img", { name: "Paisagem horizontal" })).toBeNull();
  fireEvent.click(controls.getByRole("button", { name: "Horizontais" }));
  expect(screen.getByRole("img", { name: "Paisagem horizontal" })).toBeVisible();
  expect(screen.queryByRole("img", { name: "Quadrado" })).toBeNull();
  fireEvent.click(controls.getByRole("button", { name: "Quadradas" }));
  expect(screen.getByRole("img", { name: "Quadrado" })).toBeVisible();
  expect(screen.queryByRole("img", { name: "Retrato vertical" })).toBeNull();
});
