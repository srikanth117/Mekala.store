import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { formatPrice } from "../utils/formatPrice.js";
import {
  buildCustomizedProduct,
  formatWeight,
  getPriceForWeight,
  getPricePerKilogram,
  getProductWeightInGrams,
} from "../utils/productCustomization.js";
import "../styles/ProductCustomizationModal.css";

const weightChoices = [250, 500, 1000, 1500, 2000];
const trimmingChoices = ["No fat trim", "Extra fat trim"];

function formatCompactWeight(grams) {
  return formatWeight(grams).replace(" ", "");
}

export default function ProductCustomizationModal({ product, onClose, onAdd, initialWeightGrams }) {
  const baseWeight = getProductWeightInGrams(product);
  const startingWeight = Number.isSafeInteger(initialWeightGrams)
    && initialWeightGrams >= 100
    && initialWeightGrams <= 10000
    ? initialWeightGrams
    : baseWeight;
  const [selectedWeight, setSelectedWeight] = useState(startingWeight);
  const [customWeight, setCustomWeight] = useState(startingWeight);
  const [isCustomWeight, setIsCustomWeight] = useState(false);
  const [trimming, setTrimming] = useState([]);
  const [extraClean, setExtraClean] = useState(false);
  const [instructions, setInstructions] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [addError, setAddError] = useState("");
  const activeWeight = isCustomWeight ? Number(customWeight) : selectedWeight;
  const price = useMemo(
    () => getPriceForWeight(product, activeWeight),
    [product, activeWeight],
  );
  const unitPrice = getPricePerKilogram(product);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  function toggleTrimming(choice) {
    setTrimming((current) => current.includes(choice)
      ? current.filter((entry) => entry !== choice)
      : current.length < 2 ? [...current, choice] : current);
  }

  async function handleAdd() {
    if (!Number.isSafeInteger(activeWeight) || activeWeight < 100 || activeWeight > 10000) {
      setAddError("Choose a weight between 100 g and 10 kg.");
      return;
    }
    setIsAdding(true);
    setAddError("");
    const added = await onAdd(buildCustomizedProduct(product, {
      weightGrams: activeWeight,
      trimming,
      extraClean,
      instructions,
    }));
    setIsAdding(false);
    if (added) onClose();
    else setAddError("Could not add this cut. Please check the basket message and try again.");
  }

  return createPortal(
    <div
      className="product-customization-backdrop"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section
        aria-labelledby="product-customization-title"
        aria-modal="true"
        className="product-customization-panel"
        role="dialog"
      >
        <button className="product-customization-close" onClick={onClose} type="button" aria-label="Close customization">
          ×
        </button>
        <div className="product-customization-header">
          <img className="product-customization-image" src={product.image} alt="" />
          <div>
            <h2 className="product-customization-title" id="product-customization-title">{product.name}</h2>
            <p>{formatPrice(unitPrice)}/kg</p>
          </div>
        </div>

        <div className="product-customization-body">
          <section aria-labelledby="weight-choice-title">
            <h3 id="weight-choice-title">Select weight</h3>
            <div className="customization-weight-grid">
              {weightChoices.map((grams) => (
                <button
                  aria-pressed={!isCustomWeight && selectedWeight === grams}
                  className={!isCustomWeight && selectedWeight === grams ? "is-selected" : ""}
                  key={grams}
                  onClick={() => { setSelectedWeight(grams); setIsCustomWeight(false); }}
                  type="button"
                >
                  {formatCompactWeight(grams)}
                </button>
              ))}
              <button
                aria-pressed={isCustomWeight}
                className={isCustomWeight ? "is-selected" : ""}
                onClick={() => setIsCustomWeight(true)}
                type="button"
              >
                Custom
              </button>
            </div>
            {isCustomWeight && (
              <label className="customization-custom-weight">
                Custom weight (grams)
                <input
                  max="10000"
                  min="100"
                  onChange={(event) => setCustomWeight(Number(event.target.value))}
                  step="50"
                  type="number"
                  value={customWeight}
                />
              </label>
            )}
          </section>

          <div className="customization-price-line">
            <span>{formatCompactWeight(activeWeight)} of {product.name}</span>
            <strong>{formatPrice(price)}</strong>
          </div>

          <section className="customization-options" aria-labelledby="customization-options-title">
            <div className="customization-options-heading">
              <h3 id="customization-options-title">Customize (optional)</h3>
              <span>Select up to 2</span>
            </div>
            <div className="customization-trimming">
              {trimmingChoices.map((choice) => (
                <button
                  aria-pressed={trimming.includes(choice)}
                  className={trimming.includes(choice) ? "is-selected" : ""}
                  key={choice}
                  onClick={() => toggleTrimming(choice)}
                  type="button"
                >
                  {choice}
                </button>
              ))}
            </div>
            <label className="customization-clean-option">
              <input checked={extraClean} onChange={(event) => setExtraClean(event.target.checked)} type="checkbox" />
              <span>Extra clean</span>
            </label>
            <label className="customization-instructions">
              <textarea
                maxLength="150"
                onChange={(event) => setInstructions(event.target.value)}
                placeholder="Any other instructions?"
                rows="3"
                value={instructions}
              />
              <span>{instructions.length} / 150 characters</span>
            </label>
          </section>
          {addError && <p className="customization-error" role="alert">{addError}</p>}
        </div>

        <div className="product-customization-footer">
          <button className="button button-primary" disabled={isAdding} onClick={handleAdd} type="button">
            {isAdding ? "Adding..." : `Add to bag · ${formatPrice(price)}`}
          </button>
        </div>
      </section>
    </div>,
    document.body,
  );
}
