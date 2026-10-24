/* Traducciones opcionales por ID REAL de la API (no por posición en la lista).
 * Si falta una traducción, se conserva el texto original de la API.
 * No se incluyen precios, stock, moneda ni datos de Stripe aquí.
 * También se aceptan product.translations.en/fr o name_en, description_fr, etc.
 * cuando la API incorpore esos campos en el futuro.
 *
 * Ejemplo de estructura (sustituye el ID y los textos antes de descomentar):
 * "ID_REAL": {
 *   en: { name: "Original proper name", description: "English description",
 *         alt_text: "Image description", material: "Red clay", crafting_time: "3 weeks" },
 *   fr: { name: "Nom propre original", description: "Description française",
 *         alt_text: "Description de l’image", material: "Argile rouge", crafting_time: "3 semaines" }
 * }
 */
window.MICTE_PRODUCTOS_IDIOMAS = {};
