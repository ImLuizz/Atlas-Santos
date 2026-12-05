export function parseNumber(value) {
  const text = value.trim().replace("−", "-").replace(",", ".");
  return /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(text) ? Number(text) : NaN;
}

export function readDms(degrees, minutes, seconds, limit) {
  if (!Number.isInteger(degrees) || degrees < 0 || degrees > limit) {
    return { part: "degrees", message: "Informe graus inteiros de 0 a " + limit + "." };
  }
  if (!Number.isInteger(minutes) || minutes < 0 || minutes >= 60) {
    return { part: "minutes", message: "Informe minutos inteiros de 0 a 59." };
  }
  if (!Number.isFinite(seconds) || seconds < 0 || seconds >= 60) {
    return { part: "seconds", message: "Informe segundos de 0 até menos de 60." };
  }
  const magnitude = degrees + minutes / 60 + seconds / 3600;
  if (magnitude > limit) {
    return {
      part: "degrees",
      message: "Neste limite, minutos e segundos devem ser zero.",
    };
  }
  return { magnitude };
}
