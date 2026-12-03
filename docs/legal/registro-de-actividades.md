# Registro de Actividades de Tratamiento

**RGPD art. 30** — Documento interno de accountability (art. 5.2).

| | |
|---|---|
| **Responsable del tratamiento** | Indiana Sainz Palacios (persona física) |
| **Contacto** | moodlessapp@gmail.com |
| **Aplicación** | Moodless — Diario emocional visual con IA (web + PWA + app nativa Android/iOS) |
| **Versión del documento** | 1.0 |
| **Fecha** | 20 de octubre de 2026 |
| **Alcance** | Todos los tratamientos de datos personales realizados por la aplicación, incluidos backend (Vercel Functions), Firebase, tareas programadas y subprocesadores de IA. |
| **Próxima revisión** | Al modificar cualquier tratamiento (p. ej. activar las métricas de salud) o, como máximo, 12 meses después. |
| **DPIA** | Pendiente de redacción (art. 35). Ver Anexo IV. |

> **Nota de alcance**: este documento es un inventario técnico elaborado a partir del código fuente. No sustituye al Registro de Actividades como documento formal de cumplimiento y **debe ser validado por un profesional jurídico** (art. 30 no prescribe formato, pero la AEPD puede solicitar evidencias en un formato concreto).

---

## 1. Identidad del responsable (art. 30.1.a)

| Campo | Contenido |
|---|---|
| Nombre | Indiana Sainz Palacios |
| Contacto | moodlessapp@gmail.com |
| Responsable conjunto | No |
| Encargados (art. 28) | Vercel (hosting de Functions), Google Firebase (base de datos y autenticación), Upstash QStash (tareas programadas) |
| Subencargados (art. 28.2-4) | Google (Gemini), Mistral AI, Groq (LLM y Whisper), Google (YouTube Data API) |
| Representante (art. 27) | No aplica (responsable en la UE) |
| DPO (art. 37) | No designado. No se cumple ninguno de los criterios del art. 37.1 (no es autoridad pública, no hay monitorización sistemática a gran escala de forma acreditada, y el volumen de usuarios con datos sensibles no alcanza el umbral de gran escala). **Revisar si el crecimiento lo hace exigible.** |

---

## 2. Resumen de actividades

| # | Actividad | Categoría de datos | Base legal | Destinatarios externos | Riesgo |
|---|---|---|---|---|---|
| A | Registro y autenticación de la cuenta | Identificadores y contacto | Contrato (art. 6.1.b) | Firebase (UE) | Bajo |
| B | Diario emocional (registros) | **Salud mental (art. 9)** | Contrato + **consentimiento explícito** (art. 9.2.a) | Firebase (UE) + IA (EE.UU.) | **Alto** |
| C | Chat de contexto emocional | **Salud mental (art. 9)** | Contrato + consentimiento | IA (EE.UU.) | **Alto** |
| D | Terapeuta de voz | **Voz (potencialmente sensible)**, salud mental | Contrato + **consentimiento específico del micrófono** | Groq (EE.UU.), Phonon de Gradium (Local on-device) | **Alto** |
| E | Perfilado: Aura, insights, predicciones | **Salud mental (art. 9)**, inferencias | Contrato + consentimiento | IA (EE.UU.) | **Alto** |
| F | Música y banda sonora | Términos de búsqueda derivados del estado de ánimo | Contrato | YouTube (EE.UU.) | Bajo |
| G | Soporte y contacto | Identificadores, contenido de mensajes | Contrato / interés legítimo | Correo (Gmail) | Medio |
| H | Métricas de salud (Health Connect / HealthKit) | **Datos de salud (art. 9)** | Consentimiento explícito | Firebase (UE) | **Alto** |
| I | Notificaciones push y correos transaccionales | Identificadores, token del dispositivo | Contrato + consentimiento (push) | Firebase Messaging, Gmail | Bajo |
| J | Técnicas: contadores de cuota, caché, changelog | UID, contadores, hash de consulta | Interés legítimo (seguridad) | Firebase (UE) | Bajo |

---

## 3. Detalle por actividad (art. 30.1.b-h)

### A. Registro y autenticación de la cuenta

| Campo | Contenido |
|---|---|
| **b) Finalidad** | Crear y mantener la cuenta, iniciar sesión, asociar los datos del usuario a un identificador único y gestionar el soporte. |
| **c) Interesados** | Personas usuarias registradas de la aplicación. |
| **d) Categorías de datos** | UID (Firebase Auth), correo electrónico, nombre de visualización, foto de perfil (si el usuario de Google la provee), preferencias (`notificationsEnabled`, `newsletterOptIn`, `timeZone`), `fcmTokens`, `lastSeenChangelog`, `voiceConsent` (fecha y versión del consentimiento del micrófono). |
| **e) Destinatarios** | Google Firebase (base de datos en `europe-southwest1`, Madrid) — encargado con cláusulas tipo estándar (CCT). |
| **f) Transferencias** | No fuera del EEE.UU. para los datos de perfil (región UE de Firebase). |
| **g) Plazo de conservación** | Mientras la cuenta exista. Eliminación total e irreversible al pulsar "Eliminar cuenta". |
| **h) Medidas de seguridad** | Reglas de Firestore que limitan lectura y escritura al titular (`isOwner`); los tokens de FCM se almacenan en el documento del usuario, no accesible por terceros; el consentimiento del micrófono se registra con fecha y versión en la cuenta (demostrabilidad, art. 7.1). |

### B. Diario emocional (registros)

| Campo | Contenido |
|---|---|
| **b) Finalidad** | Registrar y mostrar al usuario su estado emocional, generar el informe de "Aura" y construir estadísticas y patrones. |
| **c) Interesados** | Personas usuarias registradas. |
| **d) Categorías de datos** | Fecha, valoración de tres dimensiones (valencia, activación, dominancia), intensidad, categoría emocional, color asociado, texto libre de la entrada y **informe generado por IA** sobre la entrada. |
| **e) Destinatarios** | Firebase (UE) para el almacenamiento. El informe de IA se genera en el servidor: el texto de la entrada se envía a los proveedores de IA listados en el Anexo I. |
| **f) Transferencias** | Ver Anexo I. Solo cuando el usuario solicita un informe o una función de IA. |
| **g) Plazo de conservación** | Mientras la cuenta exista. Se purga íntegramente al eliminar la cuenta. |
| **h) Medidas de seguridad** | Reglas de Firestore por propietario; el informe se almacena con el mismo control de acceso que la entrada; los datos sensibles se cifran en tránsito (TLS) y en reposo (cifrado gestionado por Firebase). |

### C. Chat de contexto emocional

| Campo | Contenido |
|---|---|
| **b) Finalidad** | Analizar el contexto que el usuario describe (situaciones personales, laborales, familiares), extraer contexto, energía e intensidad, y alimentar al MoodBuddy con memoria de conversaciones anteriores. |
| **c) Interesados** | Personas usuarias registradas. |
| **d) Categorías de datos** | Fecha, marca temporal, lista de contextos detectados, emoción, energía, intensidad, **texto literal escrito o dictado por el usuario** y respuesta de la IA. |
| **e) Destinatarios** | IA (EE.UU.) para el análisis; Firebase (UE) para el almacenamiento de los registros. |
| **f) Transferencias** | Ver Anexo I. El texto del usuario se transfiere íntegro a los proveedores de IA. |
| **g) Plazo de conservación** | **12 meses** desde la creación del registro, salvo que el usuario los elimine antes. Purga automática por la tarea programada `/api/qstash/cleanup`. |
| **h) Medidas de seguridad** | Reglas de Firestore por propietario. **Detección de crisis local**: antes de enviar el texto a la IA se evalúa en el dispositivo si hay señales de autolesión o ideación suicida; en ese caso la IA no interviene y se muestran recursos de ayuda. No es una medida de seguridad del dato, sino de seguridad de la persona. |

### D. Terapeuta de voz

| Campo | Contenido |
|---|---|
| **b) Finalidad** | Ofrecer un acompañamiento conversacional por voz: transcribir lo que el usuario dice, generar una respuesta del "terapeuta" y sintetizarla en audio. |
| **c) Interesados** | Personas usuarias registradas que otorgan consentimiento específico del micrófono. |
| **d) Categorías de datos** | **Audio de la voz** (dato personal, y sensible por la información que puede contener), **transcripción textual**, historial de la conversación de voz (solo en memoria del navegador, no persistido), texto de la respuesta de la IA y audio sintetizado. |
| **e) Destinatarios** | Groq (Whisper, transcripción), proveedor de LLM (respuesta). La síntesis de voz se realiza 100% en local en el dispositivo con Phonon de Gradium (sin destinatarios externos). |
| **f) Transferencias** | Ver Anexo I. La síntesis de voz no transfiere datos al exterior (ejecución WebAssembly on-device). |
| **g) Plazo de conservación** | **El audio no se conserva en ningún momento**, ni en el dispositivo, ni en el servidor, ni por los proveedores más allá de sus plazos de seguridad. La conversación de voz **no se guarda** en la base de datos. La grabación se corta automáticamente a los 2 minutos. El consentimiento queda registrado en la cuenta hasta su revocación. |
| **h) Medidas de seguridad** | Consentimiento explícito e informado previo, revocable en Ajustes; detección de crisis local previa a la IA; escapado de SSML para evitar inyección de marcado; lista blanca de voces en el servidor (el cliente no puede elegir); `safety_identifier` hasheado; rate limit por usuario; el audio se procesa en memoria y se descarta al cerrar. |

### E. Perfilado: Aura, insights y predicciones

| Campo | Contenido |
|---|---|
| **b) Finalidad** | Generar inferencias sobre el estado emocional del usuario a partir de su historial: informe de "Aura", patrones recurrentes, insight diario y predicción del estado del día siguiente. |
| **c) Interesados** | Personas usuarias registradas. |
| **d) Categorías de datos** | **Inferencias** sobre el estado emocional, resúmenes y explicaciones, predicciones con su razonamiento, y como entrada, el histórico de registros y el contexto de los chats. |
| **e) Destinatarios** | IA (EE.UU.) para la inferencia; Firebase (UE) para el almacenamiento. |
| **f) Transferencias** | Ver Anexo I. Las inferencias se calculan a partir del histórico completo del usuario. |
| **g) Plazo de conservación** | Insights: hasta que se regeneren o se elimine la cuenta. Predicciones: **6 meses**, con purga automática. Registros: los del usuario. |
| **h) Medidas de seguridad** | Reglas de Firestore por propietario. **No se toman decisiones con efectos jurídicos** sobre el usuario (declarado en la Política de Privacidad, sección 4): el perfilado es una herramienta de auto-reflexión. No se realiza perfilado con fines de marketing ni se comparten inferencias con terceros. |

### F. Música y banda sonora

| Campo | Contenido |
|---|---|
| **b) Finalidad** | Recomendar y reproducir música y bandas sonoras según el estado de ánimo registrado, y permitir guardar la banda sonora del día. |
| **c) Interesados** | Personas usuarias registradas. |
| **d) Categorías de datos** | **Términos de búsqueda genéricos** derivados del estado de ánimo (p. ej. "música relajante") — no el diario, ni el nombre, ni el correo. En la cuenta: la banda sonora guardada por fecha (títulos, canal y miniaturas). |
| **e) Destinatarios** | Google YouTube Data API (EE.UU.), a través de la API propia para no exponer la clave. |
| **f) Transferencias** | Ver Anexo I. Los términos de búsqueda revelan una derivación emocional mínima, pero se trata de categorías genéricas, no de datos individuales identificables. |
| **g) Plazo de conservación** | La banda sonora guardada, mientras la cuenta exista. La **caché técnica de resultados** (clave = hash de la consulta, sin relación con un usuario) se descarta a los **30 días** por purga automática. |
| **h) Medidas de seguridad** | La API de búsqueda exige token de sesión; la clave de la API de YouTube solo existe en el servidor; la caché no está accesible desde el cliente (reglas: lectura y escritura `false`). |

### G. Soporte y contacto

| Campo | Contenido |
|---|---|
| **b) Finalidad** | Gestionar solicitudes de soporte, responder preguntas sobre la cuenta, el producto o el tratamiento de datos, y ejercer derechos de los interesados. |
| **c) Interesados** | Personas usuarias que contactan desde la aplicación o por correo. |
| **d) Categorías de datos** | UID, nombre, correo electrónico, categoría del ticket, mensaje escrito por el usuario, estado, respuestas del administrador y fechas. |
| **e) Destinatarios** | Firebase (UE) para el almacenamiento; correo saliente vía Gmail (propio del responsable). No hay subprocesadores de IA en esta actividad. |
| **f) Transferencias** | Gmail (Google, EE.UU.) para el envío de correo. |
| **g) Plazo de conservación** | Mientras la cuenta exista. Los tickets se eliminan también al suprimir la cuenta. |
| **h) Medidas de seguridad** | Creación de tickets solo con sesión verificada; el `userId` se toma **siempre del token**, nunca del cuerpo de la petición; escritura por Admin SDK con reglas `allow write: if false` para el cliente; acceso de lectura restringido al titular y al administrador; respuestas de error sin filtrar internals. |

### H. Métricas de salud (Health Connect / HealthKit) — **implementado, no activado**

| Campo | Contenido |
|---|---|
| **b) Finalidad** | Correlacionar el estado de ánimo con métricas corporales (pasos, sueño, frecuencia cardíaca) para un insights más completo. |
| **c) Interesados** | Personas usuarias que conectan su dispositivo. |
| **d) Categorías de datos** | **Datos de salud (art. 9)**: pasos, minutos de sueño (total, profundo, REM, ligero, despierto), frecuencia cardíaca, frecuencia cardíaca en reposo, variabilidad de la frecuencia cardíaca (HRV) y saturación de oxígeno (SpO2), agregados por día. |
| **e) Destinatarios** | Firebase (UE). No se envían a proveedores de IA. |
| **f) Transferencias** | Los datos aggregation se leen del dispositivo (Health Connect / HealthKit / API de Google Fit) y se almacenan directamente en la UE. |
| **g) Plazo de conservación** | Mientras la cuenta exista; se borran con la supresión de la cuenta. |
| **h) Medidas de seguridad** | Permisos solicitados al sistema operativo, con comprobación de los permisos mínimos (`steps`, `heartRate`). **PENDIENTE: el servicio está implementado pero no está conectado a ninguna pantalla.** Antes de activarlo hay que añadir un interruptor de consentimiento explícito en Ajustes y un interruptor para desconectar y borrar las métricas. Ver Anexo IV. |

### I. Notificaciones push y correos transaccionales

| Campo | Contenido |
|---|---|
| **b) Finalidad** | Enviar los recordatorios diarios de registro, el correo de bienvenida y los correos de restablecimiento de contraseña. |
| **c) Interesados** | Personas usuarias registradas. |
| **d) Categorías de datos** | Token de notificaciones push del dispositivo, zona horaria, correo electrónico, nombre. |
| **e) Destinatarios** | Firebase Cloud Messaging; Gmail. |
| **f) Transferencias** | Google (EE.UU.) para FCM; Google (EE.UU.) para el correo. |
| **g) Plazo de conservación** | El token se revoca cuando la persona desactiva los recordatorios o elimina la cuenta. La tarea programada solo consulta usuarios con `notificationsEnabled === true`. |
| **h) Medidas de seguridad** | Consentimiento mediante interruptor explícito; la tarea programada filtra por usuarios que lo han activado; el restablecimiento de contraseña responde siempre con éxito (no revela si el correo existe) y está limitado a 3 peticiones por hora e IP. |

### J. Técnicas: contadores de cuota, caché y changelog

| Campo | Contenido |
|---|---|
| **b) Finalidad** | Prevenir abuso y coste (límites de peticiones), servir contenido técnico y comunicar novedades. |
| **c) Interesados** | Personas usuarias (solo el UID como clave de contador). |
| **d) Categorías de datos** | UID + contador de peticiones en ventanas de 24 h; hash MD5 de la consulta de búsqueda; entradas de changelog. |
| **e) Destinatarios** | Firebase (UE). |
| **f) Transferencias** | No. |
| **g) Plazo de conservación** | Contadores: 24 h (la ventana se renueva). Caché de YouTube: 30 días. Changelog: público e indefinido. **Los contadores se borran al eliminar la cuenta.** |
| **h) Medidas de seguridad** | Límite de peticiones por usuario con *fail closed* (si el limitador no responde, se bloquea). Los contadores no contienen contenido emocional. |

---

## Anexo I. Mapa de transferencias (art. 30.1.f)

| Destinatario | Rol | País | Datos que recibe | Finalidad | Garantía |
|---|---|---|---|---|---|
| Google Firebase (europe-southwest1) | Encargado | UE (Madrid) | Todos los datos de la cuenta | Alojamiento, autenticación, base de datos | CCT + DPF (Google LLC) |
| Google (Gemini) | Subencargado | EE.UU. | Texto de entradas y contexto | Inferencia emocional | CCT (y DPF de Google LLC) |
| Mistral AI | Subencargado | UE/EE.UU. | Texto de entradas y contexto | Inferencia emocional (proveedor de respaldo) | CCT; **DPF de Mistral a verificar** |
| Groq (LLM) | Subencargado | EE.UU. | Texto de entradas, contexto, transcripción del chat de voz | Respuesta del terapeuta y análisis | CCT |
| Groq (Whisper) | Subencargado | EE.UU. | **Audio de la voz** | Transcripción | CCT |
| Phonon (Gradium) | Ejecución local (Navegador) | Local (Dispositivo usuario) | Ninguno (cálculo on-device) | Síntesis de voz | No aplica transferencia internacional |
| Google (YouTube Data API) | Subencargado | EE.UU. | Términos de búsqueda genéricos | Buscar música | CCT / DPF (Google LLC) |
| Vercel | Encargado | **EE.UU. (región por defecto `iad1`)** | Peticiones de la API, tokens, textos enviados a los proveedores | Ejecución de las Functions | CCT; **ver Anexo IV: fijar región UE** |
| Upstash QStash | Encargado | EE.UU. | Nada del usuario: solo dispara tareas | Programación de tareas | CCT |
| Google (Gmail, SMTP propio) | Encargado | EE.UU. | Correo y nombre | Correos transaccionales | CCT / DPF |

**Transferencias fuera del EEE.UU.**: todas las que impliquen a proveedores de IA. El acceso del usuario a la aplicación desde la UE es la causa de la transferencia (art. 44-49 RGPD).

**Punto abierto y relevante**: la Functions de Vercel se ejecutan, por defecto, en la región `iad1` (EE.UU.). Los datos personales **(incluido el audio de la voz y las transcripciones)** pasan por infraestructura estadounidense aunque el proveedor final tenga garantías de Appropriate en la UE. **Acción recomendada: fijar la región de las funciones a una de la UE** (`vercel.json` → `functions` → `regions: ["cdg1"]`) y declarar la_region en este registro.

---

## Anexo II. Plazos de conservación (art. 30.1.g)

| Dato | Plazo | Mecanismo |
|---|---|---|
| Registros del diario, perfil, ajustes | Hasta supresión | Acción del usuario ("Eliminar cuenta") |
| Registros de contexto de los chats | 12 meses | Purga automática (`/api/qstash/cleanup`) |
| Predicciones | 6 meses | Purga automática |
| Caché de resultados de música | 30 días | Purga automática |
| Tickets de soporte | Hasta supresión | Acción del usuario |
| Contadores de cuota | 24 h (ventana) | Renovación automática |
| Audio de la voz | **No se conserva** | Procesado en memoria |
| Conversación de voz (texto) | **No se conserva** | Solo en memoria del navegador |
| Consentimiento del micrófono | Hasta revocación | Registrado en la cuenta |

---

## Anexo III. Medidas de seguridad (art. 30.1.h / art. 32)

**Técnicas**
- Autenticación mediante Firebase Auth con verificación de token en servidor en **todos** los endpoints de la API.
- Reglas de Firestore en denegación por defecto: lectura y escritura limitadas al titular; escrituras de tickets, contadores y caché exclusivamente por Admin SDK.
- Autorización administrativa verificada en servidor (lista de correos) para lectura de tickets y envío de respuestas.
- Verificación de firma de las tareas programadas (QStash) con clave actual y siguiente.
- Límites de peticiones por usuario y por IP con *fail closed*; borrado de los contadores al suprimir la cuenta.
- Cifrado en tránsito (TLS) y en reposo (gestionado por la plataforma).
- Cabeceras de seguridad: CSP con `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` (micrófono restringido al propio origen).
- Sin filtrado de mensajes de error internos al cliente (los detalles quedan en el log del servidor).
- `Cache-Control: no-store` en las respuestas con datos personales.
- Síntesis de voz ejecutada en local (on-device) con Phonon de Gradium, evitando envío de textos de respuesta a servicios TTS externos.
- Detección de crisis ejecutada **localmente** en el dispositivo, antes de cualquier envío a la IA.

**Organizativas**
- El audio de la voz no se archiva ni se registra.
- Consentimiento explícito, informado y revocable para el micrófono; registro del consentimiento con fecha y versión en la cuenta.
- Detección local de señales de riesgo con protocolo de derivación a recursos de ayuda (112, 024, Teléfono de la Esperanza) en la que la IA no interviene.
- Aviso permanente en la interfaz de que la aplicación no es atención profesional.
- Publicación de la Política de Privacidad con los apartados exigidos por el art. 13, y de la política de cookies (solo tecnologías esenciales).

---

## Anexo IV. Acciones pendientes (no bloquean el registro, sí la conformidad plena)

| # | Acción | Por qué | Responsable |
|---|---|---|---|
| 1 | **Redactar la DPIA** (art. 35) | Tratamiento sistemático a gran escala de datos sensibles con perfilado | Responsable + asesoría jurídica |
| 2 | **Cerrar los DPA** con Groq, Mistral y YouTube, y verificar el tipo de cuenta cubierto por ellos | Los proveedores declaran uso de CCT; el DPF propio de Groq no consta | Responsable |
| 3 | **Fijar la región de las funciones de Vercel a la UE** y actualizar el Anexo I | Hoy las Functions se ejecutan en EE.UU. y los datos personales pasan por allí | Responsable |
| 4 | **Documentar la evaluación de impacto de las transferencias (TIA)** con las medidas complementarias (art. 46) | Complementa a las CCT en las transferencias a EE.UU. | Responsable + asesoría jurídica |
| 5 | **Activar o retirar las métricas de salud** | El servicio está implementado y escribe en Firestore, pero no hay pantalla ni consentimiento explícito. Mientras no se active no hay tratamiento; si se activa, necesita interruptor de consentimiento y de desconexión | Responsable |
| 6 | **Revisar `newsletterOptIn`** | Se recoge un consentimiento de newsletter en el registro que no se usa para nada: o se implementa el boletín con su unsubscribe, o se elimina el campo (minimización, art. 5.1.c) | Responsable |
| 7 | **Procedimiento de respuesta a brechas** (art. 33-34) | Notificación a la AEPD en 72 h y a los afectados | Responsable |
| 8 | **Evaluar un interruptor "no enviar mis datos a la IA"** | Derecho de oposición (art. 21) sobre el tratamiento con fines de inferencia | Producto + responsable |
| 9 | **Revisar periodically el DPO** y el volumen de datos sensibles | Si la base de usuarios crece, el art. 37.1.c podría exigir designar un DPO | Responsable |

---

*Documento generado a partir del código fuente de la aplicación. Cualquier cambio en el tratamiento (nuevo proveedor, nueva finalidad, nueva categoría de dato o nueva transferencia) obliga a actualizar este registro y a reevaluar la necesidad de una DPIA.*
