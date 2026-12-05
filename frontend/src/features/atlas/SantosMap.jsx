import React, { useEffect, useRef, useState } from "react";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { ScatterplotLayer, PathLayer } from "@deck.gl/layers";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { config } from "../../lib/config";

const santosView = {
  center: [config.map.defaultLng, config.map.defaultLat],
  zoom: config.map.defaultZoom,
  pitch: 0,
  bearing: 0,
};

export default function SantosMap({ photos = [], paths = [], onMapClick }) {
  const overlayRef = useRef(null);
  const clickRef = useRef(onMapClick);
  clickRef.current = onMapClick;
  const container = useRef(null);
  const mapRef = useRef(null);
  const framedPhotos = useRef(false);
  const [status, setStatus] = useState("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!config.map.accessToken.startsWith("pk.")) {
      setStatus("token");
      return;
    }
    setStatus("loading");
    let map;
    // O StrictMode pode desmontar a primeira renderização antes do próximo quadro.
    const frame = requestAnimationFrame(() => {
      try {
        map = new mapboxgl.Map({
          container: container.current,
          style: "mapbox://styles/mapbox/standard",
          projection: "mercator",
          maxPitch: 0,
          dragRotate: false,
          touchPitch: false,
          config: {
            basemap: {
              show3dObjects: false,
              show3dBuildings: false,
              showPointOfInterestLabels: false,
              showTransitLabels: false,
              showLandmarkIcons: false,
              showLandmarkIconLabels: false,
            },
          },
          accessToken: config.map.accessToken,
          ...santosView,
          language: "pt",
          locale: {
            "NavigationControl.ZoomIn": "Aproximar",
            "NavigationControl.ZoomOut": "Afastar",
          },
        });
        mapRef.current = map;
        map.touchZoomRotate.disableRotation();
        map.keyboard.disableRotation();
        map.addControl(
          new mapboxgl.NavigationControl({ showCompass: false }),
          "top-left"
        );
        map.on("error", (event) => {
          if (!map.isStyleLoaded() || [401, 403].includes(event.error?.status)) {
            setStatus("error");
          }
        });
        map.once("load", () => {
          const overlay = new MapboxOverlay({ layers: [] });
          map.addControl(overlay);
          overlayRef.current = overlay;
          map.on("click", (e) => clickRef.current?.([e.lngLat.lng, e.lngLat.lat]));
          setStatus("ready");
        });
      } catch {
        setStatus("error");
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      overlayRef.current = null;
      mapRef.current = null;
      framedPhotos.current = false;
      map?.remove();
    };
  }, [attempt]);

  useEffect(() => {
    if (status !== "ready" || !overlayRef.current) return;
    const locatedPhotos = photos.filter(
      (p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude)
    );
    if (locatedPhotos.length && !framedPhotos.current) {
      const bounds = new mapboxgl.LngLatBounds();
      for (const p of locatedPhotos) bounds.extend([p.longitude, p.latitude]);
      mapRef.current.fitBounds(bounds, {
        padding: 48,
        maxZoom: santosView.zoom,
        pitch: santosView.pitch,
        bearing: santosView.bearing,
        duration: 0,
      });
      framedPhotos.current = true;
    }
    overlayRef.current.setProps({
      layers: [
        new PathLayer({
          id: "percursos",
          data: paths.filter((path) => path.length > 1),
          getPath: (path) => path,
          getColor: [17, 111, 103],
          widthUnits: "pixels",
          getWidth: 4,
        }),
        new ScatterplotLayer({
          id: "fotografias",
          data: locatedPhotos,
          getPosition: (p) => [p.longitude, p.latitude],
          radiusUnits: "pixels",
          getRadius: 7,
          getFillColor: [192, 98, 43],
          stroked: true,
          lineWidthUnits: "pixels",
          getLineWidth: 2,
          getLineColor: [255, 255, 255],
          pickable: !onMapClick,
          onClick: ({ object }) => {
            if (object) window.location.assign("/fotos/" + encodeURIComponent(object.id));
          },
        }),
      ],
    });
  }, [photos, paths, status, onMapClick]);

  return (
    <section className="atlas-cartography" aria-label="Mapa interativo de Santos">
      <div className="atlas-canvas" ref={container} />
      {status === "ready" && (
        <button
          className="atlas-reset-view"
          type="button"
          onClick={() => mapRef.current?.easeTo(santosView)}
        >
          Restaurar vista inicial
        </button>
      )}
      {status !== "ready" && (
        <div className="atlas-map-message" role="status">
          {status === "loading" && "Carregando o mapa de Santos…"}
          {status === "token" && "Configure o token público do Mapbox para abrir o mapa."}
          {status === "error" && (
            <>
              Não foi possível carregar o mapa.{" "}
              <button onClick={() => setAttempt((n) => n + 1)}>Tentar novamente</button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
