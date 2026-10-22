(() => {
  "use strict";
  const config = window.MICTE_HISTORIA || {};
  const reducir = window.matchMedia("(prefers-reduced-motion: reduce)");
  const revealNodes = [...document.querySelectorAll("[data-reveal]")];
  let observer;

  // El contenido es visible por defecto. Solo se oculta para animar si existe
  // IntersectionObserver y el visitante permite movimiento.
  function configurarRevelado() {
    observer?.disconnect();
    revealNodes.forEach(el => el.classList.remove("nh-reveal-ready", "is-visible"));
    if (reducir.matches || !("IntersectionObserver" in window)) return;
    observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          if (!config.repetirAnimaciones) observer.unobserve(entry.target);
        } else if (config.repetirAnimaciones &&
          (entry.boundingClientRect.bottom < 0 || entry.boundingClientRect.top >= innerHeight)) {
          entry.target.classList.remove("is-visible");
        }
      });
    }, { threshold: 0, rootMargin: "0px 0px -40px 0px" });
    // Medir primero, escribir después; no ocultar lo que ya se está leyendo.
    const posiciones = revealNodes.map(el => el.getBoundingClientRect().top);
    revealNodes.forEach((el, i) => {
      el.classList.add("nh-reveal-ready");
      if (posiciones[i] < innerHeight - 40) {
        el.classList.add("is-visible");
        if (!config.repetirAnimaciones) return;
      }
      observer.observe(el);
    });
  }
  configurarRevelado();
  reducir.addEventListener("change", configurarRevelado);

  const header = document.querySelector(".nh-header");
  const progreso = document.querySelector(".nh-progress span");
  const capitulos = [...document.querySelectorAll("[data-capitulo]")];
  const enlaces = [...document.querySelectorAll(".nh-chapters a")];
  let frame = null;
  function actualizarLectura() {
    frame = null;
    const y = window.scrollY;
    const recorrido = document.documentElement.scrollHeight - innerHeight;
    const fraccion = recorrido > 0 ? Math.min(1, Math.max(0, y / recorrido)) : 0;
    const limite = Math.min(innerHeight * .4, 280);
    let actual = capitulos[0]?.id;
    const posiciones = capitulos.map(seccion => seccion.getBoundingClientRect().top);
    posiciones.forEach((top, i) => { if (top <= limite) actual = capitulos[i].id; });
    header?.classList.toggle("is-scrolled", y > 12);
    if (progreso) progreso.style.transform = `scaleX(${fraccion})`;
    enlaces.forEach(enlace => {
      if (enlace.hash === `#${actual}`) enlace.setAttribute("aria-current", "location");
      else enlace.removeAttribute("aria-current");
    });
  }
  function solicitarLectura() {
    if (frame === null && !document.hidden) frame = requestAnimationFrame(actualizarLectura);
  }
  window.addEventListener("scroll", solicitarLectura, { passive: true });
  window.addEventListener("resize", solicitarLectura, { passive: true });
  window.addEventListener("pageshow", solicitarLectura);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && frame !== null) { cancelAnimationFrame(frame); frame = null; }
    else solicitarLectura();
  });
  document.fonts?.ready.then(solicitarLectura);
  window.addEventListener("load", solicitarLectura, { once: true });
  solicitarLectura();

  // Los enlaces a créditos abren el detalle antes de navegar hacia él.
  const fuentes = document.getElementById("fuentes");
  document.querySelectorAll('a[href="#fuentes"]').forEach(enlace => {
    enlace.addEventListener("click", () => { if (fuentes) fuentes.open = true; });
  });
  fuentes?.addEventListener("toggle", solicitarLectura);
  if (location.hash === "#fuentes" && fuentes) fuentes.open = true;

  // Datos reales opcionales. La marca tipográfica permanece si el logo falla.
  function rutaImagen(value) {
    if (typeof value !== "string" || !value.trim()) return null;
    try {
      const url = new URL(value.trim(), document.baseURI);
      return ["https:", "http:", "file:"].includes(url.protocol) ? url.href : null;
    } catch { return null; }
  }
  const logo = rutaImagen(config.logo);
  if (logo) document.querySelectorAll("[data-marca]").forEach(marca => {
    const img = new Image();
    img.alt = "Micté";
    img.decoding = "async";
    img.addEventListener("load", () => marca.replaceChildren(img), { once: true });
    img.src = logo;
  });
  const placa = rutaImagen(config.placa);
  const placaContenedor = document.querySelector("[data-placa]");
  if (placa && placaContenedor) {
    const img = new Image();
    img.alt = "Fotografía de la placa que acompaña la catrina";
    img.decoding = "async";
    img.addEventListener("load", () => {
      placaContenedor.replaceChildren(img);
      placaContenedor.hidden = false;
      solicitarLectura();
    }, { once: true });
    img.src = placa;
  }
  const correo = typeof config.correo === "string" ? config.correo.trim() : "";
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) {
    const enlace = document.querySelector("[data-correo]");
    enlace.textContent = correo;
    enlace.href = `mailto:${correo}`;
    enlace.hidden = false;
  }
  const telefono = typeof config.telefono === "string" ? config.telefono.replace(/[^\d+]/g, "") : "";
  if (/^\+?\d{7,15}$/.test(telefono)) {
    const enlace = document.querySelector("[data-telefono]");
    enlace.textContent = config.telefonoVisible || config.telefono;
    enlace.href = `tel:${telefono}`;
    enlace.hidden = false;
  }
  let redesVisibles = 0;
  document.querySelectorAll("[data-red]").forEach(enlace => {
    const destino = config.redes?.[enlace.dataset.red];
    if (typeof destino !== "string" || !destino.trim()) return;
    try {
      const url = new URL(destino);
      if (url.protocol !== "https:") return;
      enlace.href = url.href;
      enlace.target = "_blank";
      enlace.rel = "noopener noreferrer";
      enlace.hidden = false;
      redesVisibles++;
    } catch { /* Un dato incompleto no rompe la página. */ }
  });
  if (redesVisibles) document.querySelector(".nh-socials").hidden = false;
  document.querySelectorAll("[data-year]").forEach(el => { el.textContent = String(new Date().getFullYear()); });
})();
