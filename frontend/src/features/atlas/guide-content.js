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

export const helpByView = {
  map: {
    label: atlasLabels.map,
    steps: [
      `Use ${atlasLabels.allDays} para escolher o dia. Os pins numerados indicam a ordem das primeiras visitas naquele dia, não o número de fotos. A contagem recomeça no dia seguinte.`,
      "Toque em um pin para ver as fotos do local. Quando houver mais de uma, use as setas para navegar entre elas.",
      "Abra Ver registro completo para ler a legenda e a reflexão. Voltar ao mapa mantém o dia selecionado.",
      "Linhas claras mostram ligações aproximadas entre locais, não um trajeto pelas ruas.",
    ],
  },
  gallery: {
    label: atlasLabels.gallery,
    steps: [
      `Use ${atlasLabels.allDays} para ver as fotos de um dia específico ou da viagem toda.`,
      "Selecione Horizontais para fotos deitadas ou Verticais para fotos em pé.",
      "Toque em uma foto para abrir o registro e ler a legenda ou a reflexão. Use Voltar à galeria para retornar.",
    ],
  },
  teams: {
    label: "Equipes",
    steps: [
      "No cartão da sua equipe, selecione Abrir atlas para ver os registros publicados e os locais no mapa.",
    ],
  },
  groupDetail: {
    label: "Atlas da equipe",
    steps: [
      "Explore os locais no mapa e abra uma foto nos cartões para ver o registro completo.",
      "Use Voltar às equipes para sair do atlas da equipe.",
    ],
  },
  photoDetail: {
    label: "Registro da foto",
    steps: [
      "Veja a foto e, quando disponíveis, a legenda, a reflexão e o local do registro.",
      "Use o botão de voltar para retornar ao mapa ou à galeria, conforme a origem do acesso.",
    ],
  },
  dashboard: {
    label: atlasLabels.dashboard,
    steps: [
      "Confira Sua cota para ver quantas fotografias você já enviou e quantos envios ainda tem disponíveis.",
      `Use ${atlasLabels.managePhotos} para abrir suas fotografias.`,
      "Selecione Ler a conclusão da viagem para acessar as reflexões do estudo do meio.",
    ],
  },
  mine: {
    label: "Minhas fotografias",
    steps: [
      `Em ${atlasLabels.upload}, selecione a imagem e o dia em que ela foi tirada. Se quiser, adicione legenda, tema e reflexão. Para várias imagens, use ${atlasLabels.batch} e confira os dados de cada uma antes de enviar.`,
      "Para colocar a foto no mapa, autorize a localização. Se o arquivo não tiver GPS e você souber o ponto, use Informar coordenadas manualmente.",
      "Em revisão significa que a foto aguarda aprovação. Publicada significa que a equipe já pode vê-la. Se estiver Devolvida, abra o registro e confira a justificativa, quando houver.",
    ],
  },
  conclusion: {
    label: "Conclusão da viagem",
    steps: [
      "Leia as reflexões sobre o estudo do meio. Se aparecer Aguardando publicação, a conclusão ainda está em revisão.",
    ],
  },
  exports: {
    label: "Compartilhar Atlas",
    steps: [
      "Confira os registros que vão entrar na exportação.",
      "Escolha PDF, PNG, HTML ou GeoJSON e clique em Gerar e baixar.",
    ],
  },
  review: {
    label: "Curadoria",
    steps: [
      "Abra a fotografia em revisão e confira seu conteúdo. Aprove para publicar ou use Devolver ao autor com uma justificativa.",
    ],
  },
  route: {
    label: "Percurso",
    steps: [
      "Escolha o dia para conferir os locais e o trajeto da equipe. No editor, revise o traçado antes de salvar.",
    ],
  },
  descriptions: {
    label: "Descrições por IA",
    steps: [
      "Escolha uma fotografia e revise o texto sugerido. Edite o rascunho antes de salvar o que realmente descreve o registro.",
    ],
  },
};
