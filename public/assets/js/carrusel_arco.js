(() => {
  "use strict";
  const galeria = document.querySelector("[data-galeria-arco]");
  if (!galeria || galeria.dataset.arcoInicializado) return;
  const ventana = galeria.querySelector(".arco-ventana");
  const pista = galeria.querySelector(".arco-pista");
  if (!ventana || !pista) return;
  const originales = [...pista.querySelectorAll(".arco-foto:not([data-copia-arco])")];
  if (!originales.length) return;
  galeria.dataset.arcoInicializado = "true";

  const ANTICIPACION_PX = 1200; // Empieza a cargar antes de llegar al carrusel.
  const SUAVIDAD_MS = 110;     // Menor = respuesta más directa; mayor = más suave.
  const RECORRIDO = 1;        // Conserva el recorrido del carrusel original.
  const ESPERA_MAXIMA_MS = 12000;
  const reducirMovimiento = matchMedia("(prefers-reduced-motion: reduce)");
  const limitar = (v, min, max) => Math.min(max, Math.max(min, v));
  let validas = [], fotos = [];
  let ancho = 0, fotoAncho = 0, fotoAlto = 0, radio = 0, paso = 0, limiteVisible = 0;
  let frame = null, ultimoTiempo = 0, avanceActual = null;
  let activo = false, listas = false, cargando = false, iniciada = false;
  let generacion = 0, temporizadorResize = null;

  const estado = document.createElement("div");
  estado.className = "arco-estado";
  const mensaje = document.createElement("p");
  mensaje.setAttribute("role", "status");
  const reintentar = document.createElement("button");
  reintentar.type = "button";
  reintentar.className = "arco-reintentar";
  reintentar.textContent = "Volver a intentar";
  reintentar.hidden = true;
  estado.append(mensaje, reintentar);
  ventana.append(estado);

  function detener() {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    ultimoTiempo = 0;
  }

  function medir() {
    ancho = ventana.clientWidth;
    const estilo = getComputedStyle(validas[0] || originales[0]);
    fotoAncho = parseFloat(estilo.width);
    fotoAlto = parseFloat(estilo.height);
    if (!ancho || !fotoAncho || !fotoAlto) return false;
    const separacion = parseFloat(getComputedStyle(pista).columnGap) || 24;
    radio = Math.max(ancho * 1.6, fotoAncho * 4);
    paso = (fotoAncho + separacion) / radio;
    limiteVisible = Math.ceil(ancho / (fotoAncho + separacion) / 2) + 2;
    const limite = Math.min(0.9, (ancho / 2 + fotoAncho / 2) / radio);
    const caida = radio * (1 - Math.sqrt(1 - limite * limite)) + fotoAncho / 2 * limite;
    galeria.style.setProperty("--arco-alto", `${Math.ceil(fotoAlto + caida + 48)}px`);
    return true;
  }

  function objetivo() {
    const rect = ventana.getBoundingClientRect();
    return limitar((innerHeight - rect.top) / (innerHeight + rect.height), 0, 1)
      * validas.length * RECORRIDO;
  }

  function colocar(avance) {
    const total = fotos.length;
    fotos.forEach((foto, indice) => {
      const posicion = ((indice + avance + total / 2) % total + total) % total - total / 2;
      const visible = Math.abs(posicion) <= limiteVisible;
      foto.classList.toggle("is-en-arco", visible);
      // No transforma ni promueve a GPU todas las fotos de una colección larga.
      if (!visible) return;
      const angulo = posicion * paso;
      const x = ancho / 2 + Math.sin(angulo) * radio;
      const y = 24 + fotoAlto / 2 + radio * (1 - Math.cos(angulo));
      foto.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%) rotate(${angulo}rad)`;
    });
  }

  function dibujar(tiempo) {
    frame = null;
    if (!activo || document.hidden || !listas || reducirMovimiento.matches || !fotos.length) return;
    // Una lectura de geometría antes de todas las escrituras.
    const destino = objetivo();
    const delta = ultimoTiempo ? Math.min(tiempo - ultimoTiempo, 64) : 16.7;
    ultimoTiempo = tiempo;
    if (avanceActual === null) avanceActual = destino;
    avanceActual += (destino - avanceActual) * (1 - Math.exp(-delta / SUAVIDAD_MS));
    const terminada = Math.abs(destino - avanceActual) < 0.001;
    if (terminada) avanceActual = destino;
    colocar(avanceActual);
    if (!terminada) frame = requestAnimationFrame(dibujar);
    else ultimoTiempo = 0;
  }

  function solicitarDibujo() {
    if (frame === null && activo && listas && !document.hidden && !reducirMovimiento.matches) {
      frame = requestAnimationFrame(dibujar);
    }
  }

  function cargarFoto(foto, repetir = false) {
    return new Promise((resolve, reject) => {
      let terminada = false, decodificando = false;
      const finalizar = error => {
        if (terminada) return;
        terminada = true;
        clearTimeout(timeout);
        foto.removeEventListener("load", decodificar);
        foto.removeEventListener("error", fallo);
        if (error) reject(error); else resolve(foto);
      };
      const fallo = () => finalizar(new Error("No se pudo cargar una foto del carrusel"));
      const decodificar = async () => {
        if (terminada || decodificando) return;
        if (!foto.naturalWidth) { fallo(); return; }
        decodificando = true;
        try {
          if (typeof foto.decode === "function") await foto.decode();
          finalizar();
        } catch (error) { finalizar(error); }
      };
      const timeout = setTimeout(fallo, ESPERA_MAXIMA_MS);
      foto.addEventListener("load", decodificar);
      foto.addEventListener("error", fallo);
      foto.decoding = "async";
      foto.fetchPriority = activo ? "auto" : "low";
      foto.loading = "eager";
      if (repetir && !foto.naturalWidth) foto.src = foto.getAttribute("src") || "";
      if (foto.complete) {
        if (foto.naturalWidth) decodificar();
        else if (!repetir) fallo();
      }
    });
  }

  async function preparar() {
    const turno = ++generacion;
    detener();
    if (!medir() || !listas) return;
    if (reducirMovimiento.matches) {
      pista.querySelectorAll("[data-copia-arco]").forEach(foto => foto.remove());
      validas.forEach(foto => {
        foto.style.removeProperty("transform");
        foto.classList.remove("is-en-arco");
      });
      fotos = validas;
      galeria.classList.remove("is-arco", "is-cargando");
      ventana.setAttribute("tabindex", "0");
      estado.hidden = true;
      return;
    }

    const necesarias = Math.ceil(ancho / (paso * radio)) + 4;
    const cantidad = Math.ceil(Math.max(necesarias, validas.length) / validas.length) * validas.length;
    const copias = [];
    for (let i = validas.length; i < cantidad; i++) {
      const copia = validas[i % validas.length].cloneNode(true);
      copia.dataset.copiaArco = "";
      copia.removeAttribute("id");
      copia.alt = "";
      copia.setAttribute("aria-hidden", "true");
      copia.classList.remove("is-en-arco");
      copias.push(copia);
    }
    // Las copias también se preparan antes de insertarlas en la galería visible.
    const resultados = await Promise.allSettled(copias.map(foto => cargarFoto(foto)));
    if (turno !== generacion) return;
    pista.querySelectorAll("[data-copia-arco]").forEach(foto => foto.remove());
    const copiasListas = resultados.filter(r => r.status === "fulfilled").map(r => r.value);
    pista.append(...copiasListas);
    fotos = [...validas, ...copiasListas];
    galeria.classList.add("is-arco");
    ventana.removeAttribute("tabindex");
    avanceActual = objetivo();
    colocar(avanceActual);
    galeria.classList.remove("is-cargando");
    estado.hidden = true;
    solicitarDibujo();
  }

  async function iniciarCarga(repetir = false) {
    if (cargando || (iniciada && !repetir)) return;
    iniciada = true;
    cargando = true;
    galeria.setAttribute("aria-busy", "true");
    mensaje.textContent = "Preparando la colección…";
    reintentar.hidden = true;
    const resultados = await Promise.allSettled(originales.map(foto => cargarFoto(foto, repetir)));
    validas = [];
    resultados.forEach((resultado, indice) => {
      const correcta = resultado.status === "fulfilled";
      originales[indice].hidden = !correcta;
      if (correcta) validas.push(originales[indice]);
    });
    cargando = false;
    listas = validas.length > 0;
    galeria.setAttribute("aria-busy", "false");
    if (!listas) {
      mensaje.textContent = "No pudimos cargar las fotografías.";
      reintentar.hidden = false;
      return;
    }
    preparar();
  }

  function cambiarVisibilidad(visible) {
    activo = visible;
    galeria.classList.toggle("arco-activo", visible && !document.hidden);
    if (visible) {
      originales.forEach(foto => { foto.fetchPriority = "auto"; });
      avanceActual = null;
      iniciarCarga();
      solicitarDibujo();
    } else detener();
  }

  galeria.classList.add("is-cargando");
  mensaje.textContent = "Preparando la colección…";
  medir(); // Reserva la altura aunque aún no hayan llegado las imágenes.
  reintentar.addEventListener("click", () => iniciarCarga(true));
  window.addEventListener("scroll", solicitarDibujo, { passive: true });
  window.addEventListener("resize", () => {
    solicitarDibujo();
    clearTimeout(temporizadorResize);
    temporizadorResize = setTimeout(() => {
      if (ventana.clientWidth !== ancho) preparar();
    }, 120);
  }, { passive: true });
  window.addEventListener("pageshow", () => {
    if (listas && ventana.clientWidth !== ancho) preparar();
    else solicitarDibujo();
  });
  reducirMovimiento.addEventListener("change", preparar);
  document.addEventListener("visibilitychange", () => {
    galeria.classList.toggle("arco-activo", activo && !document.hidden);
    if (document.hidden) detener(); else { avanceActual = null; solicitarDibujo(); }
  });
  if ("ResizeObserver" in window) {
    new ResizeObserver(() => {
      if (ventana.clientWidth === ancho) return;
      clearTimeout(temporizadorResize);
      temporizadorResize = setTimeout(preparar, 120);
    }).observe(ventana);
  }
  if ("IntersectionObserver" in window) {
    const precarga = new IntersectionObserver(entries => {
      if (entries.some(entrada => entrada.isIntersecting)) {
        precarga.disconnect();
        iniciarCarga();
      }
    }, { rootMargin: `${ANTICIPACION_PX}px 0px` });
    precarga.observe(galeria);
    new IntersectionObserver(entries => cambiarVisibilidad(entries[0].isIntersecting))
      .observe(ventana);
  } else {
    cambiarVisibilidad(true);
  }
})();