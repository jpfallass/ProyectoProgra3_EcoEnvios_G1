# Green-Logistics · Sistema de gestión logística de bajo impacto para EcoEnvíos S.A.

Proyecto final del curso **Programación III** (UIA) · Grupo 1 · Entrega: 2 de diciembre de 2026.

Aplicación web de una sola página para registrar, despachar y dar seguimiento a envíos, con cálculo de tarifas y de emisiones de carbono por modalidad de transporte. Funciona sin servidor propio ni conexión a internet una vez cargada: los datos se guardan en el navegador con `localStorage`.

## Tecnologías y restricciones

- HTML5 semántico, CSS3 (variables, Grid y Flexbox, mobile-first) y JavaScript ES6+ con módulos.
- Sin librerías, frameworks ni CDN. Peso total del código y los datos: menos de 120 KB.
- Catálogo propio en `datos/datos.json`, cargado con `fetch` y `async/await`.
- Persistencia local con `localStorage` (clave `ecoenvios.operacion`) y respaldo exportable en JSON.

## Cómo ejecutarlo

La aplicación usa módulos ES6 y `fetch`, así que **no funciona abriendo `index.html` con doble clic** (`file://`). Hay que servirla desde un servidor local:

1. **Con VS Code:** instalar la extensión *Live Server*, clic derecho sobre `index.html` y elegir *Open with Live Server*.
2. **Con Python:** en la carpeta del proyecto, ejecutar `python -m http.server 8000` y abrir `http://localhost:8000`.

Para ver la aplicación con datos, ir a **Configuración** y cargar los datos de demostración (40 envíos, 15 clientes y 5 rutas).

## Estructura del proyecto

```
index.html            Estructura semántica y navegación de las vistas
css/
  base.css            Variables, diseño general y componentes (tema claro)
  oscuro.css          Variables del tema oscuro
  impresion.css       Estilos de la ficha del envío y la guía de despacho
datos/
  datos.json          Catálogo: sucursales, distancias, modalidades, políticas y fuentes
js/
  main.js             Arranque: carga el catálogo y el estado, conecta los módulos
  catalogo.js         Validación de la estructura del catálogo
  negocio.js          Reglas de negocio, tarifas, emisiones, estados y rutas
  persistencia.js     Guardado en localStorage y validación de respaldos
  ui.js               Utilidades de formato, escapado de texto y filas de tabla
  registro.js         Vistas de Registro y Clientes
  seguimiento.js      Vista de Seguimiento
  operacion.js        Vistas de Despacho e Inventario
  panel.js            Panel de indicadores
  configuracion.js    Tema, respaldo, restauración y datos de demostración
  muestra.js          Generación de los datos de demostración
assets/               Reservada para recursos estáticos
```

## Vistas y módulos

| Módulo | Qué hace | Archivos |
|---|---|---|
| M1 Registro | Formulario de envíos, código de guía `ENV-AAAA-NNNNN`, peso facturable y resumen con desglose antes de confirmar | `registro.js`, `negocio.js` |
| M2 Clientes | Alta, edición, búsqueda mientras se escribe, autocompletado en el registro, inactivación | `registro.js` |
| M3 Catálogo | Carga asíncrona de `datos.json` con estados de carga y error, y consulta de sucursales | `main.js`, `catalogo.js`, `datos.json` |
| M4 Despacho | Modalidades viables, comparación de tarifa y emisiones, rutas con capacidad y consolidación | `operacion.js`, `negocio.js` |
| M5 Tarifas | Cálculo con recargos y descuento ecológico (integrado en Registro) | `negocio.js` |
| M6 Seguimiento | Estados y transiciones válidas, historial, filtros, orden y paginación | `seguimiento.js` |
| M7 Inventario | Ocupación por sucursal, alertas, antigüedad y envíos retenidos | `operacion.js` |
| M8 Panel | Indicadores operativos y ambientales, gráficos con HTML y CSS, filtros por fecha y sucursal | `panel.js` |
| M9 Configuración | Tema claro/oscuro/automático, exportar e importar JSON, reinicio, datos de demostración | `configuracion.js`, `persistencia.js`, `muestra.js` |

## Estados del envío

| Estado actual | Puede pasar a |
|---|---|
| registrado | en bodega |
| en bodega | asignado a ruta, devuelto |
| asignado a ruta | en bodega, en ruta |
| en ruta | entregado, devuelto |
| entregado, devuelto | (final) |

Desde la vista de Seguimiento solo se permiten las transiciones manuales; el paso a "asignado a ruta" y a "en ruta" ocurre al asignar un envío a una ruta y al cerrarla.

## Reglas de negocio y valores definidos

Los valores son definidos por el equipo y viven en `datos/datos.json` (sección `politica`).

| Regla | Valor |
|---|---|
| Peso real permitido | 0,1 a 250 kg |
| Peso facturable | el mayor entre el peso real y el volumétrico (largo × ancho × alto ÷ 5000), con tope de 250 kg |
| Dimensión normal / máxima | 100 cm / 200 cm. Sobre 100 cm se exige autorización y se cobra recargo |
| Recargos | urgente 1500, frágil 500, cadena de frío 950, sobredimensión 800 (colones) |
| Descuento ecológico | 10 % por modalidad de baja emisión, 8 % por consolidación. Se aplica solo el mayor, sobre el subtotal de transporte. Un envío urgente no recibe descuento |
| Retención en bodega | más de 3 días (1 día para cadena de frío) |
| Alerta de ocupación | 80 % de la capacidad de la bodega |
| Origen y destino | deben ser sucursales distintas |

## Modalidades de transporte

| Modalidad | Capacidad | Lado máximo | Distancia | Refrigerada | Factor de emisión (kg CO₂e) |
|---|---|---|---|---|---|
| Bicicleta de carga | menos de 25 kg · 4 paquetes | 75 cm | menos de 25 km | no | 0 |
| Furgoneta individual | 300 kg · 1 paquete | 160 cm | hasta 500 km | sí | 0,25561 por vehículo-km |
| Camión consolidado | 800 kg · 20 paquetes | 200 cm | hasta 500 km | sí | 0,49548 por vehículo-km |
| Carga aérea | 400 kg · 12 paquetes | 130 cm | más de 150 km | no | 2,52 por tonelada-km |

## Decisiones técnicas

- **Módulos con una responsabilidad:** negocio, persistencia, interfaz, validación del catálogo y utilidades están separados.
- **Funciones puras en el cálculo:** `cotizar`, el cálculo de tarifa y el de emisiones dependen solo de sus parámetros, sin leer el DOM ni `localStorage`. Las operaciones que modifican datos (registrar, asignar, cerrar ruta) trabajan sobre una copia del estado que prepara `main.js` antes de guardar.
- **Validación en dos niveles:** restricciones nativas de HTML5 en los formularios y verificación de reglas de negocio en JavaScript, con mensajes que indican la regla y el campo.
- **Eventos delegados:** un solo listener por tabla o contenedor, no uno por fila.
- **Tablas eficientes:** `filas()` en `ui.js` actualiza solo las filas que cambian.
- **Métricas con `map`, `filter` y `reduce`:** sin acumuladores externos en el panel.
- **Texto del usuario escapado** antes de llegar al DOM.
- **Accesibilidad:** enlace para saltar al contenido, mensajes con `aria-live`, etiquetas asociadas a cada campo, tablas con `caption` y `th scope`, foco visible y paleta con contraste de al menos 4,5:1 en texto.
- **Tema claro, oscuro o automático** (`prefers-color-scheme`) con selección manual guardada, `prefers-reduced-motion` y hoja de estilos de impresión.

## Fuentes de las emisiones

Consultadas el 23 de noviembre de 2026.

- Factores de conversión de gases de efecto invernadero del Reino Unido, 2025: <https://www.gov.uk/government/publications/greenhouse-gas-reporting-conversion-factors-2025>
- Metodología de esos factores (carga aérea): <https://assets.publishing.service.gov.uk/media/6846b0870392ed9b784c0187/2025-GHG-CF-methodology-paper.pdf>

**Alcance:** emisiones de operación estimadas con factores británicos de 2025 como referencia (furgoneta diésel promedio y camión rígido diésel de 3,5 a 7,5 t, por vehículo-km; carga aérea doméstica, por tonelada-km). Se excluyen retorno, refrigeración y ciclo de vida. La bicicleta de pedales no quema combustible.

**Supuestos:** red académica de seis sucursales con bodega central en San José; distancias aproximadas y tarifas simuladas en colones; la referencia es una furgoneta individual por paquete; la emisión de una ruta se distribuye según el peso real.

## Cómo probar la aplicación

1. Ejecutar con Live Server y abrir las herramientas de desarrollo (F12). La consola no debe mostrar errores.
2. En Configuración, cargar los datos de demostración.
3. Registrar un cliente y un envío. Probar un peso fuera de rango, un destino igual al origen y un lado de más de 100 cm sin autorización: cada caso debe mostrar un mensaje claro.
4. Pasar el envío a "en bodega", asignarlo a una ruta en Despacho, cerrar la ruta y revisar el Panel.
5. Recargar la página: los datos deben seguir ahí. Exportar un respaldo, reiniciar y restaurarlo.
6. Operar el registro solo con el teclado y revisar la vista en un ancho de 360 px.

## Control de versiones

- Una rama por funcionalidad (`feature/...`), integrada a `main` mediante Pull Request revisado por otro integrante.
- Mensajes de commit descriptivos en español.
- El repositorio se creó el 12 de noviembre de 2026. El prototipo de referencia se desarrolló primero en local y se verificó e integró el 23 y 24 de noviembre en un repositorio interno del equipo. Los módulos pasaron a este repositorio mediante los Pull Requests #1 a #7, entre el 25 de noviembre y el 1 de diciembre.

## Equipo y bitácora

| Integrante | Módulos asignados | Aportes registrados |
|---|---|---|
| Juan Pablo Fallas Sandoval (líder) | M3, M5, M1 y la base (`index.html`, `main.js`, `ui.js`) | Estructura inicial del repositorio; integración del prototipo en el repositorio interno; base de reglas, interfaz y catálogo (PR #1); módulo de registro; revisión e integración del panel; conexión de las vistas en `index.html` y `main.js` (PR #6); informe, presentación y entrega |
| Juan de Dios Fallas Gamboa | M2, M6, M7 | Seguimiento, persistencia local y CSS de diseño, modo oscuro e impresión (PR #2) |
| Luis Roberto Chaves Segura | M4, M8, M9 | Prototipo de referencia y sus pruebas; panel de operación y sostenibilidad (PR #4); despacho, inventario, configuración y datos de muestra (PR #5); correcciones de validación de fechas y navegación por teclado (PR #7) |

Las bitácoras de seguimiento firmadas por los tres se entregan como apéndices del documento escrito.

## Licencia

Distribuido bajo la licencia MIT. Ver [LICENSE](LICENSE).