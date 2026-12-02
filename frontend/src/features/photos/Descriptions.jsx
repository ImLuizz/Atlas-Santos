import React, { useState } from "react";
import { apiFetch } from "../../lib/api-client";
import {
  Heading,
  Loaded,
  photoImage,
  photoTitle,
  queryTeam,
  useAction,
  useResource,
} from "../atlas/Screen";
export default function Descriptions({ team, onSessionExpired }) {
  const photos = useResource(
      "/api/v1/photos" + queryTeam(team) + "&include_pending=true",
      onSessionExpired
    ),
    [id, select] = useState("");
  return (
    <>
      <Heading label="Descrições por IA" title="Editor de descrições">
        Revise as sugestões considerando a fotografia e o olhar de quem a registrou.
      </Heading>
      <Loaded resource={photos}>
        {(items) =>
          items.length ? (
            <>
              <label>
                Fotografia
                <select
                  value={id || items[0].id}
                  onChange={(e) => select(e.target.value)}
                >
                  {items.map((p) => (
                    <option key={p.id} value={p.id}>
                      {photoTitle(p)}
                    </option>
                  ))}
                </select>
              </label>
              <Editor
                key={id || items[0].id}
                photo={items.find((p) => p.id === id) || items[0]}
                onSessionExpired={onSessionExpired}
              />
            </>
          ) : (
            <p className="photo-empty">
              A equipe ainda não enviou fotografias para descrever.
            </p>
          )
        }
      </Loaded>
    </>
  );
}
function Editor({ photo: p, onSessionExpired }) {
  const [options, setOptions] = useState([]),
    [draft, setDraft] = useState(p.ai_description || "");
  const action = useAction(onSessionExpired);
  return (
    <div className="export-layout">
      <article className="form-card">
        <img className="record-preview" alt={photoTitle(p)} src={photoImage(p)} />
        <h2>Olhares sobre Santos</h2>
        <p>{p.reflection || "Sem reflexão para esta fotografia."}</p>
      </article>
      <article className="form-card">
        <h2>Descrição da fotografia</h2>
        <button
          disabled={action.busy}
          onClick={() =>
            action.run(async () => {
              const items = await apiFetch(
                "/api/v1/ai/photos/" + p.id + "/descriptions",
                { method: "POST" }
              );
              setOptions(items);
              return items.some((o) => o.source === "mock-ai")
                ? "O serviço atual fornece sugestões de teste. Revise o conteúdo antes de salvar."
                : "Sugestões disponíveis para revisão.";
            })
          }
        >
          Gerar sugestões
        </button>
        {options.map((o) => (
          <button className="suggestion" key={o.text} onClick={() => setDraft(o.text)}>
            {o.text}
          </button>
        ))}
        <label>
          Texto revisado
          <textarea
            maxLength={2000}
            rows={6}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
        </label>
        <button
          disabled={action.busy || !draft.trim()}
          onClick={() =>
            action.run(async () => {
              await apiFetch("/api/v1/ai/photos/" + p.id + "/review", {
                method: "POST",
                body: JSON.stringify({ text: draft.trim() }),
              });
              return "Descrição revisada salva.";
            })
          }
        >
          Salvar descrição revisada
        </button>
        {action.feedback}
      </article>
    </div>
  );
}
