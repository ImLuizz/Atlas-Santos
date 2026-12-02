import React, { useState } from "react";
import { photoImage, photoTitle } from "../atlas/Screen";
export default function Review({ photos, busy, submit }) {
  const [mode, setMode] = useState("Fotografias"),
    [id, setId] = useState("");
  const items = photos.filter((p) => mode === "Fotografias" || p.reflection?.trim()),
    p = items.find((item) => item.id === id) || items[0];
  return (
    <>
      <div className="curation-switch">
        {["Fotografias", "Olhares"].map((label) => (
          <button
            className={label === mode ? "active" : ""}
            key={label}
            onClick={() => setMode(label)}
          >
            {label}
          </button>
        ))}
      </div>
      {!p ? (
        <p className="photo-empty">
          {mode === "Olhares"
            ? "Nenhuma reflexão aguarda revisão."
            : "Nenhuma fotografia aguarda revisão nesta equipe."}
        </p>
      ) : (
        <div className="review-layout">
          <div className="review-list">
            {items.map((item) => (
              <button
                key={item.id}
                onClick={() => setId(item.id)}
                className={item.id === p.id ? "active" : ""}
              >
                <img src={photoImage(item)} alt="" />
                <strong>{photoTitle(item)}</strong>
                <small>Em revisão</small>
              </button>
            ))}
          </div>
          <article key={p.id} className="review-card">
            <img className="review-photo" src={photoImage(p)} alt={photoTitle(p)} />
            <div className="review-body">
              <span className="photo-status pending">Em revisão</span>
              <h2>{photoTitle(p)}</h2>
              {p.reflection && (
                <blockquote>
                  <strong>Olhares sobre Santos</strong>
                  <p>{p.reflection}</p>
                </blockquote>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const field = e.currentTarget.elements.reason,
                    reason = field.value.trim();
                  if (!reason) {
                    field.focus();
                    return;
                  }
                  submit(
                    "/api/v1/photos/" + p.id + "/reject",
                    JSON.stringify({ reason })
                  );
                }}
              >
                <label>
                  Justificativa para devolver
                  <textarea required name="reason" maxLength={2000} />
                </label>
                <div className="photo-actions">
                  <button
                    type="button"
                    className="primary"
                    disabled={busy}
                    onClick={() => submit("/api/v1/photos/" + p.id + "/approve")}
                  >
                    Aprovar registro
                  </button>
                  <button disabled={busy}>Devolver ao autor</button>
                </div>
                <small>
                  A revisão se aplica à fotografia e à reflexão que a acompanha.
                </small>
              </form>
            </div>
          </article>
        </div>
      )}
    </>
  );
}
