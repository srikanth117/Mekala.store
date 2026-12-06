function getCoordinates() {
  if (!("geolocation" in navigator)) {
    return Promise.reject(new Error("Location services are not available in this browser."));
  }

  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
      (error) => {
        const messages = {
          1: "Location permission was denied. Allow location access in your browser settings, or enter your area manually.",
          2: "Your current location is unavailable. Check your device location settings or enter your area manually.",
          3: "Location lookup timed out. Try again or enter your area manually.",
        };
        reject(new Error(messages[error.code] || "Could not get your current location. Enter your area manually."));
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 15000 },
    );
  });
}

export async function getCurrentDeliveryLocation() {
  const { latitude, longitude } = await getCoordinates();
  const params = new URLSearchParams({
    format: "jsonv2",
    lat: String(latitude),
    lon: String(longitude),
    zoom: "18",
    addressdetails: "1",
  });
  let response;
  try {
    response = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`);
  } catch {
    throw new Error("Could not reach OpenStreetMap to find your address. Enter your area manually.");
  }
  if (!response.ok) {
    throw new Error("Could not turn your GPS location into an address. Enter your area manually.");
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("The address lookup returned an invalid response. Enter your area manually.");
  }
  const address = result?.address;
  if (!address || typeof address !== "object") {
    throw new Error("No address was found for your current location. Enter your area manually.");
  }

  const street = [address.house_number, address.road].filter(Boolean).join(" ");
  const neighbourhood = address.neighbourhood || address.suburb || address.residential;
  const city = address.city || address.town || address.village || address.city_district || address.county;
  const location = [street, neighbourhood, city, address.state, address.postcode]
    .filter((part, index, parts) => part && parts.indexOf(part) === index)
    .join(", ");

  if (!location) {
    throw new Error("No readable address was found for your current location. Enter your area manually.");
  }

  return location;
}
