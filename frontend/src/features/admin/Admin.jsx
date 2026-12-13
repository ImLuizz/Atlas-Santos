import React, { useState } from "react";
import { apiFetch } from "../../lib/api-client";
import {
  Heading,
  Loaded,
  photoPath,
  photoTitle,
  statusNames,
  useAction,
  useResource,
} from "../atlas/Screen";
import { profileLabel } from "../atlas/TeamMembers";
import Conclusion from "./Conclusion";
import ImportBatch from "./ImportBatch";
const tabs = {
  usuarios: "Usuários",
  grupos: "Equipes",
  cotas: "Cotas",
  moderacao: "Moderação",
  temas: "Temas",
  importacao: "Importar IF-Arbitra",
};
export default function Admin({ onSessionExpired }) {
  const key = new URLSearchParams(window.location.search).get("tab");
  const tab = Object.hasOwn(tabs, key) ? key : "usuarios";
  const teams = useResource("/api/v1/teams", onSessionExpired),
    users = useResource("/api/v1/teams/users", onSessionExpired),
    photos = useResource("/api/v1/photos?include_pending=true", onSessionExpired);
  const action = useAction(onSessionExpired);
  return (
    <>
      <nav className="area-tabs" aria-label="Administração">
        <div>
          {Object.entries(tabs).map(([k, label]) => (
            <a className={tab === k ? "active" : ""} href={"/admin?tab=" + k} key={k}>
              {label}
            </a>
          ))}
        </div>
      </nav>
      <Heading label="Administração" title={tabs[tab]} />
      <div className="admin-stats">
        {[
          [users.data, "contas"],
          [teams.data, "equipes"],
          [photos.data, "fotografias"],
        ].map(([data, label]) => (
          <div key={label}>
            <strong>{data?.length ?? "—"}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
      {tab === "importacao" && <ImportBatch />}
      {tab === "temas" && <Themes onSessionExpired={onSessionExpired} />}
      {tab === "grupos" && (
        <Loaded resource={teams}>
          {(items) => (
            <div className="group-grid">
              {items.map((t) => (
                <article className="group-card" key={t.id}>
                  <span>
                    {users.data?.filter((u) => u.team_id === t.id).length ?? "—"}{" "}
                    integrantes
                  </span>
                  <h2>{t.name}</h2>
                  <p>{t.atlas_name}</p>
                </article>
              ))}
            </div>
          )}
        </Loaded>
      )}
      {["usuarios", "cotas"].includes(tab) && (
        <Loaded resource={users}>
          {(items) => (
            <div className="admin-table">
              <div className="admin-row head">
                <span>Usuário</span>
                <span>Papel / Equipe</span>
                <span>Uso</span>
                <span>Limite</span>
              </div>
              {items.map((u) => (
                <div key={u.id} className="admin-row">
                  <span>
                    <strong>{u.name}</strong>
                    <small>{u.email}</small>
                  </span>
                  <span>
                    {profileLabel(u)}
                    <small>
                      {teams.data?.find((t) => t.id === u.team_id)?.name || "Sem equipe"}
                    </small>
                  </span>
                  <span>
                    {u.used}/{u.photo_quota}
                  </span>
                  {tab === "cotas" ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const quota = Number(new FormData(e.currentTarget).get("quota"));
                        action.run(async () => {
                          await apiFetch("/api/v1/teams/users/" + u.id + "/quota", {
                            method: "PATCH",
                            body: JSON.stringify({ photo_quota: quota }),
                          });
                          users.reload();
                          return "Cota atualizada.";
                        });
                      }}
                    >
                      <input
                        name="quota"
                        aria-label={"Cota de " + u.name}
                        type="number"
                        min={1}
                        max={u.max_photo_quota ?? 100}
                        required
                        defaultValue={u.photo_quota}
                      />
                      <button disabled={action.busy}>Salvar</button>
                    </form>
                  ) : (
                    <span>{u.photo_quota}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </Loaded>
      )}
      {tab === "moderacao" && (
        <Loaded resource={photos}>
          {(items) => (
            <section className="table-list">
              {items.length === 0 && (
                <p className="photo-empty">Nenhuma fotografia para moderar.</p>
              )}
              {items.map((p) => (
                <article key={p.id}>
                  <a href={photoPath(p)}>{photoTitle(p)}</a>
                  <span>{statusNames[p.status]}</span>
                  {p.status === "approved" && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const reason = new FormData(e.currentTarget).get("reason").trim();
                        if (reason)
                          action.run(async () => {
                            await apiFetch("/api/v1/photos/" + p.id + "/withdraw", {
                              method: "POST",
                              body: JSON.stringify({ reason }),
                            });
                            photos.reload();
                            return "Fotografia retirada da galeria.";
                          });
                      }}
                    >
                      <input
                        name="reason"
                        required
                        aria-label="Motivo da retirada"
                        placeholder="Motivo da retirada"
                      />
                      <button disabled={action.busy}>Retirar da galeria</button>
                    </form>
                  )}
                </article>
              ))}
            </section>
          )}
        </Loaded>
      )}
      {tab === "moderacao" && (
        <Conclusion review embedded onSessionExpired={onSessionExpired} />
      )}
      {action.feedback}
    </>
  );
}
function Themes({ onSessionExpired }) {
  const catalog = useResource("/api/v1/themes/catalog", onSessionExpired),
    action = useAction(onSessionExpired),
    [create, setCreate] = useState(false);
  function form(t) {
    return (
      <form
        key={t.id || "new"}
        className="form-card"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          action.run(async () => {
            await apiFetch("/api/v1/themes" + (t.id ? "/" + t.id : ""), {
              method: t.id ? "PATCH" : "POST",
              body: JSON.stringify({
                title: data.get("title"),
                question: data.get("question"),
                active: data.has("active"),
              }),
            });
            setCreate(false);
            catalog.reload();
            return "Tema salvo.";
          });
        }}
      >
        <label>
          Nome do tema
          <input
            name="title"
            required
            minLength={2}
            maxLength={160}
            defaultValue={t.title}
          />
        </label>
        <label>
          Pergunta orientadora
          <input name="question" required minLength={3} defaultValue={t.question} />
        </label>
        <label className="checkline">
          <input type="checkbox" name="active" defaultChecked={t.active} /> Ativo
        </label>
        <button disabled={action.busy}>Salvar tema</button>
      </form>
    );
  }
  return (
    <>
      <button onClick={() => setCreate(!create)}>
        {create ? "Cancelar" : "Adicionar tema"}
      </button>
      {create && form({ active: true })}
      <Loaded resource={catalog}>
        {(items) => (
          <div className="group-grid">
            {items.map(form)}
            {!items.length && <p>Nenhum tema cadastrado.</p>}
          </div>
        )}
      </Loaded>
      {action.feedback}
    </>
  );
}
