import { useId } from "react";

const coordinates = [
  { name: "latitude", label: "Latitude", limit: 90, example: "-23,96" },
  { name: "longitude", label: "Longitude", limit: 180, example: "-46,33" },
];

export default function CoordinateFields({ latitude, longitude }) {
  const values = { latitude, longitude };
  const hintId = useId();
  return (
    <>
      <p id={hintId}>
        Use graus decimais. Em Santos, latitude e longitude são negativas.
      </p>
      {coordinates.map(({ name, label, example }) => (
        <label key={name}>
          {label}
          <input
            type="text"
            inputMode="text"
            name={name}
            required
            autoComplete="off"
            spellCheck={false}
            aria-describedby={hintId}
            placeholder={example}
            defaultValue={values[name] ?? ""}
            onInput={(event) => event.currentTarget.setCustomValidity("")}
          />
        </label>
      ))}
    </>
  );
}

export function readCoordinates(form) {
  const result = {};
  for (const { name, label, limit } of coordinates) {
    const input = form.elements.namedItem(name);
    const value = input.value.trim().replace("−", "-").replace(",", ".");
    const number = Number(value);
    if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) || Math.abs(number) > limit) {
      input.setCustomValidity(
        label + " deve estar entre -" + limit + " e " + limit + ". Use vírgula ou ponto."
      );
      input.reportValidity();
      return null;
    }
    result[name] = number;
  }
  return result;
}
