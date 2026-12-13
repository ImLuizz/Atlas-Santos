import { expect, it } from "vitest";
import { dayRoutePaths } from "../features/atlas/geometry";
import {
  approximateSegments,
  consecutiveStops,
  mapFramePoints,
  orderedPhotoAreas,
  photoAreas,
  screenRadiusMeters,
} from "../features/atlas/photoAreas";
import { hotelPosition } from "../features/atlas/trip";

const a = [-46.33, -23.95];
const near = [-46.33003, -23.95003];
const b = [-46.335, -23.96];
const photo = (id, [longitude, latitude], travel_day = 1, team_id = "LV") => ({
  id,
  longitude,
  latitude,
  travel_day,
  team_id,
  status: "approved",
});

it("groups an area without dropping photos or using a fictitious center", () => {
  const items = Array.from({ length: 50 }, (_, i) => photo("a" + i, i ? near : a));
  const areas = photoAreas([...items, photo("b", b), photo("missing", [null, null])]);
  expect(areas.map((area) => area.photos.length)).toEqual([50, 1]);
  expect(areas[0].position).toEqual(a);
  expect(areas[0].photos).toEqual(items);
  expect(screenRadiusMeters(11, a[1])).toBeGreaterThan(screenRadiusMeters(17, a[1]));
});

it("labels each pin by the first photo's chronological position, not its size", () => {
  const first = photo("first", a);
  const second = photo("second", near);
  const third = photo("third", b);
  const revisit = photo("revisit", a);
  const chronology = [first, second, third, revisit];
  const actual = orderedPhotoAreas([third, revisit, second, first], chronology, 45);

  expect(actual.map(({ order, photos }) => [order, photos.map(({ id }) => id)])).toEqual([
    [1, ["first", "second", "revisit"]],
    [3, ["third"]],
  ]);
  expect(
    orderedPhotoAreas([third, first], chronology, 45).map((area) => area.order)
  ).toEqual([1, 3]);
  expect(orderedPhotoAreas(chronology, chronology, 1).map((area) => area.order)).toEqual([
    1, 2, 3,
  ]);
});

it("keeps chronologically later returns when collapsing nearby stops", () => {
  expect(consecutiveStops([a, near, b, a])).toEqual([a, b, a]);
});

it("shows only explicitly labeled local approximations for missing routes, one per team/day", () => {
  const items = [
    photo("a", a),
    photo("a2", near),
    photo("b", b),
    photo("z", b, 7),
    photo("c", b, 1, "OTHER"),
  ];
  const points = [
    { day: 1, points: [hotelPosition, a, b, hotelPosition], approximate: true },
    { day: 1, points: [hotelPosition, b, hotelPosition], approximate: true },
    { day: 7, points: [hotelPosition, b], approximate: true },
  ];
  expect(dayRoutePaths(items, [])).toEqual([]);
  expect(
    dayRoutePaths(
      items,
      [
        {
          team_id: "LV",
          travel_day: 1,
          source_ids: ["a"],
          source_positions: [a],
          geometry: { type: "LineString", coordinates: [a, b] },
        },
      ],
      { approximate: true }
    )
  ).toEqual(points);
});

it("keeps valid highway points in bounds and rejects invalid bounds", () => {
  const road = [
    [-46.5, -23.8],
    [-46.4, -23.9],
  ];
  expect(
    mapFramePoints([photo("x", [500, 90])], null, [
      [null, null],
      [1, 89],
    ])
  ).toEqual([]);
  expect(
    mapFramePoints([photo("a", a), photo("x", [Infinity, 90])], hotelPosition, road)
  ).toEqual([a, hotelPosition, ...road]);
});

it("does not draw a walking link to a distant road record", () => {
  expect(approximateSegments([a, b, [-46.7, -23.3], b, a])).toEqual([
    [a, b],
    [b, a],
  ]);
});
