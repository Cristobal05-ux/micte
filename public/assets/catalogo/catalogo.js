/* CATÁLOGO MICTÉ
   La configuración visual se obtiene de catalogo.json.
   Los productos se obtienen desde Cloudflare D1 mediante /api/products.
*/
(() => {
  "use strict";
  const FUENTE_CONFIG = "./assets/catalogo/catalogo.json";
  const FUENTE_PRODUCTOS = "/api/products";
  const IMAGEN_RESPALDO = "./assets/catalogo/recursos/catrina-muestra.webp";
  const PRODUCTOS_POR_PAGINA = 16;
  const CLAVE_BOLSA = "micte.bolsa.v1";
  const CLAVE_AVISO_CHECKOUT = "micte.checkout.aviso.v1";
  const $ = selector => document.querySelector(selector);
  const lista = $("#productos");
  const plantilla = $("#producto-template");
  const busqueda = $("#buscar");
  const orden = $("#orden");
  const disponibles = $("#solo-disponibles");
  const paginacion = $(".catalogo-paginacion");
  const paginaAnterior = $("[data-pagina-anterior]");
  const paginaSiguiente = $("[data-pagina-siguiente]");
  const dialogo = $(".pieza-dialogo");
  const reducirMovimiento = matchMedia("(prefers-reduced-motion: reduce)");
  
  // Repite la entrada únicamente al volver a entrar en pantalla.
  const observadorProductos = "IntersectionObserver" in window
    ? new IntersectionObserver(entries => {
        for (const entrada of entries) {
          if (entrada.isIntersecting && entrada.intersectionRatio >= 0.12) {
            entrada.target.classList.add("producto-visible");
          } else if (!entrada.isIntersecting) {
            entrada.target.classList.remove("producto-visible");
          }
        }
      }, { threshold: [0, 0.12] })
    : null;

  function activarAnimacionScroll() {
    observadorProductos?.disconnect();
    for (const tarjeta of lista.querySelectorAll(".producto")) {
      tarjeta.classList.remove("revelar-scroll", "producto-visible");
      if (!reducirMovimiento.matches && observadorProductos) {
        tarjeta.classList.add("revelar-scroll");
        observadorProductos.observe(tarjeta);
      }
    }
  }

  reducirMovimiento.addEventListener("change", activarAnimacionScroll);
  let productos = [];
  let porId = new Map();
  let formatoPrecio;
  let destruirBanner = () => {};
  let ultimoBoton = null;
  let paginaActual = 1;
  let totalPaginas = 0;

  /* =========================================================
     REGRESO DESDE STRIPE CHECKOUT
     ========================================================= */

  function crearAvisoCheckout(tipo, titulo, mensaje) {
    const anterior = document.querySelector(".checkout-aviso");
    anterior?.remove();

    const aviso = document.createElement("section");
    aviso.className = `checkout-aviso checkout-aviso--${tipo}`;
    aviso.setAttribute("role", tipo === "error" ? "alert" : "status");
    aviso.setAttribute("aria-live", tipo === "error" ? "assertive" : "polite");

    const contenido = document.createElement("div");
    contenido.className = "checkout-aviso-contenido";

    const texto = document.createElement("div");

    const encabezado = document.createElement("p");
    encabezado.className = "checkout-aviso-titulo";
    encabezado.textContent = titulo;

    const descripcion = document.createElement("p");
    descripcion.className = "checkout-aviso-texto";
    descripcion.textContent = mensaje;

    const cerrar = document.createElement("button");
    cerrar.className = "checkout-aviso-cerrar";
    cerrar.type = "button";
    cerrar.setAttribute("aria-label", "Cerrar aviso");
    cerrar.textContent = "×";
    cerrar.addEventListener("click", () => aviso.remove());

    texto.append(encabezado, descripcion);
    contenido.append(texto, cerrar);
    aviso.append(contenido);

    const destino = document.querySelector("#coleccion") || document.body;
    destino.prepend(aviso);

    return aviso;
  }

  function limpiarParametrosCheckout() {
    const url = new URL(window.location.href);
    url.searchParams.delete("checkout");
    url.searchParams.delete("session_id");
    window.history.replaceState(null, "", url.href);
  }

  function guardarAvisoCompraExitosa() {
    try {
      sessionStorage.setItem(
        CLAVE_AVISO_CHECKOUT,
        JSON.stringify({
          tipo: "success",
          titulo: "Compra realizada con éxito",
          mensaje: "Gracias por elegir una pieza Micté. Tu pago fue confirmado y tu pedido quedó registrado."
        })
      );
    } catch {
      // El mensaje es complementario; la confirmación del pago no depende de sessionStorage.
    }
  }

  function mostrarAvisoGuardado() {
    let aviso = null;

    try {
      const guardado = sessionStorage.getItem(CLAVE_AVISO_CHECKOUT);
      sessionStorage.removeItem(CLAVE_AVISO_CHECKOUT);

      if (guardado) {
        aviso = JSON.parse(guardado);
      }
    } catch {
      return;
    }

    if (
      aviso &&
      typeof aviso.titulo === "string" &&
      typeof aviso.mensaje === "string"
    ) {
      crearAvisoCheckout(
        aviso.tipo === "success" ? "success" : "info",
        aviso.titulo,
        aviso.mensaje
      );
    }
  }

  function vaciarBolsaConfirmada() {
    try {
      localStorage.removeItem(CLAVE_BOLSA);
    } catch {
      // El servidor ya confirmó el pago. Si localStorage falla, la compra sigue siendo válida.
    }
  }

  function recargarSinParametrosCheckout() {
    const url = new URL(window.location.href);
    url.searchParams.delete("checkout");
    url.searchParams.delete("session_id");
    window.location.replace(url.href);
  }

  async function procesarRetornoCheckout() {
    mostrarAvisoGuardado();

    const url = new URL(window.location.href);
    const estadoCheckout = url.searchParams.get("checkout");

    if (!estadoCheckout) return;

    if (estadoCheckout === "cancelled") {
      limpiarParametrosCheckout();
      crearAvisoCheckout(
        "info",
        "Pago no completado",
        "No se realizó ningún cargo. Tu selección permanece en la bolsa para que puedas continuar cuando quieras."
      );
      return;
    }

    const sessionId = String(url.searchParams.get("session_id") || "").trim();

    if (estadoCheckout !== "success" || !sessionId) {
      limpiarParametrosCheckout();
      return;
    }

    const aviso = crearAvisoCheckout(
      "loading",
      "Confirmando tu compra…",
      "Estamos verificando el pago de forma segura con Stripe."
    );

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);

    try {
      const respuesta = await fetch(
        `/api/checkout/session?session_id=${encodeURIComponent(sessionId)}`,
        {
          method: "GET",
          cache: "no-store",
          headers: { Accept: "application/json" },
          signal: controller.signal
        }
      );

      let datos;

      try {
        datos = await respuesta.json();
      } catch {
        throw new Error("El servidor devolvió una respuesta de pago inválida.");
      }

      if (!respuesta.ok || datos?.success !== true) {
        throw new Error(datos?.error || "No se pudo verificar el pago.");
      }

      if (datos.paid !== true) {
        aviso.remove();
        crearAvisoCheckout(
          "warning",
          "Pago pendiente de confirmación",
          "Stripe todavía no confirma el pago. Tu bolsa se conserva y puedes recargar esta página para volver a verificarlo."
        );
        return;
      }

      vaciarBolsaConfirmada();
      guardarAvisoCompraExitosa();
      recargarSinParametrosCheckout();

    } catch (error) {
      aviso.remove();

      const mensaje = error?.name === "AbortError"
        ? "La verificación tardó demasiado. Tu bolsa se conserva; recarga esta página para intentarlo nuevamente."
        : "No pudimos confirmar el pago en este momento. Tu bolsa se conserva; recarga esta página para volver a verificarlo.";

      crearAvisoCheckout(
        "error",
        "No pudimos verificar tu compra",
        mensaje
      );

      console.error(
        "No se pudo verificar el Checkout de Stripe:",
        error
      );
    } finally {
      clearTimeout(timer);
    }
  }

  const normalizar = texto => String(texto).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es").trim();
  const precio = producto => formatoPrecio.format(producto.precioCentavos / 100);
  const estado = producto => producto.disponibilidad === "disponible" ? "Disponible" : "Agotada";
  const numeroOpcional = valor => {
    if (valor === null || valor === undefined || valor === "") {
      return null;
    }

    const numero = Number(valor);

    return Number.isFinite(numero)
      ? numero
      : null;
  };

  const numeroVisible = valor =>
    new Intl.NumberFormat("es-MX", {
      maximumFractionDigits: 2
    }).format(valor);

  function obtenerDimensiones(producto) {
    const partes = [];

    if (producto.altoCm !== null) {
      partes.push(`Alto ${numeroVisible(producto.altoCm)} cm`);
    }

    if (producto.anchoCm !== null) {
      partes.push(`Ancho ${numeroVisible(producto.anchoCm)} cm`);
    }

    if (producto.profundidadCm !== null) {
      partes.push(
        `Prof. ${numeroVisible(producto.profundidadCm)} cm`
      );
    }

    return partes.join(" · ");
  }

  function mostrarDato(filaSelector, valorSelector, valor) {
    const fila = $(filaSelector);
    const destino = $(valorSelector);

    if (!fila || !destino) return;

    const texto =
      valor === null || valor === undefined
        ? ""
        : String(valor).trim();

    fila.hidden = !texto;

    if (texto) {
      destino.textContent = texto;
    }
  }
  const rutaSegura = ruta => {
    if (typeof ruta !== "string" || !ruta.trim()) return "";
    try {
      const url = new URL(ruta, document.baseURI);
      return ["http:", "https:"].includes(url.protocol) ? url.href : "";
    } catch { return ""; }
  };

  function cargarFoto(img, producto, contenedor, etiqueta) {
    let respaldoUsado = false;
    img.hidden = false;
    img.alt = producto.imagenAlt || producto.nombre;
    img.style.objectPosition = producto.posicionImagen || "center";
    img.onerror = () => {
      if (respaldoUsado) {
        img.hidden = true;
        if (etiqueta) etiqueta.textContent = "Fotografía próximamente";
        return;
      }
      respaldoUsado = true;
      contenedor.classList.add("is-respaldo");
      img.alt = "Imagen de muestra; fotografía de esta pieza pendiente";
      if (etiqueta) {
        etiqueta.textContent = "Imagen de muestra";
        etiqueta.hidden = false;
      }
      img.src = IMAGEN_RESPALDO;
    };
    contenedor.classList.remove("is-respaldo");
    if (etiqueta) etiqueta.hidden = true;
    const ruta = rutaSegura(producto.imagen);
    if (ruta) img.src = ruta;
    else img.onerror();
  }

  function mostrarProductos() {
    const consulta = normalizar(busqueda.value);
    const filtrados = productos.filter(p =>
      normalizar(p.nombre).includes(consulta) &&
      (!disponibles.checked || p.disponibilidad === "disponible")
    );
    if (orden.value === "precio-asc") filtrados.sort((a, b) => a.precioCentavos - b.precioCentavos);
    if (orden.value === "precio-desc") filtrados.sort((a, b) => b.precioCentavos - a.precioCentavos);
    if (orden.value === "nombre") filtrados.sort((a, b) => a.nombre.localeCompare(b.nombre, "es", { numeric: true }));

    // Primero se filtra y ordena toda la colección; después se elige la página.
    totalPaginas = Math.ceil(filtrados.length / PRODUCTOS_POR_PAGINA);
    paginaActual = Math.max(1, Math.min(paginaActual, totalPaginas || 1));
    const inicio = (paginaActual - 1) * PRODUCTOS_POR_PAGINA;
    const visibles = filtrados.slice(inicio, inicio + PRODUCTOS_POR_PAGINA);
    const fragmento = document.createDocumentFragment();
    for (const [indice, producto] of visibles.entries()) {
      const nodo = plantilla.content.cloneNode(true);
      const tarjeta = nodo.querySelector(".producto");
      tarjeta.style.setProperty("--entrada-espera", `${(indice % 4) * 65}ms`);
      tarjeta.classList.toggle("is-agotada", producto.disponibilidad === "agotada");
      const detalle = nodo.querySelector(".producto-detalle");

      detalle.textContent = producto.nombre;
      detalle.dataset.productoId = producto.id;
      detalle.setAttribute(
        "aria-label",
        `Ver detalles de ${producto.nombre}`
      );

      nodo.querySelector("[data-disponibilidad]").textContent =
        estado(producto);

      nodo.querySelector(".producto-precio").textContent =
        precio(producto);

      // La numeración no cambia al ordenar: pertenece a la selección original.
      nodo.querySelector(".producto-numero").textContent =
        String(productos.indexOf(producto) + 1).padStart(2, "0");

      const boton = nodo.querySelector(".producto-ver");

      boton.dataset.bolsaAgregar = producto.id;
      boton.disabled =
        !window.MicteBolsa.canAdd(producto.id);

      boton.setAttribute(
        "aria-label",
        `Agregar ${producto.nombre} a la bolsa`
      );
      cargarFoto(nodo.querySelector("img"), producto, nodo.querySelector(".producto-foto"), nodo.querySelector(".foto-respaldo"));
      fragmento.append(nodo);
    }
    lista.replaceChildren(fragmento);
    activarAnimacionScroll();
    lista.setAttribute("aria-busy", "false");
    const cantidad = filtrados.length;
    $("#resultado").textContent = cantidad
      ? `Mostrando ${inicio + 1}–${inicio + visibles.length} de ${cantidad} ${cantidad === 1 ? "pieza" : "piezas"}`
      : "No hay piezas que coincidan con tu búsqueda";
    paginacion.hidden = totalPaginas <= 1;
    $("#pagina-estado").textContent = `Página ${paginaActual} de ${totalPaginas || 1}`;
    paginaAnterior.disabled = paginaActual <= 1;
    paginaSiguiente.disabled = paginaActual >= totalPaginas;
    $(".catalogo-vacio").hidden = filtrados.length !== 0;
    $(".borrar-busqueda").hidden = !busqueda.value;
  }

  function reiniciarPagina() {
    paginaActual = 1;
    mostrarProductos();
  }

  function cambiarPagina(desplazamiento) {
    const siguiente = paginaActual + desplazamiento;
    if (siguiente < 1 || siguiente > totalPaginas) return;
    paginaActual = siguiente;
    mostrarProductos();
    // El foco acompaña a los productos nuevos, también al navegar con teclado.
    lista.focus({ preventScroll: true });
    lista.scrollIntoView({ behavior: reducirMovimiento.matches ? "instant" : "smooth", block: "start" });
  }

  paginaAnterior.addEventListener("click", () => cambiarPagina(-1));
  paginaSiguiente.addEventListener("click", () => cambiarPagina(1));

  function abrirDetalle(producto, boton) {
    ultimoBoton = boton;
    dialogo.dataset.productoId = producto.id;

    $("#detalle-nombre").textContent =
      producto.nombre;

    $("#detalle-precio").textContent =
      precio(producto);

    $("#detalle-disponibilidad").textContent =
      estado(producto);

    $("#detalle-descripcion").textContent =
      producto.descripcion || "";

    mostrarDato(
      "#detalle-material-fila",
      "#detalle-material",
      producto.material
    );

    mostrarDato(
      "#detalle-dimensiones-fila",
      "#detalle-dimensiones",
      obtenerDimensiones(producto)
    );

    mostrarDato(
      "#detalle-peso-fila",
      "#detalle-peso",
      producto.pesoKg !== null
        ? `${numeroVisible(producto.pesoKg)} kg`
        : ""
    );

    mostrarDato(
      "#detalle-elaboracion-fila",
      "#detalle-elaboracion",
      producto.tiempoElaboracion
    );

    const imagen = $("#detalle-imagen");

    cargarFoto(
      imagen,
      producto,
      $(".detalle-foto")
    );

    $(".detalle-ampliar").setAttribute(
      "aria-label",
      `Ampliar imagen de ${producto.nombre}`
    );

    dialogo.showModal();

    document.body.classList.add(
      "dialogo-abierto"
    );
  }

  lista.addEventListener("click", event => {
    const agregar = event.target.closest("[data-bolsa-agregar]");

    if (agregar) {
      window.MicteBolsa.add(
        agregar.dataset.bolsaAgregar
      );
      return;
    }

    const boton = event.target.closest(
      "[data-producto-id]"
    );

    if (
      boton &&
      porId.has(boton.dataset.productoId)
    ) {
      abrirDetalle(
        porId.get(boton.dataset.productoId),
        boton
      );
    }
  });

  // Abrir la ficha de un producto desde la bolsa.
  document.addEventListener("micte:abrir-detalle", event => {
    const id = String(event.detail?.id || "");
    const producto = porId.get(id);

    if (!producto || dialogo.open) return;

    abrirDetalle(producto, null);
  });

  let cerrandoDetalle = false;

  async function cerrarDetalle() {
    if (!dialogo.open || cerrandoDetalle) return;
    
    if ($(".imagen-dialogo")?.open) {
      $(".imagen-dialogo").close();
    }
    cerrandoDetalle = true;

    if (!reducirMovimiento.matches) {
      // Evita saltos si se cierra antes de terminar la apertura.
      const estilo = getComputedStyle(dialogo);
      dialogo.style.setProperty("--salida-opacidad", estilo.opacity);
      dialogo.style.setProperty("--salida-transformacion", estilo.transform);
      dialogo.style.setProperty("--salida-fondo", getComputedStyle(dialogo, "::backdrop").opacity);
      dialogo.classList.add("is-closing");

      const salida = dialogo.getAnimations().filter(
        animacion => animacion.animationName === "micte-detalle-salir"
      );
      await Promise.allSettled(salida.map(animacion => animacion.finished));
    }

    if (dialogo.open) dialogo.close();
  }

  $(".detalle-cerrar").addEventListener("click", cerrarDetalle);
  $("[data-seguir]").addEventListener("click", cerrarDetalle);

  const dialogoImagen = $(".imagen-dialogo");
  const imagenAmpliada = $("#imagen-ampliada");
  const botonAmpliar = $(".detalle-ampliar");

  function abrirImagenAmpliada() {
    const imagenDetalle = $("#detalle-imagen");

    if (
      imagenDetalle.hidden ||
      !imagenDetalle.src
    ) {
      return;
    }

    imagenAmpliada.src =
      imagenDetalle.currentSrc ||
      imagenDetalle.src;

    imagenAmpliada.alt =
      imagenDetalle.alt;

    dialogoImagen.showModal();
  }

  function cerrarImagenAmpliada() {
    if (dialogoImagen.open) {
      dialogoImagen.close();
    }
  }

  botonAmpliar.addEventListener(
    "click",
    abrirImagenAmpliada
  );

  $(".imagen-ampliada-cerrar")
    .addEventListener(
      "click",
      cerrarImagenAmpliada
    );

  dialogoImagen.addEventListener(
    "cancel",
    event => {
      event.preventDefault();
      cerrarImagenAmpliada();
    }
  );

  dialogoImagen.addEventListener(
    "click",
    event => {
      const rect =
        dialogoImagen.getBoundingClientRect();

      const fuera =
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom;

      if (
        event.target === dialogoImagen &&
        fuera
      ) {
        cerrarImagenAmpliada();
      }
    }
  );

  dialogo.addEventListener("cancel", event => {
    event.preventDefault();
    cerrarDetalle();
  });

  dialogo.addEventListener("click", event => {
    const r = dialogo.getBoundingClientRect();
    const fuera = event.clientX < r.left || event.clientX > r.right ||
                  event.clientY < r.top || event.clientY > r.bottom;
    if (event.target === dialogo && fuera) cerrarDetalle();
  });

  dialogo.addEventListener("close", () => {
    document.body.classList.remove("dialogo-abierto");
    dialogo.classList.remove("is-closing");
    cerrandoDetalle = false;
    ultimoBoton?.focus({ preventScroll: true });
  });
  $(".catalogo-herramientas").addEventListener("submit", event => event.preventDefault());
  busqueda.addEventListener("input", reiniciarPagina);
  orden.addEventListener("change", reiniciarPagina);
  disponibles.addEventListener("change", reiniciarPagina);
  $(".borrar-busqueda").addEventListener("click", () => { busqueda.value = ""; reiniciarPagina(); busqueda.focus(); });
  $("[data-restablecer]").addEventListener("click", () => {
    busqueda.value = ""; disponibles.checked = false; orden.value = "coleccion";
    reiniciarPagina(); busqueda.focus();
  });

  function iniciarBanner(datos) {
    const banner = $(".banner");
    const pista = $("#banner-pista");
    const puntos = $(".banner-puntos");
    const controlPausa = $("[data-banner-pausa]");
    const abortador = new AbortController();
    const listener = { signal: abortador.signal };
    const diapositivas = [];
    const botones = [];
    const banners = Array.isArray(datos.banners) ? datos.banners : [];
    if (!banners.length) return () => {};
    let actual = 0, temporizador = null;
    let pausado = reducirMovimiento.matches, visible = true, cursorDentro = false;
    const intervalo = Math.max(4000, Number(datos.intervaloBanner) || 4000);
    pista.replaceChildren(); puntos.replaceChildren();

    banners.forEach((dato, indice) => {
      const slide = document.createElement("div");
      slide.className = "banner-diapositiva";
      slide.setAttribute("role", "group");
      slide.setAttribute("aria-roledescription", "diapositiva");
      slide.setAttribute("aria-label", `${indice + 1} de ${banners.length}`);
      const respaldo = document.createElement("div");
      respaldo.className = "banner-respaldo";
      const titulo = document.createElement("p");
      titulo.className = indice === 0 ? "banner-marca" : "banner-titulo";
      titulo.textContent = dato.titulo || "Micté";
      const subtitulo = document.createElement("p");
      subtitulo.className = "banner-subtitulo";
      subtitulo.textContent = dato.subtitulo || "Arte mexicano que cuenta historias.";
      respaldo.append(titulo, subtitulo);
      slide.append(respaldo);
      if (indice === 0 && rutaSegura(datos.logo)) {
        const logo = new Image();
        logo.className = "banner-logo"; logo.alt = "Micté"; logo.hidden = true;
        logo.onload = () => { logo.hidden = false; titulo.hidden = true; };
        logo.onerror = () => logo.remove();
        respaldo.prepend(logo); logo.src = rutaSegura(datos.logo);
      }
      const ruta = rutaSegura(dato.imagen);
      if (ruta) {
        const img = new Image();
        img.className = "banner-imagen"; img.alt = dato.alt || "Micté";
        img.style.objectPosition = dato.posicion || "center";
        img.hidden = true; img.decoding = "async";
        img.onload = () => { img.hidden = false; respaldo.hidden = true; };
        img.onerror = () => img.remove();
        slide.append(img); img.src = ruta;
      }
      pista.append(slide); diapositivas.push(slide);
      const boton = document.createElement("button");
      boton.type = "button"; boton.setAttribute("aria-label", `Mostrar imagen ${indice + 1}`);
      boton.addEventListener("click", () => { mostrar(indice); programar(); }, listener);
      puntos.append(boton); botones.push(boton);
    });

    function mostrar(indice) {
      actual = (indice + diapositivas.length) % diapositivas.length;
      diapositivas.forEach((slide, i) => {
        slide.classList.toggle("is-active", i === actual);
        slide.setAttribute("aria-hidden", String(i !== actual));
        botones[i].setAttribute("aria-current", String(i === actual));
      });
    }
    function programar() {
      clearTimeout(temporizador);
      if (pausado || document.hidden || !visible || cursorDentro || banner.matches(":focus-within") || diapositivas.length < 2) return;
      temporizador = setTimeout(() => { mostrar(actual + 1); programar(); }, intervalo);
    }
    function actualizarPausa() {
      controlPausa.setAttribute("aria-label", pausado ? "Reproducir presentación" : "Pausar presentación");
      controlPausa.title = pausado ? "Reproducir" : "Pausar";
      const path = controlPausa.querySelector("path");
      path.setAttribute("d", pausado ? "m9 5 10 7-10 7Z" : "M9 6v12M15 6v12");
      programar();
    }
    controlPausa.addEventListener("click", () => { pausado = !pausado; actualizarPausa(); }, listener);
    $("[data-banner-anterior]").addEventListener("click", () => { mostrar(actual - 1); programar(); }, listener);
    $("[data-banner-siguiente]").addEventListener("click", () => { mostrar(actual + 1); programar(); }, listener);
    banner.addEventListener("pointerenter", event => { if (event.pointerType === "mouse") { cursorDentro = true; programar(); } }, listener);
    banner.addEventListener("pointerleave", () => { cursorDentro = false; programar(); }, listener);
    banner.addEventListener("focusin", programar, listener);
    banner.addEventListener("focusout", () => setTimeout(programar, 0), listener);
    document.addEventListener("visibilitychange", programar, listener);
    reducirMovimiento.addEventListener("change", () => { pausado = reducirMovimiento.matches; actualizarPausa(); }, listener);
    let observador;
    if ("IntersectionObserver" in window) {
      observador = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; programar(); });
      observador.observe(banner);
    }
    $(".banner-controles").hidden = diapositivas.length < 2;
    mostrar(0); actualizarPausa();
    return () => { clearTimeout(temporizador); abortador.abort(); observador?.disconnect(); };
  }

  function validarDatos(datos) {
    if (!datos || !Array.isArray(datos.productos)) throw new Error("Falta la lista productos");
    const ids = new Set();
    for (const p of datos.productos) {
      if (typeof p.id !== "string" || !p.id.trim() || ids.has(p.id)) throw new Error("Cada producto necesita un id único");
      if (typeof p.nombre !== "string" || !p.nombre.trim()) throw new Error("Falta el nombre de una pieza");
      if (!Number.isSafeInteger(p.precioCentavos) || p.precioCentavos < 0) throw new Error("El precio debe estar expresado en centavos enteros");
      if (!["disponible", "agotada"].includes(p.disponibilidad)) throw new Error("Disponibilidad no válida");
      ids.add(p.id);
    }
    return datos;
  }

  async function cargarCatalogo() {
    lista.setAttribute("aria-busy", "true");
    $(".catalogo-error").hidden = true;
    $(".catalogo-vacio").hidden = true;
    paginacion.hidden = true;
    totalPaginas = 0;

    $("#resultado").textContent = "Cargando la colección…";
    $("[data-reintentar]").disabled = true;

    try {
      const [respuestaConfig, respuestaProductos] = await Promise.all([
        fetch(FUENTE_CONFIG, {
          cache: "no-cache",
          headers: { Accept: "application/json" }
        }),

        fetch(FUENTE_PRODUCTOS, {
          cache: "no-cache",
          headers: { Accept: "application/json" }
        })
      ]);

      if (!respuestaConfig.ok) {
        throw new Error(`Error config: HTTP ${respuestaConfig.status}`);
      }

      if (!respuestaProductos.ok) {
        throw new Error(`Error productos: HTTP ${respuestaProductos.status}`);
      }

      const config = await respuestaConfig.json();
      const respuestaAPI = await respuestaProductos.json();

      if (!respuestaAPI.success || !Array.isArray(respuestaAPI.products)) {
        throw new Error("Respuesta de productos no válida");
      }

      window.MicteIdiomas?.registerProducts(respuestaAPI.products);

      const productosD1 = respuestaAPI.products.map(p => ({
        id: p.id,
        stock: p.stock,

        nombre: p.name,
        descripcion: p.description || "",

        imagen: p.image_url || "",
        imagenAlt: p.alt_text || p.name,
        posicionImagen: "center",

        disponibilidad:
          p.stock > 0 ? "disponible" : "agotada",

        precioCentavos: p.price_cents,

        material: p.material || "",
        tiempoElaboracion: p.crafting_time || "",

        pesoKg: numeroOpcional(p.weight_kg),
        altoCm: numeroOpcional(p.height_cm),
        anchoCm: numeroOpcional(p.width_cm),
        profundidadCm: numeroOpcional(p.depth_cm)
      }));

      const datos = validarDatos({
        ...config,
        productos: productosD1
      });

      const moneda =
        respuestaAPI.products[0]?.currency ||
        config.moneda ||
        "CAD";

      formatoPrecio = new Intl.NumberFormat("es-MX", {
        style: "currency",
        currency: moneda,
        currencyDisplay: "code"
      });

      productos = datos.productos;

      porId = new Map(
        productos.map(p => [p.id, p])
      );

      document
        .querySelectorAll("[data-moneda]")
        .forEach(el => el.textContent = moneda);

      destruirBanner();
      destruirBanner = iniciarBanner(config);

      reiniciarPagina();

    } catch (error) {
      lista.replaceChildren();
      lista.setAttribute("aria-busy", "false");

      $(".catalogo-error").hidden = false;
      $("#resultado").textContent =
        "Colección no disponible en este momento";

      console.error(
        "No se pudo cargar el catálogo:",
        error
      );

    } finally {
      $("[data-reintentar]").disabled = false;
    }
  }
  $("[data-reintentar]").addEventListener("click", cargarCatalogo);

  document.addEventListener("micte:bolsa", () => {
    for (
      const boton of
      lista.querySelectorAll("[data-bolsa-agregar]")
    ) {
      boton.disabled =
        !window.MicteBolsa.canAdd(
          boton.dataset.bolsaAgregar
        );
    }
  });

  document.addEventListener("micte:productos", event => {
    if (!Array.isArray(event.detail)) return;

    const actualizados = new Map(
      event.detail.map(p => [p.id, p])
    );

    for (const producto of productos) {
      const actual = actualizados.get(producto.id);

      if (!actual) {
        producto.stock = 0;
        producto.disponibilidad = "agotada";
        continue;
      }

      producto.stock = actual.stock;
      producto.disponibilidad =
        actual.stock > 0 ? "disponible" : "agotada";

      producto.precioCentavos = actual.price_cents;
      producto.nombre = actual.name;
      producto.imagen = actual.image_url || "";
      producto.descripcion = actual.description || "";
      producto.imagenAlt =
        actual.alt_text || actual.name;

      producto.material =
        actual.material || "";

      producto.tiempoElaboracion =
        actual.crafting_time || "";

      producto.pesoKg =
        numeroOpcional(actual.weight_kg);

      producto.altoCm =
        numeroOpcional(actual.height_cm);

      producto.anchoCm =
        numeroOpcional(actual.width_cm);

      producto.profundidadCm =
        numeroOpcional(actual.depth_cm);
    }

    for (const tarjeta of lista.querySelectorAll(".producto")) {
      const detalle = tarjeta.querySelector("[data-producto-id]");

      if (!detalle) continue;

      const producto = porId.get(detalle.dataset.productoId);

      if (!producto) continue;

      tarjeta.querySelector(".producto-precio").textContent =
        precio(producto);

      tarjeta.querySelector("[data-disponibilidad]").textContent =
        estado(producto);

      tarjeta.classList.toggle(
        "is-agotada",
        producto.stock <= 0
      );

      detalle.textContent = producto.nombre;
      detalle.setAttribute(
        "aria-label",
        `Ver detalles de ${producto.nombre}`
      );

      const agregar = tarjeta.querySelector("[data-bolsa-agregar]");

      if (agregar) {
        agregar.disabled =
          !window.MicteBolsa.canAdd(producto.id);

        agregar.setAttribute(
          "aria-label",
          `Agregar ${producto.nombre} a la bolsa`
        );
      }
    }
  });

  procesarRetornoCheckout();
  cargarCatalogo();
})();