import React, { useState } from "react";
import { apiFetch } from "../../lib/api-client";
import {
  Heading,
  Loaded,
  photoTitle,
  photoPath,
  photoImage,
  queryTeam,
  statusNames,
  useAction,
  useResource,
} from "../atlas/Screen";
import { TeamMembers } from "../atlas/TeamMembers";
const SantosMap = React.lazy(() => import("../atlas/SantosMap"));
export function TeamDirectory({ account, onSessionExpired }) {
  const team = account.team;
  return (
    <>
      <Heading label="Visão geral" title="Equipes e atlas">
        Cada equipe possui um atlas com registros organizados pelos sete dias da viagem.
      </Heading>
      <div className="atlas-stats">
        <span>
          <strong>95</strong> participantes
        </span>
        <span>
          <strong>83</strong> estudantes
        </span>
        <span>
          <strong>12</strong> servidores do IFSP Campus Araraquara
        </span>
      </div>
      <div className="group-grid">
        <article className="group-card">
          <h2>{team.name}</h2>
          <p>{team.atlas_name}</p>
          <a href={"/grupos/" + team.id}>Abrir atlas →</a>
        </article>
      </div>
      {account.role === "capitao" && (
        <TeamMembers team={team} onSessionExpired={onSessionExpired} />
      )}
    </>
  );
}
export function GroupDetail({ account, onSessionExpired, id }) {
  const team = account.team,
    allowed = id === team.id;
  const photos = useResource(
    allowed ? "/api/v1/photos" + queryTeam(team) : null,
    onSessionExpired
  );
  return (
    <>
      <a className="back" href="/grupos">
        ← Voltar às equipes
      </a>
      {allowed ? (
        <>
          <Heading label="Equipe" title={team.name}>
            {team.atlas_name}
          </Heading>
          <Loaded resource={photos}>
            {(items) => (
              <>
                {items.some((p) => p.latitude != null) && <SantosMap photos={items} />}
                <div className="group-grid">
                  {items.map((p) => (
                    <a key={p.id} className="group-card" href={photoPath(p)}>
                      <img src={photoImage(p)} alt="" />
                      <h2>{photoTitle(p)}</h2>
                    </a>
                  ))}
                </div>
                {!items.length && (
                  <p className="photo-empty">
                    Esta equipe ainda não publicou fotografias.
                  </p>
                )}
              </>
            )}
          </Loaded>
        </>
      ) : (
        <p role="alert">Equipe indisponível para esta conta.</p>
      )}
    </>
  );
}
export function PhotoDetail({ account, id, onSessionExpired }) {
  const resource = useResource(
    "/api/v1/photos/" + encodeURIComponent(id),
    onSessionExpired
  );
  return (
    <>
      <a href="/galeria" className="back">
        ← Voltar à galeria
      </a>
      <Loaded resource={resource}>
        {(p) => (
          <PhotoRecord
            key={p.id}
            photo={p}
            account={account}
            reload={resource.reload}
            onSessionExpired={onSessionExpired}
          />
        )}
      </Loaded>
    </>
  );
}
function PhotoRecord({ photo: p, account, reload, onSessionExpired }) {
  const [locationEdit, setLocationEdit] = useState("keep");
  const [edit, setEdit] = useState(false),
    [remove, setRemove] = useState(false);
  const action = useAction(onSessionExpired),
    themes = useResource(edit ? "/api/v1/themes" : null, onSessionExpired),
    mine = p.owner_id === account.id;
  return (
    <article className="photo-detail">
      <img src={photoImage(p)} alt={photoTitle(p)} />
      <div>
        <span className={"photo-status " + p.status}>{statusNames[p.status]}</span>
        <h1>{photoTitle(p)}</h1>
        {p.ai_description && <p>{p.ai_description}</p>}
        <dl>
          <dt>Equipe</dt>
          <dd>
            {account.team?.id === p.team_id ? account.team.name : "Equipe do registro"}
          </dd>
          <dt>Data</dt>
          <dd>
            {p.captured_at
              ? new Date(p.captured_at).toLocaleString("pt-BR", {
                  timeZone: "America/Sao_Paulo",
                })
              : p.travel_day
                ? p.travel_day + 4 + " de outubro"
                : "Sem data"}
          </dd>
          <dt>Localização</dt>
          <dd>
            {p.latitude != null ? "Disponível no mapa" : "Sem localização publicada"}
          </dd>
        </dl>
        <h2>Olhares sobre Santos</h2>
        <p>{p.reflection || "O autor ainda não compartilhou uma reflexão."}</p>
        {mine && (
          <>
            <button onClick={() => setEdit(!edit)}>
              {edit ? "Fechar editor" : "Editar dados e reflexão"}
            </button>
            {edit && (
              <Loaded resource={themes}>
                {(items) => (
                  <form
                    className="form-card"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const fields = Object.fromEntries(new FormData(e.currentTarget));
                      action.run(async () => {
                        await apiFetch("/api/v1/photos/" + p.id, {
                          method: "PATCH",
                          body: JSON.stringify({
                            ...fields,
                            travel_day: fields.travel_day
                              ? Number(fields.travel_day)
                              : null,
                            ...(locationEdit === "change"
                              ? {
                                  latitude: Number(fields.latitude),
                                  longitude: Number(fields.longitude),
                                  location_authorized: true,
                                }
                              : locationEdit === "revoke"
                                ? { location_authorized: false }
                                : {}),

                            theme_id: fields.theme_id || null,
                          }),
                        });
                        setEdit(false);
                        reload();
                        return "Alterações salvas.";
                      });
                    }}
                  >
                    <label>
                      Legenda
                      <input name="caption" maxLength={500} defaultValue={p.caption} />
                    </label>
                    <label>
                      Dia da viagem
                      <select name="travel_day" defaultValue={p.travel_day || ""}>
                        <option value="">Sem dia</option>
                        {Array.from({ length: 7 }, (_, i) => (
                          <option key={i} value={i + 1}>
                            {i + 5} de outubro
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Localização no mapa
                      <select
                        value={locationEdit}
                        onChange={(e) => setLocationEdit(e.target.value)}
                      >
                        <option value="keep">Manter configuração atual</option>
                        <option value="change">Corrigir e autorizar coordenadas</option>
                        <option value="revoke">Retirar autorização de localização</option>
                      </select>
                    </label>
                    {locationEdit === "change" && (
                      <>
                        <label>
                          Latitude
                          <input
                            type="number"
                            name="latitude"
                            step="any"
                            min="-90"
                            max="90"
                            required
                            defaultValue={p.latitude}
                          />
                        </label>
                        <label>
                          Longitude
                          <input
                            name="longitude"
                            type="number"
                            step="any"
                            min="-180"
                            max="180"
                            required
                            defaultValue={p.longitude}
                          />
                        </label>
                      </>
                    )}
                    <label>
                      Tema opcional
                      <select name="theme_id" defaultValue={p.theme_id || ""}>
                        <option value="">Sem tema</option>
                        {items.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Seu olhar
                      <textarea
                        name="reflection"
                        defaultValue={p.reflection}
                        maxLength={5000}
                      />
                    </label>
                    <button disabled={action.busy}>Salvar alterações</button>
                  </form>
                )}
              </Loaded>
            )}
          </>
        )}
        {(mine || account.role === "administracao") && (
          <div>
            {remove ? (
              <>
                <p>Excluir esta fotografia do atlas?</p>
                <button
                  disabled={action.busy}
                  onClick={() =>
                    action.run(async () => {
                      await apiFetch("/api/v1/photos/" + p.id, { method: "DELETE" });
                      window.location.assign(
                        mine ? "/painel/minhas-fotos" : "/admin?tab=moderacao"
                      );
                    })
                  }
                >
                  Confirmar exclusão
                </button>{" "}
                <button onClick={() => setRemove(false)}>Cancelar</button>
              </>
            ) : (
              <button onClick={() => setRemove(true)}>Excluir fotografia</button>
            )}
          </div>
        )}
        {action.feedback}
      </div>
    </article>
  );
}
