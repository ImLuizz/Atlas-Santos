import { expect, it } from "vitest";
import {
  coordinateTemplate,
  planCoordinateUpdates,
  planUploads,
  readCoordinateCsv,
} from "../features/photos/photoBatch";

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
  expect(() => planUploads(files.slice(1), rows, 5, 3, true)).toThrow(
    "Selecione o arquivo indicado"
  );
  expect(() => planUploads(files, rows, 5, 3, false)).toThrow("Autorize o uso");
  expect(() => planUploads(files, rows, 5, 2, true)).toThrow("ultrapassa a cota");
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
