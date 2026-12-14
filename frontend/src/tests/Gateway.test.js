// @vitest-environment node
import { createHmac } from "node:crypto";
import { Writable } from "node:stream";
import { afterEach, expect, it, vi } from "vitest";
import handler from "../../api/railway";
import { apiFetch } from "../lib/api-client";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("assina no servidor e descarta cabeçalhos internos enviados pelo navegador", async () => {
  const key = "test-only".repeat(5);
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("ATLAS_GATEWAY_KEY", key);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ status: "healthy" }))
  );
  const req = {
    method: "GET",
    query: { route: "auth/me" },
    headers: {
      "x-vercel-forwarded-for": "192.0.2.1",
      cookie: "other=ignore; atlas_session=sess",
      "x-atlas-signature": "fake",
      "x-atlas-client": "fake",
    },
  };
  const res = new Writable({
    write(_chunk, _encoding, done) {
      done();
    },
  });
  res.setHeader = vi.fn();
  res.status = vi.fn(() => res);
  await handler(req, res);
  const h = fetch.mock.calls[0][1].headers;
  expect(h.cookie).toBe("atlas_session=sess");
  expect(h["x-atlas-client"]).not.toBe("fake");
  expect(h["x-atlas-signature"]).toBe(
    createHmac("sha256", key)
      .update(
        [
          "proxy",
          h["x-atlas-time"],
          "GET",
          "/api/v1/auth/me",
          h["x-atlas-client"],
          "sess",
        ].join("\n")
      )
      .digest("hex")
  );
  expect(res.status).toHaveBeenCalledWith(200);
});

it("recusa escrita de outra origem antes de enviar ao Railway", async () => {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("ATLAS_GATEWAY_KEY", "test".repeat(10));
  vi.stubGlobal("fetch", vi.fn());
  const res = { setHeader: vi.fn(), status: vi.fn(() => res), json: vi.fn() };
  await handler(
    {
      method: "POST",
      query: { route: "auth/login" },
      headers: {
        "x-atlas-request": "1",
        origin: "https://other.test",
        host: "atlas.test",
      },
    },
    res
  );
  expect(res.status).toHaveBeenCalledWith(403);
  expect(fetch).not.toHaveBeenCalled();
});

it("solicita uma autorização diferente para cada foto do lote", async () => {
  let i = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path) =>
      Response.json(
        path.endsWith("upload-ticket") ? { ticket: String(++i) } : { ok: true }
      )
    )
  );
  for (const n of [1, 2]) {
    await apiFetch("/api/v1/photos", { method: "POST", body: new FormData() });
    expect(fetch.mock.lastCall[1].headers["X-Atlas-Upload"]).toBe(String(n));
  }
});
