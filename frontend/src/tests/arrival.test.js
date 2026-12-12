import { expect, it } from "vitest";
import { arrivalPlan } from "../features/atlas/arrival";
import { travelLeg } from "../features/atlas/travel";
import { hotelPosition } from "../features/atlas/trip";

const road = travelLeg(1).points;
const arrival = [-46.337, -23.945];
const evening = [-46.336, -23.972];
const photo = (id, captured_at, [longitude, latitude]) => ({
  id,
  captured_at,
  longitude,
  latitude,
  status: "approved",
});

it("encaixa o registro das 15h20 na chegada e mantém o das 17h45 no passeio", () => {
  const plan = arrivalPlan(
    [
      photo("fim", "2026-10-05T20:45:00Z", evening),
      photo("inicio", "2026-10-05T18:20:00Z", arrival),
    ],
    road
  );
  expect(plan.prefix[0]).toBe(road[0]);
  expect(plan.drive).toEqual([plan.prefix.at(-1), arrival, hotelPosition]);
  expect(plan.walk).toEqual([hotelPosition, evening, hotelPosition]);
});

it("não cria um novo percurso quando só há fotos tiradas a partir das 16h30", () => {
  expect(arrivalPlan([photo("tarde", "2026-10-05T19:30:00Z", evening)], road)).toBeNull();
});
