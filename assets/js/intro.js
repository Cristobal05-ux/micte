(() => {
  const intro = document.getElementById("intro-micte");
  if (!intro) return;

  const clave = "micte-intro-vista";
  const movimientoReducido = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  );

  let yaVista = false;

  try {
    yaVista = sessionStorage.getItem(clave) === "1";
  } catch {
    // La página funciona aunque el navegador bloquee el almacenamiento.
  }

  if (yaVista || movimientoReducido.matches) {
    intro.remove();
    return;
  }

  try {
    sessionStorage.setItem(clave, "1");
  } catch {}

  // Evita que el teclado entre en la página durante la introducción.
  const contenido = [
    ...document.querySelectorAll("main, .header-glass, .skip-link")
  ];
  const estados = contenido.map(elemento => elemento.inert);

  contenido.forEach(elemento => {
    elemento.inert = true;
  });

  document.documentElement.classList.add("intro-abierta");
  intro.classList.add("activa");

  let cerrando = false;

  function cerrarIntro() {
    if (cerrando) return;
    cerrando = true;

    intro.classList.add("saliendo");

    setTimeout(() => {
      const focoEnIntro = intro.contains(document.activeElement);

      contenido.forEach((elemento, indice) => {
        elemento.inert = estados[indice];
      });

      document.documentElement.classList.remove("intro-abierta");
      intro.remove();

      if (focoEnIntro) {
        document.querySelector(".brand")?.focus({
          preventScroll: true
        });
      }
    }, 1150);
  }

  intro.querySelector(".intro-omitir")
    .addEventListener("click", cerrarIntro);

  setTimeout(cerrarIntro, 2600);
})();