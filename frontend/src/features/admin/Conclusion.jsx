import React, { useState } from "react";
import "./conclusion.css";
import { apiFetch } from "../../lib/api-client";
import { Loaded, useAction, useResource } from "../atlas/Screen";
export default function Conclusion({
  onSessionExpired,
  review = false,
  embedded = false,
}) {
  const published = useResource("/api/v1/ai/conclusion", onSessionExpired, !embedded),
    saved = useResource(review ? "/api/v1/ai/conclusion/draft" : null, onSessionExpired),
    action = useAction(onSessionExpired),
    [editedDraft, setDraft] = useState(null);
  const draft = editedDraft ?? saved.data?.draft_text ?? null;
  return (
    <section className={embedded ? "form-card" : "trip-conclusion"}>
      {embedded ? (
        <h2>Conclusão do estudo do meio</h2>
      ) : (
        <header className="conclusion-cover">
          <p>Estudo do meio · Ecologias II</p>
          <h1>Conclusão da viagem</h1>
          <p>Santos · 5 a 11 de outubro</p>
        </header>
      )}
      <Loaded resource={published}>
        {(data) =>
          data.status === "approved" && data.final_text?.trim() ? (
            <article className="conclusion-reading">
              {!embedded && <h2>As reflexões das equipes</h2>}
              <div className="conclusion-text">{data.final_text}</div>
            </article>
          ) : (
            <div className="conclusion-reading">
              {!embedded && <h2>Aguardando publicação</h2>}
              <p>
                A conclusão reúne as reflexões das equipes sobre a viagem. A leitura
                ficará disponível aqui após a aprovação.
              </p>
            </div>
          )
        }
      </Loaded>
      {review && (
        <section className="conclusion-review">
          {!embedded && <h2>Revisar e publicar a conclusão</h2>}
          <p>Gere um rascunho com base nas legendas e reflexões das fotos aprovadas.</p>
          {saved.error && <Loaded resource={saved}>{() => null}</Loaded>}
          <button
            disabled={action.busy}
            onClick={() =>
              action.run(async () => {
                const result = await apiFetch("/api/v1/ai/conclusion/draft", {
                  method: "POST",
                });
                if (result.draft_text) setDraft(result.draft_text);
                return result.status === "insufficient"
                  ? "São necessárias ao menos três reflexões aprovadas."
                  : "Rascunho disponível para revisão.";
              })
            }
          >
            {action.busy ? "Aguarde…" : "Gerar rascunho"}
          </button>
          {draft !== null && (
            <>
              <label>
                Revisar conclusão
                <textarea
                  rows={6}
                  maxLength={6000}
                  disabled={action.busy}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
              </label>
              <button
                disabled={action.busy || draft.trim().length < 20 || draft.length > 6000}
                onClick={() =>
                  action.run(async () => {
                    await apiFetch("/api/v1/ai/conclusion/review", {
                      method: "POST",
                      body: JSON.stringify({ final_text: draft.trim() }),
                    });
                    saved.reload();
                    setDraft(null);
                    published.reload();
                    return "Conclusão publicada.";
                  })
                }
              >
                Aprovar e publicar
              </button>
            </>
          )}
          {action.feedback}
        </section>
      )}
    </section>
  );
}
