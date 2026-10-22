(() => {
  const slogan = document.querySelector(".slogan-reveal");
  if (!slogan) return;

  const reducirMovimiento = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;

  if (reducirMovimiento || !("IntersectionObserver" in window)) {
    return;
  }

  slogan.classList.add("is-ready");

  const observer = new IntersectionObserver(
    (entradas) => {
      for (const entrada of entradas) {
        if (!entrada.isIntersecting) continue;

        // Separa el estado inicial del comienzo de la transición.
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            slogan.classList.add("is-visible");
          });
        });

        observer.unobserve(slogan);
      }
    },
    {
      threshold: 0.2,
      rootMargin: "0px 0px -10% 0px"
    }
  );

  observer.observe(slogan);
})();