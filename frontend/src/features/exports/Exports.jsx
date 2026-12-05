import React, { useState } from "react";
import {
  DaySelect,
  Heading,
  Loaded,
  photoTitle,
  queryTeam,
  useResource,
  useAction,
} from "../atlas/Screen";
import { apiFetch } from "../../lib/api-client";
import DailyStories from "./DailyStories";
import { exportAtlas } from "./atlasFile";
function ArchiveFormats({ team, onSessionExpired }) {
  const [day, setDay] = useState(""),
    [theme, setTheme] = useState(""),
    [format, setFormat] = useState("PDF"),
    [include, setInclude] = useState(false);
  const photos = useResource("/api/v1/photos" + queryTeam(team, day), onSessionExpired),
    themes = useResource("/api/v1/themes", onSessionExpired),
    action = useAction(onSessionExpired);
  const mapped = ["GeoJSON", "PNG"].includes(format),
    inScope = (list) =>
      list.filter(
        (p) =>
          (!theme || p.theme_id === theme) &&
          (!mapped || (p.latitude != null && p.longitude != null))
      );
  const items = inScope(photos.data || []);
  return (
    <>
      <div className="export-layout">
        <fieldset className="form-card" disabled={action.busy}>
          <label>
            Equipe
            <select value={team.id} disabled>
              <option value={team.id}>{team.name}</option>
            </select>
          </label>
          <DaySelect value={day} onChange={setDay} all />
          <Loaded resource={themes}>
            {(options) => (
              <label>
                Tema
                <select value={theme} onChange={(e) => setTheme(e.target.value)}>
                  <option value="">Todos os olhares</option>
                  {options.map((t) => (
                    <option value={t.id} key={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </Loaded>
          <label>
            Formato
            <select value={format} onChange={(e) => setFormat(e.target.value)}>
              {["PDF", "PNG", "HTML", "GeoJSON"].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </label>
          <label className="checkline">
            <input
              type="checkbox"
              checked={format !== "PNG" && include}
              disabled={format === "PNG"}
              onChange={(e) => setInclude(e.target.checked)}
            />{" "}
            Incluir olhares dos participantes
          </label>
          <button
            disabled={!items.length || action.busy}
            onClick={() =>
              action.run(async () => {
                const current = inScope(
                  await apiFetch("/api/v1/photos" + queryTeam(team, day))
                );
                if (!current.length) {
                  photos.reload();
                  return "Nenhum registro permanece disponível neste recorte.";
                }
                await exportAtlas(
                  format,
                  current,
                  team.atlas_name +
                    " · " +
                    (day ? Number(day) + 4 + " de outubro" : "Todos os dias"),
                  include,
                  await apiFetch("/api/v1/routes" + queryTeam(team, day))
                );
                return "Arquivo gerado. O download foi iniciado.";
              })
            }
          >
            {action.busy ? "Gerando arquivo…" : "Gerar e baixar"}
          </button>
          {action.feedback}
        </fieldset>
        <article className="export-preview">
          <span>Prévia do escopo</span>
          <Loaded resource={photos}>
            {() => (
              <>
                <h2>{items.length} registros</h2>
                <p>
                  {mapped
                    ? "Registros publicados com localização autorizada."
                    : "Fotografias publicadas da equipe."}
                </p>
                {items.map((p) => (
                  <div key={p.id}>
                    <strong>{photoTitle(p)}</strong>
                    <small>
                      {p.travel_day ? p.travel_day + 4 + " de outubro · " : ""}
                      {p.latitude != null ? "No mapa" : "Sem localização"}
                    </small>
                  </div>
                ))}
              </>
            )}
          </Loaded>
        </article>
      </div>
    </>
  );
}

export default function Exports({ team, onSessionExpired }) {
  const [archive, setArchive] = useState(false);
  return (
    <>
      <Heading label={team.name} title="Compartilhar Atlas">
        Compartilhe o mapa da equipe nos Stories ou no Status.
      </Heading>
      <DailyStories key={team.id} team={team} onSessionExpired={onSessionExpired} />
      <details className="archive-formats" onToggle={(e) => setArchive(e.currentTarget.open)}>
        <summary>Outros formatos do atlas</summary>
        {archive && <ArchiveFormats team={team} onSessionExpired={onSessionExpired} />}
      </details>
    </>
  );
}