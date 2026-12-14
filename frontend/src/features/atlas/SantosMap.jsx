import React, { useEffect, useMemo, useRef, useState } from "react";
import AtlasLoading from "../../components/AtlasLoading";
import { MapboxOverlay } from "@deck.gl/mapbox";
import { IconLayer, ScatterplotLayer, PathLayer, TextLayer } from "@deck.gl/layers";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { config } from "../../lib/config";
import { photoImage, photoPath, photoTitle, statusNames } from "./Screen";
import { dayColors, hotelPosition } from "./trip";
import { travelColor } from "./travel";
import {
  mapFramePoints,
  mapPosition,
  orderedPhotoAreas,
  screenRadiusMeters,
} from "./photoAreas";

const santosView = {
  center: [config.map.defaultLng, config.map.defaultLat],
  zoom: config.map.defaultZoom,
  pitch: 0,
  bearing: 0,
};

const empty = [];
const hotelPoint = [hotelPosition];
const routeColor = dayColors[0];
const pinSize = 36;

function photoPin(id, fill, edge) {
  return {
    id,
    width: 64,
    height: 76,
    anchorY: 70,
    url:
      "data:image/svg+xml," +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="76" viewBox="0 0 64 76">' +
          '<path d="M32 7C17 7 6 18 6 33c0 17 16 31 23 39a4 4 0 0 0 6 0c7-8 23-22 23-39C58 18 47 7 32 7Z" fill="#0e2d3a" fill-opacity=".25"/>' +
          '<path d="M32 4C17 4 6 15 6 30c0 16 15 30 23 39a4 4 0 0 0 6 0c8-9 23-23 23-39C58 15 47 4 32 4Z" fill="' +
          fill +
          '" stroke="white" stroke-width="3.5"/>' +
          '<circle cx="32" cy="30" r="18" fill="none" stroke="' +
          edge +
          '" stroke-width="2"/>' +
          "</svg>"
      ),
  };
}

const defaultPhotoPin = photoPin("photo-pin", "#173b4b", "#729c9b");
const selectedPhotoPin = photoPin("active-photo-pin", "#2f7568", "#b6dbbb");

function routeArrows(segments) {
  return segments.flatMap(({ day, points, color }) => {
    if (points.length < 2) return [];
    const index = Math.floor((points.length - 1) / 2);
    const [x, y] = points[index];
    const [nextX, nextY] = points[index + 1];
    if (x === nextX && y === nextY) return [];
    const east = (nextX - x) * Math.cos((y * Math.PI) / 180);
    return [
      {
        position: [(x + nextX) / 2, (y + nextY) / 2],
        angle: (Math.atan2(nextY - y, east) * 180) / Math.PI,
        color: color || dayColors[day - 1] || routeColor,
      },
    ];
  });
}

export default function SantosMap({
  photos = empty,
  waitingForPhotos = false,
  paths = empty,
  routeSegments,
  travelSegment,
  orderedPhotos = empty,
  mapDay,
  showHotel,
  teamName,
  onMapClick,
}) {
  const overlayRef = useRef(null);
  const clickRef = useRef(onMapClick);
  clickRef.current = onMapClick;
  const container = useRef(null);
  const mapRef = useRef(null);
  const framed = useRef({ photos: false, trip: null, day: undefined });
  const closeButton = useRef(null);
  const [status, setStatus] = useState("loading");
  const [revealed, setRevealed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [selectedId, selectPhoto] = useState(null);
  const [zoom, setZoom] = useState(santosView.zoom);
  const locatedPhotos = useMemo(
    () => photos.filter((p) => mapPosition([p.longitude, p.latitude])),
    [photos]
  );
  const areas = useMemo(
    () =>
      orderedPhotoAreas(
        locatedPhotos,
        orderedPhotos,
        screenRadiusMeters(zoom, santosView.center[1])
      ),
    [locatedPhotos, orderedPhotos, zoom]
  );
  const selectedArea = onMapClick
    ? undefined
    : areas.find((area) => area.photos.some((photo) => photo.id === selectedId));
  const preview = selectedArea?.photos.find((photo) => photo.id === selectedId);
  const previewId = preview?.id;
  const longitude = preview?.longitude;
  const latitude = preview?.latitude;

  function closePreview() {
    selectPhoto(null);
    mapRef.current?.getCanvas().focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!config.map.accessToken.startsWith("pk.")) {
      setStatus("token");
      return;
    }
    setRevealed(false);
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
          const overlay = new MapboxOverlay({ layers: [], pickingRadius: 6 });
          map.addControl(overlay);
          overlayRef.current = overlay;
          map.on("zoomend", () => setZoom(map.getZoom()));
          setZoom(map.getZoom());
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
      framed.current = { photos: false, trip: null, day: undefined };
      map?.remove();
    };
  }, [attempt]);

  const hasPreview = Boolean(previewId);
  useEffect(() => {
    mapRef.current?.resize();
    if (!hasPreview) {
      selectPhoto(null);
      return;
    }
    closeButton.current?.focus({ preventScroll: true });
  }, [hasPreview]);

  useEffect(() => {
    const map = mapRef.current;
    const point = [longitude, latitude];
    if (previewId && map && !map.getBounds()?.contains(point)) map.panTo(point);
  }, [previewId, longitude, latitude]);

  useEffect(() => {
    if (status !== "ready" || !overlayRef.current) return;
    const tripChanged = framed.current.trip !== (travelSegment?.id ?? null);
    if (
      tripChanged ||
      framed.current.day !== mapDay ||
      (locatedPhotos.length && !framed.current.photos)
    ) {
      const frame = mapFramePoints(
        locatedPhotos,
        showHotel ? hotelPosition : null,
        travelSegment?.points
      );
      if (frame.length) {
        const bounds = new mapboxgl.LngLatBounds();
        for (const point of frame) bounds.extend(point);
        mapRef.current.fitBounds(bounds, {
          padding: 48,
          maxZoom: santosView.zoom,
          pitch: santosView.pitch,
          bearing: santosView.bearing,
          duration: 0,
        });
      }
      framed.current = {
        photos: Boolean(locatedPhotos.length),
        trip: travelSegment?.id ?? null,
        day: mapDay,
      };
    }
    const segments = routeSegments || paths.map((points) => ({ points }));
    const travel = travelSegment ? [{ ...travelSegment, color: travelColor }] : empty;
    overlayRef.current.setProps({
      layers: [
        new PathLayer({
          id: "percursos",
          data: segments.filter(({ points }) => points.length > 1),
          getPath: ({ points }) => points,
          getColor: ({ day, approximate }) => [
            ...(dayColors[day - 1] || routeColor),
            approximate ? 112 : 255,
          ],
          widthUnits: "pixels",
          getWidth: 4,
        }),
        new PathLayer({
          id: "trecho-rodoviario",
          data: travel,
          getPath: ({ points }) => points,
          getColor: travelColor,
          widthUnits: "pixels",
          getWidth: 4,
        }),
        new TextLayer({
          id: "sentido-do-percurso",
          data: routeArrows(
            mapDay && orderedPhotos.length
              ? [...segments.filter((s) => !s.approximate), ...travel]
              : travel
          ),
          getPosition: (arrow) => arrow.position,
          getText: () => "→",
          characterSet: ["→"],
          getAngle: (arrow) => arrow.angle,
          getColor: (arrow) => arrow.color,
          getSize: 24,
          getPixelOffset: [0, -9],
          fontWeight: 700,
        }),
        new IconLayer({
          id: "fotografias",
          data: areas,
          getPosition: (area) => area.position,
          sizeUnits: "pixels",
          getSize: pinSize,
          getIcon: (area) =>
            area.photos.some((p) => p.id === previewId)
              ? selectedPhotoPin
              : defaultPhotoPin,
          updateTriggers: { getIcon: previewId },
          pickable: !onMapClick,
          onClick: ({ object }) => {
            if (object)
              selectPhoto(
                object.photos.some((p) => p.id === selectedId)
                  ? selectedId
                  : object.photos[0].id
              );
          },
        }),
        new TextLayer({
          id: "ordem-das-fotos",
          data: areas.filter((area) => area.order),
          getPosition: (area) => area.position,
          getText: (area) => String(area.order),
          characterSet: [..."0123456789"],
          getSize: 12,
          getPixelOffset: [0, -19],
          getColor: [255, 255, 255],
          fontFamily: "system-ui, sans-serif",
          fontWeight: 750,
        }),
        new ScatterplotLayer({
          id: "hotel-atlantico",
          data: showHotel ? hotelPoint : empty,
          getPosition: (point) => point,
          radiusUnits: "pixels",
          getRadius: 11,
          getFillColor: [23, 59, 75],
        }),
        new TextLayer({
          id: "hotel-atlantico-rotulo",
          data: showHotel ? hotelPoint : empty,
          getPosition: (point) => point,
          getText: () => "H",
          getColor: [255, 255, 255],
          getSize: 13,
          fontWeight: 700,
        }),
      ],
    });
  }, [
    areas,
    locatedPhotos,
    paths,
    routeSegments,
    travelSegment,
    mapDay,
    orderedPhotos,
    showHotel,
    status,
    onMapClick,
    previewId,
    selectedId,
  ]);

  // O primeiro "load" antecede o enquadramento das fotos. Aguarde os blocos
  // dessa nova vista, sem prender a navegação por uma camada lenta.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || status !== "ready" || revealed) return;
    const reveal = () => setRevealed(true);
    if (!waitingForPhotos) map.once("idle", reveal);
    const timer = window.setTimeout(reveal, waitingForPhotos ? 3500 : 1500);
    return () => {
      map.off?.("idle", reveal);
      window.clearTimeout(timer);
    };
  }, [status, revealed, waitingForPhotos]);

  const loading = status === "loading" || (status === "ready" && !revealed);

  return (
    <div
      className={"atlas-map-layout" + (preview ? " has-photo-preview" : "")}
      onKeyDown={(event) => {
        if (preview && event.key === "Escape") closePreview();
      }}
    >
      <section className="atlas-cartography" aria-label="Mapa interativo de Santos">
        <div className="atlas-canvas" ref={container} inert={loading ? "" : undefined} />
        {loading && (
          <AtlasLoading variant="map">Carregando o mapa de Santos…</AtlasLoading>
        )}
        {status === "ready" && revealed && (
          <button
            className="atlas-reset-view"
            type="button"
            onClick={() => mapRef.current?.easeTo(santosView)}
          >
            Restaurar vista inicial
          </button>
        )}
        {(status === "token" || status === "error") && (
          <div className="atlas-map-message" role="status">
            {status === "token" &&
              "Configure o token público do Mapbox para abrir o mapa."}
            {status === "error" && (
              <>
                Não foi possível carregar o mapa.{" "}
                <button onClick={() => setAttempt((n) => n + 1)}>Tentar novamente</button>
              </>
            )}
          </div>
        )}
      </section>
      {preview && (
        <MapPhotoPreview
          photo={preview}
          area={selectedArea}
          onSelect={selectPhoto}
          mapDay={mapDay}
          teamName={teamName}
          closeButton={closeButton}
          onClose={closePreview}
        />
      )}
    </div>
  );
}

function MapPhotoPreview({
  photo,
  area,
  onSelect,
  mapDay,
  teamName,
  closeButton,
  onClose,
}) {
  const index = area.photos.findIndex((item) => item.id === photo.id);
  const title = photoTitle(photo);
  const description = photo.ai_description || photo.reflection;
  const date = photo.captured_at
    ? new Date(photo.captured_at).toLocaleString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        dateStyle: "short",
        timeStyle: "short",
      })
    : photo.travel_day && photo.travel_day + 4 + " de outubro";
  const details = [teamName, date].filter(Boolean).join(" · ");
  return (
    <aside
      className={"map-photo-preview" + (area.photos.length > 1 ? " has-photo-pager" : "")}
      aria-label="Prévia da fotografia"
    >
      <button
        ref={closeButton}
        type="button"
        className="map-photo-close"
        aria-label="Fechar prévia da fotografia"
        onClick={onClose}
      >
        <span aria-hidden="true">×</span>
      </button>
      <div className="map-photo-media">
        <img className="map-photo-thumbnail" src={photoImage(photo)} alt={title} />
        {area.photos.length > 1 && (
          <div
            className="map-photo-pager"
            role="group"
            aria-label="Fotografias neste pin"
          >
            <button
              type="button"
              aria-label="Foto anterior"
              disabled={index === 0}
              onClick={() => onSelect(area.photos[index - 1].id)}
            >
              <PhotoChevron direction="left" />
            </button>
            <span aria-live="polite">
              {index + 1} / {area.photos.length}
            </span>
            <button
              type="button"
              aria-label="Próxima foto"
              disabled={index === area.photos.length - 1}
              onClick={() => onSelect(area.photos[index + 1].id)}
            >
              <PhotoChevron direction="right" />
            </button>
          </div>
        )}
      </div>
      <div className="map-photo-summary">
        {statusNames[photo.status] && (
          <span className={"photo-status " + photo.status}>
            {statusNames[photo.status]}
          </span>
        )}
        <h2>{title}</h2>
        {description && <p className="map-photo-description">{description}</p>}
        {details && <p className="map-photo-details">{details}</p>}
        <a href={photoPath(photo, { day: mapDay })}>
          Ver registro completo <span aria-hidden="true">›</span>
        </a>
      </div>
    </aside>
  );
}

function PhotoChevron({ direction }) {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" fill="none" aria-hidden="true">
      <path
        d={direction === "left" ? "M12 5l-5 5 5 5" : "M8 5l5 5-5 5"}
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
