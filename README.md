# HEGO · Centro de Especialidades Médicas

Plataforma web de una sola organización médica (con posibilidad de varias sedes): sitio público, reserva de citas, panel del equipo de salud, portal del paciente e historia clínica electrónica. **No es un SaaS multiempresa.**

> El documento original con el pedido inicial del proyecto quedó en el historial de git. Este README describe la arquitectura real.

## Tecnologías

| Capa | Tecnología |
|---|---|
| Interfaz | React 19 + TypeScript, Tailwind CSS 4, componentes Radix/shadcn |
| Framework | TanStack Start (rutas con TanStack Router, funciones de servidor con `createServerFn`) |
| Servidor | Vercel (Node, Fluid Compute) con Nitro; entrada propia en `src/server.ts` |
| Base de datos | Neon PostgreSQL (`@neondatabase/serverless`), consultas parametrizadas |
| Archivos | Cloudinary (privado, enlaces firmados que vencen) y, como respaldo, Vercel Blob privado |
| Correo / WhatsApp | Resend · WhatsApp Cloud API (opcionales) |
| IA | Vercel AI Gateway (asistente para médicos y Dirección) |
| Pruebas | Vitest + PGlite (PostgreSQL aislado en memoria) |

## Módulos

- **Sitio público** (`/`, `/especialistas`, `/servicios`, `/turnos`…): información, música de espera, reserva de citas.
- **Panel** (`/panel`): Inicio, Recepción, Agenda y citas, Enfermería – Triage, Historia Clínica (pacientes del día, padrón, monitoreo de presión), Receta digital, Laboratorio, Estudios (MAPA), Portal del paciente, Horarios, Comunicación interna, Recursos Humanos y Nómina, Pagos y caja, Facturación, Reportes, Automatizaciones, Auditoría, Permisos, Sitio web.
- **Portal del paciente** (`/portal`): citas, documentos, controles, medicación y autorizaciones del propio paciente.
- **Verificación pública de recetas** (`/verificar`): valida una receta por QR o código sin mostrar datos clínicos.

## Arquitectura de datos

- `usuarios`, `sesiones`, `desafios`, `recuperos`, `intentos`: acceso del equipo (contraseñas scrypt con sal, 2FA TOTP, frenos de intentos).
- `registros (coleccion, id, valor jsonb)`: colecciones fila por fila (`gb_turnos`, `gb_padron`, `gb_evoluciones`, `gb_triage`, `gb_recetas`, `gb_documentos`, `gb_ingresos`, `gb_audit`…).
- `datos (clave, valor jsonb)`: configuración (agenda, sitio, permisos, firmas, sedes…).
- `sesiones_pac`: sesiones del portal del paciente.
- `consecutivos`: numeración de comprobantes sin repetidos.
- Índice único `turnos_unico` + bloqueo `pg_advisory_xact_lock`: nunca dos citas activas en el mismo profesional, día y hora.

El navegador guarda una copia de trabajo de las colecciones mientras la sesión está abierta; **la fuente de verdad es la base de datos**. Al cerrar sesión, o si la sesión venció, la copia se borra del equipo.

## Seguridad (resumen)

- **Autenticación:** scrypt con sal; 2FA TOTP obligatorio para médicos y Dirección, códigos de respaldo de un solo uso y códigos TOTP que no se pueden reutilizar. Bloqueo de 15 minutos tras 5 fallos por cuenta y límite por conexión (IP).
- **Sesiones:** cookies `HttpOnly`, `Secure`, `SameSite=Lax`. En la base se guarda solo la huella SHA-256 del token. Duran como máximo 14 días, se cierran tras 12 horas sin actividad, y cambiar la contraseña cierra las demás sesiones.
- **Primera contraseña de un médico:** exige la clave de recuperación de la clínica (`CLAVE_RECUPERACION`).
- **Invitaciones:** de un solo uso, vencen a los 7 días.
- **Autorización en el servidor:** permisos por área y por persona (`src/lib/permisos.ts`, aplicados en `src/lib/servidor.ts`). Los médicos invitados ven solo a los pacientes de su especialidad, el paciente solo lo suyo, y el personal asignado a sedes solo esas sedes.
- **Historia clínica:**
  - Las evoluciones firmadas no se modifican ni se borran: solo se agregan aclaraciones.
  - Las recetas emitidas no se modifican: solo se anulan, una vez y con motivo.
  - Un triage usado en una evolución no se borra.
  - La auditoría solo crece (nadie la edita ni la borra).
  - Se auditan accesos, cambios y consultas de documentos.
- **Archivos:** lista cerrada de tipos (PDF, imágenes, Office, texto, DICOM, ZIP; nunca HTML/SVG/scripts), 15 MB máximo, archivos privados por paciente y enlaces que vencen a los 5 minutos.
- **Servidor:** control de origen (CSRF) en las funciones que cambian datos, cabeceras de seguridad, tareas CRON solo con `CRON_SECRET` (comparación en tiempo constante; sin la variable fallan cerradas).
- **Respaldos:** diarios, AES-256-GCM con clave derivada por scrypt y sal por archivo (formato v2; los v1 se siguen abriendo), verificación de integridad completa y 30 copias en Cloudinary privado.

## Variables de entorno

| Variable | Obligatoria | Uso |
|---|---|---|
| `DATABASE_URL` | Sí | Conexión a Neon (sin ella, la app funciona solo en el navegador, en modo demo) |
| `CLAVE_RECUPERACION` | Sí | Crear la primera contraseña de un médico y restablecer su 2FA |
| `CRON_SECRET` | Sí (≥ 16 caracteres) | Autoriza `/api/recordatorios` y `/api/respaldo` |
| `RESPALDO_CLAVE` | Sí (≥ 16 caracteres) | Cifrado de los respaldos |
| `CLOUDINARY_URL` (o `CLOUDINARY_CLOUD_NAME` / `_API_KEY` / `_API_SECRET`) | Sí | Documentos privados y respaldos |
| `APP_URL` (o `URL_PUBLICA`) | Recomendada | Dirección pública para los links de los correos |
| `SECRETO_LINKS` | Recomendada | Firma de los links de confirmación de citas |
| `RESEND_API_KEY`, `RESEND_FROM` | Opcional | Correos (recuperar contraseña, invitaciones, recibos) |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_PLANTILLA*`, `WHATSAPP_IDIOMA` | Opcional | Avisos por WhatsApp |
| `AUTOMATIZACIONES_TOKEN` | Opcional | Endpoint `/api/notificaciones` para el motor interno de automatizaciones |
| `BLOB_READ_WRITE_TOKEN` | Opcional | Almacenamiento alternativo (privado) |
| `AI_MODEL`, `AI_TRANSCRIPCION` | Opcional | Modelos del asistente de IA |
| `CORREO_AVISOS`, `CORREO_PRUEBA` | Opcional | Destinatarios de avisos internos y modo de prueba |

Nunca subir valores reales al repositorio.

## Desarrollo y despliegue

```bash
npm install
npm run dev      # desarrollo local
npm test         # pruebas (Vitest + PostgreSQL aislado en memoria)
npm run build    # compilación de producción
```

- **Despliegue:** cada push a `main` lo publica Vercel. Las tablas y migraciones se crean solas al arrancar (`src/lib/db.server.ts`).
- **Tareas programadas** (`nitro.config.ts`): recordatorios todos los días a las 8:00 a. m. y respaldo a las 3:00 a. m., hora de Colombia.
- **Restaurar un respaldo:** ver `scripts/restaurar-respaldo.mjs`. Carga siempre en una base nueva y vacía, y comprueba las cantidades.
- **Proyecto conectado a Lovable:** no reescribir el historial publicado (sin force push).

## Pruebas

`tests/servidor-integracion.test.ts` ejecuta las funciones reales del servidor contra PostgreSQL aislado y cubre:

- acceso sin sesión;
- escalamiento de privilegios;
- acceso cruzado entre pacientes y entre sedes;
- evoluciones firmadas, recetas y auditoría inmutables;
- fuerza bruta y límite por IP;
- sesiones vencidas e inactivas;
- reutilización de códigos 2FA e invitaciones vencidas;
- documentos peligrosos;
- reservas simultáneas.

Además, `tests/seguridad.test.ts` cubre CRON, CSRF, links y tipos de archivo, y `tests/archivos-y-respaldo.test.ts` cubre el cifrado de respaldos y la restauración real en una base aislada. Todos los datos de prueba son ficticios.
