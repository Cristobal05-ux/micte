/* Compartido por Home y catálogo. Cargar con defer después de bolsa-core.js. */
(() => {
  "use strict";

  if (window.MicteBolsa) return;

  const core = window.MicteBolsaCore;
  const KEY = "micte.bolsa.v1";

  const money = new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "CAD",
    currencyDisplay: "code"
  });

  const reduced =
    matchMedia("(prefers-reduced-motion: reduce)");

  let items = read(),
    products = new Map(),
    verified = false,
    pending = null;

  let busy = false,
    checkoutPending = false,
    closing = false,
    opener = null,
    storageFailed = false,
    oldOverflow = "";

  let notice = "",
    signature = "",
    viewSignature = "";

  function read() {
    try {
      return core.readItems(
        JSON.parse(
          localStorage.getItem(KEY)
        )
      );
    } catch {
      return [];
    }
  }

  function save() {
    try {
      localStorage.setItem(
        KEY,
        JSON.stringify({
          version: 1,
          items
        })
      );
    } catch {
      storageFailed = true;
    }
  }

  const drawer =
    document.createElement("dialog");

  drawer.id = "micte-bolsa";
  drawer.className = "mb-drawer";

  drawer.setAttribute(
    "aria-labelledby",
    "mb-title"
  );

  // Solo estructura estática.
  // Los datos de la API se insertan con textContent.
  drawer.innerHTML = `
    <div class="mb-shell">

      <header class="mb-head">
        <div>
          <p class="mb-eyebrow">
            MICTÉ · TU SELECCIÓN
          </p>

          <h2 id="mb-title">
            Tu bolsa
          </h2>
        </div>

        <button
          class="mb-icon"
          type="button"
          data-close
          aria-label="Cerrar bolsa"
          autofocus
        >
          ×
        </button>
      </header>

      <p
        class="mb-status"
        role="status"
        aria-live="polite"
      ></p>

      <div class="mb-scroll">

        <ul
          class="mb-items"
          aria-label="Piezas en tu bolsa"
        ></ul>

        <div class="mb-empty">
          <p>
            Tu próxima historia
            <br>
            comienza con una pieza.
          </p>

          <span>
            Tu bolsa está vacía.
          </span>
        </div>

      </div>

      <footer class="mb-foot">

        <dl>

          <div>
            <dt>Total de piezas</dt>
            <dd data-units>0</dd>
          </div>

          <div>
            <dt>Subtotal</dt>
            <dd data-subtotal>—</dd>
          </div>

          <div class="mb-total">
            <dt>
              Total de la compra
              <small>(CAD)</small>
            </dt>

            <dd data-total>—</dd>
          </div>

        </dl>

        <p class="mb-note">
          Importe de las piezas.
          Envío e impuestos aún no calculados.
          Agregar una pieza no reserva existencias.
        </p>

        <button
          class="mb-retry"
          type="button"
          hidden
        >
          Volver a verificar
        </button>

        <button
          class="mb-checkout"
          type="button"
        >
          <span data-checkout-label>
            Finalizar compra
          </span>

          <span aria-hidden="true">
            →
          </span>
        </button>

        <button
          class="mb-continue"
          type="button"
          data-close
        >
          Seguir explorando

          <span aria-hidden="true">
            ↗
          </span>
        </button>

      </footer>

    </div>
  `;

  document.body.append(drawer);

  const live =
    document.createElement("p");

  live.className = "mb-sr";

  live.setAttribute(
    "role",
    "status"
  );

  live.setAttribute(
    "aria-live",
    "polite"
  );

  document.body.append(live);

  const list =
    drawer.querySelector(
      ".mb-items"
    );

  const checkoutButton =
    drawer.querySelector(
      ".mb-checkout"
    );

  const checkoutLabel =
    drawer.querySelector(
      "[data-checkout-label]"
    );

  const buttons = [
    ...document.querySelectorAll(
      '[data-bolsa-abrir], .header-tools button[aria-label="Bolsa de compras"]'
    )
  ];

  for (const button of buttons) {
    button.disabled = false;

    button.dataset.bolsaAbrir = "";

    button.classList.add(
      "mb-trigger"
    );

    button.setAttribute(
      "aria-haspopup",
      "dialog"
    );

    button.setAttribute(
      "aria-controls",
      drawer.id
    );

    button.setAttribute(
      "aria-expanded",
      "false"
    );

    const badge =
      document.createElement("span");

    badge.className = "mb-badge";

    badge.setAttribute(
      "aria-hidden",
      "true"
    );

    badge.hidden = true;

    button.append(badge);

    button.addEventListener(
      "click",
      () => open(button)
    );
  }

  function el(tag, cls, text) {
    const node =
      document.createElement(tag);

    if (cls) {
      node.className = cls;
    }

    if (text !== undefined) {
      node.textContent = text;
    }

    return node;
  }

  function control(
    label,
    text,
    action,
    id,
    disabled = false
  ) {
    const node =
      el(
        "button",
        "mb-control",
        text
      );

    node.type = "button";

    node.setAttribute(
      "aria-label",
      label
    );

    node.dataset.action = action;
    node.dataset.id = id;
    node.disabled = disabled;

    return node;
  }

  function picture(p) {
    const box =
      el(
        "div",
        "mb-photo"
      );

      const productoId = String(p?.id || "");

      if (productoId) {
        box.tabIndex = 0;
        box.setAttribute("role", "button");
        box.setAttribute(
          "aria-label",
          `Ver detalles de ${p.name || "la pieza"}`
        );

        box.title = "Ver detalles de esta pieza";

        const solicitarDetalle = () => {
          document.dispatchEvent(
            new CustomEvent("micte:abrir-detalle", {
              detail: { id: productoId }
            })
          );
        };

        box.addEventListener("click", solicitarDetalle);

        // Acceso mediante teclado.
        box.addEventListener("keydown", event => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            solicitarDetalle();
          }
        });
      }

    box.textContent = "Micté";

    try {
      const url =
        new URL(
          p?.image_url || "",
          document.baseURI
        );

      if (
        !p?.image_url ||
        !["https:", "http:"]
          .includes(url.protocol)
      ) {
        return box;
      }

      const img = el("img");

      img.alt =
        p.alt_text || p.name;

      img.src = url.href;
      img.decoding = "async";

      box.textContent = "";

      img.addEventListener(
        "error",
        () => {
          img.remove();
          box.textContent = "Micté";
        }
      );

      box.append(img);

    } catch {
      /*
       * El nombre permanece visible
       * si falta la imagen.
       */
    }

    return box;
  }

  function render() {
    const focus =
      document.activeElement;

    const focusKey =
      focus?.dataset.action;

    const focusId =
      focus?.dataset.id;

    const state =
      core.reconcile(
        items,
        products
      );

    const nextView =
      JSON.stringify({
        verified,
        lines: state.lines
      });

    if (
      nextView !==
      viewSignature
    ) {
      viewSignature = nextView;

      const fragment =
        document.createDocumentFragment();

      for (
        const line of
        state.lines
      ) {
        const p =
          line.product;

        const name =
          p?.name ||
          (
            verified
              ? "Pieza no disponible"
              : "Pieza guardada"
          );

        const row =
          el(
            "li",
            "mb-item"
          );

        row.append(
          picture(p)
        );

        const content =
          el(
            "div",
            "mb-item-copy"
          );

        content.append(
          el(
            "h3",
            "",
            name
          )
        );

        content.append(
          el(
            "p",
            "mb-unit",
            verified && p
              ? `${money.format(
                  p.price_cents / 100
                )} / pieza`
              : "Precio pendiente de verificar"
          )
        );

        if (
          !verified ||
          !line.quantity
        ) {
          content.append(
            el(
              "p",
              "mb-unavailable",
              !verified
                ? "Verificación pendiente"
                : "No disponible · excluida del total"
            )
          );

        } else {
          const quantity =
            el(
              "div",
              "mb-quantity"
            );

          quantity.append(
            control(
              `Restar una unidad de ${name}`,
              "−",
              "minus",
              line.id,
              line.quantity <= 1
            )
          );

          const count =
            el(
              "span",
              "",
              String(
                line.quantity
              )
            );

          count.setAttribute(
            "aria-label",
            `Cantidad: ${line.quantity}`
          );

          quantity.append(
            count,

            control(
              `Agregar una unidad de ${name}`,
              "+",
              "plus",
              line.id
            )
          );

          content.append(
            quantity,

            el(
              "p",
              "mb-stock",
              "Disponible"
            )
          );
        }

        const bottom =
          el(
            "div",
            "mb-item-bottom"
          );

        bottom.append(
          el(
            "strong",
            "",
            verified
              ? money.format(
                  line.subtotal / 100
                )
              : "—"
          )
        );

        bottom.append(
          control(
            `Eliminar ${name} de la bolsa`,
            "Eliminar",
            "remove",
            line.id
          )
        );

        content.append(
          bottom
        );

        row.append(
          content
        );

        fragment.append(
          row
        );
      }

      list.replaceChildren(
        fragment
      );
    }

    list.setAttribute(
      "aria-busy",
      String(busy)
    );

    drawer
      .querySelector(
        ".mb-empty"
      )
      .hidden =
        items.length > 0;

    drawer
      .querySelector(
        "[data-units]"
      )
      .textContent =
        verified
          ? String(
              state.units
            )
          : "—";

    for (
      const node of
      drawer.querySelectorAll(
        "[data-subtotal], [data-total]"
      )
    ) {
      node.textContent =
        verified
          ? money.format(
              state.totalCents / 100
            )
          : "—";
    }

    drawer
      .querySelector(
        ".mb-status"
      )
      .textContent =
        (
          pending
            ? "Verificando precio y disponibilidad…"
            : notice
        ) +
        (
          storageFailed
            ? " El navegador no permite guardar la bolsa; se conservará solo en esta página."
            : ""
        );

    drawer
      .querySelector(
        ".mb-retry"
      )
      .hidden =
        verified ||
        !!pending;

    checkoutButton.disabled =
      !verified ||
      busy ||
      checkoutPending ||
      !!pending ||
      state.units < 1;

    checkoutButton.setAttribute(
      "aria-busy",
      String(
        checkoutPending
      )
    );

    checkoutLabel.textContent =
      checkoutPending
        ? "Preparando pago…"
        : "Finalizar compra";

    for (
      const button of
      buttons
    ) {
      const badge =
        button.querySelector(
          ".mb-badge"
        );

      badge.textContent =
        String(
          verified
            ? state.units
            : 0
        );

      badge.hidden =
        !verified ||
        !state.units;

      button.setAttribute(
        "aria-label",

        verified
          ? `Abrir bolsa: ${state.units} ${
              state.units === 1
                ? "pieza"
                : "piezas"
            }`
          : "Abrir bolsa: pendiente de verificar"
      );
    }

    if (
      focusKey &&
      drawer.open
    ) {
      const next =
        [
          ...list.querySelectorAll(
            "[data-action]"
          )
        ].find(
          node =>
            node.dataset.action ===
              focusKey &&
            node.dataset.id ===
              focusId &&
            !node.disabled
        ) ||
        [
          ...list.querySelectorAll(
            '[data-action="remove"]'
          )
        ].find(
          node =>
            node.dataset.id ===
            focusId
        ) ||
        drawer.querySelector(
          "[data-close]"
        );

      next.focus({
        preventScroll: true
      });
    }

    /*
     * El catálogo usa este evento
     * únicamente para actualizar botones,
     * sin repetir su animación.
     */
    document.dispatchEvent(
      new CustomEvent(
        "micte:bolsa",
        {
          detail: {
            verified,
            busy,
            units:
              verified
                ? state.units
                : 0
          }
        }
      )
    );
  }

  async function refresh() {
    if (pending) {
      return pending;
    }

    pending =
      (async () => {
        const controller =
          new AbortController();

        const timer =
          setTimeout(
            () =>
              controller.abort(),
            10000
          );

        try {
          const response =
            await fetch(
              "/api/products",
              {
                cache:
                  "no-store",

                headers: {
                  Accept:
                    "application/json"
                },

                signal:
                  controller.signal
              }
            );

          if (
            !response.ok
          ) {
            throw new Error(
              `HTTP ${response.status}`
            );
          }

          const data =
            await response.json();

          const next =
            core.productsFromAPI(
              data
            );

          const state =
            core.reconcile(
              items,
              next
            );

          const adjustments =
            state.lines.some(
              line =>
                line.quantity !==
                line.requested
            );

          items =
            state.lines.map(
              line => ({
                id: line.id,

                quantity:
                  line.quantity ||
                  line.requested
              })
            );

          products = next;
          verified = true;

          save();

          notice =
            adjustments
              ? "Actualizamos tu bolsa: revisa las cantidades y las piezas que ya no están disponibles."
              : "Precios y disponibilidad verificados.";

          const nextSignature =
            JSON.stringify(
              data.products
            );

          if (
            nextSignature !==
            signature
          ) {
            signature =
              nextSignature;

            document.dispatchEvent(
              new CustomEvent(
                "micte:productos",
                {
                  detail:
                    data.products
                }
              )
            );
          }

          return data.products;

        } catch (error) {
          verified = false;

          notice =
            "No pudimos verificar la disponibilidad. Tu selección se conserva; vuelve a intentarlo.";

          throw error;

        } finally {
          clearTimeout(
            timer
          );
        }
      })();

    render();

    try {
      return await pending;
    } finally {
      pending = null;
      render();
    }
  }

  function say(text) {
    notice = text;
    live.textContent = text;
    render();
  }

  async function add(id) {
    if (busy) return;

    const sourceButton =
      document.activeElement;

    busy = true;

    try {
      await refresh();

      const p =
        products.get(
          String(id)
        );

      if (
        !p ||
        p.is_active === 0 ||
        p.is_active === false ||
        p.stock < 1
      ) {
        return say(
          "Esta pieza ya no está disponible."
        );
      }

      const existing =
        items.find(
          item =>
            item.id === p.id
        );

      if (existing) {
        existing.quantity++;
      } else {
        items.push({
          id: p.id,
          quantity: 1
        });
      }

      save();

      say(
        `${p.name} se agregó a tu bolsa.`
      );

      open(
        sourceButton,
        false
      );

    } catch {
      say(notice);

    } finally {
      busy = false;
      render();
    }
  }

  async function checkout() {
    if (
      busy ||
      checkoutPending
    ) {
      return;
    }

    busy = true;
    checkoutPending = true;

    notice =
      "Preparando pago seguro…";

    render();

    let redirecting = false;

    try {
      /*
       * Volvemos a consultar D1 justo
       * antes de crear el Checkout.
       */
      await refresh();

      const state =
        core.reconcile(
          items,
          products
        );

      if (
        !state.lines.length ||
        state.units < 1
      ) {
        throw new Error(
          "Tu bolsa no tiene piezas disponibles para comprar."
        );
      }

      /*
       * Si una pieza quedó agotada
       * después de haber sido agregada,
       * no permitimos pagar hasta
       * que el usuario la elimine.
       */
      if (
        state.lines.some(
          line =>
            line.quantity < 1
        )
      ) {
        throw new Error(
          "Hay piezas que ya no están disponibles. Elimínalas de tu bolsa antes de continuar."
        );
      }

      /*
       * Solo enviamos ID y cantidad.
       * Nunca enviamos precios desde
       * el navegador.
       */
      const checkoutItems =
        state.lines.map(
          line => ({
            id: line.id,
            quantity:
              line.quantity
          })
        );

      const controller =
        new AbortController();

      const timer =
        setTimeout(
          () =>
            controller.abort(),
          15000
        );

      let response;

      try {
        response =
          await fetch(
            "/api/checkout",
            {
              method:
                "POST",

              headers: {
                "Content-Type":
                  "application/json",

                Accept:
                  "application/json"
              },

              body:
                JSON.stringify({
                  items:
                    checkoutItems
                }),

              signal:
                controller.signal
            }
          );

      } finally {
        clearTimeout(
          timer
        );
      }

      let data;

      try {
        data =
          await response.json();

      } catch {
        throw new Error(
          "El servidor devolvió una respuesta de pago inválida."
        );
      }

      if (
        !response.ok ||
        data?.success !== true ||
        typeof data.checkout_url !==
          "string"
      ) {
        throw new Error(
          data?.error ||
          "No se pudo iniciar el pago."
        );
      }

      const checkoutUrl =
        new URL(
          data.checkout_url
        );

      /*
       * Solo permitimos redirigir
       * al Checkout oficial de Stripe.
       */
      if (
        checkoutUrl.protocol !==
          "https:" ||
        checkoutUrl.hostname !==
          "checkout.stripe.com"
      ) {
        throw new Error(
          "Stripe devolvió una dirección de pago inválida."
        );
      }

      notice =
        "Redirigiendo al pago seguro…";

      live.textContent =
        "Redirigiendo al pago seguro de Stripe.";

      render();

      redirecting = true;

      window.location.assign(
        checkoutUrl.href
      );

    } catch (error) {
      if (
        error?.name ===
        "AbortError"
      ) {
        notice =
          "La solicitud de pago tardó demasiado. Inténtalo nuevamente.";

      } else {
        notice =
          String(
            error?.message ||
            "No se pudo iniciar el pago."
          );
      }

      live.textContent =
        notice;

    } finally {
      if (!redirecting) {
        checkoutPending =
          false;

        busy = false;

        render();
      }
    }
  }

  function open(
    button,
    check = true
  ) {
    if (closing) return;

    if (!drawer.open) {
      opener =
        button ||
        document.activeElement;

      oldOverflow =
        document.body.style.overflow;

      document.body.style.overflow =
        "hidden";

      drawer.showModal();

      buttons.forEach(
        node =>
          node.setAttribute(
            "aria-expanded",
            "true"
          )
      );
    }

    if (check) {
      refresh()
        .catch(() => {});
    }
  }

  async function close() {
    if (
      !drawer.open ||
      closing
    ) {
      return;
    }

    closing = true;

    if (!reduced.matches) {
      const anim =
        drawer.animate(
          [
            {
              transform:
                "translateX(0)"
            },
            {
              transform:
                "translateX(105%)"
            }
          ],
          {
            duration: 260,
            easing:
              "cubic-bezier(.4,0,1,1)",
            fill:
              "forwards"
          }
        );

      await anim.finished
        .catch(() => {});

      drawer.close();
      anim.cancel();

    } else {
      drawer.close();
    }

    closing = false;
  }

  drawer
    .querySelectorAll(
      "[data-close]"
    )
    .forEach(
      node =>
        node.addEventListener(
          "click",
          close
        )
    );

  drawer.addEventListener(
    "cancel",
    event => {
      event.preventDefault();
      close();
    }
  );

  drawer.addEventListener(
    "click",
    event => {
      if (
        event.target !==
        drawer
      ) {
        return;
      }

      const r =
        drawer.getBoundingClientRect();

      if (
        event.clientX <
          r.left ||
        event.clientX >
          r.right ||
        event.clientY <
          r.top ||
        event.clientY >
          r.bottom
      ) {
        close();
      }
    }
  );

  drawer.addEventListener(
    "close",
    () => {
      document.body.style.overflow =
        oldOverflow;

      buttons.forEach(
        node =>
          node.setAttribute(
            "aria-expanded",
            "false"
          )
      );

      const returnTo =
        opener?.isConnected &&
        !opener.disabled
          ? opener
          : buttons[0];

      returnTo?.focus({
        preventScroll: true
      });
    }
  );

  list.addEventListener(
    "click",
    event => {
      const button =
        event.target.closest(
          "[data-action]"
        );

      if (
        !button ||
        busy
      ) {
        return;
      }

      const {
        id,
        action
      } =
        button.dataset;

      if (
        action === "plus"
      ) {
        add(id);
        return;
      }

      if (
        action === "remove"
      ) {
        items =
          items.filter(
            item =>
              item.id !== id
          );
      }

      if (
        action === "minus"
      ) {
        const item =
          items.find(
            item =>
              item.id === id
          );

        if (
          item &&
          verified
        ) {
          item.quantity =
            Math.max(
              1,
              item.quantity - 1
            );
        }
      }

      save();
      render();
    }
  );

  drawer
    .querySelector(
      ".mb-retry"
    )
    .addEventListener(
      "click",
      () =>
        refresh()
          .catch(() => {})
    );

  checkoutButton
    .addEventListener(
      "click",
      checkout
    );

  window.addEventListener(
    "storage",
    event => {
      if (
        event.key === KEY ||
        event.key === null
      ) {
        items = read();

        refresh()
          .catch(() => {});
      }
    }
  );

  window.addEventListener(
    "pageshow",
    event => {
      if (
        event.persisted
      ) {
        refresh()
          .catch(() => {});
      }
    }
  );

  document.addEventListener(
    "visibilitychange",
    () => {
      if (
        !document.hidden
      ) {
        refresh()
          .catch(() => {});
      }
    }
  );

  window.MicteBolsa =
    Object.freeze({
      add,
      open,
      products: refresh,

      canAdd(id) {
        const p =
          products.get(
            String(id)
          );

        return Boolean(
          verified &&
          !busy &&
          p &&
          p.is_active !== 0 &&
          p.is_active !== false &&
          p.stock > 0
        );
      }
    });

  render();

  refresh()
    .catch(() => {});

})();