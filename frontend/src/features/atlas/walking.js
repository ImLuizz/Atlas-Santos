import { config } from "../../lib/config";
export async function walkingSuggestion(sections, signal) {
  const paths = [];
  let meters = 0;
  if (!config.map.accessToken)
    throw new Error("Configure o token do Mapbox para solicitar o percurso pelas ruas.");
  for (const stops of sections) {
    const path = [];
    for (let start = 0; start < stops.length - 1; start += 24) {
      const coordinates = stops
        .slice(start, start + 25)
        .map((pair) => pair.map((v) => v.toFixed(6)).join(","))
        .join(";");
      const params = new URLSearchParams({
        geometries: "geojson",
        overview: "full",
        access_token: config.map.accessToken,
      });
      const response = await fetch(
        "https://api.mapbox.com/directions/v5/mapbox/walking/" +
          coordinates +
          "?" +
          params,
        { signal }
      );
      if (!response.ok)
        throw new Error("O Mapbox não conseguiu calcular o percurso. Tente novamente.");
      const data = await response.json(),
        route = data.routes?.[0];
      if (!route?.geometry?.coordinates?.length)
        throw new Error("Nenhum caminho pedestre encontrado entre estes pontos.");
      path.push(
        ...(start ? route.geometry.coordinates.slice(1) : route.geometry.coordinates)
      );
      meters += route.distance;
    }
    paths.push(path);
  }
  return { paths, meters };
}
