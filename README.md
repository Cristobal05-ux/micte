# Micté

Micté es una tienda en línea enfocada en la venta de **Catrinas artesanales de Capula, Michoacán**, orientada principalmente al mercado canadiense.

El proyecto busca combinar una presentación visual de estilo artesanal y premium con un sistema de comercio electrónico que permita consultar piezas disponibles, agregarlas a una bolsa de compra y realizar pagos de forma segura mediante Stripe.

## Acceso al proyecto

Sitio desplegado:

```text
https://micte.mictemexico.workers.dev
```

El código fuente se encuentra almacenado en un repositorio privado de GitHub y el despliegue se realiza automáticamente mediante Cloudflare al actualizar la rama `main`.

## Tecnologías utilizadas

### Frontend

- HTML5
- CSS3
- JavaScript
- LocalStorage para la bolsa de compra

### Backend e infraestructura

- Cloudflare Workers
- Cloudflare D1
- Cloudflare R2
- Cloudflare Static Assets
- Cloudflare Access
- Wrangler

### Pagos

- Stripe Checkout
- Stripe Webhooks

### Control de versiones

- Git
- GitHub

## Estructura general

```text
micte/
├── public/
│   ├── index.html
│   ├── catalogo.html
│   ├── nuestra-historia.html
│   ├── admin/
│   ├── assets/
│   └── imagenes/
│
├── src/
│   └── index.js
│
└── wrangler.jsonc
```

La carpeta `public/` contiene el frontend de la tienda.

`src/index.js` contiene el Worker de Cloudflare encargado de la API, acceso a la base de datos, imágenes y comunicación con Stripe.

`wrangler.jsonc` contiene la configuración necesaria para conectar el proyecto con los servicios de Cloudflare.

## Arquitectura

El navegador no tiene acceso directo a la base de datos ni a las credenciales de los servicios externos.

```text
Usuario
   │
   ▼
HTML / CSS / JavaScript
   │
   ▼
Cloudflare Worker
   │
   ├── D1 → productos y pedidos
   ├── R2 → imágenes
   ├── Stripe → pagos
   └── Static Assets → archivos del sitio
```

El frontend se comunica con el Worker mediante diferentes endpoints de la API.

Por ejemplo:

```text
catalogo.js
    │
    ▼
GET /api/products
    │
    ▼
Cloudflare Worker
    │
    ▼
Cloudflare D1
```

## Cloudflare

Cloudflare funciona como la infraestructura principal del proyecto.

### D1

Se utiliza como base de datos para almacenar información como:

- Productos
- Imágenes asociadas
- Pedidos
- Productos incluidos en cada pedido

### R2

Se utiliza para almacenar las imágenes de las Catrinas.

El bucket permanece privado y las imágenes necesarias para el sitio se sirven mediante el Worker.

### Workers

El Worker funciona como backend y se encarga de:

- Consultar productos
- Administrar productos
- Acceder a D1
- Acceder a R2
- Crear sesiones de pago
- Verificar pagos
- Procesar webhooks de Stripe

## Stripe

Los pagos se realizan utilizando **Stripe Checkout**.

El flujo general es:

```text
Bolsa de compra
      │
      ▼
Cloudflare Worker
      │
      ▼
Stripe Checkout
      │
      ▼
Pago
      │
      ▼
Webhook
      │
      ▼
Pedido guardado en D1
```

Los precios utilizados para crear el pago se consultan nuevamente desde D1.

El sistema no confía en precios enviados directamente desde el navegador.

Después del pago, el servidor verifica la sesión de Stripe antes de confirmar la compra y vaciar la bolsa del usuario.

## Seguridad

El proyecto aplica varias medidas para evitar exponer información sensible.

- El navegador nunca tiene acceso directo a Cloudflare D1.
- Las claves privadas de Stripe no se encuentran en el frontend.
- Los secretos se almacenan como variables seguras de Cloudflare.
- Los precios se validan nuevamente en el servidor antes de crear un pago.
- Los webhooks de Stripe verifican su firma antes de procesar un pedido.
- Los pedidos incluyen protección contra registros duplicados.
- El bucket R2 permanece privado.
- El panel administrativo está protegido mediante Cloudflare Access.
- La bolsa únicamente almacena identificadores y cantidades en `localStorage`.

Las credenciales y secretos nunca deben almacenarse directamente en el repositorio.

## Mercado

- Mercado principal: Canadá
- Moneda utilizada: CAD
- Producto principal: Catrinas artesanales de Capula, Michoacán
