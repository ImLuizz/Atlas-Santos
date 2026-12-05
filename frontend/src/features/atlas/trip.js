// Hotel Atlântico, Gonzaga. OpenStreetMap way 234472637.
export const hotelPosition = [-46.3332962, -23.9689478];
export const hotelName = "Hotel Atlântico";
export const returnTripDay = 7;

export function hotelLegend(day) {
  return (
    "H · " +
    hotelName +
    (day ? (Number(day) === returnTripDay ? ", partida" : ", partida e chegada") : "")
  );
}
export const dayColors = [
  [15, 111, 103],
  [169, 64, 40],
  [67, 87, 175],
  [139, 54, 123],
  [133, 96, 29],
  [32, 102, 150],
  [70, 117, 46],
];
const clock = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
});

export function tripTime(timestamp) {
  return timestamp ? clock.format(new Date(timestamp)) : null;
}
