import React from "react";
import logo from "../assets/atlas-santos.png";
import "./atlas-loading.css";

// A linha da orla e o barco são decorativos. Nenhum trajeto do usuário é usado.
function Bay() {
  return (
    <svg
      className="bay-scene"
      viewBox="0 0 420 198"
      aria-hidden="true"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="162" cy="88" r="56" fill="#f7d99d" />
      <circle cx="162" cy="88" r="47" fill="#f3bd6f" />
      <g stroke="currentColor" strokeWidth="3">
        <path d="M84 76h54m-12 0h27m-52-8h30m40 21h65m-4-7h-33" />
      </g>
      <g className="bay-gulls" stroke="#173e4a" strokeWidth="2">
        <path d="M204 43q7-2 10 4 2-7 10-8m-40 16q5-2 8 3 2-5 7-6m33 6q5 0 7 4 2-5 7-5" />
      </g>
      <path
        fill="#b5d2bf"
        d="M39 135q12-25 33-29t27-12q14-17 30-8l27 14q14 8 36 7 13 1 33-17 33-34 59-17l40 17 43 45Z"
      />
      <path
        fill="#6da999"
        d="M17 137q34-33 62-32 18-2 34 7 23 15 55 16l51 9zm131 0q27-15 53-15t54-18l59-17 68 48z"
      />
      <path fill="#296c65" d="M19 138q41-31 73-18 13 7 48 9l19 9z" />
      <g stroke="#214d56" strokeWidth="1.7">
        <path
          fill="#fcf7e7"
          d="M224 137v-30h16v-9h11v40m-5-1V90h22v47m-2 0V77h22v61m0 0V98h27v40m23-1V88h20v50m-27 0V66h-20v73"
        />
        <path
          fill="#95bdb2"
          d="M260 137V90h8v47m13-1V77h7v59m37 0V66h6v70m20 0V88h7v48"
        />
        <path d="M272 77v-6h10v6m34-11v-5h9v5m-5 0V50m-90 65h5m-5 6h5m107-25h5m-5 6h5m-5 6h5" />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <path
            key={i}
            d={`M250 ${96 + i * 6}h6M271 ${84 + i * 6}h6M315 ${73 + i * 7}h6`}
          />
        ))}
        <g transform="rotate(-5 295 134)">
          <path fill="#f3ce92" d="M281 137V85h23v52Z" />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <path key={i} d={`M285 ${91 + i * 7}h15`} />
          ))}
        </g>
      </g>
      <path
        fill="#286a60"
        d="M200 139q2-12 13-11 6-10 20 0 9-11 20-5 10-15 28 1 8-6 20 0 12-13 21-4 10-10 24 0 13-6 20 4 21-5 25 15z"
      />
      {[
        [56, 136, 1],
        [77, 136, 0.72],
        [367, 137, 0.86],
        [383, 138, 0.6],
      ].map(([x, y, s]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${s})`} fill="#163e49">
          <path d="M-4 0q6-22-1-43Q6-27 1 0z" />
          <path d="M-4-39q-7-19-23-9 10-2 18 10-16-8-22 10 8-9 22-8-9 1-8 15 5-12 13-16 12 4 16 13 1-12-10-15 8-4 18 1-9-13-21-4 1-10 14-14-17-2-17 17Z" />
        </g>
      ))}
      <path fill="#f2d399" d="M26 135h106l-31 8H51zm183-2h181l9 6H195z" />
      <path
        fill="#a8d6ce"
        d="M10 138h400l-43 6-50 2 32 6-13 5-67 4-21 7-57 8-85-10-28-6 31-4-62-5 7-6z"
      />
      <path stroke="#255865" strokeWidth="1.8" d="M14 138h392" />
      <g className="bay-ripples" stroke="#498e85" strokeWidth="2">
        <path d="M31 148h35m10 0h18m-5 13h54m18 8h30m56-22h41m13 0h27m-49 9h75m-121 10h35m-57 9h23m-29 7h-34" />
        <path
          stroke="currentColor"
          d="M103 144h14m-42 8h40m25-6h35m-28 9h16m42 3h29m12-6h28m-93 14h33m44-24h53"
        />
      </g>
      <g className="bay-boat">
        <path fill="#fffaf1" stroke="#133d4b" strokeWidth="1.8" d="M158 138h35l-13-47z" />
        <path fill="#e69e51" stroke="#133d4b" strokeWidth="1.8" d="M198 138h28l-28-61z" />
        <path stroke="#133d4b" strokeWidth="2" d="M198 144V73" />
        <path fill="#155365" d="M198 73l-16 4 16 5z" />
        <path fill="#113e4c" d="M148 142h86l-12 11h-60z" />
        <path d="M177 147h34" stroke="#fcf7e7" strokeWidth="2.5" />
      </g>
    </svg>
  );
}

export default function AtlasLoading({ variant = "inline", children = "Carregando…" }) {
  const featured = variant === "page" || variant === "map";
  return (
    <div className={`atlas-wait atlas-wait--${variant}`} role="status" aria-live="polite">
      {featured && <Bay />}
      {variant === "page" && (
        <img className="atlas-wait-logo" src={logo} alt="Atlas Santos" />
      )}
      <div className="atlas-wait-label">
        <span className="atlas-wait-wave" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span>
          {typeof children === "string" ? children.replace(/…$/, "") : children}
        </span>
      </div>
    </div>
  );
}
