import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import App from "../app/App";

vi.mock("../features/atlas/SantosMap", () => ({
  default: () => <section aria-label="Mapa interativo de Santos" />,
}));

afterEach(() => {
  window.history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
});

const user = {
  id: "member",
  name: "Maria Silva",
  role: "capitao",
  participant_kind: "estudante",
  team: { id: "team", name: "Porto", atlas_name: "Memórias do Porto" },
};

function json(status, value) {
  return { ok: status === 200, status, json: async () => value };
}

function stubApi(sessionRequest) {
  const request = vi.fn((path, ...rest) => {
    if (
      path.startsWith("/api/v1/routes?") ||
      path === "/api/v1/themes" ||
      path.startsWith("/api/v1/photos?")
    )
      return Promise.resolve(json(200, []));
    return sessionRequest(path, ...rest);
  });
  vi.stubGlobal("fetch", request);
  return request;
}
it("autentica pela API, restaura a sessão e encerra o acesso direto ao mapa", async () => {
  const sessionRequest = vi
    .fn()
    .mockResolvedValueOnce(json(401, {}))
    .mockResolvedValueOnce(json(200, user))
    .mockResolvedValueOnce(json(200, user))
    .mockResolvedValueOnce(json(200, [user]))
    .mockResolvedValueOnce(json(200, { ok: true }))
    .mockResolvedValueOnce(json(401, {}));
  const request = stubApi(sessionRequest);
  window.history.replaceState(null, "", "/mapa");
  const view = render(<App />);
  await screen.findByRole("heading", { name: "Entrar no Atlas" });
  expect(window.location.pathname).toBe("/login");
  fireEvent.change(screen.getByLabelText("E-mail"), {
    target: { value: "maria@example.org" },
  });
  fireEvent.change(screen.getByLabelText("Senha", { exact: true }), {
    target: { value: "test-pass" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
  expect(
    await screen.findByRole("heading", { name: user.team.atlas_name })
  ).toBeVisible();
  expect(request).toHaveBeenCalledWith(
    "/api/v1/auth/login",
    expect.objectContaining({
      method: "POST",
      credentials: "include",
      body: JSON.stringify({ email: "maria@example.org", password: "test-pass" }),
      headers: expect.objectContaining({ "X-Atlas-Request": "1" }),
    })
  );
  expect(window.location.pathname).toBe("/mapa");
  view.unmount();
  const reloaded = render(<App />);
  fireEvent.click(await screen.findByRole("link", { name: "Equipes", exact: true }));
  const roster = await screen.findByRole("region", { name: "Integrantes da equipe" });
  expect(await within(roster).findByText(/Maria Silva/)).toBeVisible();
  if (!screen.queryByRole("button", { name: "Sair" }))
    fireEvent.click(screen.getByRole("button", { name: /Maria Silva/ }));
  fireEvent.click(screen.getByRole("button", { name: "Sair" }));
  expect(await screen.findByRole("heading", { name: "Entrar no Atlas" })).toBeVisible();
  expect(request).toHaveBeenCalledWith(
    "/api/v1/auth/logout",
    expect.objectContaining({ method: "POST" })
  );
  reloaded.unmount();
  window.history.replaceState(null, "", "/mapa");
  render(<App />);
  expect(await screen.findByRole("heading", { name: "Entrar no Atlas" })).toBeVisible();
});

it("exibe servidor participante e permite repetir uma saída que falhou", async () => {
  stubApi(
    vi
      .fn()
      .mockResolvedValueOnce(
        json(200, {
          ...user,
          role: "participante",
          participant_kind: "servidor",
        })
      )
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(json(200, { ok: true }))
  );
  window.history.replaceState(null, "", "/mapa");
  render(<App />);
  expect(await screen.findByText("Servidor · Porto")).toBeVisible();
  expect(screen.queryByRole("link", { name: "Gestão do grupo" })).toBeNull();
  if (!screen.queryByRole("button", { name: "Sair" }))
    fireEvent.click(screen.getByRole("button", { name: /Maria Silva/ }));
  fireEvent.click(screen.getByRole("button", { name: "Sair" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível encerrar");
  if (!screen.queryByRole("button", { name: "Sair" }))
    fireEvent.click(screen.getByRole("button", { name: /Maria Silva/ }));
  fireEvent.click(screen.getByRole("button", { name: "Sair" }));
  expect(await screen.findByRole("heading", { name: "Entrar no Atlas" })).toBeVisible();
});

it("permite repetir a consulta da sessão após falha da API", async () => {
  stubApi(
    vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(json(200, user))
  );
  window.history.replaceState(null, "", "/mapa");
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));
  expect(
    await screen.findByRole("heading", { name: user.team.atlas_name })
  ).toBeVisible();
});

it("abre a conclusão pelo menu e exibe a síntese aprovada da viagem", async () => {
  const text = "No porto, as equipes registraram o encontro entre a cidade e o mar.";
  stubApi(async (path) => {
    if (path === "/api/v1/auth/me") return json(200, { ...user, role: "participante" });
    if (path === "/api/v1/ai/conclusion")
      return json(200, { status: "approved", final_text: text });
    throw Error("Unexpected path: " + path);
  });
  window.history.replaceState(null, "", "/mapa");
  render(<App />);
  fireEvent.click(await screen.findByRole("link", { name: "Conclusão da viagem" }));
  expect(window.location.pathname).toBe("/painel/conclusao");
  expect(await screen.findByText(text)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Aprovar e publicar" })).toBeNull();
});

it("abre a página pelo endereço direto e aguarda a aprovação", async () => {
  stubApi(async (path) =>
    json(
      200,
      path === "/api/v1/auth/me" ? user : { status: "unavailable", final_text: null }
    )
  );
  window.history.replaceState(null, "", "/painel/conclusao");
  render(<App />);
  expect(
    await screen.findByRole("heading", { name: "Aguardando publicação" })
  ).toBeVisible();
  expect(
    screen.getByRole("heading", { name: "Conclusão da viagem", level: 1 })
  ).toBeVisible();
  expect(screen.queryByRole("button", { name: "Gerar rascunho" })).toBeNull();
});

it("permite ao servidor editar e publicar a conclusão na própria página", async () => {
  const draft = "As equipes registraram a ocupação da orla e suas relações com o mar.";
  const final = "As reflexões destacaram as relações entre a ocupação da orla e o mar.";
  let published = null;
  stubApi(async (path, options) => {
    if (path === "/api/v1/auth/me") {
      return json(200, { ...user, participant_kind: "servidor", role: "participante" });
    }
    if (path.endsWith("/draft")) {
      return json(200, { draft_text: options.method === "POST" ? draft : null });
    }
    if (path.endsWith("/review")) published = JSON.parse(options.body).final_text;
    return json(200, {
      status: published ? "approved" : "unavailable",
      final_text: published,
    });
  });
  window.history.replaceState(null, "", "/painel/conclusao");
  render(<App />);
  fireEvent.click(await screen.findByRole("button", { name: "Gerar rascunho" }));
  const editor = await screen.findByRole("textbox", { name: "Revisar conclusão" });
  expect(editor).toHaveValue(draft);
  fireEvent.change(editor, { target: { value: final } });
  fireEvent.click(screen.getByRole("button", { name: "Aprovar e publicar" }));
  expect(await screen.findByText(final, { selector: ".conclusion-text" })).toBeVisible();
});

it("mantém Mapa, Galeria e Equipes e oferece só o filtro de dias", async () => {
  const request = stubApi(async (path) => {
    if (path === "/api/v1/auth/me") return json(200, user);
    return json(404, {});
  });
  window.history.replaceState(null, "", "/mapa");
  render(<App />);
  const tabs = await screen.findByRole("navigation", { name: "Visualizações do atlas" });
  for (const name of ["Mapa", "Galeria", "Equipes"])
    expect(within(tabs).getByRole("link", { name, exact: true })).toBeVisible();
  expect(screen.queryByLabelText("Filtrar por equipe")).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Filtrar por olhar")).not.toBeInTheDocument();
  const day = screen.getByRole("combobox", { name: "Filtrar por dia" });
  expect(day).toHaveValue("");
  await act(async () => {
    fireEvent.change(day, { target: { value: "11" } });
  });
  expect(day).toHaveValue("11");
  expect(request.mock.calls.some(([path]) => path === "/api/v1/themes")).toBe(false);
});

it("abre Minhas fotos pelo Meu painel, sem duplicar o link na barra lateral", async () => {
  stubApi(async (path) => {
    if (path === "/api/v1/auth/me") return json(200, user);
    return json(200, []);
  });
  window.history.replaceState(null, "", "/painel");
  render(<App />);
  const manage = await screen.findByRole("link", { name: "Gerenciar fotografias" });
  expect(screen.queryByRole("link", { name: "Minhas fotos", exact: true })).toBeNull();
  expect(manage).toHaveAttribute("href", "/painel/minhas-fotos");
  fireEvent.click(manage);
  expect(
    await screen.findByRole("heading", { name: "Minhas fotografias" })
  ).toBeVisible();
});

it.each([
  ["?origem=mapa&dia=5", "Voltar ao mapa", "/mapa?dia=5"],
  ["?origem=mapa&dia=nao", "Voltar ao mapa", "/mapa"],
  ["", "Voltar à galeria", "/galeria"],
])("volta à origem ao sair de um registro (%s)", async (query, label, href) => {
  stubApi(async (path) => {
    if (path === "/api/v1/auth/me") return json(200, user);
    if (path === "/api/v1/photos/registro")
      return json(200, {
        id: "registro",
        caption: "Vista de Santos",
        status: "approved",
      });
    return json(404, {});
  });
  window.history.replaceState(null, "", "/fotos/registro" + query);
  render(<App />);
  expect(await screen.findByRole("link", { name: "← " + label })).toHaveAttribute(
    "href",
    href
  );
  expect(await screen.findByRole("heading", { name: "Vista de Santos" })).toBeVisible();
});

it("reabre o mapa com o mesmo filtro de dia", async () => {
  stubApi(async (path) => {
    if (path === "/api/v1/auth/me") return json(200, user);
    return json(404, {});
  });
  window.history.replaceState(null, "", "/mapa?dia=5");
  render(<App />);
  expect(await screen.findByLabelText("Filtrar por dia")).toHaveValue("5");
});
