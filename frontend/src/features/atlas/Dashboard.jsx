import React, { useEffect, useState } from "react";
import AtlasLoading from "../../components/AtlasLoading";
import { apiFetch } from "../../lib/api-client";
import { profileLabel } from "./TeamMembers";

export default function Dashboard({
  account,
  onSessionExpired,
  photosLink,
  reviewLink,
  conclusionLink,
}) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    apiFetch("/api/v1/photos/mine", { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setItems(result);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err.status === 401) onSessionExpired();
        else setError(true);
      });
    return () => controller.abort();
  }, [attempt, onSessionExpired]);
  return (
    <section>
      <header className="atlas-heading">
        <div>
          <p className="atlas-eyebrow">Painel · {profileLabel(account)}</p>
          <h1>Olá, {account.name.split(" ")[0]}.</h1>
        </div>
      </header>
      {error ? (
        <p role="alert">
          Não foi possível carregar o painel.{" "}
          <button onClick={() => setAttempt(attempt + 1)}>Tentar novamente</button>
        </p>
      ) : !items ? (
        <AtlasLoading>Carregando painel…</AtlasLoading>
      ) : (
        <div className="dashboard-grid">
          <article className="quota-card">
            <div className="card-head">
              <div>
                <span>Sua cota</span>
                <h2>Fotografias</h2>
              </div>
              <strong>
                {items.length}
                <small> / {account.photo_quota}</small>
              </strong>
            </div>
            <div className="quota-bar">
              <i
                style={{
                  width:
                    Math.min(100, (items.length * 100) / (account.photo_quota || 1)) +
                    "%",
                }}
              />
            </div>
            <div className="quota-labels">
              <span>{items.length} utilizadas</span>
              <span>{Math.max(0, account.photo_quota - items.length)} disponíveis</span>
            </div>
            {photosLink}
          </article>
          <article className="summary-card">
            <span>Estados editoriais</span>
            <div className="metric-list">
              {Object.entries({
                pending: "Em revisão",
                rejected: "Devolvidas",
                approved: "Publicadas",
              }).map(([key, label]) => (
                <div key={key}>
                  <strong>{items.filter((p) => p.status === key).length}</strong>
                  <span>{label}</span>
                </div>
              ))}
            </div>
          </article>
        </div>
      )}
      {reviewLink && (
        <div className="callout">
          <strong>Curadoria · {account.team.name}</strong>
          {reviewLink}
        </div>
      )}
      <div className="callout">
        <strong>Reflexões do estudo do meio</strong>
        {conclusionLink}
      </div>
    </section>
  );
}
