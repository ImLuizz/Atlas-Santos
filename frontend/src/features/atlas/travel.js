import { hotelPosition, returnTripDay } from "./trip";
import { anchieta, imigrantes } from "./travelGeometry";

export const travelColor = [93, 52, 158];

const legs = {
  1: {
    id: "bus-departure",
    day: 1,
    order: "first",
    title: "Ida pela Anchieta",
    description: "Topo da Serra do Mar → Hotel Atlântico",
    points: [...anchieta, hotelPosition],
  },
  [returnTripDay]: {
    id: "bus-return",
    day: returnTripDay,
    order: "last",
    title: "Volta pela Imigrantes",
    description: "Hotel Atlântico → topo da Serra do Mar",
    points: [hotelPosition, ...imigrantes],
  },
};

export function travelLeg(day) {
  return legs[Number(day)];
}
