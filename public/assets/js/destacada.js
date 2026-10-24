(() => {
  "use strict";

  const seccion = document.querySelector("#catrina-destacada");
  if (!seccion) return;

  const nombre = seccion.querySelector("[data-destacada-nombre]");
  const descripcion = seccion.querySelector("[data-destacada-descripcion]");
  const origen = seccion.querySelector("[data-destacada-origen]");
  const altura = seccion.querySelector("[data-destacada-altura]");
  const imagen = seccion.querySelector("[data-destacada-imagen]");

  function mostrarPieza(producto) {
    seccion.dataset.productoId = producto.id;
    window.MicteIdiomas?.registerProducts([producto]);
    if (nombre) {
      nombre.textContent = producto.name || "";
    }

    if (descripcion) {
      descripcion.textContent =
        producto.description || "Pieza artesanal de Capula, Michoacán.";
    }

    if (origen) {
      origen.textContent = "Capula, Michoacán";
    }

    if (altura) {
      altura.textContent =
        producto.height_cm != null
          ? `${producto.height_cm} cm`
          : "Por definir";
    }

    if (imagen) {
      if (producto.image_url) {
        imagen.src = producto.image_url;
        imagen.alt =
          producto.alt_text ||
          producto.name ||
          "Catrina artesanal destacada";
      } else {
        imagen.removeAttribute("src");
        imagen.alt = "";
      }
    }
  }

  async function cargarDestacada() {
    try {
      const respuesta = await fetch("/api/products", {
        cache: "no-store",
        headers: {
          Accept: "application/json"
        }
      });

      if (!respuesta.ok) {
        throw new Error(`HTTP ${respuesta.status}`);
      }

      const datos = await respuesta.json();

      if (
        datos?.success !== true ||
        !Array.isArray(datos.products)
      ) {
        throw new Error("Respuesta de productos no válida");
      }

      const destacada = datos.products.find(
        producto =>
          Number(producto.is_featured) === 1 &&
          Number(producto.is_active) === 1
      );

      if (!destacada) {
        seccion.hidden = true;
        return;
      }

      seccion.hidden = false;
      mostrarPieza(destacada);
    } catch (error) {
      console.error(
        "No se pudo cargar la Catrina destacada:",
        error
      );

      seccion.hidden = true;
    }
  }

  function prepararAnimacion() {
    if (!("IntersectionObserver" in window)) {
      seccion.classList.add("is-visible");
      return;
    }

    const observador = new IntersectionObserver(
      entradas => {
        for (const entrada of entradas) {
          if (!entrada.isIntersecting) continue;

          entrada.target.classList.add("is-visible");
          observador.unobserve(entrada.target);
        }
      },
      {
        root: null,
        rootMargin: "0px 0px -15% 0px",
        threshold: 0.1
      }
    );

    observador.observe(seccion);
  }

  prepararAnimacion();
  cargarDestacada();
})();