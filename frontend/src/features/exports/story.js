import { config } from "../../lib/config";
import { dayRoutePaths, geoPhotos } from "../atlas/geometry";
import { dayColors, hotelPosition } from "../atlas/trip";

const map = { x: 64, y: 456, width: 952, height: 1136 };

function mercator([longitude, latitude]) {
  const sine = Math.sin(
    (Math.max(-85.0511, Math.min(85.0511, latitude)) * Math.PI) / 180
  );
  return [
    (longitude + 180) / 360,
    0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI),
  ];
}

function mapFrame(points, paths) {
  const projected = [...points, ...paths.flat()].map(mercator);
  let [west, north] = projected[0];
  let east = west;
  let south = north;
  for (const [x, y] of projected) {
    west = Math.min(west, x);
    north = Math.min(north, y);
    east = Math.max(east, x);
    south = Math.max(south, y);
  }

  const longitude = Number((((west + east) / 2) * 360 - 180).toFixed(6));
  const latitude = Number(
    ((Math.atan(Math.sinh(Math.PI * (1 - north - south))) * 180) / Math.PI).toFixed(6)
  );
  const zoom = Math.max(
    0,
    Math.floor(
      Math.min(
        17,
        Math.log2((map.width - 220) / (512 * (east - west))),
        Math.log2((map.height - 260) / (512 * (south - north)))
      ) * 100
    ) / 100
  );
  const [centerX, centerY] = mercator([longitude, latitude]);
  const worldSize = 512 * 2 ** zoom;
  return {
    longitude,
    latitude,
    zoom,
    position(coordinate) {
      const [x, y] = mercator(coordinate);
      return [
        map.x + map.width / 2 + (x - centerX) * worldSize,
        map.y + map.height / 2 + (y - centerY) * worldSize,
      ];
    },
  };
}

async function loadBasemap({ longitude, latitude, zoom }) {
  if (!config.map.accessToken) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const url = new URL(
      "https://api.mapbox.com/styles/v1/mapbox/streets-v12/static/" +
        [longitude, latitude, zoom].join(",") +
        "/" +
        map.width +
        "x" +
        map.height
    );
    url.searchParams.set("access_token", config.map.accessToken);
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return null;
    return await createImageBitmap(await response.blob());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function drawAtlasMap(ctx, points, segments, frame, basemap) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(map.x, map.y, map.width, map.height, [32, 32, 0, 0]);
  ctx.clip();
  ctx.fillStyle = "#e7ebe1";
  ctx.fillRect(map.x, map.y, map.width, map.height);
  if (basemap) {
    ctx.drawImage(basemap, map.x, map.y, map.width, map.height);
    ctx.fillStyle = "#f6f3e71a";
    ctx.fillRect(map.x, map.y, map.width, map.height);
  }

  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const { day, points: path } of segments) {
    ctx.beginPath();
    path.forEach((point, i) => {
      const [x, y] = frame.position(point);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = "#fff9e9";
    ctx.lineWidth = 17;
    ctx.stroke();
    ctx.strokeStyle = "rgb(" + dayColors[day - 1].join(",") + ")";
    ctx.lineWidth = 10;
    ctx.stroke();
  }

  for (const point of points) {
    const [x, y] = frame.position(point);
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, Math.PI * 2);
    ctx.fillStyle = "#173c42";
    ctx.fill();
    ctx.strokeStyle = "#fff9e9";
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  const [hotelX, hotelY] = frame.position(hotelPosition);
  ctx.beginPath();
  ctx.arc(hotelX, hotelY, 17, 0, Math.PI * 2);
  ctx.fillStyle = "#173b4b";
  ctx.fill();
  ctx.fillStyle = "#fff9e9";
  ctx.font = "bold 19px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("H", hotelX, hotelY);
  ctx.restore();
}

export function storyPeriod(day) {
  return day ? day + 4 + " de outubro" : "5 a 11 de outubro";
}

export async function makeStory(team, day, photos, routes) {
  const records = geoPhotos(photos);
  if (!records.length) throw new Error("Sem registros no mapa");
  const points = records.map((p) => [p.longitude, p.latitude]);
  const segments = dayRoutePaths(records, routes);
  const frame = mapFrame(
    [...points, hotelPosition],
    segments.map((segment) => segment.points)
  );
  const basemap = await loadBasemap(frame);

  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext("2d");
  const backdrop = ctx.createLinearGradient(0, 0, 1080, 1920);
  backdrop.addColorStop(0, "#0d2936");
  backdrop.addColorStop(1, "#15473e");
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, 1080, 1920);

  ctx.fillStyle = "#bde1cd";
  ctx.font = "600 30px system-ui, sans-serif";
  ctx.fillText("ESTUDO DO MEIO  /  SANTOS, SP", 64, 234);
  ctx.fillStyle = "#fff8e8";
  ctx.font = "116px Georgia, serif";
  ctx.fillText("Atlas Santos", 58, 357, 960);
  ctx.font = "34px system-ui, sans-serif";
  ctx.fillText(team.name + "  ·  " + storyPeriod(day), 64, 420, 950);

  drawAtlasMap(ctx, points, segments, frame, basemap);
  basemap?.close();

  ctx.fillStyle = "#c8dfd2";
  ctx.font = "27px system-ui, sans-serif";
  const legend = segments.length
    ? "Percursos estimados da equipe"
    : "Locais registrados pela equipe";
  ctx.fillText(basemap ? legend : legend + "  ·  Mapa esquemático", 64, 1649);
  ctx.font = "23px system-ui, sans-serif";
  ctx.fillText("H · Hotel Atlântico, partida e chegada", 64, 1690);
  const dates = [...new Set(segments.map((segment) => segment.day))].sort();
  if (!day) {
    dates.forEach((date, index) => {
      const x = 64 + index * 135;
      ctx.fillStyle = "rgb(" + dayColors[date - 1].join(",") + ")";
      ctx.fillRect(x, 1728, 25, 8);
      ctx.fillStyle = "#c8dfd2";
      ctx.fillText(date + 4 + " out.", x + 33, 1741);
    });
  }
  if (!basemap && routes.some((route) => route.provider_name === "mapbox/walking")) {
    ctx.font = "21px system-ui, sans-serif";
    ctx.fillText("Percursos © Mapbox / © OpenStreetMap", 64, 1780);
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Imagem indisponível"))),
      "image/png"
    );
  });
}
