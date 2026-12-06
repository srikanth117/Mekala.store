export async function lookupIndianPinCode(pinCode) {
  if (!/^\d{6}$/.test(pinCode)) {
    throw new Error("Enter a valid 6-digit Indian PIN code.");
  }

  const response = await fetch(`https://api.postalpincode.in/pincode/${encodeURIComponent(pinCode)}`);
  if (!response.ok) {
    throw new Error("The PIN code lookup service is unavailable. Please try again.");
  }

  const result = await response.json();
  const offices = result?.[0]?.Status === "Success" && Array.isArray(result[0].PostOffice)
    ? result[0].PostOffice
    : [];
  const locations = offices
    .map((office) => ({
      name: typeof office.Name === "string" ? office.Name.trim() : "",
      district: typeof office.District === "string" ? office.District.trim() : "",
      state: typeof office.State === "string" ? office.State.trim() : "",
      pinCode: typeof office.Pincode === "string" ? office.Pincode.trim() : "",
    }))
    .filter((office) => office.name && office.district && office.state && office.pinCode);

  if (locations.length === 0) {
    throw new Error("No postal locations were found for that PIN. Check the code and try again.");
  }

  return locations;
}
