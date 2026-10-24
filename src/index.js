const MAX_IMAGE_SIZE = 5 * 1024 * 1024; // 5 MB

const IMAGE_TYPES = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"]
]);

const STRIPE_CHECKOUT_INTEGRATION = "micte_storefront_v1";

const PRODUCT_SELECT = `
  SELECT
    p.id,
    p.sku,
    p.name,
    p.slug,
    p.description,
    p.price_cents,
    p.currency,
    p.stock,
    p.material,
    p.crafting_time,
    p.weight_kg,
    p.height_cm,
    p.width_cm,
    p.depth_cm,
    p.is_featured,
    p.is_active,
    p.created_at,
    p.updated_at,
    i.image_url,
    i.alt_text
  FROM products p
  LEFT JOIN product_images i
    ON i.product_id = p.id
    AND i.is_primary = 1
`;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    try {
      /* =====================================================
         IMÁGENES R2
         ===================================================== */

      if (
        pathname.startsWith("/media/") &&
        request.method === "GET"
      ) {
        return await serveImage(pathname, env);
      }

      /* =====================================================
         API PÚBLICA
         ===================================================== */

      if (
        pathname === "/api/products" &&
        request.method === "GET"
      ) {
        return await getPublicProducts(env);
      }

      /* =====================================================
         STRIPE WEBHOOK
         ===================================================== */

      if (
        pathname === "/api/stripe/webhook" &&
        request.method === "POST"
      ) {
        return await handleStripeWebhook(request, env);
      }

      /* =====================================================
         STRIPE CHECKOUT
         ===================================================== */

      if (
        pathname === "/api/checkout" &&
        request.method === "POST"
      ) {
        return await createCheckoutSession(request, env);
      }

      if (
        pathname === "/api/checkout/session" &&
        request.method === "GET"
      ) {
        return await getCheckoutSessionStatus(url, env);
      }

      /* =====================================================
         API ADMIN - LISTAR / CREAR
         ===================================================== */

      if (pathname === "/admin/api/products") {
        if (request.method === "GET") {
          return await getAdminProducts(env);
        }

        if (request.method === "POST") {
          return await createProduct(request, env);
        }

        return json(
          {
            success: false,
            error: "Método no permitido."
          },
          405
        );
      }

      /* =====================================================
         API ADMIN - EDITAR / ELIMINAR
         ===================================================== */

      const productMatch = pathname.match(
        /^\/admin\/api\/products\/([^/]+)$/
      );

      if (productMatch) {
        const productId = decodeURIComponent(productMatch[1]);

        if (request.method === "PUT") {
          return await updateProduct(request, env, productId);
        }

        if (request.method === "DELETE") {
          return await deleteProduct(env, productId);
        }

        return json(
          {
            success: false,
            error: "Método no permitido."
          },
          405
        );
      }

      /* =====================================================
         ARCHIVOS ESTÁTICOS
         ===================================================== */

      return await env.ASSETS.fetch(request);

    } catch (error) {
      return handleError(error);
    }
  }
};

/* =========================================================
   PRODUCTOS PÚBLICOS
   ========================================================= */

async function getPublicProducts(env) {
  const { results } = await env.DB.prepare(`
    ${PRODUCT_SELECT}
    WHERE p.is_active = 1
    ORDER BY p.created_at DESC
  `).all();

  return json({
    success: true,
    products: results
  });
}

/* =========================================================
   STRIPE WEBHOOK
   ========================================================= */

async function handleStripeWebhook(request, env) {
  if (!env.STRIPE_WEBHOOK_SECRET) {
    throw new HttpError(
      500,
      "El webhook de Stripe no está configurado."
    );
  }

  const signatureHeader = request.headers.get("Stripe-Signature");

  if (!signatureHeader) {
    throw new HttpError(
      400,
      "Falta la firma de Stripe."
    );
  }

  /*
   * MUY IMPORTANTE:
   * No usar request.json() antes de verificar la firma.
   * Stripe necesita exactamente el cuerpo original recibido.
   */
  const rawBody = new Uint8Array(await request.arrayBuffer());
  const signatureData = parseStripeSignature(signatureHeader);

  if (!signatureData) {
    throw new HttpError(
      400,
      "La firma de Stripe no es válida."
    );
  }

  const now = Math.floor(Date.now() / 1000);
  const tolerance = 300; // 5 minutos

  if (Math.abs(now - signatureData.timestamp) > tolerance) {
    throw new HttpError(
      400,
      "La firma de Stripe ha expirado."
    );
  }

  const validSignature = await verifyStripeWebhookSignature(
    rawBody,
    signatureData.timestamp,
    signatureData.signatures,
    env.STRIPE_WEBHOOK_SECRET
  );

  if (!validSignature) {
    throw new HttpError(
      400,
      "La firma de Stripe no coincide."
    );
  }

  let event;

  try {
    const text = new TextDecoder().decode(rawBody);
    event = JSON.parse(text);
  } catch {
    throw new HttpError(
      400,
      "El evento de Stripe no contiene JSON válido."
    );
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data?.object;
    const belongsToMicte =
      session?.metadata?.integration === STRIPE_CHECKOUT_INTEGRATION;

    if (
      session &&
      belongsToMicte &&
      session.payment_status === "paid"
    ) {
      await savePaidStripeOrder(session, env);

      console.log(
        "Pedido guardado correctamente:",
        session.id
      );
    }
  }

  return json({
    received: true
  });
}

async function savePaidStripeOrder(session, env) {
  const sessionId =
    String(session?.id ?? "").trim();

  if (!sessionId) {
    throw new Error(
      "La sesión de Stripe no tiene identificador."
    );
  }

  /*
   * Stripe puede reenviar webhooks.
   * Si ya guardamos esta sesión, no hacemos nada.
   */
  const existingOrder =
    await env.DB.prepare(`
      SELECT id
      FROM orders
      WHERE payment_reference = ?
      LIMIT 1
    `)
      .bind(sessionId)
      .first();

  if (existingOrder) {
    console.log(
      "Pedido ya procesado:",
      sessionId
    );

    return;
  }

  /*
   * Recuperamos las líneas directamente desde Stripe.
   * Nunca confiamos en productos enviados por el navegador.
   */
  const lineItems =
    await getStripeCheckoutLineItems(
      sessionId,
      env
    );

  if (lineItems.length === 0) {
    throw new Error(
      "Stripe no devolvió productos para el pedido."
    );
  }

  const customerDetails =
    session.customer_details || {};

  const shippingDetails =
    session.shipping_details || {};

  const customerName =
    String(
      shippingDetails.name ||
      customerDetails.name ||
      ""
    ).trim();

  const contactEmail =
    String(
      customerDetails.email || ""
    ).trim();

  const contactPhone =
    customerDetails.phone
      ? String(customerDetails.phone).trim()
      : null;

  const shippingAddress =
    formatStripeAddress(
      shippingDetails.address ||
      customerDetails.address
    );

  if (!customerName) {
    throw new Error(
      "Stripe no devolvió el nombre del cliente."
    );
  }

  if (!contactEmail) {
    throw new Error(
      "Stripe no devolvió el correo del cliente."
    );
  }

  if (!shippingAddress) {
    throw new Error(
      "Stripe no devolvió la dirección de envío."
    );
  }

  const subtotalCents =
    Number(session.amount_subtotal);

  const totalCents =
    Number(session.amount_total);

  if (
    !Number.isSafeInteger(subtotalCents) ||
    subtotalCents < 0 ||
    !Number.isSafeInteger(totalCents) ||
    totalCents < 0
  ) {
    throw new Error(
      "Stripe devolvió un total de pedido inválido."
    );
  }

  const currency =
    String(session.currency || "CAD")
      .trim()
      .toUpperCase();

  const orderId =
    crypto.randomUUID();

  /*
   * Comprobamos qué product_id siguen existiendo.
   * Si una Catrina fue eliminada mientras el cliente
   * estaba pagando, conservaremos el artículo histórico
   * pero product_id será NULL.
   */
  const productIds =
    [
      ...new Set(
        lineItems
          .map(item =>
            String(
              item?.price?.product
                ?.metadata?.product_id ?? ""
            ).trim()
          )
          .filter(Boolean)
      )
    ];

  const existingProductIds =
    new Set();

  if (productIds.length > 0) {
    const placeholders =
      productIds.map(() => "?").join(", ");

    const { results } =
      await env.DB.prepare(`
        SELECT id
        FROM products
        WHERE id IN (${placeholders})
      `)
        .bind(...productIds)
        .all();

    for (const product of results) {
      existingProductIds.add(
        String(product.id)
      );
    }
  }

  const statements = [];

  statements.push(
    env.DB.prepare(`
      INSERT INTO orders (
        id,
        customer_name,
        contact_email,
        contact_phone,
        shipping_address,
        subtotal_cents,
        total_cents,
        currency,
        payment_method,
        payment_reference,
        payment_status
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      orderId,
      customerName,
      contactEmail,
      contactPhone,
      shippingAddress,
      subtotalCents,
      totalCents,
      currency,
      "stripe",
      sessionId,
      "paid"
    )
  );

  for (const item of lineItems) {
    const product =
      item?.price?.product;

    if (
      !product ||
      typeof product !== "object"
    ) {
      throw new Error(
        "Stripe no devolvió los datos del producto."
      );
    }

    const metadata =
      product.metadata || {};

    const stripeProductId =
      String(
        metadata.product_id || ""
      ).trim();

    const productSku =
      String(
        metadata.product_sku || ""
      ).trim();

    const productName =
      String(
        product.name ||
        item.description ||
        ""
      ).trim();

    const quantity =
      Number(item.quantity);

    const unitPriceCents =
      Number(item?.price?.unit_amount);

    if (!productSku) {
      throw new Error(
        "Un producto de Stripe no tiene SKU."
      );
    }

    if (!productName) {
      throw new Error(
        "Un producto de Stripe no tiene nombre."
      );
    }

    if (
      !Number.isSafeInteger(quantity) ||
      quantity < 1
    ) {
      throw new Error(
        "Stripe devolvió una cantidad inválida."
      );
    }

    if (
      !Number.isSafeInteger(unitPriceCents) ||
      unitPriceCents < 0
    ) {
      throw new Error(
        "Stripe devolvió un precio inválido."
      );
    }

    const localProductId =
      existingProductIds.has(stripeProductId)
        ? stripeProductId
        : null;

    statements.push(
      env.DB.prepare(`
        INSERT INTO order_items (
          id,
          order_id,
          product_id,
          product_name,
          product_sku,
          quantity,
          unit_price_cents
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).bind(
        crypto.randomUUID(),
        orderId,
        localProductId,
        productName,
        productSku,
        quantity,
        unitPriceCents
      )
    );
  }

  try {
    await env.DB.batch(statements);
  } catch (error) {
    /*
     * Puede ocurrir si Stripe envía el mismo webhook
     * simultáneamente dos veces.
     *
     * El índice UNIQUE de payment_reference es nuestra
     * última barrera contra duplicados.
     */
    const duplicate =
      await env.DB.prepare(`
        SELECT id
        FROM orders
        WHERE payment_reference = ?
        LIMIT 1
      `)
        .bind(sessionId)
        .first();

    if (duplicate) {
      console.log(
        "Pedido ya guardado por otra entrega:",
        sessionId
      );

      return;
    }

    throw error;
  }
}


async function getStripeCheckoutLineItems(
  sessionId,
  env
) {
  if (!env.STRIPE_SECRET_KEY) {
    throw new Error(
      "Stripe no está configurado."
    );
  }

  const url =
    new URL(
      `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}/line_items`
    );

  url.searchParams.set(
    "limit",
    "100"
  );

  /*
   * Necesitamos el Product completo para leer:
   * metadata.product_id
   * metadata.product_sku
   */
  url.searchParams.append(
    "expand[]",
    "data.price.product"
  );

  const response =
    await fetch(url.toString(), {
      method: "GET",

      headers: {
        Authorization:
          `Bearer ${env.STRIPE_SECRET_KEY}`
      }
    });

  const data =
    await response.json();

  if (
    !response.ok ||
    !Array.isArray(data?.data)
  ) {
    console.error(
      "Error obteniendo line_items de Stripe:",
      data?.error?.type,
      data?.error?.message
    );

    throw new Error(
      "No se pudieron recuperar los productos de Stripe."
    );
  }

  return data.data;
}


function formatStripeAddress(address) {
  if (!address) {
    return "";
  }

  return [
    address.line1,
    address.line2,
    address.city,
    address.state,
    address.postal_code,
    address.country
  ]
    .map(value =>
      String(value || "").trim()
    )
    .filter(Boolean)
    .join(", ");
}

function parseStripeSignature(header) {
  const parts =
    String(header).split(",");

  let timestamp = null;
  const signatures = [];

  for (const part of parts) {
    const separator =
      part.indexOf("=");

    if (separator === -1) continue;

    const key =
      part.slice(0, separator).trim();

    const value =
      part.slice(separator + 1).trim();

    if (key === "t") {
      const parsed =
        Number(value);

      if (
        Number.isSafeInteger(parsed) &&
        parsed > 0
      ) {
        timestamp = parsed;
      }
    }

    if (
      key === "v1" &&
      value
    ) {
      signatures.push(value);
    }
  }

  if (
    timestamp === null ||
    signatures.length === 0
  ) {
    return null;
  }

  return {
    timestamp,
    signatures
  };
}


async function verifyStripeWebhookSignature(
  rawBody,
  timestamp,
  signatures,
  secret
) {
  const encoder =
    new TextEncoder();

  const prefix =
    encoder.encode(`${timestamp}.`);

  const signedPayload =
    new Uint8Array(
      prefix.length + rawBody.length
    );

  signedPayload.set(prefix, 0);

  signedPayload.set(
    rawBody,
    prefix.length
  );

  const key =
    await crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      {
        name: "HMAC",
        hash: "SHA-256"
      },
      false,
      ["sign"]
    );

  const signatureBuffer =
    await crypto.subtle.sign(
      "HMAC",
      key,
      signedPayload
    );

  const expectedSignature =
    bytesToHex(
      new Uint8Array(signatureBuffer)
    );

  return signatures.some(signature =>
    constantTimeEqual(
      signature,
      expectedSignature
    )
  );
}


function bytesToHex(bytes) {
  let result = "";

  for (const byte of bytes) {
    result +=
      byte
        .toString(16)
        .padStart(2, "0");
  }

  return result;
}


function constantTimeEqual(a, b) {
  const left =
    String(a);

  const right =
    String(b);

  if (left.length !== right.length) {
    return false;
  }

  let difference = 0;

  for (
    let index = 0;
    index < left.length;
    index++
  ) {
    difference |=
      left.charCodeAt(index) ^
      right.charCodeAt(index);
  }

  return difference === 0;
}

/* =========================================================
   CREAR CHECKOUT DE STRIPE
   ========================================================= */

async function createCheckoutSession(request, env) {
  if (!env.STRIPE_SECRET_KEY) {
    throw new HttpError(
      500,
      "Stripe no está configurado."
    );
  }

  let body;

  try {
    body = await request.json();
  } catch {
    throw new HttpError(
      400,
      "La solicitud de pago no es válida."
    );
  }

  if (
    !body ||
    !Array.isArray(body.items) ||
    body.items.length === 0
  ) {
    throw new HttpError(
      400,
      "La bolsa está vacía."
    );
  }

  /*
   * Nunca confiamos en precio, nombre o disponibilidad
   * enviados por el navegador.
   *
   * Del cliente solamente aceptamos:
   *   - id
   *   - quantity
   */
  const quantities = new Map();

  for (const item of body.items) {
    const id = String(item?.id ?? "").trim();
    const quantity = Number(item?.quantity);

    if (
      !id ||
      !Number.isSafeInteger(quantity) ||
      quantity < 1 ||
      quantity > 1000000
    ) {
      throw new HttpError(
        400,
        "Uno de los productos de la bolsa no es válido."
      );
    }

    const total = (quantities.get(id) || 0) + quantity;

    if (
      !Number.isSafeInteger(total) ||
      total > 1000000
    ) {
      throw new HttpError(
        400,
        "La cantidad solicitada no es válida."
      );
    }

    quantities.set(id, total);
  }

  const ids = [...quantities.keys()];

  if (ids.length > 100) {
    throw new HttpError(
      400,
      "Hay demasiados productos diferentes en la bolsa."
    );
  }

  const placeholders = ids.map(() => "?").join(", ");

  const { results } = await env.DB.prepare(`
    SELECT
      id,
      sku,
      name,
      price_cents,
      currency,
      stock,
      is_active
    FROM products
    WHERE id IN (${placeholders})
  `)
    .bind(...ids)
    .all();

  const products = new Map(
    results.map(product => [
      String(product.id),
      product
    ])
  );

  const stripeBody = new URLSearchParams();
  stripeBody.set("mode", "payment");
  stripeBody.set(
    "metadata[integration]",
    STRIPE_CHECKOUT_INTEGRATION
  );

  const origin = new URL(request.url).origin;

  stripeBody.set(
    "success_url",
    `${origin}/catalogo.html?checkout=success&session_id={CHECKOUT_SESSION_ID}`
  );

  stripeBody.set(
    "cancel_url",
    `${origin}/catalogo.html?checkout=cancelled`
  );

  /*
   * Por ahora Micté enviará a Canadá.
   */
  stripeBody.set(
    "shipping_address_collection[allowed_countries][0]",
    "CA"
  );

  stripeBody.set(
    "billing_address_collection",
    "required"
  );

  stripeBody.set(
    "phone_number_collection[enabled]",
    "true"
  );

  let index = 0;

  for (const id of ids) {
    const product = products.get(id);
    const quantity = quantities.get(id);

    if (!product) {
      throw new HttpError(
        400,
        "Uno de los productos ya no existe."
      );
    }

    if (
      Number(product.is_active) !== 1 ||
      Number(product.stock) <= 0
    ) {
      throw new HttpError(
        400,
        `${product.name} ya no está disponible.`
      );
    }

    const priceCents = Number(product.price_cents);

    if (
      !Number.isSafeInteger(priceCents) ||
      priceCents < 0
    ) {
      throw new HttpError(
        500,
        "Uno de los productos tiene un precio inválido."
      );
    }

    const currency = String(product.currency || "CAD")
      .toLowerCase();

    stripeBody.set(
      `line_items[${index}][price_data][currency]`,
      currency
    );

    stripeBody.set(
      `line_items[${index}][price_data][unit_amount]`,
      String(priceCents)
    );

    stripeBody.set(
      `line_items[${index}][price_data][product_data][name]`,
      product.name
    );

    stripeBody.set(
      `line_items[${index}][price_data][product_data][metadata][product_id]`,
      String(product.id)
    );

    stripeBody.set(
      `line_items[${index}][price_data][product_data][metadata][product_sku]`,
      String(product.sku)
    );

    stripeBody.set(
      `line_items[${index}][quantity]`,
      String(quantity)
    );

    index++;
  }

  const stripeResponse = await fetch(
    "https://api.stripe.com/v1/checkout/sessions",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: stripeBody
    }
  );

  const stripeData = await stripeResponse.json();

  if (
    !stripeResponse.ok ||
    !stripeData.url
  ) {
    console.error(
      "Error creando Checkout Session:",
      stripeData?.error?.type,
      stripeData?.error?.message
    );

    throw new HttpError(
      502,
      "No se pudo iniciar el pago."
    );
  }

  return json({
    success: true,
    checkout_url: stripeData.url,
    session_id: stripeData.id
  });
}

/* =========================================================
   CONFIRMAR CHECKOUT DE STRIPE
   ========================================================= */

async function getCheckoutSessionStatus(url, env) {
  const sessionId = String(
    url.searchParams.get("session_id") || ""
  ).trim();

  if (
    !sessionId ||
    sessionId.length > 255 ||
    !/^cs_[A-Za-z0-9_]+$/.test(sessionId)
  ) {
    throw new HttpError(
      400,
      "La sesión de pago no es válida."
    );
  }

  const session = await getStripeCheckoutSession(
    sessionId,
    env
  );

  if (
    session?.metadata?.integration !==
    STRIPE_CHECKOUT_INTEGRATION
  ) {
    throw new HttpError(
      404,
      "La sesión de pago no pertenece a Micté."
    );
  }

  const paid =
    session.mode === "payment" &&
    String(session.currency || "").toLowerCase() === "cad" &&
    session.status === "complete" &&
    session.payment_status === "paid";

  if (!paid) {
    return json({
      success: true,
      paid: false,
      checkout_status: String(session.status || ""),
      payment_status: String(session.payment_status || "")
    });
  }

  /*
   * El webhook normalmente ya habrá guardado el pedido.
   * Si la redirección del cliente llega primero, esta llamada
   * lo guarda también. savePaidStripeOrder es idempotente.
   */
  await savePaidStripeOrder(session, env);

  const order = await env.DB.prepare(`
    SELECT
      id,
      payment_status
    FROM orders
    WHERE payment_reference = ?
    LIMIT 1
  `)
    .bind(sessionId)
    .first();

  if (!order || order.payment_status !== "paid") {
    throw new HttpError(
      500,
      "El pago fue confirmado, pero el pedido no pudo verificarse."
    );
  }

  return json({
    success: true,
    paid: true,
    order_id: order.id,
    payment_status: order.payment_status
  });
}

async function getStripeCheckoutSession(sessionId, env) {
  if (!env.STRIPE_SECRET_KEY) {
    throw new HttpError(
      500,
      "Stripe no está configurado."
    );
  }

  const endpoint =
    `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`;

  const response = await fetch(endpoint, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`
    }
  });

  const data = await response.json();

  if (response.status === 404) {
    throw new HttpError(
      404,
      "La sesión de pago no existe."
    );
  }

  if (!response.ok) {
    console.error(
      "Error consultando Checkout Session:",
      data?.error?.type,
      data?.error?.message
    );

    throw new HttpError(
      502,
      "No se pudo verificar el pago con Stripe."
    );
  }

  return data;
}


/* =========================================================
   PRODUCTOS ADMIN
   ========================================================= */

async function getAdminProducts(env) {
  const { results } = await env.DB.prepare(`
    ${PRODUCT_SELECT}
    ORDER BY p.created_at DESC
  `).all();

  return json({
    success: true,
    products: results
  });
}

/* =========================================================
   CREAR PRODUCTO
   ========================================================= */

async function createProduct(request, env) {
  const form = await request.formData();
  const data = parseProductForm(form);

  const image = form.get("image");

  if (!(image instanceof File) || image.size === 0) {
    throw new HttpError(
      400,
      "Selecciona una imagen para la Catrina."
    );
  }

  validateImage(image);

  const productId = crypto.randomUUID();
  const imageId = crypto.randomUUID();
  const slug = await createUniqueSlug(env.DB, data.name);
  const sku = await createNextSku(env.DB);

  let uploadedImage = null;

  try {
    uploadedImage = await uploadImage(
      env,
      image,
      productId
    );

    const statements = [];

    if (data.isFeatured === 1) {
    statements.push(
        env.DB.prepare(`
        UPDATE products
        SET
            is_featured = 0,
            updated_at = CURRENT_TIMESTAMP
        WHERE is_featured = 1
        `)
    );
    }

    statements.push(
    env.DB.prepare(`
        INSERT INTO products (
        id,
        sku,
        name,
        slug,
        description,
        price_cents,
        currency,
        stock,
        material,
        crafting_time,
        weight_kg,
        height_cm,
        width_cm,
        depth_cm,
        is_featured,
        is_active
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     `).bind(
        productId,
        sku,
        data.name,
        slug,
        data.description,
        data.priceCents,
        "CAD",
        data.stock,
        data.material,
        data.craftingTime,
        data.weightKg,
        data.heightCm,
        data.widthCm,
        data.depthCm,
        data.isFeatured,
        data.isActive
    )
    );

    statements.push(
    env.DB.prepare(`
        INSERT INTO product_images (
        id,
        product_id,
        image_url,
        alt_text,
        is_primary,
        display_order
        )
        VALUES (?, ?, ?, ?, 1, 0)
    `).bind(
        imageId,
        productId,
        uploadedImage.url,
        data.name
    )
    );

    await env.DB.batch(statements);

    const product = await getProductById(
      env.DB,
      productId
    );

    return json(
      {
        success: true,
        product
      },
      201
    );
  } catch (error) {
    if (uploadedImage) {
      await safeDeleteR2(
        env,
        uploadedImage.key
      );
    }

    throw error;
  }
}

/* =========================================================
   EDITAR PRODUCTO
   ========================================================= */

async function updateProduct(request, env, productId) {
  const current = await env.DB.prepare(`
    SELECT
      p.id,
      p.slug,
      i.image_url
    FROM products p
    LEFT JOIN product_images i
      ON i.product_id = p.id
      AND i.is_primary = 1
    WHERE p.id = ?
    LIMIT 1
  `)
    .bind(productId)
    .first();

  if (!current) {
    throw new HttpError(
      404,
      "La Catrina no existe."
    );
  }

  const form = await request.formData();
  const data = parseProductForm(form);

  const image = form.get("image");

  const hasNewImage =
    image instanceof File &&
    image.size > 0;

  let uploadedImage = null;

  if (hasNewImage) {
    validateImage(image);

    uploadedImage = await uploadImage(
      env,
      image,
      productId
    );
  }

  try {
    const statements = [];

    if (data.isFeatured === 1) {
      statements.push(
        env.DB.prepare(`
        UPDATE products
        SET
            is_featured = 0,
            updated_at = CURRENT_TIMESTAMP
        WHERE is_featured = 1
            AND id != ?
        `).bind(productId)
     );
    }

    statements.push(
     env.DB.prepare(`
        UPDATE products
        SET
        name = ?,
        description = ?,
        price_cents = ?,
        currency = ?,
        stock = ?,
        material = ?,
        crafting_time = ?,
        weight_kg = ?,
        height_cm = ?,
        width_cm = ?,
        depth_cm = ?,
        is_featured = ?,
        is_active = ?,
        updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
     `).bind(
        data.name,
        data.description,
        data.priceCents,
        "CAD",
        data.stock,
        data.material,
        data.craftingTime,
        data.weightKg,
        data.heightCm,
        data.widthCm,
        data.depthCm,
        data.isFeatured,
        data.isActive,
        productId
     )
    );

    if (uploadedImage) {
      statements.push(
        env.DB.prepare(`
          DELETE FROM product_images
          WHERE product_id = ?
            AND is_primary = 1
        `).bind(productId)
      );

      statements.push(
        env.DB.prepare(`
          INSERT INTO product_images (
            id,
            product_id,
            image_url,
            alt_text,
            is_primary,
            display_order
          )
          VALUES (?, ?, ?, ?, 1, 0)
        `).bind(
          crypto.randomUUID(),
          productId,
          uploadedImage.url,
          data.name
        )
      );
    } else {
      statements.push(
        env.DB.prepare(`
          UPDATE product_images
          SET alt_text = ?
          WHERE product_id = ?
            AND is_primary = 1
        `).bind(
          data.name,
          productId
        )
      );
    }

    await env.DB.batch(statements);

    if (
      uploadedImage &&
      current.image_url
    ) {
      const oldKey = getR2KeyFromUrl(
        current.image_url
      );

      if (oldKey) {
        await safeDeleteR2(env, oldKey);
      }
    }

    const product = await getProductById(
      env.DB,
      productId
    );

    return json({
      success: true,
      product
    });
  } catch (error) {
    if (uploadedImage) {
      await safeDeleteR2(
        env,
        uploadedImage.key
      );
    }

    throw error;
  }
}

/* =========================================================
   ELIMINAR PRODUCTO
   ========================================================= */

async function deleteProduct(env, productId) {
  const product = await env.DB.prepare(`
    SELECT id, name
    FROM products
    WHERE id = ?
    LIMIT 1
  `)
    .bind(productId)
    .first();

  if (!product) {
    throw new HttpError(
      404,
      "La Catrina no existe."
    );
  }

  const { results: images } =
    await env.DB.prepare(`
      SELECT image_url
      FROM product_images
      WHERE product_id = ?
    `)
      .bind(productId)
      .all();

  await env.DB.prepare(`
    DELETE FROM products
    WHERE id = ?
  `)
    .bind(productId)
    .run();

  const r2Keys = images
    .map(image =>
      getR2KeyFromUrl(image.image_url)
    )
    .filter(Boolean);

  await Promise.allSettled(
    r2Keys.map(key =>
      env.IMAGES.delete(key)
    )
  );

  return json({
    success: true,
    deletedId: productId
  });
}

/* =========================================================
   OBTENER UN PRODUCTO
   ========================================================= */

async function getProductById(db, productId) {
  return db.prepare(`
    ${PRODUCT_SELECT}
    WHERE p.id = ?
    LIMIT 1
  `)
    .bind(productId)
    .first();
}

/* =========================================================
   VALIDAR FORMULARIO
   ========================================================= */

function parseProductForm(form) {
  return {
    name: requiredText(
      form,
      "name",
      "Nombre",
      255
    ),

    description: requiredText(
      form,
      "description",
      "Descripción",
      300
    ),

    priceCents: requiredInteger(
      form,
      "price_cents",
      "Precio",
      0
    ),

    stock: requiredAvailability(form),

    material: requiredText(
      form,
      "material",
      "Material",
      255
    ),

    craftingTime: optionalText(
      form,
      "crafting_time",
      255
    ),

    weightKg: optionalNumber(
      form,
      "weight_kg",
      "Peso"
    ),

    heightCm: optionalNumber(
      form,
      "height_cm",
      "Alto"
    ),

    widthCm: optionalNumber(
      form,
      "width_cm",
      "Ancho"
    ),

    depthCm: optionalNumber(
      form,
      "depth_cm",
      "Profundidad"
    ),

    isFeatured:
      form.get("is_featured") === "1"
        ? 1
        : 0,

    isActive:
      form.get("is_active") === "1"
        ? 1
        : 0
  };
}

function requiredText(
  form,
  field,
  label,
  maxLength
) {
  const value = String(
    form.get(field) ?? ""
  ).trim();

  if (!value) {
    throw new HttpError(
      400,
      `${label} es obligatorio.`
    );
  }

  if (value.length > maxLength) {
    throw new HttpError(
      400,
      `${label} es demasiado largo.`
    );
  }

  return value;
}

function optionalText(
  form,
  field,
  maxLength
) {
  const value = String(
    form.get(field) ?? ""
  ).trim();

  if (!value) return null;

  if (value.length > maxLength) {
    throw new HttpError(
      400,
      "Uno de los campos es demasiado largo."
    );
  }

  return value;
}


function requiredInteger(form, field, label, min) {
  const raw = String(form.get(field) ?? "").trim();
  const value = Number(raw);

  if (
    raw === "" ||
    !Number.isInteger(value) ||
    value < min
  ) {
    throw new HttpError(
      400,
      `${label} no es válido.`
    );
  }

  return value;
}

function requiredAvailability(form) {
  const value = String(form.get("stock") ?? "").trim();

  if (value !== "0" && value !== "1") {
    throw new HttpError(
      400,
      "La disponibilidad no es válida."
    );
  }

  return Number(value);
}

function optionalNumber(form, field, label) {
  const raw = String(form.get(field) ?? "").trim();

  if (raw === "") return null;

  const value = Number(raw);

  if (!Number.isFinite(value) || value < 0) {
    throw new HttpError(
      400,
      `${label} no es válido.`
    );
  }

  return value;
}

/* =========================================================
   VALIDAR IMAGEN
   ========================================================= */

function validateImage(file) {
  if (!IMAGE_TYPES.has(file.type)) {
    throw new HttpError(
      400,
      "La imagen debe ser JPG, PNG o WebP."
    );
  }

  if (file.size > MAX_IMAGE_SIZE) {
    throw new HttpError(
      400,
      "La imagen no puede superar los 5 MB."
    );
  }
}

/* =========================================================
   SUBIR IMAGEN A R2
   ========================================================= */

async function uploadImage(
  env,
  file,
  productId
) {
  const extension =
    IMAGE_TYPES.get(file.type);

  const key =
    `products/${productId}/` +
    `${crypto.randomUUID()}.${extension}`;

  await env.IMAGES.put(
    key,
    file,
    {
      httpMetadata: {
        contentType: file.type,
        cacheControl:
          "public, max-age=31536000, immutable"
      }
    }
  );

  return {
    key,
    url: `/media/${key}`
  };
}

/* =========================================================
   SERVIR IMAGEN DESDE R2
   ========================================================= */

async function serveImage(pathname, env) {
  const encodedKey = pathname.slice(
    "/media/".length
  );

  let key;

  try {
    key = decodeURIComponent(encodedKey);
  } catch {
    return new Response(
      "Ruta de imagen inválida.",
      { status: 400 }
    );
  }

  if (
    !key ||
    !key.startsWith("products/")
  ) {
    return new Response(
      "Imagen no encontrada.",
      { status: 404 }
    );
  }

  const object = await env.IMAGES.get(key);

  if (!object) {
    return new Response(
      "Imagen no encontrada.",
      { status: 404 }
    );
  }

  const headers = new Headers();

  object.writeHttpMetadata(headers);

  headers.set(
    "etag",
    object.httpEtag
  );

  headers.set(
    "Cache-Control",
    "public, max-age=31536000, immutable"
  );

  headers.set(
    "X-Content-Type-Options",
    "nosniff"
  );

  return new Response(
    object.body,
    {
      status: 200,
      headers
    }
  );
}

/* =========================================================
   ELIMINAR IMAGEN R2 DE FORMA SEGURA
   ========================================================= */

async function safeDeleteR2(env, key) {
  try {
    await env.IMAGES.delete(key);
  } catch (error) {
    console.error(
      "No se pudo eliminar la imagen de R2:",
      error
    );
  }
}

function getR2KeyFromUrl(imageUrl) {
  if (
    typeof imageUrl !== "string" ||
    !imageUrl.startsWith("/media/")
  ) {
    return null;
  }

  return imageUrl.slice(
    "/media/".length
  );
}

/* =========================================================
   SLUG AUTOMÁTICO
   ========================================================= */

async function createNextSku(db) {
  const result = await db.prepare(`
    INSERT INTO app_counters (name, value)
    VALUES ('product_sku', 1)

    ON CONFLICT(name)
    DO UPDATE SET value = value + 1

    RETURNING value
  `).first();

  return `CAT-${String(result.value).padStart(3, "0")}`;
}

async function createUniqueSlug(
  db,
  name
) {
  const base =
    slugify(name) || "catrina";

  let slug = base;
  let suffix = 2;

  while (true) {
    const exists =
      await db.prepare(`
        SELECT id
        FROM products
        WHERE slug = ?
        LIMIT 1
      `)
        .bind(slug)
        .first();

    if (!exists) {
      return slug;
    }

    slug = `${base}-${suffix}`;
    suffix++;
  }
}

function slugify(value) {
  return String(value)
    .normalize("NFD")
    .replace(
      /[\u0300-\u036f]/g,
      ""
    )
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/* =========================================================
   RESPUESTAS
   ========================================================= */

function json(data, status = 200) {
  return Response.json(
    data,
    { status }
  );
}

function handleError(error) {
  console.error(error);

  if (error instanceof HttpError) {
    return json(
      {
        success: false,
        error: error.message
      },
      error.status
    );
  }

  const message =
    String(error?.message || "");

  if (
    message.includes(
      "UNIQUE constraint failed: products.sku"
    )
  ) {
    return json(
      {
        success: false,
        error:
          "Ya existe una Catrina con ese SKU."
      },
      409
    );
  }

  if (
    message.includes(
      "UNIQUE constraint failed: products.slug"
    )
  ) {
    return json(
      {
        success: false,
        error:
          "Ya existe un producto con ese identificador."
      },
      409
    );
  }

  return json(
    {
      success: false,
      error:
        "Ocurrió un error interno en el servidor."
    },
    500
  );
}