export const areaRadiusMeters = 45;

export function groundDistance(a, b) {
  const lat = ((a[1] + b[1]) * Math.PI) / 360;
  return 111195 * Math.hypot(a[1] - b[1], (a[0] - b[0]) * Math.cos(lat));
}

export function mapPosition(position) {
  return (
    Array.isArray(position) &&
    Number.isFinite(position[0]) &&
    Math.abs(position[0]) <= 180 &&
    Number.isFinite(position[1]) &&
    Math.abs(position[1]) <= 85.051129
  );
}

export function mapFramePoints(photos, hotel, highway = []) {
  return [...photos.map((p) => [p.longitude, p.latitude]), hotel, ...highway].filter(
    mapPosition
  );
}

export function approximateSegments(points) {
  const paths = [[]];
  for (const point of points) {
    const path = paths.at(-1);
    const previous = path.at(-1);
    // An approximation for walking must not join an isolated intercity pin.
    // Do not discard its photo or bridge over it to the next location.
    const gap = previous ? groundDistance(previous, point) : null;
    if (gap === 0) continue;
    if (gap > 12000) paths.push([point]);
    else path.push(point);
  }
  return paths.filter((path) => path.length > 1);
}

export function screenRadiusMeters(zoom, latitude) {
  const metersPerPixel =
    (40075017 * Math.cos((latitude * Math.PI) / 180)) / (512 * 2 ** zoom);
  return Math.max(areaRadiusMeters, 34 * metersPerPixel);
}

// The first record is a stable, real location (not an average that could land in the sea).
export function photoAreas(photos, radius = areaRadiusMeters) {
  const groups = [];
  for (const photo of photos) {
    const position = [photo.longitude, photo.latitude];
    if (!mapPosition(position)) continue;
    const nearby = groups.find(
      (group) => groundDistance(group.position, position) <= radius
    );
    if (nearby) nearby.photos.push(photo);
    else groups.push({ id: photo.id, position, photos: [photo] });
  }
  return groups;
}

// Use the same chronology as the timeline, never the number of photos in a pin.
export function orderedPhotoAreas(photos, orderedPhotos, radius) {
  const chronology = new Map();
  const byDay = new Map();
  for (const [index, photo] of orderedPhotos.entries()) {
    const day = photo.travel_day;
    const order = (byDay.get(day) ?? 0) + 1;
    byDay.set(day, order);
    chronology.set(photo.id, { index, day, order });
  }
  const sequence = [...photos].sort(
    (a, b) =>
      (chronology.get(a.id)?.index ?? Infinity) -
      (chronology.get(b.id)?.index ?? Infinity)
  );
  return photoAreas(sequence, radius).map((area) => {
    const first = chronology.get(area.id);
    const mixedDays =
      first &&
      area.photos.some(
        (photo) => chronology.has(photo.id) && chronology.get(photo.id).day !== first.day
      );
    return { ...area, order: mixedDays ? undefined : first?.order };
  });
}

// Collapse only adjacent photos at the same stop: a later return still matters.
export function consecutiveStops(positions, radius = areaRadiusMeters) {
  const result = [];
  for (const position of positions) {
    if (!result.length || groundDistance(result.at(-1), position) > radius)
      result.push(position);
  }
  return result;
}
