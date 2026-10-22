(() => {
  const seccion = document.querySelector("#catrina-destacada");
  if (!seccion) return;

  const pieza = {
    nombre: "Nombre de la catrina",
    descripcion: "Escribe aquí la historia y los detalles de esta pieza.",
    origen: "Capula, Michoacán",
    altura: "Por definir",
    imagen: "./imagenes/Post_8_destacada.webp",
    imagenAlt: "Catrina artesanal destacada"
  };

  function mostrarPieza(datos) {
    const campos = {
      nombre: "[data-destacada-nombre]",
      descripcion: "[data-destacada-descripcion]",
      origen: "[data-destacada-origen]",
      altura: "[data-destacada-altura]"
    };

    for (const [campo, selector] of Object.entries(campos)) {
      const elemento = seccion.querySelector(selector);

      if (elemento) {
        elemento.textContent = datos[campo] ?? "";
      }
    }

    const imagen = seccion.querySelector("[data-destacada-imagen]");
    imagen.src = datos.imagen;
    imagen.alt = datos.imagenAlt || datos.nombre;
  }

  mostrarPieza(pieza);
})();

// Esperar a que el HTML esté listo
document.addEventListener('DOMContentLoaded', () => {
  const seccionDestacada = document.querySelector('.destacada-section');

  if (seccionDestacada) {
    // Configuramos el observador
    const observador = new IntersectionObserver((entradas, observador) => {
      entradas.forEach(entrada => {
        // Si la sección entra en la pantalla
        if (entrada.isIntersecting) {
          // Disparamos la animación
          entrada.target.classList.add('is-visible');
          
          // Dejamos de observar para que la animación solo ocurra la primera vez (mejor rendimiento)
          observador.unobserve(entrada.target);
        }
      });
    }, {
      root: null,
      // Se activa cuando la sección está a un 15% de aparecer desde el fondo
      rootMargin: '0px 0px -15% 0px', 
      threshold: 0.1
    });

    // Iniciar la vigilancia
    observador.observe(seccionDestacada);
  }
});