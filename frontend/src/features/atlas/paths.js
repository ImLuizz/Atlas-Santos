export const atlasPaths = {
  map: "/mapa",
  conclusion: "/painel/conclusao",
  gallery: "/galeria",
  teams: "/grupos",
  dashboard: "/painel",
  mine: "/painel/minhas-fotos",
  review: "/painel/curadoria",
  route: "/painel/rota",
  descriptions: "/painel/descricoes",
  exports: "/painel/compartilhar",
  admin: "/admin",
};
export function atlasView(path) {
  const clean = path.replace(/\/$/, "");
  if (/^\/grupos\/[^/]+$/.test(clean)) return "groupDetail";
  if (/^\/fotos\/[^/]+$/.test(clean)) return "photoDetail";
  if (clean === "/painel/exportacoes") return "exports";
  if (clean === "/painel/gestao") return "review";
  if (clean === "/painel/narrador") return "descriptions";
  return Object.keys(atlasPaths).find((view) => atlasPaths[view] === clean);
}
export function canOpen(view, user) {
  if (view === "admin") return user.role === "administracao";
  if (["photoDetail", "conclusion"].includes(view) && user.role === "administracao")
    return true;
  if (!user.team) return false;
  if (["route", "descriptions", "review"].includes(view)) return user.role === "capitao";
  return Boolean(view);
}
