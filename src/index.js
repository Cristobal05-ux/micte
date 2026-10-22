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

                i.image_url,
                i.alt_text

                FROM products p

                LEFT JOIN product_images i
                ON i.product_id = p.id
                AND i.is_primary = 1

                WHERE p.is_active = 1

                ORDER BY p.created_at DESC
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