import { afterEach, expect, it, vi } from "vitest";
import { exportAtlas } from "../features/exports/atlasFile";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("preserva os textos no HTML offline sem criar elementos ou carregar scripts", async () => {
  const photo = {
    id: "1",
    caption: "Porto & mar <3",
    ai_description: "<strong>Dia 5</strong>",
    reflection: "</blockquote><script>texto</script>",
  };
  const heading = "Santos </title><iframe>";
  const createObjectURL = vi.fn(() => "blob:atlas");
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect: vi.fn(),
    fillText: vi.fn(),
  });
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) =>
    done(new Blob(["mapa"], { type: "image/png" }))
  );
  vi.stubGlobal("fetch", async () => ({
    ok: true,
    headers: new Headers({ "Content-Type": "image/jpeg" }),
    blob: async () => new Blob(["foto"]),
  }));
  await exportAtlas("HTML", [photo], heading, true);
  const reader = new FileReader();
  const text = await new Promise((resolve, reject) => {
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsText(createObjectURL.mock.calls[0][0]);
  });
  const doc = new DOMParser().parseFromString(text, "text/html");
  expect(doc.querySelector("script, iframe, strong")).toBeNull();
  expect(doc.querySelector("meta[http-equiv]").content).toContain("default-src 'none'");
  expect(doc.querySelector("article img").src).toMatch(/^data:image\/jpeg;base64,/);
  expect(doc.querySelector("h1").textContent).toBe(heading);
  expect(doc.querySelector("h2").textContent).toBe(photo.caption);
  expect(doc.querySelector("p").textContent).toBe(photo.ai_description);
  expect(doc.querySelector("blockquote").textContent).toBe(photo.reflection);
});

it("recusa imagens ativas no arquivo HTML", async () => {
  vi.stubGlobal(
    "fetch",
    async () =>
      new Response("", {
        headers: { "Content-Type": "image/svg+xml" },
      })
  );
  await expect(exportAtlas("HTML", [{ id: "1" }], "Santos", true)).rejects.toThrow(
    "Imagem indisponível"
  );
});
