// Se mudar a navegação, o envio ou a revisão de fotos, atualize estes passos
// e incremente GUIDE_VERSION para separar quem já viu a versão anterior.
export const GUIDE_VERSION = 1;

export const atlasLabels = {
  team: "Atlas da equipe",
  map: "Mapa",
  gallery: "Galeria",
  dashboard: "Meu painel",
  managePhotos: "Gerenciar fotografias",
  upload: "Enviar fotografias",
  batch: "Enviar em lote",
  allDays: "Todos os dias",
};

export const guideSteps = [
  {
    id: "map",
    label: atlasLabels.map,
    title: "Explore os lugares da viagem",
    text: "Escolha um dia no filtro e toque num pin para ver os registros daquele lugar. Os números mostram a ordem das visitas no dia, não a quantidade de fotos.",
  },
  {
    id: "gallery",
    label: atlasLabels.gallery,
    title: "Veja as fotos da sua equipe",
    text: "Abra a Galeria e alterne entre Horizontais e Verticais. Toque numa foto para abrir o registro completo, com legenda e reflexão quando houver.",
  },
  {
    id: "upload",
    label: atlasLabels.dashboard,
    title: "Envie sua primeira foto",
    text: "Escolha a foto e o dia da viagem. Se quiser mostrar o local no mapa, autorize a localização: o Atlas lê o GPS do arquivo quando existe. Se precisar, informe as coordenadas manualmente.",
    note: "Depois do envio, acompanhe o status em Minhas fotografias. As fotos só aparecem no Atlas da equipe após a aprovação.",
  },
];

export function atlasGuideStorageKey(accountId) {
  return "atlas:first-visit:" + GUIDE_VERSION + ":" + String(accountId);
}
