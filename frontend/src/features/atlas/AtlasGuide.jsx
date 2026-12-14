import React, { useEffect, useRef, useState } from "react";
import { atlasGuideStorageKey, atlasLabels, guideSteps } from "./guide-content";
import "./guide.css";

export function readGuideSeen(accountId, storage) {
  try {
    return (
      (storage ?? window.localStorage).getItem(atlasGuideStorageKey(accountId)) === "1"
    );
  } catch {
    return false;
  }
}

export function markGuideSeen(accountId, storage) {
  try {
    (storage ?? window.localStorage).setItem(atlasGuideStorageKey(accountId), "1");
  } catch {
    // Em sessão privada o guia ainda pode ser fechado sem depender de armazenamento.
  }
}

function Illustration({ step }) {
  if (step === "map") {
    return (
      <div className="guide-art guide-map" aria-hidden="true">
        <span className="guide-filter">
          {atlasLabels.allDays} <b>⌄</b>
        </span>
        <svg viewBox="0 0 340 118" preserveAspectRatio="none">
          <path
            d="M0 94C45 91 56 71 102 77S154 116 196 94 259 63 340 80V118H0Z"
            fill="#a9d8e3"
          />
          <path
            d="M20 25 318 76M18 57 326 19M81 2 92 105M182 0 158 113M254 0 221 103M301 0 274 109"
            stroke="#fff"
            strokeWidth="6"
            opacity=".85"
          />
          <path
            d="M61 69 114 72 155 49 199 62 253 32"
            fill="none"
            stroke="#287577"
            strokeWidth="3"
            strokeDasharray="4 4"
            strokeLinecap="round"
          />
        </svg>
        <span className="guide-pin guide-pin-one">
          <b>1</b>
        </span>
        <span className="guide-pin guide-pin-two">
          <b>2</b>
        </span>
        <span className="guide-pin guide-pin-three">
          <b>3</b>
        </span>
      </div>
    );
  }
  if (step === "gallery") {
    return (
      <div className="guide-art guide-gallery" aria-hidden="true">
        <div className="guide-faux-tabs">
          <span>Horizontais</span>
          <span>Verticais</span>
        </div>
        <div className="guide-faux-photos">
          <div>
            <svg viewBox="0 0 100 48">
              <path d="M0 48V34l25-11 18 10 18-18 39 17v16Z" fill="#438d8c" />
              <circle cx="73" cy="12" r="6" fill="#f7d886" />
            </svg>
          </div>
          <div>
            <svg viewBox="0 0 100 48">
              <path d="M0 48V34l25-11 18 10 18-18 39 17v16Z" fill="#6885aa" />
              <circle cx="73" cy="12" r="6" fill="#f7d886" />
            </svg>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="guide-art guide-crumbs">
      {[atlasLabels.dashboard, atlasLabels.managePhotos, atlasLabels.upload].map(
        (label, i) => (
          <span key={label}>
            <b aria-hidden="true">{i + 1}</b>
            {label}
          </span>
        )
      )}
    </div>
  );
}

export default function AtlasGuide({ pageHelp, onDismiss, onOpenPanel }) {
  const [index, setIndex] = useState(0);
  const help = Boolean(pageHelp);
  const dialog = useRef(null);
  const title = useRef(null);
  const current = guideSteps[index];
  const last = index === guideSteps.length - 1;
  useEffect(() => {
    const node = dialog.current;
    if (node.showModal) node.showModal();
    else node.setAttribute("open", "");
    return () => {
      if (node.close) node.close();
      else node.removeAttribute("open");
    };
  }, []);
  useEffect(() => title.current?.focus(), [index, pageHelp]);
  return (
    <dialog
      className={help ? "atlas-guide atlas-guide-help" : "atlas-guide"}
      ref={dialog}
      aria-labelledby="atlas-guide-title"
      aria-describedby="atlas-guide-copy"
      onCancel={(e) => {
        e.preventDefault();
        onDismiss();
      }}
    >
      <div className="guide-body">
        <header className="guide-header">
          <div>
            <span className="guide-kicker">
              {help ? "Ajuda desta página" : "Primeiros passos"}
            </span>
            {!help && (
              <span className="guide-count">
                {index + 1} de {guideSteps.length} · {current.label}
              </span>
            )}
          </div>
          <button
            type="button"
            className="guide-close"
            onClick={onDismiss}
            aria-label={help ? "Fechar guia" : "Fechar tutorial"}
          >
            <svg
              width="19"
              height="19"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              aria-hidden="true"
            >
              <path d="m6 6 12 12M18 6 6 18" />
            </svg>
          </button>
        </header>
        {help ? (
          <>
            <h2 ref={title} id="atlas-guide-title" tabIndex={-1}>
              Como usar · {pageHelp.label}
            </h2>
            <ol id="atlas-guide-copy" className="guide-page-steps">
              {pageHelp.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <div className="guide-actions guide-page-actions">
              <button type="button" className="guide-primary" onClick={onDismiss}>
                Entendi
              </button>
            </div>
          </>
        ) : (
          <>
            <Illustration step={current.id} />
            <h2 ref={title} id="atlas-guide-title" tabIndex={-1}>
              {current.title}
            </h2>
            <p id="atlas-guide-copy">{current.text}</p>
            {current.note && <p className="guide-note">{current.note}</p>}
            <div className="guide-actions">
              {index === 0 ? (
                <button type="button" onClick={onDismiss}>
                  Pular tutorial
                </button>
              ) : (
                <button type="button" onClick={() => setIndex(index - 1)}>
                  Anterior
                </button>
              )}
              {last ? (
                <div className="guide-finish">
                  <button type="button" onClick={onDismiss}>
                    Concluir
                  </button>
                  <button type="button" className="guide-primary" onClick={onOpenPanel}>
                    Abrir meu painel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="guide-primary"
                  onClick={() => setIndex(index + 1)}
                >
                  Próximo
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
