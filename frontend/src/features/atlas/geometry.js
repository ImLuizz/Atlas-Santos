function captureTime(photo) {
  return photo.captured_at ? Date.parse(photo.captured_at) : Infinity;
}
export function geoPhotos(photos) {
  return photos
    .filter(
      (p) =>
        p.status === "approved" &&
        Number.isFinite(p.longitude) &&
        Number.isFinite(p.latitude)
    )
    .sort((a, b) => captureTime(a) - captureTime(b) || a.id.localeCompare(b.id));
}
export function dayPaths(photos) {
  const days = new Map();
  for (const p of geoPhotos(photos)) {
    if (!p.travel_day) continue;
    if (!days.has(p.travel_day)) days.set(p.travel_day, []);
    days.get(p.travel_day).push([p.longitude, p.latitude]);
  }
  return [...days.values()].filter((points) => points.length > 1);
}
