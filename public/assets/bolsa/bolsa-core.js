/* Cálculos compartidos: centavos enteros. Sin precios ni stock en localStorage. */
((root) => {
  "use strict";
  const MAX_UNITS = 1000000;
  function readItems(value) {
    if (!value || value.version !== 1 || !Array.isArray(value.items)) return [];
    const seen = new Set();
    return value.items.filter(item => {
      if (!item || typeof item.id !== "string" || !item.id || seen.has(item.id) ||
          !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > MAX_UNITS) return false;
      seen.add(item.id);
      return true;
    }).slice(0, 500).map(({ id, quantity }) => ({ id, quantity }));
  }
  function productsFromAPI(data) {
    if (data?.success !== true || !Array.isArray(data.products)) throw new Error("Respuesta de productos no válida");
    const products = new Map();
    for (const p of data.products) {
      if (typeof p.id !== "string" || !p.id || products.has(p.id) ||
          typeof p.name !== "string" || !p.name.trim() ||
          !Number.isSafeInteger(p.stock) || p.stock < 0 ||
          !Number.isSafeInteger(p.price_cents) || p.price_cents < 0 ||
          p.currency !== "CAD") throw new Error("Producto con datos no válidos para la bolsa CAD");
      products.set(p.id, { ...p });
    }
    return products;
  }
  function reconcile(items, products) {
    let units = 0;
    let totalCents = 0;
    const lines = items.map(item => {
      const product = products.get(item.id);
      const active = product && product.is_active !== 0 && product.is_active !== false;
      const available = active && product.stock > 0;
      const quantity = available ? item.quantity : 0;
      const subtotal = quantity ? quantity * product.price_cents : 0;
      units += quantity;
      totalCents += subtotal;
      if (!Number.isSafeInteger(totalCents)) throw new Error("El total excede el límite permitido");
      return { id: item.id, product, quantity, subtotal, requested: item.quantity };
    });
    return { lines, units, totalCents };
  }
  const api = { readItems, productsFromAPI, reconcile };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MicteBolsaCore = Object.freeze(api);
})(globalThis);
