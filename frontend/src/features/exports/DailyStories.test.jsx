import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { apiFetch } from "../../lib/api-client";
import DailyStories from "./DailyStories";

vi.mock("../../lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("./story", () => ({
  makeStory: async () => new Blob(["png"]),
  storyPeriod: String,
}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("bloqueia um cartão já aberto quando o ponto perde a autorização", async () => {
  const photo = {
    id: "a",
    team_id: "t",
    travel_day: 1,
    latitude: -23,
    longitude: -46,
    status: "approved",
  };
  let visible = true;
  apiFetch.mockImplementation(async (path) =>
    path.includes("photos") && visible ? [photo] : []
  );
  vi.stubGlobal("URL", { createObjectURL: () => "blob:map", revokeObjectURL: vi.fn() });
  const save = vi
    .spyOn(HTMLAnchorElement.prototype, "click")
    .mockImplementation(() => {});
  render(<DailyStories team={{ id: "t", name: "Teste" }} onSessionExpired={vi.fn()} />);
  const button = await screen.findByText("Baixar imagem");
  visible = false;
  fireEvent.click(button);
  await screen.findByText(/Não há mais pontos/);
  expect(save).not.toHaveBeenCalled();
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:map");
});
