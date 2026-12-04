# Manual de usuario · Sistema Seguro (DESCAR)

Documentación de usuario de la versión 1.0.0, en español. Manual versión 1.2.

## Archivos

| Archivo | Descripción |
| --- | --- |
| `manual-usuario.html` | Fuente del manual. Se puede abrir en el navegador y editar. |
| `manual-usuario.pdf` | Versión imprimible A4, generada desde el HTML. |
| `img/` | Capturas de pantalla y logo usados en el manual. |
| `capture.mjs` | Genera las capturas con Chrome headless sobre el modo demo. |
| `build-pdf.mjs` | Genera el PDF con Chrome headless (incluye pie de página con numeración). |

## Regenerar las capturas

1. Inicie el servidor de desarrollo en `http://localhost:5173`.
2. Ejecute:

```bash
node manual/capture.mjs
```

Las imágenes se guardan en `manual/img/`. El script usa Chrome en
`C:/Program Files/Google/Chrome/Application/chrome.exe`; ajuste la constante
`CHROME` si su instalación está en otra ruta.

## Regenerar el PDF

```bash
node manual/build-pdf.mjs
```

El script abre `manual/manual-usuario.html`, espera las imágenes y genera
`manual/manual-usuario.pdf` con tamaño A4, márgenes y numeración de páginas.
Requiere Node.js y Google Chrome.

## Notas

- Las capturas corresponden a un entorno de demostración con datos ficticios.
- El HTML es la fuente de verdad: haga los cambios allí y vuelva a generar el PDF.
- El manual documenta la versión 1.0.0. Si cambia la interfaz o las reglas del
  sistema, actualice el capítulo correspondiente y la tabla de control de versiones.
