# Conectar Mercado Pago con OAuth

Estado: **implementado** (2026-12-15). Falta la prueba con una cuenta de MP real o de prueba (sección 8).

## 1. Objetivo

La empresa conecta su cuenta de Mercado Pago (MP) a una sucursal con el botón **Conectar Mercado Pago**.
No crea una aplicación ni copia credenciales.

| | Quién lo necesita |
|---|---|
| Cuenta de Mercado Pago | Cada empresa |
| Aplicación de MP, Client ID y Client Secret | Solo Booking Sport (una vez) |

- El dinero de las reservas va directo a la cuenta de MP de la empresa. Nunca pasa por la de Booking Sport.
- Booking Sport no cobra comisión por reserva: no se envía `application_fee`.
- Las suscripciones a la plataforma no cambian: siguen con `MP_ACCESS_TOKEN`.

**Fuera de alcance:** Yape manual, otras pasarelas y el cobro de la reserva (ver sección 9).

## 2. Flujo

```
Panel: "Conectar Mercado Pago"
  → POST /payment-config/:sucursalPublicId/mercadopago-oauth/authorization
  ← { authorizationUrl }
Navegador → auth.mercadopago.com (inicia sesión y autoriza)
  → vuelve a {FRONT_ADMIN_BOOKING}/company/payments/mercadopago/callback?code=...&state=...
Panel → POST /payment-config/mercadopago-oauth/connection { code, state }
Backend → POST https://api.mercadopago.com/oauth/token
        → guarda los tokens encriptados
Panel → vuelve a Configuración de pagos con la sucursal seleccionada
```

MP vuelve al **panel**, no al backend: así el canje viaja con la sesión del usuario y se valida su permiso y alcance.

## 3. Configuración previa (manual, en el panel de MP)

- [x] Aplicación: la misma de las suscripciones, **BOOKING SPORT PLATAFORMA**.
- [ ] Registrar la URL de redirección exacta: `https://admin.redepor.com/company/payments/mercadopago/callback`.
      El backend la arma con `FRONT_ADMIN_BOOKING`: en el servidor debe ser `https://admin.redepor.com`.
      Debe ser https y estática. Para desarrollo local hace falta un túnel https.
- [x] Permisos de la aplicación: lectura, escritura y **acceso offline** (sin él no hay renovación).
- [x] Dejar PKCE desactivado. Si se activa, sus campos pasan a ser obligatorios y los tipos del SDK 3.1.0 no los incluyen.
- [ ] Copiar Client ID y Client Secret al `.env` del backend (local: listo; falta el servidor).

Variables nuevas (`.env.example` y `REQUIRED_ENV_VARS` en `server.ts`):

```
MP_OAUTH_CLIENT_ID=
MP_OAUTH_CLIENT_SECRET=
```

Se reutilizan `FRONT_ADMIN_BOOKING`, `MP_ENV` y `MP_CREDENTIALS_ENCRYPTION_KEY`.

## 4. Base de datos

`dsg_bss_mercadopago_credential`. La migración `050` agrega `mp_account_name` y `mp_account_email`:

| Campo | Valor con OAuth |
|---|---|
| `access_token_encrypted` | `access_token` encriptado |
| `refresh_token_encrypted` | `refresh_token` encriptado |
| `public_key` | `public_key` de la empresa |
| `mp_user_id` | `user_id` de MP |
| `mp_account_name`, `mp_account_email` | Titular y correo de la cuenta (`GET /users/me`) |
| `token_expires_at` | ahora + `expires_in` segundos |
| `environment` | `MP_ENV=sandbox` → `SANDBOX`, si no `PRODUCTION` |
| `is_active` | `false` = hay que reconectar |

## 5. Backend (`BACKEND_BS`)

### Endpoints (`paymentConfig.route.ts`, permiso `payment.account_manage`)

| Método y ruta | Acción |
|---|---|
| `POST /:sucursalPublicId/mercadopago-oauth/authorization` | **Nuevo.** Devuelve `{ authorizationUrl }` |
| `POST /mercadopago-oauth/connection` | **Nuevo.** Recibe `{ code, state }`, guarda y devuelve `{ tenantId, sucursalPublicId }` |
| `GET /:sucursalPublicId/mercadopago-credential` | **Cambia.** `{ connected, needsReconnect, environment, account }` |
| `DELETE /:sucursalPublicId/mercadopago-credential` | Igual |
| `POST /:sucursalPublicId/mercadopago-credential` | **Se elimina** (registro manual de tokens) |

### Archivos

| Archivo | Cambio |
|---|---|
| `src/config/mercadopago.ts` | `getOAuthAuthorizationUrl(state)`, `exchangeOAuthCode(code)` y `refreshOAuthToken(refreshToken)` |
| `companys/dto/paymentConfig.schema.ts` | `connectMercadoPagoSchema` (`code`, `state`); se elimina el schema manual |
| `companys/interfaces/paymentConfig.interface.ts` | Tipos de OAuth; se elimina `RegisterMercadoPagoCredentialInput` |
| `companys/dto/paymentConfig.dto.ts` | DTO de estado, sin tokens |
| `companys/controllers/paymentConfig.controller.ts` | Dos handlers nuevos |
| `companys/service/mercadoPagoConnection.service.ts` | **Nuevo.** Autorización, conexión, estado, desconexión y renovación |
| `companys/service/paymentConfig.service.ts` | Solo quedan las cuentas manuales |
| `companys/repository/mercadoPagoCredential.repository.ts` | Buscar por vencer y actualizar por `mp_user_id` + `environment` |
| `companys/jobs/mercadoPagoRenewal.job.ts` | **Nuevo.** Se registra en `src/jobs/index.ts` |
| `companys/database/models/MercadoPagoCredential.ts` | Quitar del comentario el uso del token global |

### Reglas del service

**Autorización**
1. Sucursal al alcance del usuario y de Perú (`resolveMercadoPagoSucursal`).
2. `state` = `encrypt()` de `{ purpose, sucursalPublicId, userId, expiresAt }`.
   - Vence en 1 hora, para dar tiempo a quien tenga que crear su cuenta de MP.
   - No se firma con `JWT_SECRET`, para que nunca sirva como token de sesión.
   - No se guarda en Redis: está configurado para seguir funcionando sin conexión y se perdería.

**Conexión**
1. Desencriptar `state`; rechazar si fue alterado, venció o pertenece a otro usuario.
2. Validar otra vez sucursal, alcance y país.
3. Canjear `code` (dura 10 minutos y sirve una sola vez). Con `MP_ENV=sandbox`, agregar `test_token: 'true'` (texto); en producción no enviar ese campo.
4. Rechazar si la respuesta no trae `access_token`, `refresh_token`, `public_key`, `user_id` o `expires_in`.
5. Consultar la cuenta en `GET /users/me` y rechazarla si no es de Perú o no se puede verificar.
6. Guardar en una transacción: crear o reemplazar la credencial de la sucursal.
7. Copiar los tokens nuevos a las demás sucursales con el mismo `mp_user_id` y `environment`.
   La documentación no aclara si una nueva autorización invalida los tokens anteriores; así quedan siempre iguales.

**Cuenta conectada**
- El panel muestra titular, correo parcialmente oculto, ID de cuenta, quién la conectó y cuándo.
- Al conectar o desconectar se avisa por correo al dueño (`MERCADO_PAGO_CONNECTED`, `MERCADO_PAGO_DISCONNECTED`).
- Las cuentas conectadas antes de la migración `050` muestran el titular al volver a conectarse.

**Lectura del token para cobrar:** pendiente, va con el plan de cobro (sección 9)
- Devuelve el token solo si hay credencial activa y no vencida.
- Si no la hay, lanza `ConflictError`. **Nunca usa `MP_ACCESS_TOKEN`**: enviaría el dinero de la reserva a Booking Sport.

**Errores**

| Caso | Error |
|---|---|
| `state` inválido o vencido, `code` rechazado (`invalid_grant`), cuenta de otro país | `BadRequestError` (400) |
| `state` de otro usuario | `ForbiddenError` (403) |
| MP no responde, devuelve 5xx, rechaza el Client ID/Secret o no permite verificar la cuenta | `ServiceUnavailableError` (503) |

Nunca responder 401 por un fallo de MP: `apiService` del panel cierra la sesión del usuario ante cualquier 401.
Nunca registrar en logs `code`, `state`, tokens ni el Client Secret.

### Renovación automática

El access token dura 180 días. Cada renovación devuelve también un `refresh_token` nuevo, que hay que guardar:
el anterior **sirve una sola vez**.

- Job diario (4:00, Lima) y al arrancar: toma las credenciales `PRODUCTION` activas con `refresh_token` que vencen en menos de 15 días.
- Agrupa por `mp_user_id`: una sola renovación por cuenta, aplicada a todas sus sucursales.
- Bloquea las filas durante la renovación, para que dos instancias no renueven a la vez.
- `invalid_grant` o `unauthorized_client`: `is_active = false` y aviso por correo al dueño (evento nuevo `MERCADO_PAGO_RECONNECT`).
- Error de configuración propia (Client ID o Secret inválidos): solo log de error, **sin** desactivar cuentas.
- Sin conexión o 5xx: no cambia nada, se reintenta al día siguiente.

## 6. Panel (`ADMIN_BS`)

| Archivo | Cambio |
|---|---|
| `companys/interfaces/paymentConfig.interface.ts` | Estado de conexión; se eliminan los tipos del formulario de tokens |
| `companys/service/paymentConfigService.ts` | `getMercadoPagoAuthorizationUrl` y `connectMercadoPago`; se elimina `registerMercadoPago` |
| `companys/components/MercadoPagoConnection.tsx` | Reemplaza a `MercadoPagoForm.tsx`. Sin campos: **Conectar**, **Reconectar** o **Desconectar** según el estado |
| `companys/pages/MercadoPagoCallback.tsx` | **Nueva.** Cargando / error con "Volver a empresas" |
| `companys/hooks/useMercadoPagoCallback.ts` | **Nuevo.** Lee `code` y `state`, conecta y redirige |
| `companys/index.routes.tsx` | Ruta `company/payments/mercadopago/callback` |
| `companys/hooks/usePaymentConfig.ts` | Estado nuevo y preselección de la sucursal de `?branch=` |
| `companys/pages/PaymentConfig.tsx` | Mostrar "Reconectar" cuando `needsReconnect` |
| `companys/styles/` | Estilos de la página nueva; quitar los del formulario |

Detalles:
- `StrictMode` ejecuta los efectos dos veces en desarrollo: el canje debe dispararse una sola vez, porque `code` no se puede reutilizar.
- Si MP vuelve sin `code` (el usuario canceló), mostrar el aviso sin llamar al backend.
- Al terminar, navegar con `replace` para que "Atrás" no repita el canje.
- Texto del modal: *"Necesitas una cuenta de Mercado Pago. Si no tienes una, puedes crearla gratis."*

## 7. Conexiones existentes

Las sucursales con tokens pegados a mano no tienen `refresh_token`:

- Siguen funcionando y se muestran como conectadas, pero no se renuevan solas.
- Pasan a OAuth cuando el dueño desconecta y vuelve a conectar.
- No sirven de prueba para el cobro: pertenecen a la aplicación de donde se copiaron, no a la de Booking Sport.
- Antes de publicar, contar cuántas hay: `SELECT count(*) FROM dsg_bss_mercadopago_credential WHERE refresh_token_encrypted IS NULL;`

**Desconectar** borra la credencial de esa sucursal, pero no retira la autorización en MP. Para eso, el dueño debe quitarla desde su cuenta de MP.

## 8. Pruebas

Verificado con MP simulado y sin escribir en la base: `state` alterado, vencido o de otro usuario, tokens encriptados,
`code` reutilizado, estados de conexión y los cuatro resultados de la renovación. MP real aceptó el Client ID y el Secret.

Pendiente, con un **vendedor de prueba de Perú**, en un navegador sin sesión de la cuenta real:

- [ ] Conectar guarda los tokens encriptados, `mp_user_id` y vencimiento.
- [ ] Cancelar en MP muestra el aviso y no guarda nada.
- [ ] Un `state` alterado, vencido o de otro usuario se rechaza.
- [ ] Un usuario sin alcance sobre la sucursal recibe 403.
- [ ] Repetir el mismo `code` falla sin dañar la conexión existente.
- [ ] Dos sucursales con la misma cuenta de MP quedan con los mismos tokens.
- [ ] Forzar `token_expires_at` a 10 días: el job renueva y guarda ambos tokens.
- [ ] Un `refresh_token` inválido desactiva la credencial, avisa al dueño y el panel muestra "Reconectar".
- [ ] MP caído no desactiva ninguna cuenta ni cierra la sesión del panel.
- [ ] Ninguna respuesta ni log contiene tokens.
- [x] `npm run typecheck` sin errores.

## 9. Siguiente plan: cobrar la reserva

Este plan deja la cuenta **conectada**, pero todavía no cobra. El portal ya tiene formularios de tarjeta y Yape
(`CardMPForm`, `YapeMPForm`), pero `BACKEND_BS` aún no tiene el endpoint que cobra la reserva. Ese plan debe cubrir:

- Entregar al portal la `public_key` de la sucursal y cobrar con el token de la sucursal, ambas de la misma cuenta.
- Guardar en el pago el `mp_user_id` que cobró, para reembolsar desde la cuenta correcta si la sucursal cambia de cuenta.
- Webhook de pagos de reservas, separado del de suscripciones.
- Reembolsos, contracargos y reservas que vencen sin pago.

## 10. Por confirmar

| Duda | Cómo resolverla |
|---|---|
| ¿Cada empresa necesita identidad verificada (KYC 6)? La documentación lo pide "para integrar", sin aclarar a quién | Soporte de MP |
| BOOKING SPORT figura como Checkout API con **Orders**; la guía de Yape y la de marketplace usan `/v1/payments` | Probar el cobro en sandbox **antes** de conectar empresas reales: si hay que cambiar de aplicación, todas deben reconectar |
| ¿Yape funciona con credenciales obtenidas por OAuth? | Prueba en sandbox, antes del plan de cobro |
| ¿Se pueden renovar los tokens de prueba (`test_token`)? | Sin confirmar; el job solo renueva cuentas `PRODUCTION` |
| Aviso cuando el dueño retira la autorización en MP (evento `mp-connect`) | Revisar su formato; mientras tanto se detecta al renovar o cobrar |

- `GET /users/me` no figura en la documentación de MP; falta confirmarlo con un token `TEST-` obtenido por OAuth.

## 11. Referencias

- [Obtener Access Token](https://www.mercadopago.com.pe/developers/es/docs/security/oauth/creation)
- [Renovar Access Token](https://www.mercadopago.com.pe/developers/es/docs/security/oauth/renewal)
- [Buenas prácticas de OAuth](https://www.mercadopago.com.pe/developers/es/docs/security/oauth/best-practices)
- [Checkout en marketplace](https://www.mercadopago.com.pe/developers/es/docs/checkout-api-payments/how-tos/integrate-marketplace)
- [Requisitos del split 1:1](https://www.mercadopago.com.pe/developers/es/docs/split-payments/split-1-1/prerequisites)
- [Yape](https://www.mercadopago.com.pe/developers/es/docs/checkout-api-payments/integration-configuration/yape)
