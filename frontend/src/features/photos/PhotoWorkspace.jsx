import AtlasLoading from "../../components/AtlasLoading";
import React, { useEffect, useRef, useState } from "react";
import { atlasLabels } from "../atlas/guide-content";
import { apiFetch } from "../../lib/api-client";
import "./photos.css";
import Review from "./Review";
import PhotoBatchDialog from "./PhotoBatchDialog";
import CoordinateFields, { readCoordinates } from "./CoordinateFields";
import { photoPath, photoTitle, photoImage, Loaded } from "../atlas/Screen";

const base = "/api/v1/photos";
const titles = {
  mine: "Minhas fotografias",
  review: "Revisão editorial",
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

function UploadForm({ themes, onSubmit, onCancel, busy, error }) {
  const dialog = useRef(null);
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    return () => el.close();
  }, []);
  const [location, setLocation] = useState(false),
    [manual, setManual] = useState(false),
    [selectedTheme, setTheme] = useState("");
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
    <dialog
      ref={dialog}
      aria-labelledby="upload-heading"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <form
        className="photo-upload"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          if (location && manual) {
            const coordinates = readCoordinates(e.currentTarget);
            if (!coordinates) return;
            for (const [name, value] of Object.entries(coordinates)) {
              data.set(name, String(value));
            }
          }
          for (const [key, value] of Array.from(data.entries()))
            if (value === "") data.delete(key);
          onSubmit(data);
        }}
      >
        <h2 id="upload-heading">{atlasLabels.upload}</h2>
        {error && <p role="alert">{error}</p>}
        <fieldset disabled={busy}>
          <label>
            Selecionar fotografia · JPG, PNG ou WebP{" "}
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
              <select
                name="theme_id"
                value={selectedTheme}
                onChange={(e) => setTheme(e.target.value)}
              >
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
            Olhares sobre Santos · reflexão opcional
            <small>
              {themes.find((t) => t.id === selectedTheme)?.question ||
                "O que este lugar fez você perceber?"}
            </small>
            <textarea name="reflection" rows={3} maxLength={5000} />
          </label>
          <label className="photo-check">
            <input
              name="location_authorized"
              type="checkbox"
              value="true"
              checked={location}
              onChange={(e) => setLocation(e.target.checked)}
            />{" "}
            Autorizar o uso da localização da foto no mapa e nos percursos
          </label>
          {location && (
            <label className="photo-check">
              <input
                type="checkbox"
                checked={manual}
                onChange={(e) => setManual(e.target.checked)}
              />
              Informar coordenadas manualmente
            </label>
          )}
          {location && manual && <CoordinateFields />}
          <div className="photo-actions">
            <button className="primary">
              {busy ? "Enviando…" : "Enviar fotografia"}
            </button>
            <button type="button" onClick={onCancel}>
              Cancelar
            </button>
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}

export default function PhotoWorkspace({ view, account, onSessionExpired }) {
  const [photos, setPhotos] = useState(null);
  const [themes, setThemes] = useState([]);
  const [upload, setUpload] = useState(false);
  const [batch, setBatch] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const endpoint = view === "mine" ? base + "/mine" : base + "/curation/queue";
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
      else if (view === "mine" && err.status === 413)
        setError("A fotografia excede o limite de envio. Tente um arquivo menor.");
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

  return (
    <section className="photo-work">
      <header className="atlas-heading">
        <div>
          <p className="atlas-eyebrow">
            {view === "review"
              ? "Curadoria · " + account.team.name
              : "Área do participante"}
          </p>
          <h1>{titles[view]}</h1>
        </div>
        {view === "mine" && photos && !upload && !batch && (
          <div className="photo-upload-buttons">
            <button
              className="primary"
              disabled={photos.length >= account.photo_quota}
              onClick={() => {
                setUpload(true);
                setNotice("");
                setError("");
              }}
            >
              {atlasLabels.upload}
            </button>
            <button
              disabled={photos.length >= account.photo_quota}
              onClick={() => setBatch("upload")}
            >
              {atlasLabels.batch}
            </button>
            {photos.length > 0 && (
              <button onClick={() => setBatch("coordinates")}>Coordenadas em lote</button>
            )}
          </div>
        )}
      </header>
      {view === "mine" && photos && (
        <p className="photo-count">
          {photos.length} de {account.photo_quota} fotografias enviadas
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && !upload && <p role="alert">{error}</p>}
      {view === "mine" && batch && photos && (
        <PhotoBatchDialog
          mode={batch}
          photos={photos}
          remaining={Math.max(0, account.photo_quota - photos.length)}
          onClose={() => setBatch(null)}
          onSessionExpired={onSessionExpired}
          onPhoto={(saved) => {
            setPhotos((current) => {
              const entries = current ?? [];
              return entries.some((photo) => photo.id === saved.id)
                ? entries.map((photo) => (photo.id === saved.id ? saved : photo))
                : [saved, ...entries];
            });
          }}
        />
      )}
      {loadError ? (
        <div role="alert">
          Não foi possível carregar as fotografias.{" "}
          <button onClick={() => setRetry(retry + 1)}>Tentar novamente</button>
        </div>
      ) : !photos ? (
        <AtlasLoading>Carregando fotografias…</AtlasLoading>
      ) : upload ? (
        <UploadForm
          themes={themes}
          error={error}
          busy={busy}
          onCancel={() => {
            setUpload(false);
            setError("");
          }}
          onSubmit={(data) => submit(base, data)}
        />
      ) : view === "review" ? (
        <Review photos={photos} submit={submit} busy={busy} />
      ) : photos.length === 0 ? (
        <p className="photo-empty">{empty[view]}</p>
      ) : (
        <div className="table-list own-photos">
          {photos.map((p) => (
            <article className="photo-card" key={p.id}>
              <img
                loading="lazy"
                src={base + "/" + p.id + "/image"}
                alt={p.caption || "Fotografia do estudo do meio"}
              />
              <div className="photo-copy">
                <span className={"photo-status " + p.status}>{states[p.status]}</span>
                <h2>
                  <a href={photoPath(p)}>{p.caption || "Fotografia sem legenda"}</a>
                </h2>
                {p.travel_day && <small>{p.travel_day + 4} de outubro de 2026</small>}
                {p.reflection && <p>{p.reflection}</p>}
                {view === "mine" && p.rejection_reason && (
                  <p>
                    <strong>Justificativa:</strong> {p.rejection_reason}
                  </p>
                )}
                {view === "mine" && (
                  <a className="back" href={photoPath(p)}>
                    Editar dados e reflexão →
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

const orientations = [
  ["horizontal", "Horizontais"],
  ["vertical", "Verticais"],
  ["all", "Todas"],
];

export function Gallery({ resource, photos }) {
  const [filter, setFilter] = useState("horizontal");
  const [formats, setFormats] = useState(() => new Map());
  const visible =
    filter === "all" ? photos : photos.filter((p) => formats.get(p.id) === filter);
  // Inspect the remaining thumbnails in small batches when a category is selected.
  // No extra endpoint and no re-encoding of the original.
  const pending =
    filter === "all" ? [] : photos.filter((p) => !formats.has(p.id)).slice(0, 4);
  const hasSquare = photos.some((p) => formats.get(p.id) === "square");
  const choices =
    hasSquare || filter === "square"
      ? [...orientations, ["square", "Quadradas"]]
      : orientations;

  function measure(id, image) {
    const { naturalWidth: w, naturalHeight: h } = image;
    const format =
      !w || !h ? "unknown" : w === h ? "square" : w > h ? "horizontal" : "vertical";
    setFormats((last) => {
      if (last.get(id) === format) return last;
      return new Map(last).set(id, format);
    });
  }

  return (
    <Loaded resource={resource}>
      {() =>
        photos.length ? (
          <>
            <div
              className="gallery-orientations"
              role="group"
              aria-label="Orientação das fotos"
            >
              {choices.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <div hidden>
              {pending.map((p) => (
                <img
                  key={p.id}
                  src={photoImage(p)}
                  alt=""
                  onLoad={(e) => measure(p.id, e.currentTarget)}
                  onError={() => measure(p.id, {})}
                />
              ))}
            </div>
            {!!pending.length && <p role="status">Separando as fotos por orientação…</p>}
            {visible.length ? (
              <div className="photo-grid" data-orientation={filter}>
                {visible.map((p) => (
                  <article className="photo-card" key={p.id}>
                    <a href={photoPath(p)}>
                      <div className="gallery-thumbnail" data-format={formats.get(p.id)}>
                        <img
                          loading="lazy"
                          decoding="async"
                          src={photoImage(p)}
                          alt={photoTitle(p)}
                          onLoad={(e) => measure(p.id, e.currentTarget)}
                          onError={() => measure(p.id, {})}
                        />
                      </div>
                      <div className="photo-copy">
                        <h2>{photoTitle(p)}</h2>
                        {p.travel_day && <small>{p.travel_day + 4} de outubro</small>}
                        {p.reflection && <blockquote>{p.reflection}</blockquote>}
                      </div>
                    </a>
                  </article>
                ))}
              </div>
            ) : (
              !pending.length && (
                <p className="photo-empty">Nenhuma fotografia nessa orientação.</p>
              )
            )}
          </>
        ) : (
          <p className="photo-empty">{empty.gallery}</p>
        )
      }
    </Loaded>
  );
}
