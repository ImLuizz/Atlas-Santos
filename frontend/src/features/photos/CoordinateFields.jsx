import { useRef, useState } from "react";
import "./coordinates.css";

const axes = [
  { name: "latitude", label: "Latitude", limit: 90, directions: ["Norte", "Sul"] },
  { name: "longitude", label: "Longitude", limit: 180, directions: ["Leste", "Oeste"] },
];

const parts = [
  { key: "degrees", label: "Graus", short: "Graus °" },
  { key: "minutes", label: "Minutos", short: "Min. ′" },
  { key: "seconds", label: "Segundos", short: "Seg. ″" },
];

function toDms(value) {
  if (value == null) return {};
  const total = Math.round(Math.abs(value) * 3_600_000_000);
  return {
    degrees: Math.floor(total / 3_600_000_000),
    minutes: Math.floor(total / 60_000_000) % 60,
    seconds: (total % 60_000_000) / 1_000_000,
  };
}

function parseNumber(value) {
  const text = value.trim().replace("−", "-").replace(",", ".");
  return /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(text) ? Number(text) : NaN;
}

function readAxis(group, axis, format) {
  const field = (part) => group.querySelector('[data-part="' + part + '"]');
  if (format === "decimal") {
    const input = field("decimal");
    const value = parseNumber(input.value);
    if (!Number.isFinite(value) || Math.abs(value) > axis.limit) {
      return {
        input,
        message:
          axis.label + " deve estar entre -" + axis.limit + " e " + axis.limit + ".",
      };
    }
    return { value };
  }

  const degrees = parseNumber(field("degrees").value);
  const minutes = parseNumber(field("minutes").value);
  const seconds = parseNumber(field("seconds").value);
  if (!Number.isInteger(degrees) || degrees < 0 || degrees > axis.limit) {
    return {
      input: field("degrees"),
      message: "Informe graus inteiros de 0 a " + axis.limit + ".",
    };
  }
  if (!Number.isInteger(minutes) || minutes < 0 || minutes >= 60) {
    return { input: field("minutes"), message: "Informe minutos inteiros de 0 a 59." };
  }
  if (!Number.isFinite(seconds) || seconds < 0 || seconds >= 60) {
    return { input: field("seconds"), message: "Informe segundos de 0 até menos de 60." };
  }
  const magnitude = degrees + minutes / 60 + seconds / 3600;
  if (magnitude > axis.limit) {
    return {
      input: field("degrees"),
      message: "Neste limite, minutos e segundos devem ser zero.",
    };
  }
  return { value: magnitude * Number(field("direction").value) };
}

function resetValidity(event) {
  for (const input of event.currentTarget.querySelectorAll("input")) {
    input.setCustomValidity("");
  }
}

export default function CoordinateFields({ latitude, longitude }) {
  const [format, setFormat] = useState("dms");
  const [values, setValues] = useState({ latitude, longitude });
  const fields = useRef(null);

  function changeFormat(next) {
    const converted = { ...values };
    for (const axis of axes) {
      const group = fields.current.querySelector('[data-axis="' + axis.name + '"]');
      const { value } = readAxis(group, axis, format);
      if (value !== undefined) converted[axis.name] = value;
    }
    setValues(converted);
    setFormat(next);
  }

  return (
    <div className="photo-coordinates" data-coordinate-format={format} ref={fields}>
      <label>
        Formato das coordenadas
        <select value={format} onChange={(event) => changeFormat(event.target.value)}>
          <option value="dms">Graus, minutos e segundos</option>
          <option value="decimal">Graus decimais</option>
        </select>
      </label>
      {axes.map((axis) => {
        const value = values[axis.name];
        const dms = toDms(value);
        return (
          <fieldset
            key={axis.name + format}
            data-axis={axis.name}
            className="coordinate-axis"
            onInput={resetValidity}
          >
            <legend>{axis.label}</legend>
            {format === "decimal" ? (
              <input
                type="text"
                inputMode="text"
                data-part="decimal"
                aria-label={axis.label + " em graus decimais"}
                required
                autoComplete="off"
                placeholder={axis.name === "latitude" ? "-23,96" : "-46,33"}
                defaultValue={value ?? ""}
              />
            ) : (
              <div className="coordinate-parts">
                {parts.map((part) => (
                  <label key={part.key}>
                    {part.short}
                    <input
                      type="text"
                      inputMode={part.key === "seconds" ? "decimal" : "numeric"}
                      aria-label={axis.label + " em " + part.label.toLowerCase()}
                      data-part={part.key}
                      autoComplete="off"
                      placeholder="00"
                      required
                      defaultValue={dms[part.key] ?? ""}
                    />
                  </label>
                ))}
                <label>
                  Direção
                  <select
                    data-part="direction"
                    aria-label={"Direção da " + axis.label.toLowerCase()}
                    defaultValue={value == null || value < 0 ? "-1" : "1"}
                  >
                    <option value="1">{axis.directions[0]}</option>
                    <option value="-1">{axis.directions[1]}</option>
                  </select>
                </label>
              </div>
            )}
          </fieldset>
        );
      })}
    </div>
  );
}

export function readCoordinates(form) {
  const fields = form.querySelector("[data-coordinate-format]");
  const result = {};
  for (const axis of axes) {
    const group = fields.querySelector('[data-axis="' + axis.name + '"]');
    const parsed = readAxis(group, axis, fields.dataset.coordinateFormat);
    if (parsed.message) {
      parsed.input.setCustomValidity(parsed.message);
      parsed.input.reportValidity();
      return null;
    }
    result[axis.name] = parsed.value;
  }
  return result;
}
