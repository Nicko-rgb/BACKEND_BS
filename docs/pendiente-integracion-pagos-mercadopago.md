
# Suscripción recurrente con MercadoPago (alta de empresa)

## Flujo

1. `POST /api/v2/companys/register` (empresa primaria) crea la empresa en `'P'`, el dueño
   inhabilitado y la suscripción en `PENDING` con `gateway: 'MERCADOPAGO'` (`is_effective: false`).
2. Fuera de la transacción, `saasCheckout.service.ts` → `createPaymentLink` crea el Preapproval
   en MercadoPago con `status: 'pending'` (sin prueba gratis) y guarda `mp_preapproval_id`.
3. Al dueño le llega el email `COMPANY_PENDING_PAYMENT` con el link (`init_point`). Si MercadoPago
   o el email fallan, el alta queda pendiente (el reenvío del link está pendiente de construir).
4. El dueño autoriza su tarjeta; MercadoPago cobra la primera cuota y luego cada período.
5. Webhook `POST /api/v2/saas/webhooks/mercadopago` (`saasWebhook.service.ts`), firma validada:
   - `subscription_authorized_payment` → `GET /authorized_payments/{id}`:
     - pago `approved`: factura `SaaSInvoice` (una por cobro, `gateway_invoice_id` único),
       período `debit_date` + 1 o 12 meses, suscripción `ACTIVE` y vigente. Con el primer cobro
       se habilitan la empresa titular y el dueño, y se envía `COMPANY_REGISTERED`.
     - pago rechazado (`rejected` / `recycling`): `ACTIVE` → `PAST_DUE`, sigue vigente.
   - `subscription_preapproval` → `GET /preapproval/{id}`: `cancelled` → `CANCELED` con
     `cancel_at_period_end`, sigue vigente hasta `current_period_end`.
6. Job nocturno (`subscriptionExpiration.job.ts`) quita la vigencia:
   - `CANCELED`: al terminar el período.
   - MercadoPago `ACTIVE`/`PAST_DUE`: 10 días después del fin del período (reintentos de MercadoPago).
   - Manuales: al terminar el período.

Las empresas hermanas se suman a la suscripción existente: no generan link.

## Variables de entorno

- `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET`: de prueba o de producción según el ambiente.
- `MP_ENV`: `sandbox` (credenciales de prueba, el pagador es `MP_TEST_PAYER_EMAIL`) o `production`.
  Es independiente de `NODE_ENV`, así se prueba en un servidor https con credenciales de prueba.
- `FRONT_ADMIN_BOOKING`: URL https del ADMIN_APP — es el `back_url` del checkout.
- Webhook en el panel de MercadoPago: `https://<backend>/api/v2/saas/webhooks/mercadopago`, en
  "Modo de prueba" o "Modo productivo" (cada uno con su clave secreta), eventos
  "Planes y suscripciones" (`subscription_preapproval`, `subscription_authorized_payment`).

## Pendiente

- Reenviar el link de pago de una suscripción `PENDING` (y qué hacer si nunca se paga).
- Cancelar o cambiar de plan desde el panel (`PUT /preapproval/{id}`).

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
    pidió un e-mail al confirmar: va el mismo correo del Buyer (`mp_payer_email`), nunca uno real.
- **Documento del titular**: el campo DNI de Perú acepta 8 dígitos (`12345678`); el `123456789`
  del panel es genérico. En sandbox el documento no se valida.
- Los seeders no corren al arrancar el servidor: en una base nueva (Railway) hay que ejecutar
  `npm run seed` a mano (en la consola de Railway: `export PATH=/mise/shims:$PATH` antes).
