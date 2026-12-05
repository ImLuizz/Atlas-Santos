import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../../lib/api-client";
import {
  coordinateTemplate,
  planCoordinateUpdates,
  planUploads,
  readCsvFile,
} from "./photoBatch";

const coordinateFormat = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 8 });

function downloadUpdateTemplate(photos) {
  const file = new Blob([coordinateTemplate(photos)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = "modelo-coordenadas-fotos-cadastradas.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function submitPhoto(item, editing) {
  const signal = AbortSignal.timeout(90000);
  if (editing) {
    return apiFetch("/api/v1/photos/" + encodeURIComponent(item.id), {
      method: "PATCH",
      body: JSON.stringify({ ...item.position, location_authorized: true }),
      signal,
    });
  }
  const data = new FormData();
  data.set("file", item.file);
  data.set("upload_id", item.id);
  data.set("caption", item.caption);
  if (item.reflection) data.set("reflection", item.reflection);
  data.set("travel_day", String(item.day - 4));
  data.set("location_authorized", String(item.authorized));
  if (item.position) {
    data.set("latitude", String(item.position.latitude));
    data.set("longitude", String(item.position.longitude));
  }
  return apiFetch("/api/v1/photos", { method: "POST", body: data, signal });
}

function reviewLabel(item) {
  if (item.position) {
    return (
      coordinateFormat.format(item.position.latitude) +
      " / " +
      coordinateFormat.format(item.position.longitude)
    );
  }
  return item.authorized
    ? "Localização do EXIF, se disponível"
    : "Localização sem autorização";
}

export default function PhotoBatchDialog({
  mode,
  photos,
  remaining,
  onClose,
  onPhoto,
  onSessionExpired,
}) {
  const editing = mode === "coordinates";
  const dialog = useRef(null);
  const content = useRef(null);
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [files, setFiles] = useState([]);
  const [sheet, setSheet] = useState(null);
  const [day, setDay] = useState("");
  const [authorized, setAuthorized] = useState(false);
  const [items, setItems] = useState(null);
  const [attempted, setAttempted] = useState(false);
  const reviewing = items !== null;

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    content.current.scrollTop = 0;
    if (reviewing || error) content.current.focus({ preventScroll: true });
  }, [reviewing, error]);

  async function review(event) {
    event.preventDefault();
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      const rows = sheet ? await readCsvFile(sheet, editing) : new Map();
      const plan = editing
        ? planCoordinateUpdates(photos, rows, authorized)
        : planUploads(files, rows, Number(day), remaining, authorized);
      setItems(plan.map((item) => ({ ...item, status: "ready" })));
    } catch (problem) {
      setError(problem.message);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function send() {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setAttempted(true);
    function update(id, changes) {
      setItems((list) =>
        list.map((item) => (item.id === id ? { ...item, ...changes } : item))
      );
    }
    try {
      const pending = items.filter((item) => item.status !== "done");
      for (const item of pending) {
        update(item.id, { status: "sending", error: "" });
        try {
          const saved = await submitPhoto(item, editing);
          onPhoto(saved);
          update(item.id, { status: "done" });
        } catch (problem) {
          update(item.id, {
            status: "failed",
            error:
              typeof problem.payload?.detail === "string"
                ? problem.payload.detail
                : "Não foi possível processar esta foto. Tente novamente.",
          });
          if (problem.status === 401) {
            onSessionExpired();
            break;
          }
          if (problem.status === 409 && !editing) break;
        }
      }
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  const completed = items?.filter((item) => item.status === "done").length ?? 0;
  return (
    <dialog
      ref={dialog}
      className="photo-batch-dialog"
      aria-labelledby="batch-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <form className="photo-upload photo-batch" onSubmit={review}>
        <header className="batch-header">
          <h2 id="batch-title">
            {editing ? "Coordenadas em lote" : "Enviar fotografias em lote"}
          </h2>
        </header>
        <div
          className="batch-content"
          ref={content}
          tabIndex={0}
          role="region"
          aria-label="Conteúdo do lote"
        >
          {error && <p role="alert">{error}</p>}
          {!reviewing ? (
            <fieldset disabled={busy}>
              {editing ? (
                <>
                  <p>
                    Baixe a lista das suas fotos e preencha as coordenadas das que deseja
                    atualizar.
                  </p>
                  <button type="button" onClick={() => downloadUpdateTemplate(photos)}>
                    Baixar modelo com minhas fotos
                  </button>
                  <small>
                    Mantenha o código de cada foto. As linhas sem coordenadas serão
                    ignoradas.
                  </small>
                </>
              ) : (
                <>
                  <label>
                    Selecionar fotografias · JPG, PNG ou WebP
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      required={!files.length}
                      onChange={(event) => setFiles(Array.from(event.target.files))}
                    />
                  </label>
                  <small>
                    {files.length} selecionada(s) · {remaining} vagas na cota · até 15 MB
                    por fotografia
                  </small>
                  <label>
                    Dia padrão da viagem
                    <select value={day} onChange={(event) => setDay(event.target.value)}>
                      <option value="">Usar os dias informados no CSV</option>
                      {[5, 6, 7, 8, 9, 10, 11].map((date) => (
                        <option key={date} value={date}>
                          {date} de outubro
                        </option>
                      ))}
                    </select>
                  </label>
                  <a href="/modelo-coordenadas-atlas.csv" download>
                    Baixar modelo CSV do lote
                  </a>
                  <small>
                    Use o nome do arquivo com a extensão. O modelo inclui dia,
                    coordenadas, legenda e reflexão para cada foto. Preencha os campos que
                    precisar.
                  </small>
                </>
              )}
              <label>
                {editing
                  ? "Planilha CSV de coordenadas"
                  : "Planilha CSV do lote (opcional)"}
                <input
                  type="file"
                  accept=".csv,text/csv"
                  required={editing && !sheet}
                  onChange={(event) => setSheet(event.target.files[0] ?? null)}
                />
              </label>
              {sheet && <small>Arquivo selecionado: {sheet.name}</small>}
              <small>
                Salve o CSV em UTF-8 separado por ponto e vírgula. Use graus decimais ou
                graus, minutos, segundos e direção, conforme o modelo.
              </small>
              <label className="photo-check">
                <input
                  type="checkbox"
                  checked={authorized}
                  onChange={(event) => setAuthorized(event.target.checked)}
                />
                Autorizar o uso da localização das fotos no mapa e nos percursos
              </label>
            </fieldset>
          ) : (
            <>
              <h3>Conferência do lote</h3>
              <p role="status">
                {completed} de {items.length} fotografias processadas
              </p>
              <ul className="batch-rows">
                {items.map((item) => (
                  <li key={item.id}>
                    <strong>{item.name}</strong>
                    <small>
                      {item.day && item.day + " de outubro · "}
                      {reviewLabel(item)}
                    </small>
                    {!editing && <p className="batch-text">Legenda: {item.caption}</p>}
                    {item.reflection && (
                      <p className="batch-text">Reflexão: {item.reflection}</p>
                    )}
                    {item.status === "sending" && <span>Processando…</span>}
                    {item.status === "done" && <span>Concluída</span>}
                    {item.error && <span role="alert">{item.error}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <footer className="photo-actions batch-actions">
          {!reviewing ? (
            <>
              <button type="submit" className="primary" disabled={busy}>
                {busy ? "Conferindo…" : "Conferir lote"}
              </button>
              <button type="button" disabled={busy} onClick={onClose}>
                Cancelar
              </button>
            </>
          ) : (
            <>
              {completed < items.length && (
                <button type="button" className="primary" disabled={busy} onClick={send}>
                  {busy
                    ? "Processando lote…"
                    : attempted
                      ? "Tentar pendências novamente"
                      : editing
                        ? "Salvar coordenadas"
                        : "Enviar lote"}
                </button>
              )}
              {!attempted && (
                <button type="button" onClick={() => setItems(null)}>
                  Voltar à seleção
                </button>
              )}
              <button type="button" disabled={busy} onClick={onClose}>
                Fechar
              </button>
            </>
          )}
        </footer>
      </form>
    </dialog>
  );
}
