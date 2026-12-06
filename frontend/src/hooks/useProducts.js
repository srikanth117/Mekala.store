import { useEffect, useState } from "react";
import {
  getProductCatalogErrorMessage,
  getProducts,
  products as defaultProducts,
} from "../services/productService.js";

export function useProducts() {
  const [products, setProducts] = useState(defaultProducts);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getProducts()
      .then((catalog) => {
        if (active) setProducts(catalog);
      })
      .catch((loadError) => {
        if (active) setError(getProductCatalogErrorMessage(loadError));
      });
    return () => {
      active = false;
    };
  }, []);

  return { products, error };
}
