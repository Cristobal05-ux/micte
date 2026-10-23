(() => {
  "use strict";

  /* =========================================================
     CONFIGURACIÓN
     ========================================================= */

  const API = {
    PUBLIC_PRODUCTS: "/api/products",
    ADMIN_PRODUCTS: "/admin/api/products"
  };

  const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5 MB
  const ALLOWED_IMAGE_TYPES = new Set([
    "image/jpeg",
    "image/png",
    "image/webp"
  ]);

  /* =========================================================
     SELECTORES
     ========================================================= */

  const $ = (selector, scope = document) => scope.querySelector(selector);

  const elements = {
    products: $("#admin-products"),
    template: $("#admin-product-template"),
    status: $("#admin-status"),
    empty: $("#admin-empty"),
    error: $("#admin-error"),
    search: $("#buscar-producto"),
    description: $("#product-description"),
    descriptionCounter: $("#description-counter"),

    total: $("#total-productos"),
    available: $("#total-disponibles"),
    soldOut: $("#total-agotadas"),

    newProduct: $("#btn-nuevo-producto"),
    newProductEmpty: $("#btn-nuevo-producto-vacio"),
    retry: $("#btn-reintentar"),

    productDialog: $("#product-dialog"),
    productDialogTitle: $("#product-dialog-title"),
    productForm: $("#product-form"),
    closeDialog: $("#btn-cerrar-dialog"),
    cancelForm: $("#btn-cancelar"),
    saveProduct: $("#btn-guardar-producto"),

    deleteDialog: $("#delete-dialog"),
    deleteProductName: $("#delete-product-name"),
    cancelDelete: $("#btn-cancelar-eliminar"),
    confirmDelete: $("#btn-confirmar-eliminar")
  };

  function updateDescriptionCounter() {
    const length = elements.description.value.length;
    elements.descriptionCounter.textContent = `${length} / 300`;
  }

  elements.description.addEventListener(
    "input",
    updateDescriptionCounter
  );

  /* =========================================================
     ESTADO
     ========================================================= */

  const state = {
    products: [],
    editingId: null,
    deletingId: null,
    loadController: null
  };

  const currencyFormatters = new Map();

  /* =========================================================
     UTILIDADES
     ========================================================= */

  function normalizeText(value) {
    return String(value ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLocaleLowerCase("es")
      .trim();
  }

  function getCurrencyFormatter(currency = "CAD") {
    if (!currencyFormatters.has(currency)) {
      currencyFormatters.set(
        currency,
        new Intl.NumberFormat("es-MX", {
          style: "currency",
          currency,
          currencyDisplay: "code"
        })
      );
    }

    return currencyFormatters.get(currency);
  }

  function formatPrice(product) {
    const cents = Number(product.price_cents) || 0;
    const currency = product.currency || "CAD";
    return getCurrencyFormatter(currency).format(cents / 100);
  }

  function isAvailable(product) {
    return Number(product.stock) > 0;
  }

  function setStatus(message, type = "normal") {
    elements.status.textContent = message;
    elements.status.dataset.type = type;
  }

  function findProduct(id) {
    return state.products.find(product => product.id === id);
  }

  function nullableNumber(value) {
    return value === null || value === undefined || value === ""
      ? ""
      : value;
  }

  /* =========================================================
     PETICIONES
     ========================================================= */

  async function request(url, options = {}) {
    const response = await fetch(url, {
      credentials: "same-origin",
      ...options
    });

    const contentType = response.headers.get("content-type") || "";
    const data = contentType.includes("application/json")
      ? await response.json()
      : null;

    if (!response.ok) {
      throw new Error(
        data?.error ||
        data?.message ||
        `Error HTTP ${response.status}`
      );
    }

    return data;
  }

  async function fetchProducts(signal) {
    return request(API.ADMIN_PRODUCTS, {
      method: "GET",
      signal
    });
  }

  /* =========================================================
     RESUMEN
     ========================================================= */

  function updateSummary() {
    const total = state.products.length;
    const available = state.products.filter(isAvailable).length;

    elements.total.textContent = total;
    elements.available.textContent = available;
    elements.soldOut.textContent = total - available;
  }

  /* =========================================================
     IMÁGENES
     ========================================================= */

  function configureImage(img, container, product) {
    img.alt = product.alt_text || product.name || "Catrina Micté";

    if (!product.image_url) {
      img.hidden = true;
      container.dataset.empty = "true";
      container.setAttribute("aria-label", "Producto sin imagen");
      return;
    }

    img.hidden = false;

    img.onload = () => {
      delete container.dataset.empty;
    };

    img.onerror = () => {
      img.hidden = true;
      container.dataset.empty = "true";
    };

    img.src = product.image_url;
  }

  /* =========================================================
     MOSTRAR PRODUCTOS
     ========================================================= */

  function renderProducts() {
    const query = normalizeText(elements.search.value);

    const filtered = state.products.filter(product => {
      if (!query) return true;

      return (
        normalizeText(product.name).includes(query) ||
        normalizeText(product.sku).includes(query)
      );
    });

    const fragment = document.createDocumentFragment();

    for (const product of filtered) {
      const node = elements.template.content.cloneNode(true);

      const card = $(".admin-product-card", node);
      const imageContainer = $(".admin-product-image-container", node);
      const image = $(".admin-product-image", node);
      const editButton = $(".admin-edit-button", node);
      const deleteButton = $(".admin-delete-button", node);

      $(".admin-product-sku", node).textContent =
        product.sku || "Sin SKU";

      $(".admin-product-name", node).textContent =
        product.name || "Sin nombre";

      $(".admin-product-description", node).textContent =
        product.description || "Sin descripción";

      $(".admin-product-price", node).textContent =
        formatPrice(product);

      $(".admin-product-stock", node).textContent =
        String(Number(product.stock) || 0);

      const available = isAvailable(product);
      const status = $(".admin-product-status", node);

      status.textContent = available ? "Disponible" : "Agotada";
      card.classList.toggle("is-out-of-stock", !available);

      configureImage(image, imageContainer, product);

      editButton.dataset.productId = product.id;
      deleteButton.dataset.productId = product.id;

      fragment.append(node);
    }

    elements.products.replaceChildren(fragment);
    elements.products.setAttribute("aria-busy", "false");

    const noResults = filtered.length === 0;

    elements.empty.hidden = !noResults;
    elements.products.hidden = noResults;

    if (query) {
      setStatus(
        filtered.length === 1
          ? "1 producto encontrado"
          : `${filtered.length} productos encontrados`
      );
    } else {
      setStatus(
        state.products.length === 1
          ? "1 producto en el catálogo"
          : `${state.products.length} productos en el catálogo`
      );
    }
  }

  /* =========================================================
     CARGAR PRODUCTOS
     ========================================================= */

  async function loadProducts() {
    state.loadController?.abort();

    const controller = new AbortController();
    state.loadController = controller;

    elements.products.setAttribute("aria-busy", "true");
    elements.error.hidden = true;
    elements.empty.hidden = true;
    elements.products.hidden = false;

    elements.retry.disabled = true;
    setStatus("Cargando productos...");

    try {
      const data = await fetchProducts(controller.signal);

      if (!data || data.success !== true || !Array.isArray(data.products)) {
        throw new Error("La respuesta del servidor no es válida.");
      }

      state.products = data.products;

      updateSummary();
      renderProducts();
    } catch (error) {
      if (error.name === "AbortError") return;

      console.error("No se pudieron cargar los productos:", error);

      state.products = [];
      updateSummary();

      elements.products.replaceChildren();
      elements.products.hidden = true;
      elements.error.hidden = false;

      setStatus("No pudimos cargar los productos.", "error");
    } finally {
      elements.products.setAttribute("aria-busy", "false");
      elements.retry.disabled = false;
    }
  }

  /* =========================================================
     FORMULARIO
     ========================================================= */

  function resetForm() {
    elements.productForm.reset();

    $("#product-id").value = "";
    $("#product-active").checked = true;
    $("#product-featured").checked = false;

    state.editingId = null;
  }

  function openNewProduct() {
    resetForm();
    updateDescriptionCounter();
    elements.productDialogTitle.textContent = "Nueva Catrina";
    elements.saveProduct.textContent = "Guardar Catrina";

    elements.productDialog.showModal();

    requestAnimationFrame(() => {
      $("#product-name").focus();
    });
  }

  function openEditProduct(id) {
    const product = findProduct(id);
    if (!product) return;

    state.editingId = id;

    $("#product-id").value = product.id;
    $("#product-name").value = product.name || "";
    $("#product-description").value = product.description || "";
    updateDescriptionCounter();

    $("#product-price").value =
      ((Number(product.price_cents) || 0) / 100).toFixed(2);

    $("#product-availability").value =
      Number(product.stock) > 0 ? "1" : "0";

    $("#product-material").value =
      product.material || "";

    $("#product-crafting-time").value =
      product.crafting_time || "";

    $("#product-weight").value =
      nullableNumber(product.weight_kg);

    $("#product-height").value =
      nullableNumber(product.height_cm);

    $("#product-width").value =
      nullableNumber(product.width_cm);

    $("#product-depth").value =
      nullableNumber(product.depth_cm);

    $("#product-featured").checked =
      Number(product.is_featured) === 1;

    $("#product-active").checked =
      Number(product.is_active) !== 0;

    // Por seguridad, los input file no se rellenan automáticamente.
    $("#product-image").value = "";

    elements.productDialogTitle.textContent = "Editar Catrina";
    elements.saveProduct.textContent = "Guardar cambios";

    elements.productDialog.showModal();
  }

  function closeProductDialog() {
    if (elements.productDialog.open) {
      elements.productDialog.close();
    }
  }

  /* =========================================================
     VALIDAR IMAGEN
     ========================================================= */

  function validateImage(file, isCreating) {
    if (!file || file.size === 0) {
      if (isCreating) {
        throw new Error(
          "Selecciona una imagen para la nueva Catrina."
        );
      }

      return null;
    }

    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      throw new Error(
        "La imagen debe ser JPG, PNG o WebP."
      );
    }

    if (file.size > MAX_IMAGE_SIZE) {
      throw new Error(
        "La imagen no puede superar los 5 MB."
      );
    }

    return file;
  }

  /* =========================================================
     PREPARAR DATOS DEL PRODUCTO
     ========================================================= */

  function buildProductData() {
    const formData = new FormData(elements.productForm);
    const isCreating = !state.editingId;

    const image = $("#product-image").files[0];
    const validatedImage = validateImage(image, isCreating);

    const price = Number($("#product-price").value);

    if (!Number.isFinite(price) || price < 0) {
      throw new Error("El precio no es válido.");
    }

    formData.delete("price");

    formData.set(
      "price_cents",
      String(Math.round(price * 100))
    );

    formData.set(
      "is_featured",
      $("#product-featured").checked ? "1" : "0"
    );

    formData.set(
      "is_active",
      $("#product-active").checked ? "1" : "0"
    );

    formData.set("currency", "CAD");

    formData.delete("image");

    if (validatedImage) {
      formData.append("image", validatedImage);
    }

    formData.set(
      "stock",
      $("#product-availability").value === "1"
        ? "1"
        : "0"
    );

    formData.delete("availability");

    return formData;
  }

  /* =========================================================
     CREAR / EDITAR
     ========================================================= */

  async function saveProduct(event) {
    event.preventDefault();

    if (!elements.productForm.reportValidity()) {
      return;
    }

    let body;

    try {
      body = buildProductData();
    } catch (error) {
      setStatus(error.message, "error");
      return;
    }

    const editing = Boolean(state.editingId);

    const endpoint = editing
      ? `${API.ADMIN_PRODUCTS}/${encodeURIComponent(state.editingId)}`
      : API.ADMIN_PRODUCTS;

    elements.saveProduct.disabled = true;
    elements.saveProduct.textContent = editing
      ? "Guardando..."
      : "Creando...";

    try {
      const data = await request(endpoint, {
        method: editing ? "PUT" : "POST",
        body
      });

      if (data?.success === false) {
        throw new Error(
          data.error || "No se pudo guardar el producto."
        );
      }

      closeProductDialog();

      setStatus(
        editing
          ? "Catrina actualizada correctamente."
          : "Catrina creada correctamente."
      );

      await loadProducts();
    } catch (error) {
      console.error("Error guardando producto:", error);

      setStatus(
        error.message || "No se pudo guardar la Catrina.",
        "error"
      );
    } finally {
      elements.saveProduct.disabled = false;

      elements.saveProduct.textContent = editing
        ? "Guardar cambios"
        : "Guardar Catrina";
    }
  }

  /* =========================================================
     ELIMINAR
     ========================================================= */

  function openDeleteDialog(id) {
    const product = findProduct(id);
    if (!product) return;

    state.deletingId = id;
    elements.deleteProductName.textContent = product.name;

    elements.deleteDialog.showModal();
  }

  function closeDeleteDialog() {
    state.deletingId = null;

    if (elements.deleteDialog.open) {
      elements.deleteDialog.close();
    }
  }

  async function deleteProduct() {
    if (!state.deletingId) return;

    const id = state.deletingId;

    elements.confirmDelete.disabled = true;
    elements.confirmDelete.textContent = "Eliminando...";

    try {
      await request(
        `${API.ADMIN_PRODUCTS}/${encodeURIComponent(id)}`,
        {
          method: "DELETE"
        }
      );

      closeDeleteDialog();
      setStatus("Catrina eliminada correctamente.");

      await loadProducts();
    } catch (error) {
      console.error("Error eliminando producto:", error);

      setStatus(
        error.message || "No se pudo eliminar la Catrina.",
        "error"
      );
    } finally {
      elements.confirmDelete.disabled = false;
      elements.confirmDelete.textContent = "Eliminar";
    }
  }

  /* =========================================================
     EVENTOS DEL LISTADO
     ========================================================= */

  elements.products.addEventListener("click", event => {
    const editButton = event.target.closest(".admin-edit-button");

    if (editButton) {
      openEditProduct(editButton.dataset.productId);
      return;
    }

    const deleteButton = event.target.closest(".admin-delete-button");

    if (deleteButton) {
      openDeleteDialog(deleteButton.dataset.productId);
    }
  });

  /* =========================================================
     BUSCADOR
     ========================================================= */

  let searchTimer = null;

  elements.search.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderProducts, 120);
  });

  /* =========================================================
     EVENTOS DEL FORMULARIO
     ========================================================= */

  elements.newProduct.addEventListener("click", openNewProduct);
  elements.newProductEmpty.addEventListener("click", openNewProduct);

  elements.closeDialog.addEventListener("click", closeProductDialog);
  elements.cancelForm.addEventListener("click", closeProductDialog);

  elements.productForm.addEventListener("submit", saveProduct);

  /* =========================================================
     EVENTOS DE ELIMINACIÓN
     ========================================================= */

  elements.cancelDelete.addEventListener("click", closeDeleteDialog);
  elements.confirmDelete.addEventListener("click", deleteProduct);

  /* =========================================================
     CERRAR MODAL AL HACER CLIC FUERA
     ========================================================= */

  function closeOnBackdrop(dialog, callback) {
    dialog.addEventListener("click", event => {
      if (event.target === dialog) {
        callback();
      }
    });
  }

  closeOnBackdrop(
    elements.productDialog,
    closeProductDialog
  );

  closeOnBackdrop(
    elements.deleteDialog,
    closeDeleteDialog
  );

  /* =========================================================
     REINTENTAR
     ========================================================= */

  elements.retry.addEventListener("click", loadProducts);

  /* =========================================================
     INICIO
     ========================================================= */

  loadProducts();
})();