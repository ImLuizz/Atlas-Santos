import { parseNumber, readDms } from "./coordinates";
import { photoTitle } from "../atlas/Screen";

const UPLOAD_LIMIT = 15 * 1024 * 1024;
const CSV_LIMIT = 4 * 1024 * 1024;
const CAPTION_LIMIT = 500;
const REFLECTION_LIMIT = 5000;
const DMS = /^(\d+)\s*[°º]\s*(\d+)\s*['′’]\s*(\d+(?:[,.]\d+)?)\s*["″”]\s*([A-Za-z]+)$/u;
const directions = {
  norte: 1,
  n: 1,
  sul: -1,
  s: -1,
  leste: 1,
  l: 1,
  e: 1,
  oeste: -1,
  o: -1,
  w: -1,
};
const latitudeDirections = new Set(["norte", "n", "sul", "s"]);
const longitudeDirections = new Set(["leste", "l", "e", "oeste", "o", "w"]);

function readRows(text) {
  if (/\p{Cc}/u.test(text.replace(/[\t\n\r]/g, ""))) {
    throw new Error("Remova os caracteres de controle do CSV.");
  }
  const rows = [];
  let row = [],
    cell = "",
    quoted = false,
    closed = false;
  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const source = normalized.replace(/^sep=;\n/i, "") + "\n";
  for (let i = 0; i < source.length; i++) {
    const character = source[i];
    if (quoted) {
      if (character !== '"') cell += character;
      else if (source[i + 1] === '"') {
        cell += '"';
        i++;
      } else {
        quoted = false;
        closed = true;
      }
    } else if (character === ";" || character === "\n") {
      if (row.length >= 32) throw new Error("O CSV tem colunas demais. Use o modelo.");
      row.push(cell.trim());
      cell = "";
      closed = false;
      if (character === "\n") {
        if (row.some(Boolean)) {
          if (rows.length >= 5001) throw new Error("Use até 5000 registros por CSV.");
          rows.push(row);
        }
        row = [];
      }
    } else if (closed) {
      if (!/\s/.test(character))
        throw new Error("O CSV tem uma célula com aspas inválidas.");
    } else if (character === '"' && cell.trim() === "") {
      quoted = true;
      cell = "";
    } else {
      cell += character;
    }
  }
  if (quoted) throw new Error("O CSV tem uma célula sem aspas de fechamento.");
  return rows;
}

function coordinate(text, limit, allowedDirections) {
  const parts = DMS.exec(text);
  if (parts) {
    const [, degrees, minutes, seconds, direction] = parts;
    const { magnitude } = readDms(
      Number(degrees),
      Number(minutes),
      parseNumber(seconds),
      limit
    );
    const side = direction.toLowerCase();
    if (magnitude !== undefined && allowedDirections.has(side)) {
      return magnitude * directions[side];
    }
    return NaN;
  }
  const value = parseNumber(text);
  return Math.abs(value) <= limit ? value : NaN;
}

function multipartTextLength(text) {
  // Browsers serialize line breaks as CRLF when sending FormData.
  return [...text.replaceAll("\n", "\r\n")].length;
}

export function readCoordinateCsv(text, editing = false) {
  const reference = editing ? "id_foto" : "arquivo";
  const [header, ...rows] = readRows(text);
  const columns =
    header?.map((label) => label.toLowerCase().replace(/^reflexão$/, "reflexao")) ?? [];
  if (
    [reference, "latitude", "longitude"].some((key) => columns.indexOf(key) < 0) ||
    new Set(columns).size !== columns.length
  ) {
    throw new Error("Use o cabeçalho do modelo CSV e o separador ponto e vírgula.");
  }
  const result = new Map();
  for (const [index, row] of rows.entries()) {
    const item = Object.fromEntries(columns.map((column, i) => [column, row[i] || ""]));
    const fieldError = (message) =>
      new Error("Registro " + (index + 2) + " do CSV. " + message);
    if (row.length !== columns.length || !item[reference]) {
      throw fieldError("Confira as colunas e o identificador da fotografia.");
    }
    const key = editing
      ? item[reference].replace(/^atlas-/i, "")
      : fileKey(item[reference]);
    if (result.has(key)) throw fieldError("A fotografia aparece mais de uma vez.");
    const day = editing || !item.dia ? null : Number(item.dia);
    if (day !== null && (!Number.isInteger(day) || day < 5 || day > 11)) {
      throw fieldError("Use um dia de outubro entre 5 e 11.");
    }
    let position = null;
    if (item.latitude || item.longitude) {
      const latitude = coordinate(item.latitude, 90, latitudeDirections);
      const longitude = coordinate(item.longitude, 180, longitudeDirections);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
        throw fieldError("Preencha latitude e longitude válidas na mesma linha.");
      }
      position = { latitude, longitude };
    }
    const record = { reference: item[reference], day, position };
    if (!editing) {
      record.caption = item.legenda ?? "";
      record.reflection = item.reflexao ?? "";
      if (multipartTextLength(record.caption) > CAPTION_LIMIT) {
        throw fieldError("A legenda pode ter até " + CAPTION_LIMIT + " caracteres.");
      }
      if (multipartTextLength(record.reflection) > REFLECTION_LIMIT) {
        throw fieldError("A reflexão pode ter até " + REFLECTION_LIMIT + " caracteres.");
      }
    }
    result.set(key, record);
  }
  return result;
}

export async function readCsvFile(file, editing) {
  if (file.size > CSV_LIMIT) throw new Error("Selecione um CSV de até 4 MB.");
  return readCoordinateCsv(await file.text(), editing);
}

function fileKey(name) {
  return name.trim().normalize("NFC").toLowerCase();
}

export function planUploads(files, rows, commonDay, remaining, authorized) {
  if (!files.length) throw new Error("Selecione as fotografias do lote.");
  if (files.length > remaining) {
    throw new Error(
      "O lote ultrapassa a cota disponível de " + remaining + " fotografia(s)."
    );
  }
  const names = new Set(files.map((file) => fileKey(file.name)));
  if (names.size !== files.length)
    throw new Error("Selecione arquivos com nomes diferentes.");
  for (const [name, row] of rows) {
    if (!names.has(name))
      throw new Error("Selecione o arquivo indicado no CSV: " + row.reference);
  }
  return files.map((file) => {
    const row = rows.get(fileKey(file.name));
    const day = row?.day ?? commonDay;
    if (!day) throw new Error("Informe o dia da viagem para " + file.name + ".");
    if (!file.size || file.size > UPLOAD_LIMIT) {
      throw new Error(
        "Confira o tamanho de " + file.name + ". O limite é de 15 MB por foto."
      );
    }
    if (row?.position && !authorized) {
      throw new Error(
        "Autorize o uso da localização para aplicar as coordenadas do CSV."
      );
    }
    return {
      file,
      name: file.name,
      caption: row?.caption || file.name.replace(/\.[^.]+$/, "").slice(0, CAPTION_LIMIT),
      reflection: row?.reflection || "",
      day,
      position: row?.position,
      authorized,
      id: crypto.randomUUID(),
    };
  });
}

export function planCoordinateUpdates(photos, rows, authorized) {
  const items = [];
  for (const [id, row] of rows) {
    if (!row.position) continue;
    const photo = photos.find((item) => item.id === id);
    if (!photo)
      throw new Error(
        "O CSV inclui uma foto que não está em Minhas fotos: " + row.reference
      );
    items.push({ id, name: photoTitle(photo), position: row.position });
  }
  if (!items.length)
    throw new Error("Preencha as coordenadas de pelo menos uma foto do modelo.");
  if (!authorized)
    throw new Error("Autorize o uso das coordenadas no mapa e nos percursos.");
  return items;
}

export function coordinateTemplate(photos) {
  const rows = photos.map((photo) => {
    const label = photoTitle(photo)
      .replace(/\p{Cc}+/gu, " ")
      .trim();
    // Verifica também símbolos de largura cheia e espaços invisíveis, sem
    // modificar a grafia da legenda original salva no Atlas.
    const formula = /^[\s\p{Cf}]*[=+\-@]/u.test(label.normalize("NFKC"));
    const text = (formula ? "'" + label : label).replaceAll('"', '""');
    return "atlas-" + photo.id + ';"' + text + '";;';
  });
  return ["\uFEFFid_foto;legenda;latitude;longitude", ...rows, ""].join("\r\n");
}
