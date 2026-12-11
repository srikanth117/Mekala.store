import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { getDeliveryAddressFromCoordinates } from "../services/currentLocationService.js";
import "../styles/OpenStreetMapPicker.css";

const defaultCenter = [18.1018, 78.852];
const addressLookupDelay = 1100;

export default function OpenStreetMapPicker({ onAddressChange }) {
  const mapElementRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markerRef = useRef(null);
  const selectPositionRef = useRef(null);
  const [mapError, setMapError] = useState("");
  const [mapStatus, setMapStatus] = useState("Click the map or drag the pin to your home.");
  const [isLocating, setIsLocating] = useState(false);

  useEffect(() => {
    if (!mapElementRef.current) return undefined;
    let active = true;
    let lookupTimer;
    let lookupController;

    const map = L.map(mapElementRef.current, {
      scrollWheelZoom: false,
      zoomControl: true,
    }).setView(defaultCenter, 16);
    mapInstanceRef.current = map;

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker(defaultCenter, {
      draggable: true,
      icon: L.divIcon({
        className: "delivery-map-pin",
        html: "<span></span>",
        iconSize: [26, 34],
        iconAnchor: [13, 31],
      }),
      title: "Drag the pin to your delivery address",
    }).addTo(map);
    markerRef.current = marker;

    function selectPosition(position) {
      marker.setLatLng(position);
      map.panTo(position);
      setMapError("");
      setMapStatus("Finding the address...");
      window.clearTimeout(lookupTimer);
      lookupController?.abort();
      lookupTimer = window.setTimeout(async () => {
        lookupController = new AbortController();
        try {
          const address = await getDeliveryAddressFromCoordinates(
            position.lat,
            position.lng,
            { signal: lookupController.signal },
          );
          if (!active) return;
          onAddressChange(address);
          setMapStatus("Address added. Review it below and confirm delivery.");
        } catch (error) {
          if (!active || error?.name === "AbortError") return;
          setMapError(error?.message || "Could not find the address. Enter it manually below.");
        }
      }, addressLookupDelay);
    }

    selectPositionRef.current = selectPosition;
    const handleMapClick = (event) => selectPosition(event.latlng);
    const handleMarkerDrag = (event) => selectPosition(event.target.getLatLng());
    map.on("click", handleMapClick);
    marker.on("dragend", handleMarkerDrag);

    return () => {
      active = false;
      window.clearTimeout(lookupTimer);
      lookupController?.abort();
      map.off("click", handleMapClick);
      marker.off("dragend", handleMarkerDrag);
      map.remove();
      mapInstanceRef.current = null;
      markerRef.current = null;
      selectPositionRef.current = null;
    };
  }, [onAddressChange]);

  function useCurrentLocation() {
    if (!("geolocation" in navigator)) {
      setMapError("Location services are unavailable. Drag the pin or enter your address.");
      return;
    }
    setIsLocating(true);
    setMapError("");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setIsLocating(false);
        const selectPosition = selectPositionRef.current;
        if (!selectPosition) {
          setMapError("The map is not ready yet. Try again in a moment.");
          return;
        }
        mapInstanceRef.current?.setZoom(18);
        selectPosition(L.latLng(coords.latitude, coords.longitude));
      },
      (error) => {
        setIsLocating(false);
        const messages = {
          1: "Allow location access in your browser, or drag the pin to your home.",
          2: "Your location is unavailable. Drag the pin or enter your address.",
          3: "Location lookup timed out. Try again or enter your address.",
        };
        setMapError(messages[error.code] || "Could not get your location. Drag the pin or enter your address.");
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
  }

  return (
    <section className="delivery-map-picker" aria-label="Choose your home delivery location on the map">
      <div className="delivery-map-heading">
        <strong>Pin your home on the map</strong>
        <button disabled={isLocating} onClick={useCurrentLocation} type="button">
          {isLocating ? "Finding you..." : "Use my location"}
        </button>
      </div>
      <div className="delivery-map-canvas" ref={mapElementRef} role="application" aria-label="OpenStreetMap. Click or drag the pin to choose your address." />
      <p className={mapError ? "delivery-map-message is-error" : "delivery-map-message"} role={mapError ? "alert" : "status"}>
        {mapError || mapStatus}
      </p>
    </section>
  );
}
