import React, { useEffect, useMemo, useState, useRef } from "react";
import {
  DaySelect,
  Heading,
  Loaded,
  photoTitle,
  queryTeam,
  useResource,
  useAction,
} from "./Screen";
import { apiFetch } from "../../lib/api-client";
import { walkingSuggestion } from "./walking";
const SantosMap = React.lazy(() => import("./SantosMap"));

import { geoPhotos, dayPaths } from "./geometry";
export function ExplorerMap({ photos, resource, team, day, onSessionExpired }) {
  const routes = useResource(
    "/api/v1/routes" + queryTeam(team, day ? Number(day) - 4 : ""),
    onSessionExpired,
    true
  );
  return (
    <>
      <SantosMap photos={photos} paths={dayPaths(photos, routes.data)} />
      {resource.error && (
        <p role="alert">
          {resource.error} <button onClick={resource.reload}>Tentar novamente</button>
        </p>
      )}
    </>
  );
}
export default function Percurso({ team, onSessionExpired }) {
  const [day, setDay] = useState("1");
  const routes = useResource("/api/v1/routes" + queryTeam(team, day), onSessionExpired);
  const photos = useResource("/api/v1/photos" + queryTeam(team, day), onSessionExpired);
  return (
    <>
      <Heading
        label="Reconstrução retrospectiva"
        title="Percurso reconstruído pelas fotos"
      >
        Confira a ordem dos registros e ajuste os trechos estimados da equipe.
      </Heading>
      <div className="route-workflow">
        <DaySelect value={day} onChange={setDay} />
      </div>
      <Loaded resource={photos}>
        {(items) => (
          <Loaded resource={routes}>
            {(versions) => (
              <RouteDraft
                saved={versions.find((r) => r.approved)}
                key={team.id + day}
                team={team}
                day={day}
                photos={items}
                onSessionExpired={onSessionExpired}
              />
            )}
          </Loaded>
        )}
      </Loaded>
    </>
  );
}
function sections(stops) {
  const paths = [[]];
  for (const stop of stops) {
    paths.at(-1).push(stop.position);
    if (stop.split) paths.push([]);
  }
  return paths.filter((path) => path.length > 1);
}
function RouteDraft({ photos, team, day, saved, onSessionExpired }) {
  const original = useMemo(
    () =>
      geoPhotos(photos).map((p) => ({
        id: p.id,
        label: photoTitle(p),
        position: [p.longitude, p.latitude],
      })),
    [photos]
  );
  const [stops, setStops] = useState(() =>
      saved
        ? saved.stops.map((s) => ({
            ...original.find((p) => p.id === s.photo_id),
            id: s.photo_id || crypto.randomUUID(),
            label:
              original.find((p) => p.id === s.photo_id)?.label || "Ponto intermediário",
            manual: !s.photo_id,
            position: s.position,
            split: s.split_after,
          }))
        : original
    ),
    [adding, setAdding] = useState(false),
    [message, setMessage] = useState("");
  const [suggestion, setSuggestion] = useState(() =>
      saved?.provider_name === "mapbox/walking"
        ? {
            paths:
              saved.geometry.type === "LineString"
                ? [saved.geometry.coordinates]
                : saved.geometry.coordinates,
            meters: saved.estimated_distance_meters,
          }
        : null
    ),
    [loading, setLoading] = useState(false);
  const active = useRef(null);
  const [review, setReview] = useState(false);
  const approval = useAction(onSessionExpired);
  useEffect(() => () => active.current?.abort(), []);
  function updateStops(next) {
    setReview(false);
    active.current?.abort();
    setLoading(false);
    setSuggestion(null);
    setMessage("");
    setStops(next);
  }
  async function suggest() {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setLoading(true);
    setMessage("");
    try {
      const result = await walkingSuggestion(sections(stops), controller.signal);
      if (!controller.signal.aborted) setSuggestion(result);
    } catch (error) {
      if (!controller.signal.aborted) setMessage(error.message);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  function swap(i, j) {
    const next = [...stops];
    [next[i], next[j]] = [next[j], next[i]];
    updateStops(next);
  }
  return (
    <>
      <div className="route-actions">
        <button
          onClick={() => {
            updateStops(original);
            setMessage(
              "Sequência reconstruída a partir das fotografias com localização autorizada."
            );
          }}
          disabled={original.length < 2}
        >
          Reconstruir pelas fotos
        </button>
        <button disabled={loading || !sections(stops).length} onClick={suggest}>
          {loading ? "Consultando ruas…" : "Solicitar sugestão pedestre"}
        </button>
        <button disabled={!original.length} onClick={() => setAdding(!adding)}>
          {adding ? "Cancelar ponto" : "Adicionar ponto intermediário"}
        </button>
        <button
          disabled={!sections(stops).length || loading || approval.busy}
          onClick={() => setReview(true)}
        >
          Aprovar versão
        </button>
      </div>
      {review && (
        <section className="form-card">
          <h2>Revisar versão do percurso</h2>
          <p>
            {team.name} · {Number(day) + 4} de outubro · {stops.length} pontos ·{" "}
            {sections(stops).length} trechos
          </p>
          <p>
            {suggestion
              ? "Caminho pedestre sugerido pelo Mapbox."
              : "Sequência estimada entre registros."}
          </p>
          <div className="route-actions">
            <button
              disabled={approval.busy}
              onClick={() =>
                approval.run(async () => {
                  try {
                    await apiFetch("/api/v1/routes/revisions" + queryTeam(team, day), {
                      method: "POST",
                      body: JSON.stringify({
                        source_ids: original.map((p) => p.id),
                        stops: stops.map((s) => ({
                          photo_id: s.manual ? null : s.id,
                          position: s.position,
                          split_after: !!s.split,
                        })),
                        paths: suggestion?.paths || sections(stops),
                        provider: suggestion ? "mapbox/walking" : "local-fallback",
                      }),
                    });
                    setReview(false);
                    return "Versão aprovada.";
                  } catch (err) {
                    if ([404, 405, 501].includes(err.status))
                      return "O serviço de aprovação ainda não está disponível. A versão continua em revisão.";
                    throw err;
                  }
                })
              }
            >
              Confirmar aprovação
            </button>
            <button disabled={approval.busy} onClick={() => setReview(false)}>
              Voltar ao editor
            </button>
          </div>
        </section>
      )}
      {approval.feedback}
      {adding && (
        <p role="status">Clique no mapa para inserir o ponto no fim do percurso.</p>
      )}
      {message && <p role="status">{message}</p>}
      <SantosMap
        photos={photos}
        paths={suggestion?.paths || sections(stops)}
        onMapClick={
          adding
            ? (position) => {
                updateStops([
                  ...stops,
                  {
                    id: crypto.randomUUID(),
                    label: "Ponto intermediário",
                    position,
                    manual: true,
                  },
                ]);
                setAdding(false);
              }
            : undefined
        }
      />
      <p className="field-note">
        {suggestion
          ? "Sugestão pedestre · " +
            (suggestion.meters / 1000).toLocaleString("pt-BR", {
              maximumFractionDigits: 2,
            }) +
            " km estimados."
          : "A linha liga as fotografias em sequência. Solicite uma sugestão para estimar as ruas percorridas."}{" "}
        Aprove a versão para usar este traçado no mapa e nas exportações.
      </p>
      {stops.length === 0 ? (
        <p className="photo-empty">
          Nenhuma fotografia com localização autorizada neste dia.
        </p>
      ) : (
        <ol className="table-list">
          {stops.map((s, i) => (
            <li key={s.id}>
              <strong>{s.label}</strong>
              <div className="route-actions">
                <button
                  aria-label={"Subir " + s.label}
                  disabled={i === 0}
                  onClick={() => swap(i, i - 1)}
                >
                  ↑
                </button>
                <button
                  aria-label={"Descer " + s.label}
                  disabled={i === stops.length - 1}
                  onClick={() => swap(i, i + 1)}
                >
                  ↓
                </button>
                {i < stops.length - 1 && (
                  <button
                    onClick={() =>
                      updateStops(
                        stops.map((x) => (x === s ? { ...x, split: !s.split } : x))
                      )
                    }
                  >
                    {s.split ? "Unir trechos" : "Separar após"}
                  </button>
                )}
                {s.manual && (
                  <button onClick={() => updateStops(stops.filter((x) => x !== s))}>
                    Remover ponto
                  </button>
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
