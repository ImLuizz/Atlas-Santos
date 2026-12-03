import React, { useState } from "react";
import "./conclusion.css";
import { apiFetch } from "../../lib/api-client";
import { Loaded, useAction, useResource } from "../atlas/Screen";
export default function Conclusion({ onSessionExpired, review = false }) {
  const published = useResource("/api/v1/ai/conclusion", onSessionExpired, !review),
    action = useAction(onSessionExpired),
    [draft, setDraft] = useState(null);
  return (
    <section className={review ? "form-card" : "trip-conclusion"}>
      {review ? (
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
              {!review && <h2>As reflexões das equipes</h2>}
              <div className="conclusion-text">{data.final_text}</div>
            </article>
          ) : (
            <div className="conclusion-reading">
              {!review && <h2>Aguardando publicação</h2>}
              <p>
                A conclusão reúne as reflexões das equipes sobre a viagem. A leitura
                ficará disponível aqui após a revisão da coordenação.
              </p>
            </div>
          )
        }
      </Loaded>
      {review && (
        <>
          <button
            disabled={action.busy}
            onClick={() =>
              action.run(async () => {
                const result = await apiFetch("/api/v1/ai/conclusion/draft", {
                  method: "POST",
                });
                setDraft(result.draft_text);
                return result.status === "insufficient"
                  ? "São necessárias ao menos três reflexões aprovadas."
                  : "Rascunho disponível para revisão.";
              })
            }
          >
            Preparar síntese das reflexões
          </button>
          {draft !== null && (
            <>
              <label>
                Revisar conclusão
                <textarea
                  rows={6}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
              </label>
              <button
                disabled={action.busy || draft.trim().length < 20}
                onClick={() =>
                  action.run(async () => {
                    await apiFetch("/api/v1/ai/conclusion/review", {
                      method: "POST",
                      body: JSON.stringify({ final_text: draft.trim() }),
                    });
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
        </>
      )}
    </section>
  );
}
