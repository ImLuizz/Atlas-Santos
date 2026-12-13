import { consecutiveStops } from "./photoAreas";
import { geoPhotos } from "./geometry";
import { hotelPosition, tripTime } from "./trip";

export const arrivalDay = 1;
// Horário local, para separar a chegada das saídas após passar no hotel.
export const hotelCutoff = "16:30";

export function arrivalPlan(photos, road) {
  const arrival = [];
  const afterHotel = [];
  for (const photo of geoPhotos(photos)) {
    const time = tripTime(photo.captured_at);
    const stop = [photo.longitude, photo.latitude];
    (time && time < hotelCutoff ? arrival : afterHotel).push(stop);
  }
  if (!arrival.length) return null;

  // Preserve the fixed highway approach. Recalculate only from before the
  // first photographed place, in capture order, until the hotel.
  function distance(a, b) {
    return Math.hypot((a[0] - b[0]) * 0.91, a[1] - b[1]);
  }
  const nearest = road.reduce(
    (i, point, j) =>
      distance(point, arrival[0]) < distance(road[i], arrival[0]) ? j : i,
    0
  );
  let start = nearest;
  let backtrack = 0;
  while (start > 0 && backtrack < 0.009) {
    backtrack += distance(road[start], road[start - 1]);
    start--;
  }
  return {
    prefix: road.slice(0, start + 1),
    drive: [road[start], ...consecutiveStops(arrival), hotelPosition],
    walk: afterHotel.length
      ? [hotelPosition, ...consecutiveStops(afterHotel), hotelPosition]
      : [],
  };
}
