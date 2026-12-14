<div align="center">
  <img src="docs/assets/atlas-santos.png" width="280" alt="Logotipo do Atlas Santos" />

  <h1>Atlas Santos</h1>

  <p>
    <a href="https://atlas-santos.vercel.app/">
      <img src="https://img.shields.io/badge/Aplicação-Em_produção-28695d?style=for-the-badge" alt="Aplicação em produção" />
    </a>
    <img src="https://img.shields.io/badge/Frontend-React_%7C_Mapbox_%7C_deck.gl-173b4b?style=for-the-badge" alt="Frontend" />
    <img src="https://img.shields.io/badge/Backend-FastAPI_%7C_PostgreSQL-173b4b?style=for-the-badge" alt="Backend" />
  </p>

  <p>
    <a href="https://atlas-santos.vercel.app/">Abrir o Atlas Santos</a> ·
    <a href="docs/requirements/requirements-summary.md">Consultar os requisitos</a> ·
    <a href="docs/banco-de-dados.md">Diagrama do banco de dados</a>
  </p>
</div>

---

## Sobre o projeto

Entre os dias 5 e 11 de outubro de 2026, **83 estudantes e 12 servidores do IFSP Campus Araraquara** participaram de um estudo do meio em Santos (SP). Ao longo de sete dias em campo, diferentes grupos percorreram áreas históricas, portuárias e costeiras da cidade observando relações entre território, memória, ambiente e sociedade.

O **Atlas Santos** nasceu para evitar que o material produzido nessa vivência se perca em celulares e pastas pessoais após a viagem. A plataforma adota a ideia de **um atlas por equipe**: um espaço colaborativo onde fotografias, coordenadas geográficas e reflexões pedagógicas são reunidas, revisadas e transformadas em um registro visual e cartográfico de cada dia de atividade.

---

## Como o Atlas funciona na prática

```text
  [1. Registro]               [2. Curadoria]              [3. Mapa e percursos]       [4. Síntese e acervo]
  Fotos, metadados EXIF  ──▶  Revisão pelos          ──▶  Trajetos a pé estimados ──▶ Conclusão da viagem,
  e reflexões em campo        capitães da equipe          e pontos no mapa            Stories e exportações
```

### 1. Envio de fotografias e *Olhares sobre Santos*
Os participantes enviam suas fotos individualmente ou em lote (com apoio de planilhas CSV para preenchimento de coordenadas em massa). Sempre que disponível, o sistema lê data, hora e posição GPS dos metadados EXIF da imagem — permitindo também ajustes manuais em graus decimais ou graus, minutos e segundos. Junto da foto, é possível registrar uma legenda e responder a temas e perguntas orientadoras no módulo **Olhares sobre Santos**.

### 2. Curadoria em equipe e apoio editorial
Para manter a coerência e o cuidado com o conteúdo publicado, cada envio passa pela revisão dos capitães da respectiva equipe, que podem aprovar o registro ou devolvê-lo com uma justificativa para ajustes. Como apoio opcional, o sistema também gera sugestões de descrição das imagens (via Google Gemini) a partir da foto e da reflexão do autor — sempre identificadas como rascunho e sujeitas à edição e aprovação humana antes de irem para o atlas.

### 3. Mapa interativo e reconstrução de percursos
As fotografias aprovadas cuja localização foi autorizada pelo autor passam a aparecer como marcadores no mapa interativo de Santos, filtrável por dia da viagem e por tema. Quando há dois ou mais registros localizados no mesmo dia, a plataforma estima automaticamente o **percurso provável percorrido a pé** pelas ruas, seguindo a ordem cronológica das capturas. As equipes podem ainda revisar esse trajeto, inserir paradas intermediárias ou separar trechos antes de aprovar a versão final.

### 4. Privacidade, conclusão coletiva e exportação
Os arquivos originais enviados permanecem isolados em armazenamento privado, e todas as imagens exibidas ou exportadas têm seus metadados EXIF removidos para proteção dos participantes; caso uma foto tenha sua autorização de localização revogada ou seja retirada, os mapas e percursos são atualizados automaticamente.

Ao final da coleta, as reflexões aprovadas servem de base para uma **síntese coletiva da viagem** — elaborada em diálogo com as ideias do livro *Sonho Manifesto*, de Sidarta Ribeiro, e revisada pela coordenação antes da publicação. O acervo de cada grupo também pode ser compartilhado diretamente em cartões verticais (`1080×1920`) para Stories/Status ou exportado em **PDF**, **PNG**, **HTML** e **GeoJSON**.

---

## Tecnologias utilizadas

| Camada | Stack |
| --- | --- |
| **Interface e Cartografia** | React, Vite, Tailwind CSS, Mapbox GL JS, deck.gl e jsPDF *(Vercel)* |
| **API e Processamento** | Python, FastAPI, Pillow, ReportLab e worker assíncrono *(Railway)* |
| **Banco e Armazenamento** | PostgreSQL, SQLAlchemy, Alembic e Railway Buckets (S3) |
| **Integrações** | Mapbox Directions *(rotas a pé)* e Google Gemini *(sugestões de descrição)* |

---

## Organização do repositório

- [`frontend/`](frontend/) — aplicação web em React/Vite (`src/features/` concentra mapa, galeria, envio em lote, curadoria, exportações e administração).
- [`backend/`](backend/) — API modular em FastAPI (`app/modules/`), integrações externas (`app/integrations/`), migrações (`alembic/`) e worker (`app/worker/`).
- [`docs/`](docs/) — especificação completa de requisitos e modelagem do banco de dados.

---

## Contribuidores

<table align="center">
  <tr>
    <td align="center">
      <a href="https://github.com/Bernardo270408">
        <img src="https://github.com/Bernardo270408.png" width="96" alt="Bernardo Marcelino" /><br />
        <sub><b>Bernardo Marcelino</b></sub>
      </a>
    </td>
    <td align="center">
      <a href="https://github.com/ImLuizz">
        <img src="https://github.com/ImLuizz.png" width="96" alt="Luiz Gabriel" /><br />
        <sub><b>Luiz Gabriel</b></sub>
      </a>
    </td>
    <td align="center">
      <a href="https://github.com/Samuel-fernandesf">
        <img src="https://github.com/Samuel-fernandesf.png" width="96" alt="Samuel Fernandes" /><br />
        <sub><b>Samuel Fernandes</b></sub>
      </a>
    </td>
    <td align="center">
      <a href="https://github.com/YagorVitor">
        <img src="https://github.com/YagorVitor.png" width="96" alt="Yagor Santos" /><br />
        <sub><b>Yagor Santos</b></sub>
      </a>
    </td>
  </tr>
</table>

### Tutorial do primeiro acesso

O guia abre no primeiro acesso autenticado de um integrante de equipe neste navegador; **Como usar** abre somente a ajuda da página atual. Ao alterar a navegação, o envio/localização ou a curadoria, revise o tutorial rápido e os tópicos da ajuda em `frontend/src/features/atlas/guide-content.js` no mesmo PR. Use os rótulos compartilhados quando mudar o nome de um controle e incremente `GUIDE_VERSION` quando a mudança justificar apresentar o guia novamente. Execute `npm run test:run` em `frontend` e confira o guia no celular antes de publicar. O guia descreve somente o fluxo já disponível.
