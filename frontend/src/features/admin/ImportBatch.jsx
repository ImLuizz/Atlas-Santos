import React, { useState } from "react";
export default function ImportBatch() {
  const [batch, setBatch] = useState(null),
    [error, setError] = useState("");
  async function choose(e) {
    const file = e.target.files[0];
    setBatch(null);
    setError("");
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!["students", "staff", "teams"].every((key) => Array.isArray(data?.[key])))
        throw Error();
      setBatch({
        origin: String(data.origin || file.name),
        version: String(data.version || "Não informada"),
        students: data.students.length,
        staff: data.staff.length,
        teams: data.teams.length,
      });
    } catch {
      setError("Selecione um JSON com as listas students, staff e teams.");
    }
  }
  return (
    <article className="import-card">
      <div className="import-steps">
        <span className={!batch ? "active" : ""}>1. Selecionar</span>
        <span className={batch ? "active" : ""}>2. Validar e conferir</span>
        <span>3. Confirmar</span>
      </div>
      {batch ? (
        <>
          <dl className="import-summary">
            {Object.entries({
              Origem: batch.origin,
              Versão: batch.version,
              Estudantes: batch.students,
              Servidores: batch.staff,
              Equipes: batch.teams,
            }).map(([k, v]) => (
              <React.Fragment key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </React.Fragment>
            ))}
          </dl>
          <button onClick={() => setBatch(null)}>Escolher outro arquivo</button>{" "}
          <button disabled>Confirmar importação</button>
        </>
      ) : (
        <label className="dropzone">
          <strong>Selecionar JSON do IF-Arbitra</strong>
          <input type="file" accept=".json,application/json" onChange={choose} />
        </label>
      )}
      {error && <p role="alert">{error}</p>}
      <p className="field-note">
        A conferência acontece neste navegador. O cadastro dos participantes ficará
        disponível com a integração do IF-Arbitra.
      </p>
    </article>
  );
}
