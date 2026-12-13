import { approximateSegments, consecutiveStops, mapPosition } from "./photoAreas";
import { hotelPosition, returnTripDay } from "./trip";

function captureTime(photo) {
  return photo.captured_at ? Date.parse(photo.captured_at) : Infinity;
}
export function geoPhotos(photos) {
  return photos
    .filter((p) => p.status === "approved" && mapPosition([p.longitude, p.latitude]))
    .sort((a, b) => captureTime(a) - captureTime(b) || a.id.localeCompare(b.id));
}
export function dayPaths(photos, routes = []) {
  return dayRoutePaths(photos, routes).map(({ points }) => points);
}

export function dayRoutePaths(photos, routes = [], { approximate = false } = {}) {
  const days = new Map();
  for (const photo of geoPhotos(photos)) {
    if (!photo.travel_day) continue;
    const key = JSON.stringify([photo.team_id, photo.travel_day]);
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(photo);
  }
  return [...days.values()].flatMap((items) => {
    const match = matchingRoute(items, routes);
    const paths =
      match?.geometry.type === "LineString"
        ? [match.geometry.coordinates]
        : match?.geometry.coordinates || [];
    if (paths.length) return paths.map((points) => ({ day: match.travel_day, points }));
    if (!approximate) return [];
    const day = items[0].travel_day;
    const stops = consecutiveStops(items.map((p) => [p.longitude, p.latitude]));
    const points = [
      hotelPosition,
      ...stops,
      ...(day === returnTripDay ? [] : [hotelPosition]),
    ];
    return approximateSegments(points).map((points) => ({
      day,
      points,
      approximate: true,
    }));
  });
}

export function matchingRoute(items, routes = []) {
  if (!items.length) return;
  const first = items[0];
  return routes.find(
    (r) =>
      r.team_id === first.team_id &&
      r.travel_day === first.travel_day &&
      r.source_ids.length === items.length &&
      r.source_ids.every(
        (id, i) =>
          id === items[i].id &&
          r.source_positions[i][0] === items[i].longitude &&
          r.source_positions[i][1] === items[i].latitude
      )
  );
}
