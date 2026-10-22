/* Micté: una monarca SVG decorativa. Sin librerías, servicios ni peticiones. */
(() => {
  'use strict';

  const OPTIONS = {
    hostSelector: '.hero-background', // Selector del contenedor que activa la animación.
    firstDelay: 450,       // Espera antes de iniciar la primera entrada.
    minDuration: 12000,    // Duración mínima del vuelo.
    maxDuration: 16000,    // Duración máxima del vuelo.
    minPause: 6000,        // Pausa mínima entre vuelos.
    maxPause: 10000,       // Pausa máxima entre vuelos.
    size: 126             // Ancho de la mariposa, en píxeles.
  };

  function init() {
    const host = document.querySelector(OPTIONS.hostSelector);
    if (!host || document.querySelector('.micte-monarch-stage') ||
        !Element.prototype.animate || !window.IntersectionObserver) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const mobile = window.matchMedia('(max-width: 700px)');
    const stage = document.createElement('div');
    stage.className = 'micte-monarch-stage';
    stage.setAttribute('aria-hidden', 'true');
    // Directamente en body: ningún overflow de .hero recorta el vuelo.
    host.append(stage);
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'micte-monarch-toggle';
    toggle.textContent = 'Pausar mariposa';
    toggle.hidden = true;
    host.append(toggle);

    let visible = false;
    let timer = null;
    let flight = null;
    let butterfly = null;
    let paused = false;
    let lastRoute = -1;

    const canFly = () => visible && !document.hidden &&
      !reducedMotion.matches && !mobile.matches && !paused;
    const randomPause = () => OPTIONS.minPause +
      Math.random() * (OPTIONS.maxPause - OPTIONS.minPause);

    function stop() {
      window.clearTimeout(timer);
      timer = null;
      const previousFlight = flight;
      flight = null;
      if (previousFlight) previousFlight.cancel();
      if (butterfly) butterfly.remove();
      butterfly = null;
    }

    function schedule(delay = randomPause()) {
      window.clearTimeout(timer);
      timer = null;
      if (canFly() && !flight) {
        timer = window.setTimeout(() => { timer = null; fly(); }, delay);
      }
    }

    function sync() {
      toggle.hidden = !visible || reducedMotion.matches || mobile.matches;
      if (!canFly()) stop();
      else if (!flight && timer === null) schedule(OPTIONS.firstDelay);
    }

    toggle.addEventListener('click', () => {
      paused = !paused;
      toggle.textContent = paused ? 'Reanudar mariposa' : 'Pausar mariposa';
      sync();
    });

    // Interpolación suave entre puntos; las curvas comparten tangente.
    function catmull(p0, p1, p2, p3, t) {
      const axis = (key) => .5 * ((2*p1[key]) + (-p0[key]+p2[key])*t +
        (2*p0[key]-5*p1[key]+4*p2[key]-p3[key])*t*t +
        (-p0[key]+3*p1[key]-3*p2[key]+p3[key])*t*t*t);
      return { x: axis('x'), y: axis('y') };
    }

    function makeFrames() {
      const w = stage.clientWidth;
      const h = stage.clientHeight;
      if (w < 240 || h < 240) return null;
      const routes = [
        [[-.2,.75],[.15,.6],[.32,.18],[.55,.32],[.78,.8],[.92,.4],[1.2,.18]],
        [[1.2,.25],[.82,.36],[.62,.82],[.34,.65],[.12,.25],[.5,.12],[.78,.48],[1.2,.8]],
        [[.2,1.2],[.22,.8],[.5,.6],[.85,.3],[.6,.1],[.22,.34],[.45,.7],[.85,.85],[1.2,.65]],
        [[1.2,.8],[.8,.65],[.55,.15],[.25,.35],[.1,.7],[.4,.85],[.65,.55],[.78,-.2]]
      ];
      // Selección sin repetir consecutivamente la misma ruta base.
      const routeIndex = lastRoute < 0 ? Math.floor(Math.random()*routes.length)
        : (lastRoute + 1 + Math.floor(Math.random()*(routes.length-1))) % routes.length;
      lastRoute = routeIndex;
      const flipX = Math.random() < .5;
      const flipY = Math.random() < .5;
      const padding = Math.min(OPTIONS.size * .85, w*.2, h*.2);
      const coordinate = (n, length) => n < 0 ? -OPTIONS.size
        : n > 1 ? length+OPTIONS.size : padding + n*(length-2*padding);
      const points = routes[routeIndex].map(([x,y], index, route) => {
        if (index > 0 && index < route.length-1) {
          x += (Math.random()-.5)*.04;
          y += (Math.random()-.5)*.04;
        }
        return { x: coordinate(flipX ? 1-x : x, w), y: coordinate(flipY ? 1-y : y, h) };
      });
      const point = (t) => {
        const position = t * (points.length-1);
        const segment = Math.min(Math.floor(position), points.length-2);
        return catmull(points[Math.max(0,segment-1)], points[segment],
          points[segment+1], points[Math.min(points.length-1,segment+2)], position-segment);
      };
      const samples = [];
      let distance = 0;
      for (let i=0; i<=320; i++) {
        const p=point(i/320);
        if (i) distance += Math.hypot(p.x-samples[i-1].x,p.y-samples[i-1].y);
        samples.push({ ...p, distance });
      }
      const frames = [];
      let previousAngle = null;
      // Offsets según la distancia para evitar paradas en los cambios de tramo.
      for (let i = 0; i < samples.length; i++) {
        const p = samples[i];
        const t = p.distance / distance;
        const before = samples[Math.max(0, i-1)];
        const after = samples[Math.min(samples.length-1, i+1)];
        let angle = Math.atan2(after.y - before.y, after.x - before.x) * 180 / Math.PI + 90;
        if (previousAngle !== null) {
          while (angle - previousAngle > 180) angle -= 360;
          while (angle - previousAngle < -180) angle += 360;
        }
        previousAngle = angle;
        const bob = Math.sin(t * Math.PI * 12) * 4;
        const scale = .88 + Math.sin(t * Math.PI) * .12;
        frames.push({
          offset: t,
          transform: `translate3d(${p.x - OPTIONS.size/2}px, ${p.y - OPTIONS.size*100/120/2 + bob}px, 0) rotate(${angle}deg) scale(${scale})`,
          opacity: Math.min(1, t * 30, (1-t) * 30)
        });
      }
      return frames;
    }

    // Ilustración vectorial original: naranja, venas oscuras y borde punteado.
    // Es una monarca estilizada vista desde arriba, no un modelo 3D realista.
    function drawing() {
      const wing = `
        <path d="M59 42C49 25 28 5 13 4C4 4 8 28 14 43C21 57 39 60 59 53Z" fill="#1b1713"/>
        <path d="M55 42C43 25 27 11 16 10C13 11 15 29 21 40C28 48 40 52 55 49Z" fill="#e58928"/>
        <path d="M57 53C43 46 21 47 17 60C12 76 28 91 41 87C51 84 56 68 58 57Z" fill="#1b1713"/>
        <path d="M53 56C40 51 25 54 24 64C24 75 31 82 39 81C47 79 51 66 53 56Z" fill="#d87920"/>
        <g stroke="#261a13" stroke-width="1.8" fill="none" stroke-linecap="round">
          <path d="M56 46 18 11M48 39 27 15M42 33 19 27M50 43 23 39M45 45 32 48M53 56 26 62M53 56 34 79M53 56 43 75M34 59 33 70"/>
          <path d="M19 27 28 27 27 15M23 39 35 37 32 48"/>
        </g>
        <g fill="#f7e9c7">
          <ellipse cx="12" cy="13" rx="1.5" ry="2.4"/>
          <ellipse cx="13" cy="22" rx="1.5" ry="2.2"/>
          <ellipse cx="16" cy="32" rx="1.5" ry="2.2"/>
          <ellipse cx="20" cy="43" rx="1.5" ry="2" transform="rotate(-35 20 43)"/>
          <circle cx="28" cy="49" r="1.5"/><circle cx="37" cy="53" r="1.5"/>
          <circle cx="21" cy="62" r="1.5"/><circle cx="22" cy="71" r="1.5"/>
          <circle cx="27" cy="79" r="1.6"/><circle cx="35" cy="84" r="1.6"/>
          <circle cx="44" cy="81" r="1.5"/><circle cx="49" cy="73" r="1.3"/>
        </g>`;
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 100" aria-hidden="true" focusable="false">
        <g class="micte-monarch__wing">${wing}</g>
        <g class="micte-monarch__wing micte-monarch__wing--right"><g transform="translate(120 0) scale(-1 1)">${wing}</g></g>
        <path d="M58 36C54 27 52 24 49 23M62 36C66 27 68 24 71 23" stroke="#201b16" stroke-width="1.5" stroke-linecap="round" fill="none"/>
        <ellipse cx="60" cy="56" rx="3" ry="18" fill="#171511"/>
        <ellipse cx="60" cy="42" rx="4" ry="8" fill="#211c16"/>
        <circle cx="60" cy="34" r="3.7" fill="#171511"/>
        <path d="M59 44v20" stroke="#d9b083" stroke-width="1" opacity=".65"/>
      </svg>`;
    }

    function fly() {
      if (!canFly() || flight) return;
      const frames = makeFrames();
      if (!frames) { schedule(); return; }
      butterfly = document.createElement('div');
      butterfly.className = 'micte-monarch';
      butterfly.style.width = `${OPTIONS.size}px`;
      butterfly.style.height = `${OPTIONS.size * 100 / 120}px`;
      butterfly.innerHTML = drawing();
      stage.append(butterfly);
      const active = butterfly.animate(frames, {
        duration: OPTIONS.minDuration + Math.random()*(OPTIONS.maxDuration-OPTIONS.minDuration),
        easing: 'linear',
        fill: 'both'
      });
      flight = active;
      active.finished.then(() => {
        if (flight !== active) return;
        stop();
        schedule();
      }).catch(() => { /* Cancelar al salir de la portada es intencional. */ });
    }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= .25;
      sync();
    }, { threshold: [0, .25] });
    observer.observe(host);
    document.addEventListener('visibilitychange', sync);
    reducedMotion.addEventListener('change', sync);
    mobile.addEventListener('change', sync);
    window.addEventListener('resize', () => { stop(); schedule(OPTIONS.firstDelay); }, { passive: true });
    window.addEventListener('pagehide', stop);
    window.addEventListener('pageshow', sync);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();