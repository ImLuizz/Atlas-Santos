import React, { useState } from "react";
import { apiFetch } from "../../lib/api-client";
import { Loaded, useAction, useResource } from "../atlas/Screen";
export default function Conclusion({ onSessionExpired, review = false }) {
  const published = useResource("/api/v1/ai/conclusion", onSessionExpired),
    action = useAction(onSessionExpired),
    [draft, setDraft] = useState(null);
  return (
    <section className="form-card">
      <h2>Conclusão do estudo do meio</h2>
      <Loaded resource={published}>
        {(data) => (
          <p>{data.final_text || "A síntese coletiva ainda aguarda publicação."}</p>
        )}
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
