import { describe, it, expect } from "vitest";
import { dayPaths } from "../features/atlas/geometry";
import { atlasView, canOpen } from "../features/atlas/paths";
const first = {
  id: "a",
  captured_at: "2026-10-05T08:00:00Z",
  status: "approved",
  travel_day: 1,
  longitude: -46.32,
  latitude: -23.95,
};
const second = {
  ...first,
  id: "b",
  captured_at: "2026-10-05T09:00:00Z",
  longitude: -46.33,
};
describe("Reconstrução do atlas", () => {
  it("reordena os registros e retira o trecho quando sobra uma única foto elegível", () => {
    const photos = [
      second,
      { ...first, id: "hidden", latitude: null },
      { ...first, id: "next", travel_day: 2 },
      first,
    ];
    expect(dayPaths(photos)).toEqual([
      [
        [-46.32, -23.95],
        [-46.33, -23.95],
      ],
    ]);
    expect(dayPaths(photos.filter((p) => p.id !== "b"))).toEqual([]);
    expect(dayPaths([first, { ...second, status: "rejected" }])).toEqual([]);
  });
  it("resolve os atalhos do protótipo e restringe a gestão por perfil", () => {
    expect(atlasView("/painel/narrador")).toBe("descriptions");
    expect(atlasView("/painel/gestao")).toBe("review");
    expect(atlasView("/fotos/abc/")).toBe("photoDetail");
    expect(canOpen("route", { team: {}, role: "participante" })).toBe(false);
    expect(canOpen("admin", { role: "administracao" })).toBe(true);
  });
});
