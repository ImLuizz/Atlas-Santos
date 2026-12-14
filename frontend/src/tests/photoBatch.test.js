import { expect, it } from "vitest";
import {
  coordinateTemplate,
  planCoordinateUpdates,
  planUploads,
  readCoordinateCsv,
} from "../features/photos/photoBatch";

it("rejeita controles inválidos e limita o volume de células do CSV", () => {
  const header = "arquivo;latitude;longitude;legenda\n";
  expect(() => readCoordinateCsv(header + "a.jpg;;;Mar\0Porto")).toThrow("controle");
  expect(() => readCoordinateCsv(header + ";".repeat(32))).toThrow("colunas demais");
  expect(() => readCoordinateCsv(header + "a.jpg;;;\n".repeat(5001))).toThrow("5000");
});

it.each(["\u200b=1+1", "＋1", "－2", "＠teste", "\t=1+2"])(
  "grava %s como texto na planilha sem mudar a legenda original",
  (caption) => {
    const photo = { id: "01", caption };
    const csv = coordinateTemplate([photo]);
    expect(csv).toContain("atlas-01;\"'");
    expect(readCoordinateCsv(csv, true).has("01")).toBe(true);
    expect(photo.caption).toBe(caption);
  }
);

it("vincula nomes do CSV, dias e coordenadas em ambos os formatos", () => {
  const csv =
    "\uFEFFarquivo;dia;latitude;longitude\r\n" +
    '"Orla; manhã.jpg";9;-23,93416667;-46.32861111\r\n' +
    "centro.jpg;10;23°56′03″ Sul;46°19′43″ Oeste\r\n";
  const files = ["Orla; manhã.jpg", "centro.jpg", "museu.jpg"].map(
    (name) => new File(["imagem"], name)
  );
  const rows = readCoordinateCsv(csv);
  const plan = planUploads(files, rows, 5, 3, true);
  expect(plan.map((item) => item.day)).toEqual([9, 10, 5]);
  expect(plan[0].position).toEqual({ latitude: -23.93416667, longitude: -46.32861111 });
  expect(plan[1].position.longitude).toBeCloseTo(-46.32861111, 8);
  expect(plan[2].position).toBeUndefined();
  expect(plan[2]).toMatchObject({ caption: "museu", reflection: "" });
  expect(() => planUploads(files.slice(1), rows, 5, 3, true)).toThrow(
    "Selecione o arquivo indicado"
  );
  expect(() => planUploads(files, rows, 5, 3, false)).toThrow("Autorize o uso");
  expect(() => planUploads(files, rows, 5, 2, true)).toThrow("ultrapassa a cota");
});

it("inclui legendas e reflexões do CSV na conferência do envio", () => {
  const csv =
    "arquivo;dia;latitude;longitude;legenda;reflexao\r\n" +
    'orla.jpg;8;;;"A orla; ontem e hoje";"Primeira observação.\r\nO guia falou da ""paisagem""."\r\n' +
    "porto.jpg;9;;;;\r\n";
  const files = ["orla.jpg", "porto.jpg"].map((name) => new File(["imagem"], name));
  const plan = planUploads(files, readCoordinateCsv(csv), 0, 2, false);
  expect(plan[0]).toMatchObject({
    day: 8,
    position: null,
    caption: "A orla; ontem e hoje",
    reflection: 'Primeira observação.\nO guia falou da "paisagem".',
  });
  expect(plan[1]).toMatchObject({ caption: "porto", reflection: "" });
  expect(() =>
    readCoordinateCsv(csv.replace("A orla; ontem e hoje", "a".repeat(501)))
  ).toThrow("A legenda pode ter até 500 caracteres.");
  expect(() =>
    readCoordinateCsv(csv.replace("Primeira observação.", "a".repeat(5001)))
  ).toThrow("A reflexão pode ter até 5000 caracteres.");
});

it("atualiza somente os registros preenchidos e rejeita valores incompletos", () => {
  const photos = [
    { id: "01", caption: "=Título" },
    { id: "02", caption: "Orla" },
  ];
  const template = coordinateTemplate(photos);
  expect(template).toContain('atlas-01;"\'=Título";;');
  const filled = template.replace('atlas-02;"Orla";;', 'atlas-02;"Orla";-23,96;-46,33');
  const selected = planCoordinateUpdates(photos, readCoordinateCsv(filled, true), true);
  expect(selected).toEqual([
    {
      id: "02",
      name: "Orla",
      position: {
        latitude: -23.96,
        longitude: -46.33,
      },
    },
  ]);
  expect(() => readCoordinateCsv(filled.replace("-46,33", ""), true)).toThrow(
    "Preencha latitude e longitude"
  );
});
