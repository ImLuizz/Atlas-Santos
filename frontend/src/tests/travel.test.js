import { expect, it } from "vitest";
import { hotelPosition } from "../features/atlas/trip";
import { travelLeg } from "../features/atlas/travel";

it("mostra a ida no início do dia 5 e a volta ao fim do dia 11", () => {
  const arrival = travelLeg(1);
  const departure = travelLeg("7");
  expect(arrival.order).toBe("first");
  expect(arrival.points.at(-1)).toEqual(hotelPosition);
  expect(arrival.points[0]).toEqual([-46.496651, -23.864323]);
  expect(departure.order).toBe("last");
  expect(departure.points[0]).toEqual(hotelPosition);
  expect(departure.points.at(-1)).toEqual([-46.566967, -23.884177]);
  for (const leg of [arrival, departure]) {
    expect(leg.points.length).toBeGreaterThan(100);
    expect(leg.points.every((point) => point.every(Number.isFinite))).toBe(true);
  }
  for (const day of [null, 2, 3, 4, 5, 6]) expect(travelLeg(day)).toBeUndefined();
});
