export const atlasPaths = {
  map: "/mapa",
  gallery: "/galeria",
  teams: "/grupos",
  dashboard: "/painel",
  mine: "/painel/minhas-fotos",
  review: "/painel/curadoria",
};

export function atlasView(path) {
  return Object.keys(atlasPaths).find(
    (view) => atlasPaths[view] === path.replace(/\/$/, "")
  );
}
