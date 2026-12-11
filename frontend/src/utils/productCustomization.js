function parseWeightInGrams(weight) {
  const match = /^(\d+(?:\.\d+)?)\s*(kg|g)$/i.exec(String(weight || "").trim());
  if (!match) return 500;
  const amount = Number(match[1]);
  return Math.round(amount * (match[2].toLowerCase() === "kg" ? 1000 : 1));
}

export function formatWeight(grams) {
  return grams >= 1000
    ? `${Number((grams / 1000).toFixed(2))} kg`
    : `${grams} g`;
}

export function getProductWeightInGrams(product) {
  return parseWeightInGrams(product.weight);
}

export function getPricePerKilogram(product, price = product.price) {
  return Math.round(((price * 1000) / getProductWeightInGrams(product)) * 100) / 100;
}

export function getPriceForWeight(product, weightGrams, price = product.price) {
  return Math.round(((price * weightGrams) / getProductWeightInGrams(product)) * 100) / 100;
}

export function buildCustomizedProduct(product, customization) {
  const baseWeight = getProductWeightInGrams(product);
  const selectedWeight = customization.weightGrams;
  const hasCustomization = selectedWeight !== baseWeight
    || customization.trimming.length > 0
    || customization.extraClean
    || customization.instructions.trim().length > 0;
  const customizationData = hasCustomization
    ? {
      weightGrams: selectedWeight,
      trimming: customization.trimming,
      extraClean: customization.extraClean,
      instructions: customization.instructions.trim(),
    }
    : null;
  const signature = JSON.stringify(customizationData);
  let hash = 2166136261;
  for (let index = 0; index < signature.length; index += 1) {
    hash ^= signature.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  const price = getPriceForWeight(product, selectedWeight);

  return {
    ...product,
    id: hasCustomization ? `${product.id}__${(hash >>> 0).toString(36)}` : product.id,
    baseProductId: product.id,
    weight: formatWeight(selectedWeight),
    price,
    originalPrice: product.originalPrice
      ? Math.round(((product.originalPrice * selectedWeight) / baseWeight) * 100) / 100
      : undefined,
    customization: customizationData,
  };
}

export function describeCustomization(customization) {
  if (!customization) return "";
  const trimming = Array.isArray(customization.trimming)
    ? customization.trimming.filter((choice) => typeof choice === "string").join(", ")
    : "";
  return [
    trimming,
    customization.extraClean ? "Extra clean" : "",
    typeof customization.instructions === "string" ? customization.instructions : "",
  ].filter(Boolean).join(" · ");
}
