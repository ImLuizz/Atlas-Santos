import { photoTitle, photoImage } from "../atlas/Screen";
import { dayPaths, geoPhotos } from "../atlas/geometry";
const title = "Atlas Santos";
function save(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function imageData(photo) {
  const result = await fetch(photoImage(photo), { credentials: "same-origin" });
  if (!result.ok || result.headers.get("Content-Type")?.split(";")[0] !== "image/jpeg")
    throw new Error("Imagem indisponível");
  const blob = await result.blob();
  return dataUrl(blob.slice(0, blob.size, "image/jpeg"));
}
function dataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
function escape(value) {
  return String(value ?? "").replace(
    /[<>&"']/g,
    (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&#39;" })[c]
  );
}
function locationCollection(photos, include, routes) {
  const points = geoPhotos(photos).map((p) => ({
    type: "Feature",
    geometry: { type: "Point", coordinates: [p.longitude, p.latitude] },
    properties: {
      id: p.id,
      legenda: photoTitle(p),
      dia: p.travel_day,
      ...(include && p.reflection ? { olhar: p.reflection } : {}),
    },
  }));
  const paths = dayPaths(photos, routes).map((coords) => ({
    type: "Feature",
    geometry: { type: "LineString", coordinates: coords },
    properties: { estimado: true },
  }));
  return { type: "FeatureCollection", features: [...points, ...paths] };
}
function drawMap(photos, heading, routes) {
  const canvas = document.createElement("canvas");
  canvas.width = 1400;
  canvas.height = 900;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#f5f2ea";
  ctx.fillRect(0, 0, 1400, 900);
  ctx.fillStyle = "#173b4b";
  ctx.font = "bold 32px sans-serif";
  ctx.fillText(heading, 48, 62, 1300);
  ctx.font = "19px sans-serif";
  ctx.fillText(
    "Percurso estimado a partir das fotografias com localização autorizada",
    48,
    100
  );
  const points = geoPhotos(photos);
  const paths = dayPaths(photos, routes);
  if (points.length) {
    let west = points[0].longitude,
      east = west,
      south = points[0].latitude,
      north = south;
    function extend([x, y]) {
      west = Math.min(west, x);
      east = Math.max(east, x);
      south = Math.min(south, y);
      north = Math.max(north, y);
    }
    points.forEach((p) => extend([p.longitude, p.latitude]));
    paths.forEach((line) => line.forEach(extend));
    const cx = (west + east) / 2,
      cy = (north + south) / 2,
      cos = Math.cos((cy * Math.PI) / 180);
    const scale = Math.min(
      1260 / Math.max(0.001, (east - west) * cos),
      650 / Math.max(0.001, north - south)
    );
    const xy = ([x, y]) => [700 + (x - cx) * cos * scale, 475 - (y - cy) * scale];
    ctx.strokeStyle = "#2f7568";
    ctx.lineWidth = 5;
    for (const path of paths) {
      ctx.beginPath();
      path.forEach((p, i) => ctx[i ? "lineTo" : "moveTo"](...xy(p)));
      ctx.stroke();
    }
    for (const p of points) {
      ctx.beginPath();
      ctx.arc(...xy([p.longitude, p.latitude]), 7, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillText(
    points.length +
      " registros no mapa · Atlas Santos" +
      (routes.some((r) => r.provider_name === "mapbox/walking")
        ? " · © Mapbox / © OpenStreetMap"
        : ""),
    48,
    860
  );
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("PNG indisponível"))),
      "image/png"
    )
  );
}
export async function exportAtlas(format, photos, heading, include, routes = []) {
  let file;
  const safeHeading = escape(heading);
  if (format === "GeoJSON") {
    file = new Blob(
      [JSON.stringify(locationCollection(photos, include, routes), null, 2)],
      {
        type: "application/geo+json",
      }
    );
  }
  if (format === "PNG") file = await drawMap(photos, heading, routes);
  if (format === "HTML") {
    const records = [];
    for (const p of photos) {
      records.push(
        "<article><h2>" +
          escape(photoTitle(p)) +
          '</h2><img alt="" src="' +
          (await imageData(p)) +
          '"><p>' +
          escape(p.ai_description) +
          "</p>" +
          (include && p.reflection
            ? "<blockquote>" + escape(p.reflection) + "</blockquote>"
            : "") +
          "</article>"
      );
    }
    file = new Blob(
      [
        '<!doctype html><html lang="pt-BR"><meta charset="utf-8">' +
          '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">' +
          '<meta name="viewport" content="width=device-width"><title>' +
          safeHeading +
          "</title><style>body{max-width:52rem;margin:auto;padding:2rem;color:#173b4b;font:17px/1.5 system-ui}img{max-width:100%;max-height:70vh}article{border-top:1px solid #ccc;padding-block:1rem}blockquote{white-space:pre-wrap}</style><h1>" +
          safeHeading +
          '</h1><img alt="Mapa esquemático do percurso" src="' +
          (await dataUrl(await drawMap(photos, heading, routes))) +
          '">' +
          records.join("") +
          "</html>",
      ],
      { type: "text/html;charset=utf-8" }
    );
  }
  if (format === "PDF") {
    const { jsPDF } = await import("jspdf");
    const pdf = new jsPDF();
    pdf.setProperties({ title: heading });
    const overview = await drawMap(photos, heading, routes);
    pdf.setFontSize(20);
    pdf.text(title, 16, 25);
    pdf.setFontSize(13);
    pdf.text(heading, 16, 36, { maxWidth: 178 });
    pdf.addImage(new Uint8Array(await overview.arrayBuffer()), "PNG", 16, 57, 178, 114);
    pdf.setFontSize(10);
    pdf.text(
      "Pontos: fotografias autorizadas. Linhas: sequência estimada do dia.",
      16,
      184
    );
    pdf.text("Cartografia esquemática · Atlas Santos", 16, 192);
    for (const p of photos) {
      pdf.addPage();
      pdf.setFontSize(11);
      pdf.text(title + " · " + heading, 16, 18, { maxWidth: 178 });
      const src = await imageData(p),
        info = pdf.getImageProperties(src),
        scale = Math.min(178 / info.width, 132 / info.height);
      pdf.addImage(src, info.fileType, 16, 34, info.width * scale, info.height * scale);
      let y = 44 + info.height * scale;
      for (const [str, size] of [
        [photoTitle(p), 16],
        [p.ai_description, 11],
        [include && p.reflection, 11],
      ]) {
        if (!str) continue;
        pdf.setFontSize(size);
        for (const line of pdf.splitTextToSize(str, 178)) {
          if (y > 275) {
            pdf.addPage();
            y = 20;
          }
          pdf.text(line, 16, y);
          y += size * 0.48;
        }
        y += 4;
      }
    }
    file = pdf.output("blob");
  }
  save(file, "atlas-santos." + format.toLowerCase());
}
