import React, { useEffect, useState } from "react";
import AtlasLoading from "../../components/AtlasLoading";
import { apiFetch } from "../../lib/api-client";
import { atlasDay } from "./paths";
export function useResource(path, onExpired, refreshWhileVisible = false) {
  const [version, setVersion] = useState(0),
    [result, setResult] = useState({});
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    let loading = false;
    function load() {
      if (loading) return;
      loading = true;
      apiFetch(path, { signal: controller.signal })
        .then((data) => {
          if (!controller.signal.aborted) setResult({ path, version, data });
        })
        .catch((err) => {
          if (controller.signal.aborted) return;
          if (err.status === 401) onExpired();
          else
            setResult({
              path,
              version,
              error:
                typeof err.payload?.detail === "string"
                  ? err.payload.detail
                  : "Não foi possível carregar os dados.",
            });
        })
        .finally(() => {
          loading = false;
        });
    }
    load();
    function refresh() {
      if (!document.hidden) load();
    }
    if (refreshWhileVisible) {
      const timer = window.setInterval(refresh, 15000);
      window.addEventListener("focus", refresh);
      return () => {
        clearInterval(timer);
        window.removeEventListener("focus", refresh);
        controller.abort();
      };
    }
    return () => controller.abort();
  }, [path, version, onExpired, refreshWhileVisible]);
  return {
    ...(result.path === path && result.version === version ? result : {}),
    reload: () => setVersion((v) => v + 1),
  };
}
export function Loaded({ resource, children }) {
  if (resource.error)
    return (
      <p role="alert">
        {resource.error} <button onClick={resource.reload}>Tentar novamente</button>
      </p>
    );
  if (resource.data == null) return <AtlasLoading />;
  return children(resource.data);
}
export function Heading({ label, title, children }) {
  return (
    <header className="atlas-heading">
      <div>
        <p className="atlas-eyebrow">{label}</p>
        <h1>{title}</h1>
        {children && <p>{children}</p>}
      </div>
    </header>
  );
}
export function DaySelect({ value, onChange, all = false }) {
  return (
    <label>
      Dia da viagem
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {all && <option value="">Todos os dias</option>}
        {Array.from({ length: 7 }, (_, i) => (
          <option key={i} value={i + 1}>
            {i + 5} de outubro
          </option>
        ))}
      </select>
    </label>
  );
}
export function useAction(onExpired) {
  const [busy, setBusy] = useState(false),
    [notice, message] = useState(""),
    [error, setError] = useState(false);
  async function run(action) {
    if (busy) return;
    setBusy(true);
    message("");
    setError(false);
    try {
      message((await action()) || "");
    } catch (e) {
      if (e.status === 401) onExpired();
      else {
        setError(true);
        message(
          typeof e.payload?.detail === "string"
            ? e.payload.detail
            : "Não foi possível concluir a operação. Tente novamente."
        );
      }
    } finally {
      setBusy(false);
    }
  }
  return {
    busy,
    run,
    feedback: notice && <p role={error ? "alert" : "status"}>{notice}</p>,
  };
}
export function photoTitle(photo) {
  return photo.caption || "Fotografia sem legenda";
}
export function photoPath(photo, mapSource) {
  const path = "/fotos/" + encodeURIComponent(photo.id);
  if (!mapSource) return path;
  const params = new URLSearchParams({ origem: "mapa" });
  const day = atlasDay(mapSource.day);
  if (day) params.set("dia", day);
  return path + "?" + params;
}
export function photoImage(photo) {
  return "/api/v1/photos/" + encodeURIComponent(photo.id) + "/image";
}
export function queryTeam(team, day) {
  const params = new URLSearchParams({ team_id: team.id });
  if (day) params.set("travel_day", day);
  return "?" + params;
}
export const statusNames = {
  approved: "Publicada",
  pending: "Em revisão",
  rejected: "Devolvida",
};
