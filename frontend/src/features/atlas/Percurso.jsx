import AtlasLoading from "../../components/AtlasLoading";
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
import { drivingSuggestion, walkingSuggestion } from "./walking";
import { approximateSegments, groundDistance } from "./photoAreas";
import { arrivalDay, arrivalPlan } from "./arrival";
const LazyMap = React.lazy(() => import("./SantosMap"));

import { geoPhotos, dayRoutePaths, matchingRoute } from "./geometry";
import { travelLeg, travelColor } from "./travel";
import {
  dayColors,
  hotelLegend,
  hotelName,
  hotelPosition,
  returnTripDay,
  tripTime,
} from "./trip";
function SantosMap(props) {
  const placeholder = (
    <div className="atlas-cartography">
      <AtlasLoading variant="map">Carregando o mapa de Santos…</AtlasLoading>
    </div>
  );
  return (
    <React.Suspense fallback={placeholder}>
      <LazyMap {...props} />
    </React.Suspense>
  );
}

function TravelLegNote({ leg }) {
  if (!leg) return null;
  return (
    <p className="field-note">
      <strong>{leg.title}</strong> · {leg.description} · Traçado estimado (
      <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>)
    </p>
  );
}

function useArrivalPaths(input) {
  // A atualização periódica da galeria mantém o trajeto se as paradas não mudaram.
  const key = JSON.stringify(input ?? null);
  const plan = useMemo(() => JSON.parse(key), [key]);
  const [result, setResult] = useState(null);
  useEffect(() => {
    if (!plan) return;
    const controller = new AbortController();
    const { signal } = controller;
    Promise.allSettled([
      drivingSuggestion([plan.drive], signal),
      plan.walk.length ? walkingSuggestion([plan.walk], signal) : Promise.resolve(null),
    ]).then(([drive, walk]) => {
      if (signal.aborted) return;
      setResult({
        plan,
        road:
          drive.status === "fulfilled"
            ? [...plan.prefix, ...drive.value.paths[0], hotelPosition]
            : null,
        paths: walk.status === "fulfilled" ? walk.value?.paths || [] : [],
        incomplete: drive.status === "rejected" || walk.status === "rejected",
      });
    });
    return () => controller.abort();
  }, [plan]);
  return result?.plan === plan ? result : null;
}

export function ExplorerMap({ photos, resource, team, day, onSessionExpired }) {
  const routes = useResource(
    "/api/v1/routes" + queryTeam(team, day ? Number(day) - 4 : ""),
    onSessionExpired,
    true
  );
  const tripDay = day ? Number(day) - 4 : null;
  const leg = travelLeg(tripDay);
  const plan = useMemo(
    () => (tripDay === arrivalDay && leg ? arrivalPlan(photos, leg.points) : null),
    [tripDay, leg, photos]
  );
  const arrival = useArrivalPaths(plan);
  const segments = plan
    ? arrival?.paths?.length
      ? arrival.paths.map((points) => ({ day: arrivalDay, points }))
      : approximateSegments(plan.walk).map((points) => ({
          day: arrivalDay,
          points,
          approximate: true,
        }))
    : dayRoutePaths(photos, routes.data, { approximate: true });
  const days = [...new Set(segments.map((segment) => segment.day))].sort();
  const chronology = useMemo(() => geoPhotos(photos), [photos]);
  return (
    <>
      <SantosMap
        photos={photos}
        waitingForPhotos={!resource.data && !resource.error}
        routeSegments={segments}
        travelSegment={arrival?.road ? { ...leg, points: arrival.road } : leg}
        orderedPhotos={chronology}
        mapDay={day}
        showHotel
        teamName={team.name}
      />
      <div className="route-day-legend">
        <span>{hotelLegend(day ? Number(day) - 4 : null)}</span>
        {chronology.length > 0 && (
          <span>
            {day
              ? "Pins em sequência pela primeira passagem em cada local do dia"
              : "A numeração dos locais recomeça a cada dia. Locais de vários dias não têm número."}
          </span>
        )}
        {leg && (
          <span>
            <i style={{ backgroundColor: "rgb(" + travelColor.join(",") + ")" }} />
            Trecho rodoviário predefinido
          </span>
        )}
        {!day &&
          days.map((date) => (
            <span key={date}>
              <i
                style={{ backgroundColor: "rgb(" + dayColors[date - 1].join(",") + ")" }}
              />
              {date + 4} de outubro
            </span>
          ))}
      </div>
      {segments.some((segment) => segment.approximate) && (
        <p className="field-note">
          Linhas claras: ligação aproximada entre locais, não um trajeto pelas ruas.
        </p>
      )}
      {leg?.order === "first" && <TravelLegNote leg={leg} />}
      {plan && !arrival && (
        <AtlasLoading variant="compact">
          Ajustando o trajeto pelas fotos da chegada…
        </AtlasLoading>
      )}
      {arrival?.incomplete && (
        <p role="status">
          Não foi possível ajustar todos os trechos pelas ruas. O mapa mostra as ligações
          aproximadas disponíveis.
        </p>
      )}
      {day && chronology.length > 0 && (
        <section className="route-timeline" aria-label="Horários dos registros">
          <h2>Horários dos registros</h2>
          <ol>
            {chronology.map((photo) => (
              <li key={photo.id}>
                <strong>{tripTime(photo.captured_at) || "Sem horário"}</strong>{" "}
                {photoTitle(photo)}
              </li>
            ))}
          </ol>
        </section>
      )}
      {leg?.order === "last" && <TravelLegNote leg={leg} />}
      {!plan && routes.data?.some((r) => r.routing_status === "pending") && (
        <AtlasLoading variant="compact">Calculando o percurso pelas ruas…</AtlasLoading>
      )}
      {!plan && routes.data?.some((r) => r.routing_status === "unavailable") && (
        <p role="status">
          O percurso pelas ruas está indisponível. O mapa mostra as ligações aproximadas.
        </p>
      )}
      {routes.error && (
        <p role="alert">
          {routes.error} <button onClick={routes.reload}>Tentar novamente</button>
        </p>
      )}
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
  const routes = useResource(
    "/api/v1/routes" + queryTeam(team, day),
    onSessionExpired,
    true
  );
  const photos = useResource(
    "/api/v1/photos" + queryTeam(team, day),
    onSessionExpired,
    true
  );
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
            {(versions) => {
              const points = geoPhotos(items);
              const saved = matchingRoute(points, versions);
              return (
                <RouteDraft
                  saved={saved}
                  reloadRoutes={routes.reload}
                  key={JSON.stringify([
                    team.id,
                    day,
                    saved?.approved ? saved.stops : null,
                    points.map((p) => [p.id, p.longitude, p.latitude, p.captured_at]),
                  ])}
                  team={team}
                  day={day}
                  photos={items}
                  onSessionExpired={onSessionExpired}
                />
              );
            }}
          </Loaded>
        )}
      </Loaded>
    </>
  );
}
function sections(stops, { compact = false } = {}) {
  const paths = [[]];
  for (const stop of stops) {
    paths.at(-1).push(stop);
    if (stop.split) paths.push([]);
  }
  return paths
    .filter((path) => path.length > 1)
    .map((path) => {
      if (!compact) return path.map((stop) => stop.position);
      const positions = [];
      let previous;
      for (const [i, stop] of path.entries()) {
        if (
          !previous ||
          i === path.length - 1 ||
          stop.manual ||
          previous.manual ||
          groundDistance(previous.position, stop.position) > 45
        ) {
          positions.push(stop.position);
          previous = stop;
        }
      }
      return positions;
    });
}
const hotelStops = [
  {
    id: "hotel-start",
    label: hotelName + " · Partida",
    position: hotelPosition,
    manual: true,
    fixed: true,
  },
  {
    id: "hotel-end",
    label: hotelName + " · Chegada",
    position: hotelPosition,
    manual: true,
    fixed: true,
  },
];

function withHotel(stops, returnToHotel) {
  return [
    hotelStops[0],
    ...stops.map((stop, i) =>
      i === stops.length - 1 ? { ...stop, split: false } : stop
    ),
    ...(returnToHotel ? [hotelStops[1]] : []),
  ];
}

function RouteDraft({ photos, team, day, saved, reloadRoutes, onSessionExpired }) {
  const returnToHotel = Number(day) !== returnTripDay;
  const leg = travelLeg(day);
  const original = useMemo(
    () =>
      geoPhotos(photos).map((p) => ({
        id: p.id,
        label: photoTitle(p),
        position: [p.longitude, p.latitude],
        time: tripTime(p.captured_at),
      })),
    [photos]
  );
  const [stops, setStops] = useState(() =>
      original.length > 0
        ? withHotel(
            saved?.approved
              ? saved.stops
                  .slice(
                    saved.hotel_departure || saved.hotel_loop ? 1 : 0,
                    saved.hotel_loop ? -1 : undefined
                  )
                  .map((s) => ({
                    ...original.find((p) => p.id === s.photo_id),
                    id: s.photo_id || crypto.randomUUID(),
                    label:
                      original.find((p) => p.id === s.photo_id)?.label ||
                      "Ponto intermediário",
                    manual: !s.photo_id,
                    position: s.position,
                    split: s.split_after,
                  }))
              : original,
            returnToHotel
          )
        : []
    ),
    [adding, setAdding] = useState(false),
    [message, setMessage] = useState("");
  const [edited, setEdited] = useState(false);
  const lastEditable = stops.length - 1 - Number(returnToHotel);
  const [manualSuggestion, setSuggestion] = useState(null);
  const [loading, setLoading] = useState(false);
  const savedWalking =
    (saved?.hotel_departure || saved?.hotel_loop) &&
    saved.provider_name === "mapbox/walking" &&
    saved.routing_status === "ready";
  const suggestion =
    manualSuggestion ||
    (!edited && savedWalking
      ? {
          paths:
            saved.geometry.type === "LineString"
              ? [saved.geometry.coordinates]
              : saved.geometry.coordinates,
          meters: saved.estimated_distance_meters,
        }
      : null);
  const mappedDraft =
    suggestion || edited || saved?.approved
      ? (suggestion?.paths || sections(stops)).map((points) => ({ points }))
      : dayRoutePaths(photos, [], { approximate: true });
  const active = useRef(null);
  const [review, setReview] = useState(false);
  const approval = useAction(onSessionExpired);
  useEffect(() => () => active.current?.abort(), []);
  function updateStops(next) {
    setEdited(true);
    setReview(false);
    active.current?.abort();
    setLoading(false);
    setSuggestion(null);
    setMessage("");
    setStops(withHotel(next.slice(1, returnToHotel ? -1 : undefined), returnToHotel));
  }
  async function suggest() {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setLoading(true);
    setMessage("");
    try {
      const result = await walkingSuggestion(
        sections(stops, { compact: true }),
        controller.signal
      );
      if (!controller.signal.aborted) {
        setEdited(true);
        setSuggestion(result);
      }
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
            updateStops(withHotel(original, returnToHotel));
            setMessage(
              "Sequência reconstruída a partir das fotografias com localização autorizada."
            );
          }}
          disabled={!original.length}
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
                    reloadRoutes();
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
      {saved?.routing_status === "pending" && (
        <AtlasLoading variant="compact">
          Calculando o percurso pedestre desta equipe…
        </AtlasLoading>
      )}
      {saved?.routing_status === "unavailable" && (
        <p role="status">
          Não foi possível calcular o percurso pelas ruas.{" "}
          <button
            disabled={approval.busy}
            onClick={() =>
              approval.run(async () => {
                await apiFetch("/api/v1/routes/rebuild" + queryTeam(team, day), {
                  method: "POST",
                });
                reloadRoutes();
              })
            }
          >
            Tentar recalcular
          </button>
        </p>
      )}
      {approval.feedback}
      {adding && (
        <p role="status">Clique no mapa para adicionar uma parada ao percurso.</p>
      )}
      {message && <p role="status">{message}</p>}
      <SantosMap
        photos={photos}
        showHotel
        teamName={team.name}
        routeSegments={mappedDraft}
        travelSegment={leg}
        onMapClick={
          adding
            ? (position) => {
                const insertAt = lastEditable + 1;
                updateStops([
                  ...stops.slice(0, insertAt),
                  {
                    id: crypto.randomUUID(),
                    label: "Ponto intermediário",
                    position,
                    manual: true,
                  },
                  ...stops.slice(insertAt),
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
          : edited || saved?.approved
            ? "O traçado liga as paradas em sequência."
            : "A linha clara indica uma ligação aproximada; ela não representa o caminho pelas ruas."}{" "}
        {edited
          ? "Aprove suas alterações para publicá-las no atlas."
          : saved?.approved
            ? "Versão aprovada pela capitania."
            : "O mapa e as exportações acompanham o recálculo automático."}
      </p>
      {leg?.order === "first" && <TravelLegNote leg={leg} />}
      {stops.length === 0 ? (
        <p className="photo-empty">
          O percurso precisa de pelo menos uma fotografia com localização autorizada neste
          dia.
        </p>
      ) : (
        <ol className="table-list">
          {stops.map((s, i) => (
            <li key={s.id}>
              <strong>{s.label}</strong>
              {s.time && <small>{s.time}</small>}
              {!s.fixed && (
                <div className="route-actions">
                  <button
                    aria-label={"Subir " + s.label}
                    disabled={i === 1}
                    onClick={() => swap(i, i - 1)}
                  >
                    ↑
                  </button>
                  <button
                    aria-label={"Descer " + s.label}
                    disabled={i === lastEditable}
                    onClick={() => swap(i, i + 1)}
                  >
                    ↓
                  </button>
                  {i < lastEditable && (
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
              )}
            </li>
          ))}
        </ol>
      )}
      {leg?.order === "last" && <TravelLegNote leg={leg} />}
    </>
  );
}
