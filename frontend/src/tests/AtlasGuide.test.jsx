import React, { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import AtlasGuide, { markGuideSeen, readGuideSeen } from "../features/atlas/AtlasGuide";
import { atlasLabels } from "../features/atlas/guide-content";

beforeEach(() => {
  const values = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

function Harness({ id = "first", onPanel = () => {} }) {
  const [open, setOpen] = useState(() => (readGuideSeen(id) ? null : "intro"));
  function close() {
    markGuideSeen(id);
    setOpen(null);
  }
  return (
    <>
      {open && (
        <AtlasGuide
          onDismiss={close}
          onOpenPanel={() => {
            close();
            onPanel();
          }}
        />
      )}
    </>
  );
}

it("apresenta mapa, galeria e o caminho real para o envio; pode abrir Meu painel", () => {
  const onPanel = vi.fn();
  render(<Harness onPanel={onPanel} />);
  const modal = screen.getByRole("dialog");
  expect(
    within(modal).getByRole("heading", { name: "Explore os lugares da viagem" })
  ).toHaveFocus();
  fireEvent.click(within(modal).getByRole("button", { name: "Próximo" }));
  expect(
    within(modal).getByRole("heading", { name: "Veja as fotos da sua equipe" })
  ).toHaveFocus();
  fireEvent.click(within(modal).getByRole("button", { name: "Próximo" }));
  expect(
    within(modal).getByText(atlasLabels.managePhotos, { exact: false })
  ).toBeVisible();
  expect(within(modal).getByText(/coordenadas manualmente/)).toBeVisible();
  fireEvent.click(within(modal).getByRole("button", { name: "Anterior" }));
  expect(
    within(modal).getByRole("heading", { name: "Veja as fotos da sua equipe" })
  ).toBeVisible();
  fireEvent.click(within(modal).getByRole("button", { name: "Próximo" }));
  fireEvent.click(within(modal).getByRole("button", { name: "Abrir meu painel" }));
  expect(onPanel).toHaveBeenCalledOnce();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("registra que o tutorial foi pulado neste navegador por conta", () => {
  const first = render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "Pular tutorial" }));
  first.unmount();
  const restored = render(<Harness />);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  restored.unmount();
  render(<Harness id="second" />);
  expect(
    screen.getByRole("heading", { name: "Explore os lugares da viagem" })
  ).toBeVisible();
});
