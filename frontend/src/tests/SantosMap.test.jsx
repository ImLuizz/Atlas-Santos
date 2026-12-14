import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import SantosMap from "../features/atlas/SantosMap";

const { setProps } = vi.hoisted(() => ({ setProps: vi.fn() }));
vi.mock("../lib/config", () => ({
  config: {
    map: {
      defaultLng: -46.33,
      defaultLat: -23.95,
      defaultZoom: 16,
      accessToken: "pk.test",
    },
  },
}));
vi.mock("@deck.gl/mapbox", () => ({
  MapboxOverlay: class {
    setProps = setProps;
  },
}));
vi.mock("@deck.gl/layers", () => {
  class Layer {
    constructor(props) {
      this.props = props;
    }
  }
  return {
    IconLayer: Layer,
    ScatterplotLayer: Layer,
    PathLayer: Layer,
    TextLayer: Layer,
  };
});
vi.mock("mapbox-gl", () => ({
  default: {
    NavigationControl: class {},
    LngLatBounds: class {
      extend() {}
    },
    Map: class {
      touchZoomRotate = { disableRotation() {} };
      keyboard = { disableRotation() {} };
      getZoom() {
        return 16;
      }
      on() {}
      once(_event, handler) {
        handler();
      }
      addControl() {}
      fitBounds() {}
      resize() {}
      remove() {}
      getBounds() {
        return { contains: () => true };
      }
    },
  },
}));

it("keeps the map covered until the first photo request settles", async () => {
  const { rerender } = render(<SantosMap waitingForPhotos />);
  await waitFor(() => expect(setProps).toHaveBeenCalled());
  expect(screen.getByRole("status")).toHaveTextContent("Carregando o mapa de Santos");
  expect(screen.queryByText("Restaurar vista inicial")).not.toBeInTheDocument();
  rerender(<SantosMap waitingForPhotos={false} />);
  expect(await screen.findByText("Restaurar vista inicial")).toBeVisible();
  expect(screen.queryByRole("status")).not.toBeInTheDocument();
  setProps.mockClear();
});

it("shows chronological pin labels and pages through the grouped photos", async () => {
  const items = [
    { id: "a", longitude: -46.33, latitude: -23.95, caption: "Primeira foto" },
    { id: "b", longitude: -46.33001, latitude: -23.95, caption: "Segunda foto" },
    { id: "c", longitude: -46.35, latitude: -23.95, caption: "Terceira foto" },
  ];
  render(
    <SantosMap photos={[items[2], items[1], items[0]]} orderedPhotos={items} mapDay="5" />
  );
  await waitFor(() => expect(setProps).toHaveBeenCalled());
  const layers = setProps.mock.lastCall[0].layers.map((layer) => layer.props);
  const labels = layers.find(({ id }) => id === "ordem-das-fotos");
  expect(labels.data.map(labels.getText)).toEqual(["1", "2"]);
  const pins = layers.find(({ id }) => id === "fotografias");
  expect(pins.getIcon(pins.data[0]).id).toBe("photo-pin");
  act(() => pins.onClick({ object: pins.data[0] }));
  const activePins = setProps.mock.lastCall[0].layers.find(
    (layer) => layer.props.id === "fotografias"
  ).props;
  expect(activePins.getIcon(activePins.data[0]).id).toBe("active-photo-pin");

  expect(screen.getByText("1 / 2")).toBeVisible();
  const next = screen.getByRole("button", { name: "Próxima foto" });
  expect(next.closest(".map-photo-media")).toContainElement(screen.getByRole("img"));
  expect(screen.getByRole("button", { name: "Foto anterior" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Próxima foto" }));
  expect(screen.getByText("2 / 2")).toBeVisible();
  expect(screen.getByRole("button", { name: "Próxima foto" })).toBeDisabled();
  expect(screen.getByRole("link", { name: "Ver registro completo" })).toHaveAttribute(
    "href",
    expect.stringContaining("/b")
  );
  fireEvent.click(screen.getByRole("button", { name: "Foto anterior" }));
  expect(screen.getByText("1 / 2")).toBeVisible();
});
