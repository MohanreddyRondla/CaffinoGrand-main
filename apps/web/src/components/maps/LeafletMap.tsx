"use client";

import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useRef } from "react";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import { MAP_TILES, MAP_ZOOM, type Coordinates } from "@/lib/maps";

/**
 * The Leaflet map itself. Loaded only in the browser and only when its section is near the screen
 * (see RestaurantLocationMap), so the Leaflet code and the tiles cost nothing until then.
 * React Leaflet creates one map for this element and removes it on unmount.
 */

/** Caffino Grand pin: forest-green teardrop with a gold centre, drawn in SVG (no image request). */
const PIN = L.divIcon({
  className: "cg-map-pin",
  html:
    '<svg width="40" height="52" viewBox="0 0 40 52" aria-hidden="true" focusable="false">' +
    '<path d="M20 51C20 51 38 31.6 38 19.5 38 9.3 29.9 1 20 1S2 9.3 2 19.5C2 31.6 20 51 20 51Z" fill="#173A2A" stroke="#FBD034" stroke-width="2"/>' +
    '<circle cx="20" cy="19.5" r="7.5" fill="#FBD034"/></svg>',
  iconSize: [40, 52],
  iconAnchor: [20, 51],
  popupAnchor: [0, -46],
});

/** Keeps the map correct when its box changes size (rotation, layout change) and re-centres it. */
function KeepSized({ center }: { center: [number, number] }) {
  const map = useMap();
  useEffect(() => {
    const el = map.getContainer();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(el);
    return () => ro.disconnect();
  }, [map]);
  useEffect(() => { map.setView(center, map.getZoom(), { animate: false }); }, [map, center]);
  return null;
}

export default function LeafletMap({ position, name, address, onReady, onFail, pin = true, zoom = MAP_ZOOM }: {
  position: Coordinates;
  /** False for an area view (the town): the map is centred on `position` but no pin is drawn. */
  pin?: boolean;
  zoom?: number;
  name: string;
  address: string | null;
  /** The first tile has loaded. */
  onReady: () => void;
  /** Tiles cannot be loaded (offline, provider down or blocked). */
  onFail: () => void;
}) {
  const center = useMemo<[number, number]>(() => [position.latitude, position.longitude], [position.latitude, position.longitude]);
  const loaded = useRef(false);
  const errors = useRef(0);
  return (
    <MapContainer
      center={center}
      zoom={zoom}
      // The mouse wheel scrolls the page, not the map; zoom with the buttons, a pinch or a double click.
      scrollWheelZoom={false}
      className="h-full w-full"
      attributionControl
    >
      <TileLayer
        url={MAP_TILES.url}
        attribution={MAP_TILES.attribution}
        maxZoom={MAP_TILES.maxZoom}
        // Only request tiles when the map has stopped moving, and keep a small margin: fewer requests to the tile server.
        updateWhenIdle
        keepBuffer={1}
        eventHandlers={{
          tileload: () => { if (!loaded.current) { loaded.current = true; onReady(); } },
          tileerror: () => { errors.current += 1; if (!loaded.current && errors.current >= 3) onFail(); },
        }}
      />
      {pin ? (
        <Marker position={center} icon={PIN} alt={`${name} location`} title={name}>
          <Popup>
            <strong>{name}</strong>
            {address ? <><br />{address}</> : null}
          </Popup>
        </Marker>
      ) : null}
      <KeepSized center={center} />
    </MapContainer>
  );
}
