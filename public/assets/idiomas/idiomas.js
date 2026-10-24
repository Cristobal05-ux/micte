/* Presentación ES/EN/FR. No modifica productos, importes, stock ni solicitudes de pago. */
(() => {
  "use strict";
  const KEY = "micte.idioma.v1";
  const languages = ["es", "en", "fr"];
  const dictionary = window.MICTE_TRADUCCIONES || {};
  const originalText = new WeakMap();
  const originalAttributes = new WeakMap();
  const products = new Map();
  const attrs = ["aria-label", "title", "placeholder", "alt", "aria-roledescription"];
  const ignored = 'script,style,svg,template,noscript,code,textarea,[translate="no"],[data-idioma-select]';
  let language = readLanguage();
  let changing = false;
  let ready = false;
  let scheduled = false;
  const pendingRoots = new Set();

  function readLanguage() {
    try {
      const value = localStorage.getItem(KEY);
      return languages.includes(value) ? value : "es";
    } catch { return "es"; }
  }
  const normalize = value => String(value).replace(/\s+/g, " ").trim();
  const choose = (en, fr) => language === "fr" ? fr : en;
  function t(source) {
    if (language === "es" || typeof source !== "string") return source;
    const key = normalize(source);
    const entry = dictionary[key];
    let translated = entry?.[language];
    if (!translated) {
      let m;
      if ((m = key.match(/^Página (\d+) de (\d+)$/))) {
        translated = choose(`Page ${m[1]} of ${m[2]}`, `Page ${m[1]} sur ${m[2]}`);
      } else if ((m = key.match(/^(\d+) de (\d+)$/))) {
        translated = choose(`${m[1]} of ${m[2]}`, `${m[1]} sur ${m[2]}`);
      } else if ((m = key.match(/^Mostrando (\d+)–(\d+) de (\d+) piezas?$/))) {
        translated = choose(`Showing ${m[1]}–${m[2]} of ${m[3]} ${m[3] === "1" ? "piece" : "pieces"}`, `Affichage de ${m[1]} à ${m[2]} sur ${m[3]} ${m[3] === "1" ? "pièce" : "pièces"}`);
      } else if ((m = key.match(/^Abrir bolsa: (\d+) piezas?$/))) {
        translated = choose(`Open bag: ${m[1]} ${m[1] === "1" ? "piece" : "pieces"}`, `Ouvrir le panier : ${m[1]} ${m[1] === "1" ? "pièce" : "pièces"}`);
      } else if ((m = key.match(/^Cantidad: (\d+)$/))) {
        translated = choose(`Quantity: ${m[1]}`, `Quantité : ${m[1]}`);
      } else if ((m = key.match(/^Ver detalles de (.+)$/))) {
        translated = choose(`View details of ${m[1]}`, `Voir les détails de ${m[1]}`);
      } else if ((m = key.match(/^Agregar (.+) a la bolsa$/))) {
        translated = choose(`Add ${m[1]} to bag`, `Ajouter ${m[1]} au panier`);
      } else if ((m = key.match(/^Eliminar (.+) de la bolsa$/))) {
        translated = choose(`Remove ${m[1]} from bag`, `Retirer ${m[1]} du panier`);
      } else if ((m = key.match(/^Restar una unidad de (.+)$/))) {
        translated = choose(`Remove one unit of ${m[1]}`, `Retirer une unité de ${m[1]}`);
      } else if ((m = key.match(/^Agregar una unidad de (.+)$/))) {
        translated = choose(`Add one unit of ${m[1]}`, `Ajouter une unité de ${m[1]}`);
      } else if ((m = key.match(/^Ampliar imagen de (.+)$/))) {
        translated = choose(`Enlarge image of ${m[1]}`, `Agrandir l’image de ${m[1]}`);
      } else if ((m = key.match(/^(.+) se agregó a tu bolsa\.$/))) {
        translated = choose(`${m[1]} was added to your bag.`, `${m[1]} a été ajouté à votre panier.`);
      } else if ((m = key.match(/^Mostrar imagen (\d+)$/))) {
        translated = choose(`Show image ${m[1]}`, `Afficher l’image ${m[1]}`);
      } else if ((m = key.match(/^Catrina artesanal (\d+)$/))) {
        translated = choose(`Handcrafted Catrina ${m[1]}`, `Catrina artisanale ${m[1]}`);
      } else if (/^(Alto|Ancho|Prof\.) /.test(key)) {
        translated = key.replace(/Alto /g, choose("Height ", "Hauteur ")).replace(/Ancho /g, choose("Width ", "Largeur ")).replace(/Prof\. /g, choose("Depth ", "Profondeur "));
      } else if (key.endsWith(" / pieza")) {
        // Solo se traduce la unidad. Se conserva exactamente el importe en CAD.
        translated = key.slice(0, -8) + choose(" / piece", " / pièce");
      } else {
        const warning = " El navegador no permite guardar la bolsa; se conservará solo en esta página.";
        if (key.endsWith(warning)) translated = t(key.slice(0, -warning.length)) + " " + t(warning.trim());
      }
    }
    return translated ? (source.match(/^\s*/)?.[0] || "") + translated + (source.match(/\s*$/)?.[0] || "") : source;
  }

  function textNode(node) {
    if (!node.parentElement || node.parentElement.closest(ignored)) return;
    const current = node.nodeValue;
    let record = originalText.get(node);
    if (!record || current !== record.last) record = { source: current };
    const next = t(record.source);
    record.last = next;
    originalText.set(node, record);
    if (current !== next) node.nodeValue = next;
  }
  function attributes(element) {
    if (element.closest(ignored)) return;
    let records = originalAttributes.get(element);
    if (!records) { records = {}; originalAttributes.set(element, records); }
    const names = element.matches('meta[name="description"]') ? [...attrs, "content"] : attrs;
    for (const name of names) {
      if (!element.hasAttribute(name)) continue;
      const current = element.getAttribute(name);
      let record = records[name];
      if (!record || current !== record.last) record = { source: current };
      const next = t(record.source);
      record.last = next;
      records[name] = record;
      if (current !== next) element.setAttribute(name, next);
    }
  }
  function translateRoot(root) {
    if (!root.isConnected) return;
    if (root.nodeType === Node.TEXT_NODE) { textNode(root); return; }
    if (root.nodeType !== Node.ELEMENT_NODE || root.closest(ignored)) return;
    attributes(root);
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        return node.nodeType === Node.ELEMENT_NODE && node.matches(ignored)
          ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      }
    });
    let node;
    while ((node = walker.nextNode())) {
      if (node.nodeType === Node.TEXT_NODE) textNode(node);
      else attributes(node);
    }
  }

  // Traducciones opcionales por ID. Solo los cinco campos de texto son elegibles.
  // La API sigue siendo la fuente exclusiva de importes, moneda y disponibilidad.
  function productText(p, field) {
    const api = p.translations?.[language]?.[field] ?? p[`${field}_${language}`];
    const local = window.MICTE_PRODUCTOS_IDIOMAS?.[String(p.id)]?.[language]?.[field];
    const candidate = language === "es" ? p[field] : api || local || p[field];
    return typeof candidate === "string" ? candidate : "";
  }
  function put(node, value, attribute) {
    if (!node || !value) return;
    if (attribute) {
      if (node.getAttribute(attribute) !== value) node.setAttribute(attribute, value);
    } else {
      node.setAttribute("translate", "no");
      if (node.textContent !== value) node.textContent = value;
    }
  }
  function productViews() {
    for (const card of document.querySelectorAll(".producto")) {
      const button = card.querySelector("[data-producto-id]");
      const p = products.get(button?.dataset.productoId);
      if (!p) continue;
      const name = productText(p, "name");
      put(button, name);
      put(button, t(`Ver detalles de ${name}`), "aria-label");
      put(card.querySelector("[data-bolsa-agregar]"), t(`Agregar ${name} a la bolsa`), "aria-label");
      const img = card.querySelector("img");
      if (!card.querySelector(".is-respaldo")) put(img, productText(p, "alt_text") || name, "alt");
    }
    const detail = document.querySelector(".pieza-dialogo");
    const p = products.get(detail?.dataset.productoId);
    if (p) {
      put(detail.querySelector("#detalle-nombre"), productText(p, "name"));
      put(detail.querySelector("#detalle-descripcion"), productText(p, "description"));
      put(detail.querySelector("#detalle-material"), productText(p, "material"));
      put(detail.querySelector("#detalle-elaboracion"), productText(p, "crafting_time"));
      put(detail.querySelector(".detalle-ampliar"), t(`Ampliar imagen de ${productText(p, "name")}`), "aria-label");
    }
    const featured = document.querySelector("#catrina-destacada");
    const f = products.get(featured?.dataset.productoId);
    if (f) {
      put(featured.querySelector("[data-destacada-nombre]"), productText(f, "name"));
      put(featured.querySelector("[data-destacada-descripcion]"), productText(f, "description") || t("Pieza artesanal de Capula, Michoacán."));
      put(featured.querySelector("[data-destacada-imagen]"), productText(f, "alt_text") || productText(f, "name"), "alt");
    }
    for (const row of document.querySelectorAll(".mb-item")) {
      const p = products.get(row.querySelector("[data-id]")?.dataset.id);
      if (!p) continue;
      const name = productText(p, "name");
      put(row.querySelector("h3"), name);
      put(row.querySelector("img"), productText(p, "alt_text") || name, "alt");
      for (const [action, label] of [["plus", `Agregar una unidad de ${name}`], ["minus", `Restar una unidad de ${name}`], ["remove", `Eliminar ${name} de la bolsa`]]) {
        put(row.querySelector(`[data-action="${action}"]`), t(label), "aria-label");
      }
    }
  }

  const observer = new MutationObserver(records => {
    for (const record of records) {
      if (record.type === "childList") record.addedNodes.forEach(node => pendingRoots.add(node));
      else pendingRoots.add(record.target);
    }
    schedule();
  });
  const observation = { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...attrs, "content", "data-producto-id"] };
  function flush(all = false) {
    if (!ready) return;
    // Recoger cambios pendientes antes de desconectar evita perder un render concurrente.
    for (const record of observer.takeRecords()) {
      if (record.type === "childList") record.addedNodes.forEach(node => pendingRoots.add(node));
      else pendingRoots.add(record.target);
    }
    observer.disconnect();
    try {
      if (all) translateRoot(document.documentElement);
      else for (const root of pendingRoots) translateRoot(root);
      productViews();
      document.documentElement.lang = language;
      document.querySelectorAll("[data-idioma-select]").forEach(select => {
        select.value = language;
        select.setAttribute("aria-label", choose("Language", "Langue"));
        if (language === "es") select.setAttribute("aria-label", "Idioma");
      });
    } finally {
      pendingRoots.clear();
      observer.observe(document.documentElement, observation);
    }
  }
  function schedule() {
    if (!ready || scheduled) return;
    scheduled = true;
    queueMicrotask(() => { scheduled = false; flush(); });
  }
  function apply(next) {
    language = next;
    try { localStorage.setItem(KEY, next); } catch { /* Sigue funcionando durante esta visita. */ }
    flush(true);
    document.dispatchEvent(new CustomEvent("micte:idioma", { detail: { language: next } }));
    window.dispatchEvent(new Event("resize"));
  }
  async function change(next) {
    if (!languages.includes(next) || next === language || changing) return;
    changing = true;
    try {
      if (typeof window.micteTransicion === "function") await window.micteTransicion(() => apply(next));
      else apply(next);
    } finally {
      changing = false;
      document.querySelectorAll("[data-idioma-select]").forEach(select => { select.value = language; });
    }
  }
  window.MicteIdiomas = {
    t,
    get language() { return language; },
    change,
    registerProducts(list) {
      if (!Array.isArray(list)) return;
      list.forEach(p => { if (p?.id != null) products.set(String(p.id), p); });
      schedule();
    }
  };
  document.addEventListener("micte:productos", event => window.MicteIdiomas.registerProducts(event.detail));
  document.addEventListener("change", event => {
    if (event.target.matches("[data-idioma-select]")) change(event.target.value);
  });
  window.addEventListener("storage", event => {
    if (event.key === KEY && !changing) apply(readLanguage());
  });
  window.addEventListener("pageshow", event => { if (event.persisted) apply(readLanguage()); });
  function init() { ready = true; flush(true); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else {
    // Los demás scripts defer deben poder localizar sus controles originales primero.
    document.addEventListener("DOMContentLoaded", init, { once: true });
    if (document.readyState === "complete") init();
  }
})();
