# Validación de formularios — Sistema Seguro

Fecha: 3 de diciembre de 2026
Alcance: formularios de captura y edición de la aplicación de escritorio.

## Objetivo

Evitar que se guarden datos con un tipo o formato incorrecto. La validación se aplica en dos capas:

1. **Interfaz:** mensajes junto al campo, límites de longitud, teclados numéricos y tipos de `input` adecuados.
2. **Proceso principal:** las mismas reglas se verifican antes de escribir en MySQL, aunque la petición no venga de la pantalla.

Las reglas comunes están en `src/shared/validation.ts`.

## Reglas compartidas

| Dato | Regla |
|---|---|
| Nombre | Entre 2 y 200 caracteres. |
| Correo | Formato `nombre@dominio.com`, máximo 150 caracteres. |
| Teléfono | Entre 7 y 15 dígitos; admite `+`, espacios, paréntesis y guiones. |
| Documento | Entre 3 y 30 caracteres alfanuméricos; admite punto, guion y barra. |
| Tipo de documento | `CC`, `NIT`, `CE`, `PASAPORTE` o `TI`. |
| Placa | Entre 5 y 8 caracteres alfanuméricos; se guarda en mayúsculas y sin separadores. |
| VIN | Entre 6 y 17 caracteres alfanuméricos, sin `I`, `O` ni `Q`. |
| Año del vehículo | Entero entre 1950 y 2100. |
| Fecha | Fecha real en formato `AAAA-MM-DD`. |
| Fecha y hora | Fecha real y hora entre `00:00` y `23:59`. |
| Valor monetario | Mayor que cero y menor o igual a 999.999.999,99. |
| Valor de concepto | Mayor o igual a cero y menor o igual a 999.999.999,99. |
| Usuario | Entre 3 y 60 caracteres: minúsculas, números, punto, guion o guion bajo. |
| Contraseña | Entre 8 y 128 caracteres, con al menos una letra y un número. |
| Días de anticipación | Entero entre 0 y 365. |
| Puerto MySQL | Entero entre 1 y 65535. |

## Formularios revisados

| Formulario | Campos validados |
|---|---|
| Inicio de sesión | Usuario y contraseña obligatorios; límites de longitud. |
| Creación de la primera cuenta | Nombre, usuario, contraseña y confirmación; política de contraseña. |
| Conexión a MySQL (login y configuración) | Host, puerto, usuario, contraseña y base de datos; puerto numérico y rango válido. |
| Clientes | Nombre, tipo y número de documento, correo, teléfono, ciudad, dirección y observaciones. |
| Vehículos | Placa, año, VIN, marca, línea, modelo, clase, servicio y observaciones. |
| Operación | Fecha, recibo, trámites, comprador (nombre, documento y teléfono) y observaciones. |
| Detalle de operación — conceptos | Valor no negativo y dentro del máximo permitido. |
| Detalle de operación — pagos | Valor mayor que cero y no superior al saldo, medio de pago, fecha y hora, referencia y observación. |
| Pagos y abonos (módulo) | Operación con saldo pendiente, valor mayor que cero y no superior al saldo, medio de pago, fecha y hora, referencia y observación. |
| Anulación de pagos | Motivo obligatorio de mínimo 3 caracteres; la operación recupera el saldo y queda auditada. |
| Detalle de operación — egresos | Concepto, valor, fecha, beneficiario, referencia y observación. |
| Egresos | Concepto, valor, fecha, beneficiario, referencia y observación. |
| Alertas / vencimientos | Cliente, servicio, fecha de vencimiento, anticipación, teléfono y notas. |
| Renovación de alerta | Fecha del próximo vencimiento y notas. |
| Usuarios | Nombre, usuario, rol, estado, contraseña y confirmación. |
| Restablecer contraseña | Política de contraseña y confirmación. |
| Mi perfil | Nombre y usuario de acceso. |
| Seguridad de la cuenta | Contraseña actual, nueva y confirmación. |
| Importar Excel | Fecha estimada para filas sin fecha. |
| Mantenimiento | Palabras exactas `ELIMINAR` y `CONCILIAR`. |
| Anulación / descarte | Motivo obligatorio de mínimo 3 caracteres y máximo según el caso. |
| Filtros de operaciones, egresos y reportes | Fechas válidas y rango coherente (`desde` no posterior a `hasta`). |
| Búsquedas y selectores | Límite de longitud para evitar textos desproporcionados. |

## Validaciones de negocio conservadas

- Un pago no puede superar el saldo pendiente.
- Una operación anulada no permite nuevos cobros, pagos ni egresos.
- La anticipación de una alerta debe ser un número entero entre 0 y 365 días.
- El comprador debe tener nombre si se registran documento o teléfono.
- El motivo de anulación o descarte debe tener al menos 3 caracteres.
- Solo se aceptan los estados, roles, tipos de documento y medios de pago definidos por el sistema.

## Verificación realizada

- `npm run typecheck`: sin errores.
- `npm run build`: compilación del proceso principal y de la interfaz correcta.
- `npm run smoke`: conexión a MySQL correcta y consultas de historial de pagos y operaciones con saldo pendiente verificadas.
- Pruebas directas de las reglas compartidas: correo, teléfono, documento, placa, VIN, año, fecha, fecha-hora y contraseña.

## Notas

- Las reglas de placa y VIN se mantienen flexibles para no bloquear vehículos históricos importados. Se valida el tipo y la longitud, no un formato único de placa.
- Los datos históricos que ya estén guardados no se modifican. Al editarlos, la pantalla pedirá corregir cualquier valor que no cumpla la regla.
- No se requiere migración de base de datos.
