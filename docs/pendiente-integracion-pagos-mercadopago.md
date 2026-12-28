
# Suscripción recurrente con MercadoPago (alta de empresa)

## Flujo

1. `POST /api/v2/companys/register` (empresa primaria) crea la empresa en `'P'`, el dueño
   activo y la suscripción en `PENDING` con `gateway: 'MERCADOPAGO'` (`is_effective: false`).
2. Fuera de la transacción, `saasCheckout.service.ts` → `createPaymentLink` crea el Preapproval
   en MercadoPago con `status: 'pending'` (sin prueba gratis) y guarda `gateway_subscription_id`.
3. Al dueño le llega el email `COMPANY_WELCOME` con el link (`init_point`). Si MercadoPago
   o el email fallan, el alta queda pendiente (el reenvío del link está pendiente de construir).
4. El dueño autoriza su tarjeta; MercadoPago cobra la primera cuota y luego cada período.
5. Webhook `POST /api/v2/saas/webhooks/mercadopago` (`saasWebhook.service.ts`), firma validada:
   - `subscription_authorized_payment` → `GET /authorized_payments/{id}`:
     - pago `approved`: factura `SaaSInvoice` (una por cobro, `gateway_invoice_id` único),
       período `debit_date` + 1 o 12 meses, suscripción `ACTIVE` y vigente. Con el primer cobro
       se activa la empresa titular y se envía `COMPANY_ACTIVATED`.
     - pago rechazado (`rejected` / `recycling`): `ACTIVE` → `PAST_DUE`, sigue vigente.
   - `subscription_preapproval` → `GET /preapproval/{id}`: `cancelled` → `CANCELED` con
     `cancel_at_period_end`, sigue vigente hasta `current_period_end`.
6. Job nocturno (`subscriptionExpiration.job.ts`) quita la vigencia:
   - `CANCELED`: al terminar el período.
   - MercadoPago `ACTIVE`/`PAST_DUE`: 3 días de gracia tras el fin del período (`CHARGE_WINDOW_HOURS = 72`),
     en los que MercadoPago cobra o reintenta. Debe ser menor que la tolerancia de 7 días de
     `resolvePeriodEnd` para que un cobro recuperado pague el período desde su fecha programada.
   - Manuales: al terminar el período.

Las empresas hermanas se suman a la suscripción existente: no generan link.

## Alta pública con tarjeta (portal de reservas)

`POST /api/v2/saas/checkout` (`checkout.service.ts`), llamado por el Brick del wizard de FRONTEND_BOOKING:

1. Una transacción corta registra el dueño, la empresa en `'P'` y la suscripción `PENDING`, y confirma.
2. Recién después se crea el Preapproval `authorized` con el `cardToken` del Brick (`subscribeWithCard`).
3. Si el pago falla por cualquier motivo (tarjeta rechazada, timeout, error de la base), se cancela en
   MercadoPago el Preapproval que haya alcanzado a crearse —buscado por `external_reference` si su
   respuesta no llegó— y el tenant se borra físicamente (`purgeUnpaidTenant`): el cliente reintenta
   desde cero con el mismo correo y documento. Si la verificación o el borrado fallan queda un
   `logger.error` para revisarlo a mano.
4. Con el pago aprobado sale `COMPANY_WELCOME` y la empresa se activa con el webhook del primer cobro.

La búsqueda por `external_reference` filtra por `payer_email`: en producción es el correo del dueño
nuevo; en sandbox es el comprador de prueba compartido, así que puede no encontrarlo si tiene más de
100 preapprovals.

> **Problema conocido:** si MercadoPago alcanza a cobrar la primera cuota pero su respuesta no llega
> (timeout), el preapproval se cancela y el tenant se borra, pero **ese cobro no se reembolsa**: el
> cliente queda cobrado y sin cuenta. Es poco probable porque la cancelación ocurre segundos después
> de crearlo, y el aviso del cobro llega al webhook como `logger.error` ("sin suscripción para el
> preapproval…") para reembolsarlo a mano desde el panel de MercadoPago.
>
> **Parche posible:** reembolsar automáticamente (API de reembolsos de MercadoPago) los cobros
> aprobados del preapproval al descartar el alta, y en el webhook los cobros aprobados cuyo
> `external_reference` apunte a una suscripción que ya no existe.
>
> **Solución de fondo propuesta:** que el portal solo registre empresa (`'P'`), dueño y suscripción
> `PENDING`, sin tarjeta, y redirija a ADMIN_APP, donde el dueño ve el estado de su pago y paga con
> el Brick (endpoint nuevo `POST /saas/subscription/:tenantId/pay-card`, que cancela el link
> pendiente antes de crear el preapproval) o por link. Como la cuenta ya existe antes de cualquier
> pago, un timeout no borra nada: se busca el preapproval por `external_reference`, se guarda y el
> webhook registra el cobro. Se reutilizan el alta del panel, el link y su reenvío, "Adquirir plan",
> `subscribeWithCard` y el Brick de `UpdateCardModal`. Mientras no pague, `planLimits.service` ya
> bloquea crear recursos. Falta decidir:
> - Login al redirigir: login con el correo precargado (simple) o sesión directa con un código de un solo uso.
> - Conversión: el dueño debería caer directo en la pantalla de pago con el Brick listo.
> - Empresas que nunca pagan: job que borre físicamente (`purgeUnpaidTenant`) los tenants `'P'` sin
>   cobros tras N días.

## Variables de entorno

- `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`: de prueba o de producción según el ambiente.
- `MP_ENV`: `sandbox` (credenciales de prueba, el pagador es `MP_TEST_PAYER_EMAIL`) o `production`.
  Es independiente de `NODE_ENV`, así se prueba en un servidor https con credenciales de prueba.
- `FRONT_ADMIN_BOOKING`: URL https del ADMIN_APP — es el `back_url` del checkout.
- Webhook en el panel de MercadoPago: `https://<backend>/api/v2/saas/webhooks/mercadopago`, en
  "Modo de prueba" o "Modo productivo" (cada uno con su clave secreta), eventos
  "Planes y suscripciones" (`subscription_preapproval`, `subscription_authorized_payment`).

## Pendiente

- Cambiar de plan con la suscripción vigente (`PUT /preapproval/{id}`): no hay endpoint y
  "Mejorar plan" del panel solo muestra un aviso. Falta definir si el precio nuevo rige desde el
  próximo cobro o con prorrateo.
- Empresa que nunca paga: el link vence a los 3 días y el dueño puede pedir otro con "Adquirir plan",
  pero la empresa queda en `'P'` sin límite (falta definir recordatorio o limpieza).
- `purchasesInProgress` (`subscription.service.ts`) es un `Set` en memoria: evita dos compras
  simultáneas solo con una instancia del servidor. Con varios servidores pasar a un candado en la
  base: columna `purchase_locked_until` en `saas_subscriptions`, tomado con un UPDATE condicional
  (`WHERE purchase_locked_until IS NULL OR purchase_locked_until < now`, 1 fila afectada = candado),
  liberado en el `finally` y con vencimiento (~2 min) por si el servidor se cae a mitad. No usar
  Redis: es opcional (`REDIS_ENABLED`) y sin él el candado no protegería.

Ya hecho: reenviar el link de pago (`POST /saas/subscription/:tenantId/payment-link`), adquirir
plan sin vigencia (`/purchase`, cancela el preapproval anterior —también el de una suscripción
suspendida por falta de pago— y genera uno nuevo), cancelar (`/cancel`), reactivar (`/reactivate`),
cambiar tarjeta (`/card`) y sincronizar a mano (`/sync`, solo system). Un aviso del webhook cuyo
preapproval no tiene suscripción se registra con `logger.error` y se resuelve con `/sync`.

## Notas de sandbox (para no perder tiempo la próxima vez)

Cosas no obvias que costaron varias vueltas al probar esto en desarrollo:

- **Comprador y vendedor de prueba son cuentas distintas** — las "Credenciales de prueba"
  de tu propia app YA actúan en nombre de un vendedor de prueba autogenerado (no hace falta
  loguearse como él ni crear una app aparte). El comprador de prueba es una cuenta separada
  ("Cuentas de prueba" → Buyer Test User) — su email real está en su perfil, no es
  `test_user_<UserID>@testuser.com` armado a mano (esa construcción no funcionó, dio "User
  bad request" hasta usar el email exacto que muestra el perfil de la cuenta).
- Si accidentalmente usás las credenciales propias de la cuenta compradora como si fueran
  del vendedor, el error es "Payer and collector cannot be the same user" — literal y claro.
- Al pagar en el checkout de MercadoPago, si tu navegador tiene sesión iniciada con la
  cuenta real en cualquier pestaña, puede aparecer "Una de las partes... es de prueba"
  incluso en incógnito (fingerprint/cookies de terceros) — usar un navegador distinto por
  completo para loguearte como comprador de prueba, no solo otra pestaña.
- En el formulario de tarjeta de prueba, el campo **"Nombre del titular" no es un nombre**:
  hay que poner la palabra clave del resultado que querés simular (`APRO` = aprobado,
  `OTHE` = rechazado, `CONT` = pendiente, `CALL` = rechazado con validación) — dejar un
  nombre real ahí da un resultado indefinido.
- **Cuentas que funcionaron** (prueba de suscripción pagada de punta a punta):
  - `MP_ACCESS_TOKEN`: credenciales del **Seller Test User** (el token termina en su ID de usuario).
  - `MP_TEST_PAYER_EMAIL`: correo del **Buyer Test User** — el comprador no necesita app propia.
  - El link se abrió en un navegador sin sesión de la cuenta real; el checkout no pidió login,
    pidió un e-mail al confirmar: va el mismo correo del Buyer (`gateway_payer_email`), nunca uno real.
- **Documento del titular**: el campo DNI de Perú acepta 8 dígitos (`12345678`); el `123456789`
  del panel es genérico. En sandbox el documento no se valida.
- Los seeders no corren al arrancar el servidor: en una base nueva (Railway) hay que ejecutar
  `npm run seed` a mano (en la consola de Railway: `export PATH=/mise/shims:$PATH` antes).
