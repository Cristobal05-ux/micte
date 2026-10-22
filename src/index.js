export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // =========================
    // API - PRODUCTOS
    // =========================
    if (
      url.pathname === "/api/products" &&
      request.method === "GET"
    ) {
      try {
        const { results } = await env.DB
          .prepare(`
            SELECT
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
              is_active,
              created_at
            FROM products
            WHERE is_active = 1
            ORDER BY created_at DESC
          `)
          .all();

        return Response.json({
          success: true,
          products: results
        });

      } catch (error) {
        console.error(error);

        return Response.json(
          {
            success: false,
            error: "No se pudieron obtener los productos."
          },
          {
            status: 500
          }
        );
      }
    }

    // Todo lo demás sigue mostrando tu página normal
    return env.ASSETS.fetch(request);
  }
};