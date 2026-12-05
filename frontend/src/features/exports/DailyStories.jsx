import React, { useEffect, useState } from "react";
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
              key={day ?? "all"}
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

function StoryPreview({ team, day, onSessionExpired }) {
  const [result, setResult] = useState(null);
  const [attempt, retry] = useState(0);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let url;
    const controller = new AbortController();
    async function prepare() {
      const query = queryTeam(team, day);
      const options = { signal: controller.signal };
      const [items, routes] = await Promise.all([
        apiFetch("/api/v1/photos" + query, options),
        apiFetch("/api/v1/routes" + query, options),
      ]);
      const photos = items.filter(
        (p) => p.team_id === team.id && (!day || p.travel_day === day)
      );
      const blob = await makeStory(team, day, photos, routes);
      if (controller.signal.aborted) return;
      const suffix = day ? day + 4 + "-outubro" : "completo";
      const file = new File([blob], "atlas-santos-" + suffix + ".png", {
        type: "image/png",
      });
      url = URL.createObjectURL(file);
      setResult({ file, url });
    }
    prepare().catch((err) => {
      if (controller.signal.aborted) return;
      if (err.status === 401) onSessionExpired();
      else setResult({ error: true });
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [team, day, attempt, onSessionExpired]);

  if (!result) return <p role="status">Preparando o mapa…</p>;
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
  async function shareImage() {
    try {
      await navigator.share(share);
    } catch (err) {
      if (err.name !== "AbortError") setNotice("Use Baixar imagem para salvar o cartão.");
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
          <button onClick={shareImage}>Compartilhar imagem</button>
        )}
        <a href={result.url} download={result.file.name}>
          Baixar imagem
        </a>
        {notice && <p role="status">{notice}</p>}
      </div>
    </section>
  );
}
