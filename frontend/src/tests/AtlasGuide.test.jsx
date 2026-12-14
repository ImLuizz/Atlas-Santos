import React, { useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import AtlasGuide, { markGuideSeen, readGuideSeen } from "../features/atlas/AtlasGuide";
import { atlasLabels, helpByView } from "../features/atlas/guide-content";

beforeEach(() => {
  const values = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

function Harness({ id = "first", page = "map", onPanel = () => {} }) {
  const [open, setOpen] = useState(() => (readGuideSeen(id) ? null : "intro"));
  function close() {
    markGuideSeen(id);
    setOpen(null);
  }
  return (
    <>
      <button onClick={() => setOpen("help")}>Como usar</button>
      {open && (
        <AtlasGuide
          pageHelp={open === "help" ? helpByView[page] : undefined}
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

it("mantém a escolha de pular por conta e abre somente a ajuda da tela atual", () => {
  const first = render(<Harness />);
  fireEvent.click(screen.getByRole("button", { name: "Pular tutorial" }));
  first.unmount();

  const restored = render(<Harness />);
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Como usar" }));
  const modal = screen.getByRole("dialog");
  expect(within(modal).getByRole("heading", { name: "Como usar · Mapa" })).toHaveFocus();
  expect(within(modal).getByText(/ordem das primeiras visitas/)).toBeVisible();
  expect(
    within(modal).queryByText(/fotos deitadas|autorize a localização/)
  ).not.toBeInTheDocument();
  fireEvent.click(within(modal).getByRole("button", { name: "Entendi" }));

  restored.rerender(<Harness page="gallery" />);
  fireEvent.click(screen.getByRole("button", { name: "Como usar" }));
  expect(screen.getByRole("heading", { name: "Como usar · Galeria" })).toHaveFocus();
  expect(screen.getByText(/fotos deitadas/)).toBeVisible();
  expect(
    screen.queryByText(/ordem das primeiras visitas|autorize a localização/)
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Fechar guia" }));
  restored.unmount();
  render(<Harness id="second" />);
  expect(
    screen.getByRole("heading", { name: "Explore os lugares da viagem" })
  ).toBeVisible();
});
