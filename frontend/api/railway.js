import { createHmac } from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const production = "https://atlas-santos-production.up.railway.app";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  const live = process.env.VERCEL_ENV === "production";
  const origin = live ? production : process.env.ATLAS_API_ORIGIN;
  const key = process.env.ATLAS_GATEWAY_KEY?.trim();
  if (live && (!key || key.length < 32)) {
    return res.status(503).json({ detail: "Serviço temporariamente indisponível." });
  }
  if (!origin) {
    return res
      .status(503)
      .json({ detail: "A API de homologação ainda não foi configurada." });
  }
  const { route, ...params } = req.query;
  if (typeof route !== "string" || !/^[a-zA-Z0-9_/-]+$/.test(route)) {
    return res.status(404).end();
  }
  const write = ["POST", "PATCH", "PUT", "DELETE"].includes(req.method);
  if (!write && req.method !== "GET") return res.status(405).end();
  const site = req.headers["sec-fetch-site"];
  const source = req.headers.origin;
  if (
    write &&
    (req.headers["x-atlas-request"] !== "1" ||
      (site !== undefined && site !== "same-origin") ||
      (source !== undefined && source !== "https://" + req.headers.host) ||
      (!source && !site))
  ) {
    return res.status(403).json({ detail: "Origem da solicitação inválida." });
  }
  const headers = {};
  for (const key of ["content-type", "x-atlas-request"]) {
    if (req.headers[key]) headers[key] = req.headers[key];
  }
  const session = req.headers.cookie
    ?.split(/;\s*/)
    .find((c) => c.startsWith("atlas_session="));
  if (session) headers.cookie = session;
  try {
    const base = new URL(origin);
    if (base.protocol !== "https:" || base.username || base.password) throw new Error();
    const target = new URL("/api/v1/" + route, base.origin);
    for (const [key, value] of Object.entries(params)) {
      for (const item of [].concat(value)) target.searchParams.append(key, item);
    }
    if (key) {
      const sign = (...parts) =>
        createHmac("sha256", key).update(parts.join("\n")).digest("hex");
      const ip =
        req.headers["x-vercel-forwarded-for"] ||
        req.headers["x-forwarded-for"] ||
        "unknown";
      const client = sign("client", String(ip).split(",")[0].trim()).slice(0, 32);
      const stamp = String(Math.floor(Date.now() / 1000));
      headers["x-atlas-client"] = client;
      headers["x-atlas-time"] = stamp;
      headers["x-atlas-signature"] = sign(
        "proxy",
        stamp,
        req.method,
        target.pathname,
        client,
        session?.slice("atlas_session=".length) || ""
      );
    }
    const upstream = await fetch(target, {
      method: req.method,
      headers,
      ...(!["GET", "HEAD"].includes(req.method) ? { body: req, duplex: "half" } : {}),
      redirect: "manual",
      signal: AbortSignal.timeout(15000),
    });
    const cookies = upstream.headers.getSetCookie();
    if (cookies.length) res.setHeader("Set-Cookie", cookies);
    res.setHeader(
      "Content-Type",
      upstream.headers.get("content-type") || "application/json"
    );
    const retry = upstream.headers.get("retry-after");
    if (retry) res.setHeader("Retry-After", retry);
    res.status(upstream.status);
    if (!upstream.body) return res.end();
    return await pipeline(Readable.fromWeb(upstream.body), res);
  } catch {
    if (res.headersSent) return res.destroy();
    return res.status(502).json({ detail: "Não foi possível consultar a API do Atlas." });
  }
}
