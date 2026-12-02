import React, { useEffect, useState } from "react";
import { apiFetch } from "../../lib/api-client";
import "./photos.css";

const base = "/api/v1/photos";
const titles = {
  mine: "Minhas fotos",
  review: "Curadoria",
  gallery: "Galeria da equipe",
};
const states = { pending: "Em revisão", approved: "Publicada", rejected: "Devolvida" };
const empty = {
  mine: "Você ainda não enviou fotografias.",
  review: "Nenhuma fotografia aguarda revisão nesta equipe.",
  gallery: "Ainda não há fotografias publicadas neste recorte.",
};
function DayOptions() {
  return Array.from({ length: 7 }, (_, i) => (
    <option key={i} value={i + 1}>
      {i + 5} de outubro
    </option>
  ));
}

function UploadForm({ themes, onSubmit, onCancel, busy }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return (
    <form
      className="photo-upload"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        for (const [key, value] of Array.from(data.entries()))
          if (value === "") data.delete(key);
        onSubmit(data);
      }}
    >
      <h2>Enviar fotografia</h2>
      <fieldset disabled={busy}>
        <label>
          Fotografia{" "}
          <input
            type="file"
            name="file"
            required
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => setFile(e.target.files[0])}
          />
        </label>
        {preview && (
          <img
            className="upload-preview"
            src={preview}
            alt="Prévia da fotografia selecionada"
          />
        )}
        <label>
          Dia da viagem
          <select name="travel_day" required defaultValue="">
            <option value="">Selecione o dia</option>
            <DayOptions />
          </select>
        </label>
        <label>
          Legenda
          <input name="caption" maxLength={500} />
        </label>
        {themes.length > 0 && (
          <label>
            Tema
            <select name="theme_id">
              <option value="">Sem tema</option>
              {themes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Reflexão (opcional)
          <textarea name="reflection" rows={3} maxLength={5000} />
        </label>
        <label className="photo-check">
          <input name="location_authorized" type="checkbox" value="true" /> Autorizar o
          uso da localização da foto no mapa e nos percursos
        </label>
        <div className="photo-actions">
          <button className="primary">{busy ? "Enviando…" : "Enviar fotografia"}</button>
          <button type="button" onClick={onCancel}>
            Cancelar
          </button>
        </div>
      </fieldset>
    </form>
  );
}

export default function PhotoWorkspace({ view, account, day, theme, onSessionExpired }) {
  const [photos, setPhotos] = useState(null);
  const [themes, setThemes] = useState([]);
  const [upload, setUpload] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const endpoint =
    view === "mine"
      ? base + "/mine"
      : view === "review"
        ? base + "/curation/queue"
        : base +
          "?team_id=" +
          encodeURIComponent(account.team.id) +
          (day ? "&travel_day=" + (Number(day) - 4) : "");
  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    setPhotos(null);
    setLoadError(false);
    setError("");
    Promise.all([
      apiFetch(endpoint, options),
      view !== "review" ? apiFetch("/api/v1/themes", options) : [],
    ])
      .then(([items, available]) => {
        if (!controller.signal.aborted) {
          setPhotos(items);
          setThemes(available);
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          if (err.status === 401) onSessionExpired();
          else setLoadError(true);
        }
      });
    return () => controller.abort();
  }, [endpoint, view, retry, onSessionExpired]);

  async function submit(path, body) {
    if (busy) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const item = await apiFetch(path, { method: "POST", body });
      if (view === "mine") {
        setPhotos((prev) => [item, ...prev]);
        setUpload(false);
        setNotice(
          item.status === "approved"
            ? "Fotografia publicada."
            : "Fotografia enviada para revisão."
        );
      } else {
        setPhotos((prev) => prev.filter((p) => p.id !== item.id));
        setNotice(
          item.status === "approved"
            ? "Fotografia publicada na galeria."
            : "Fotografia devolvida ao autor."
        );
      }
    } catch (err) {
      if (err.status === 401) onSessionExpired();
      else
        setError(
          typeof err.payload?.detail === "string"
            ? err.payload.detail
            : "Não foi possível concluir. Tente novamente."
        );
    } finally {
      setBusy(false);
    }
  }

  const visible =
    view === "gallery" && theme
      ? photos?.filter((p) =>
          themes.some((t) => t.id === p.theme_id && t.title === theme)
        )
      : photos;
  return (
    <section className="photo-work">
      {view !== "gallery" && (
        <header className="atlas-heading">
          <div>
            <p className="atlas-eyebrow">{account.team.name}</p>
            <h1>{titles[view]}</h1>
          </div>
          {view === "mine" && photos && !upload && (
            <button
              className="primary"
              disabled={photos.length >= account.photo_quota}
              onClick={() => {
                setUpload(true);
                setNotice("");
                setError("");
              }}
            >
              Enviar foto
            </button>
          )}
        </header>
      )}
      {view === "mine" && photos && (
        <p className="photo-count">
          {photos.length} de {account.photo_quota} fotografias enviadas
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {loadError ? (
        <div role="alert">
          Não foi possível carregar as fotografias.{" "}
          <button onClick={() => setRetry(retry + 1)}>Tentar novamente</button>
        </div>
      ) : !photos ? (
        <p role="status">Carregando fotografias…</p>
      ) : upload ? (
        <UploadForm
          themes={themes}
          busy={busy}
          onCancel={() => {
            setUpload(false);
            setError("");
          }}
          onSubmit={(data) => submit(base, data)}
        />
      ) : visible.length === 0 ? (
        <p className="photo-empty">{empty[view]}</p>
      ) : (
        <div className={view === "review" ? "review-list" : "photo-grid"}>
          {visible.map((p) => (
            <article className="photo-card" key={p.id}>
              <img
                loading="lazy"
                src={base + "/" + p.id + "/image"}
                alt={p.caption || "Fotografia do estudo do meio"}
              />
              <div className="photo-copy">
                <span className={"photo-status " + p.status}>{states[p.status]}</span>
                <h2>{p.caption || "Fotografia sem legenda"}</h2>
                {p.travel_day && <small>{p.travel_day + 4} de outubro de 2026</small>}
                {p.reflection && <p>{p.reflection}</p>}
                {view === "mine" && p.rejection_reason && (
                  <p>
                    <strong>Justificativa:</strong> {p.rejection_reason}
                  </p>
                )}
                {view === "review" && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const reason = new FormData(e.currentTarget).get("reason").trim();
                      if (reason)
                        submit(base + "/" + p.id + "/reject", JSON.stringify({ reason }));
                      else setError("Informe a justificativa da devolução.");
                    }}
                  >
                    <label>
                      Justificativa para devolver
                      <textarea name="reason" required maxLength={2000} />
                    </label>
                    <div className="photo-actions">
                      <button
                        type="button"
                        className="primary"
                        disabled={busy}
                        onClick={() => submit(base + "/" + p.id + "/approve")}
                      >
                        Aprovar
                      </button>
                      <button disabled={busy}>Devolver</button>
                    </div>
                  </form>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
