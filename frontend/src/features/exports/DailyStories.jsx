import AtlasLoading from "../../components/AtlasLoading";
import React, { useEffect, useRef, useState } from "react";
import { Loaded, queryTeam, useResource } from "../atlas/Screen";
import { geoPhotos } from "../atlas/geometry";
import { apiFetch } from "../../lib/api-client";
import { makeStory, storyPeriod } from "./story";
import "./stories.css";

const days = [1, 2, 3, 4, 5, 6, 7];

export default function DailyStories({ team, onSessionExpired }) {
  const [day, selectDay] = useState(null);
  const photos = useResource("/api/v1/photos" + queryTeam(team), onSessionExpired);

  return (
    <Loaded resource={photos}>
      {(items) => {
        const points = geoPhotos(items);
        if (!points.length) {
          return (
            <p>
              O cartão ficará disponível quando a equipe tiver registros aprovados com
              localização.
            </p>
          );
        }
        return (
          <>
            <div className="story-days" role="group" aria-label="Período do mapa">
              <button
                type="button"
                aria-pressed={day === null}
                onClick={() => selectDay(null)}
              >
                Atlas completo
              </button>
              {days.map((d) => {
                const available = points.some((p) => p.travel_day === d);
                return (
                  <button
                    type="button"
                    key={d}
                    disabled={!available}
                    aria-pressed={d === day}
                    aria-label={
                      storyPeriod(d) + (available ? "" : ", sem pontos publicados")
                    }
                    onClick={() => selectDay(d)}
                  >
                    {d + 4} out.
                  </button>
                );
              })}
            </div>
            <StoryPreview
              key={JSON.stringify([team.id, day])}
              team={team}
              day={day}
              onSessionExpired={onSessionExpired}
            />
          </>
        );
      }}
    </Loaded>
  );
}

async function loadSnapshot(team, day, signal) {
  const query = queryTeam(team, day);
  const [items, routes] = await Promise.all([
    apiFetch("/api/v1/photos" + query, { signal }),
    apiFetch("/api/v1/routes" + query, { signal }),
  ]);
  const photos = geoPhotos(items).filter(
    (p) => p.team_id === team.id && (!day || p.travel_day === day)
  );
  const version = JSON.stringify([
    team.name,
    day,
    photos.map((p) => [p.id, p.travel_day, p.longitude, p.latitude, p.captured_at]),
    routes,
  ]);
  return { photos, routes, version };
}

function StoryPreview({ team, day, onSessionExpired }) {
  const [result, setResult] = useState(null);
  const [attempt, retry] = useState(0);
  const request = useRef(null);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let url;
    const controller = new AbortController();
    async function prepare() {
      const { photos, routes, version } = await loadSnapshot(
        team,
        day,
        controller.signal
      );
      if (controller.signal.aborted) return;
      if (!photos.length) {
        setResult({ empty: true });
        return;
      }
      const blob = await makeStory(team, day, photos, routes);
      if (controller.signal.aborted) return;
      const suffix = day ? day + 4 + "-outubro" : "completo";
      const file = new File([blob], "atlas-santos-" + suffix + ".png", {
        type: "image/png",
      });
      url = URL.createObjectURL(file);
      setResult({ file, url, version });
    }
    prepare().catch((err) => {
      if (controller.signal.aborted) return;
      if (err.status === 401) onSessionExpired();
      else setResult({ error: true });
    });
    return () => {
      request.current?.abort();
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [team, day, attempt, onSessionExpired]);

  if (!result) return <AtlasLoading>Preparando o mapa…</AtlasLoading>;
  if (result.empty)
    return <p role="status">Não há mais pontos autorizados nesse período.</p>;
  if (result.error) {
    return (
      <div role="alert">
        Não foi possível preparar o mapa.{" "}
        <button
          onClick={() => {
            setResult(null);
            retry(attempt + 1);
          }}
        >
          Tentar novamente
        </button>
      </div>
    );
  }
  const share = { files: [result.file] };
  async function deliver(nativeShare) {
    if (checking) return;
    const controller = new AbortController();
    request.current = controller;
    setChecking(true);
    setNotice("");
    try {
      const current = await loadSnapshot(team, day, controller.signal);
      if (controller.signal.aborted) return;
      if (current.version !== result.version) {
        setNotice("O mapa mudou. Confira a nova prévia antes de compartilhar.");
        setResult(null);
        retry(attempt + 1);
        return;
      }
      if (nativeShare) {
        await navigator.share(share);
      } else {
        const link = document.createElement("a");
        link.href = result.url;
        link.download = result.file.name;
        link.click();
      }
    } catch (err) {
      if (err.status === 401) onSessionExpired();
      else if (err.name !== "AbortError")
        setNotice(
          "Não foi possível compartilhar. Verifique sua conexão ou tente baixar a imagem."
        );
    } finally {
      if (!controller.signal.aborted) setChecking(false);
    }
  }
  return (
    <section className="story-panel">
      <img
        className="story-poster"
        src={result.url}
        alt={"Mapa da equipe " + team.name + " · " + storyPeriod(day)}
      />
      <div>
        <h2>{day ? storyPeriod(day) : "Atlas completo"}</h2>
        <p>Imagem vertical · 1080 × 1920</p>
        {navigator.canShare?.(share) && (
          <button disabled={checking} onClick={() => deliver(true)}>
            Compartilhar imagem
          </button>
        )}
        <button disabled={checking} onClick={() => deliver(false)}>
          Baixar imagem
        </button>
        {notice && <p role="status">{notice}</p>}
      </div>
    </section>
  );
}
