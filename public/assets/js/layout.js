function iniciarHeader() {
  const header = document.querySelector(".header-glass");
  const menuToggle = document.querySelector(".menu-toggle");
  const navigation = document.getElementById("navigation");

  // --------------------------
  // Altura dinámica del header
  // --------------------------
  if (header) {
    const root = document.documentElement;

    const syncHeight = () => {
      root.style.setProperty(
        "--header-height",
        `${header.offsetHeight}px`
      );
    };

    const syncScroll = () => {
      header.classList.toggle(
        "is-scrolled",
        window.scrollY > 24
      );
    };

    syncHeight();
    syncScroll();

    if ("ResizeObserver" in window) {
      new ResizeObserver(syncHeight).observe(header);
    } else {
      window.addEventListener("resize", syncHeight, {
        passive: true
      });
    }

    window.addEventListener("scroll", syncScroll, {
      passive: true
    });

    window.addEventListener("pageshow", syncScroll);
  }


  // --------------------------
  // Menú móvil
  // --------------------------
  if (!menuToggle || !navigation) {
    console.warn("Micté: no se encontró el menú móvil.");
    return;
  }

  menuToggle.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();

    const abierto =
      navigation.classList.toggle("is-open");

    menuToggle.setAttribute(
      "aria-expanded",
      String(abierto)
    );

    const texto = menuToggle.querySelector("span");

    if (texto) {
      texto.textContent = abierto
        ? "Cerrar"
        : "Menú";
    }
  });


  // Cerrar tocando fuera
  document.addEventListener("click", (event) => {
    if (
      navigation.classList.contains("is-open") &&
      !navigation.contains(event.target) &&
      !menuToggle.contains(event.target)
    ) {
      navigation.classList.remove("is-open");
      menuToggle.setAttribute("aria-expanded", "false");

      const texto = menuToggle.querySelector("span");

      if (texto) {
        texto.textContent = "Menú";
      }
    }
  });


  // Cerrar con ESC
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      navigation.classList.remove("is-open");
      menuToggle.setAttribute("aria-expanded", "false");

      const texto = menuToggle.querySelector("span");

      if (texto) {
        texto.textContent = "Menú";
      }
    }
  });
}


// Funciona aunque el script se cargue antes o después del DOM
if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    iniciarHeader
  );
} else {
  iniciarHeader();
}