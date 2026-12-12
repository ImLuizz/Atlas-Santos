import { apiFetch } from "../../lib/api-client";
async function directions(sections, signal, profile) {
  const paths = [];
  let meters = 0;
  for (const stops of sections) {
    const path = [];
    for (let start = 0; start < stops.length - 1; start += 24) {
      const route = await apiFetch("/api/v1/routes/suggestion", {
        method: "POST",
        signal,
        body: JSON.stringify({ profile, positions: stops.slice(start, start + 25) }),
      });
      path.push(...(start ? route.coordinates.slice(1) : route.coordinates));
      meters += route.distance;
    }
    paths.push(path);
  }
  return { paths, meters };
}

export function walkingSuggestion(sections, signal) {
  return directions(sections, signal, "walking");
}

export function drivingSuggestion(sections, signal) {
  return directions(sections, signal, "driving");
}
