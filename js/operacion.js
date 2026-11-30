import { escapar, fecha, filas, numero } from './ui.js';
import { asignarEnvio, cerrarRuta, crearRuta, retirarEnvio } from './negocio.js';
import { iniciarSeguimiento } from './seguimiento.js';

function opciones(elementos) {
  return elementos.map(item => `<option value="${escapar(item.id)}">${escapar(item.nombre)}</option>`).join('');
}

function tabla(id, titulo, columnas) {
  return `<div class="tabla-scroll"><table id="${id}"><caption>${titulo}</caption><thead><tr>
    ${columnas.map(columna => `<th scope="col">${columna}</th>`).join('')}
    </tr></thead><tbody></tbody></table></div>`;
}

function iniciarDespacho(ctx) {
  const seccion = document.querySelector('#despacho');
  const { sucursales, modalidades } = ctx.catalogo;
  const sucursal = id => sucursales.find(item => item.id === id)?.nombre || id;
  const modalidad = id => modalidades.find(item => item.id === id)?.nombre || id;
  let seleccion = null;
  seccion.insertAdjacentHTML('beforeend', `
    <form id="crear-ruta"><fieldset><legend>Nueva ruta de despacho</legend>
      <label for="ruta-origen">Origen</label><select id="ruta-origen" name="sucursalOrigen">${opciones(sucursales)}</select>
      <label for="ruta-destino">Destino</label><select id="ruta-destino" name="sucursalDestino"></select>
      <label for="ruta-modalidad">Modalidad</label><select id="ruta-modalidad" name="modalidad"></select>
      <label for="ruta-salida">Salida programada</label><input id="ruta-salida" name="fechaSalida" type="datetime-local" required>
      <button type="submit">Crear ruta</button>
    </fieldset></form>
    ${tabla('rutas-despacho', 'Rutas de despacho', ['Ruta', 'Origen', 'Destino', 'Modalidad', 'Salida', 'Estado'])}
    <p id="rutas-vacias">Aún no hay rutas.</p>
    <article id="detalle-ruta" hidden>
      <h3 tabindex="-1">Guía de despacho</h3><p id="ruta-trayecto"></p><p id="ruta-capacidad"></p><p id="ruta-emisiones"></p>
      ${tabla('carga-ruta', 'Envíos de la ruta', ['Guía', 'Contenido', 'Peso facturable', 'Asignación'])}
      <p id="ruta-vacia">Sin envíos asignados.</p>
      <form id="ruta-asignar"><fieldset><legend>Asignar un envío en bodega</legend>
        <label for="ruta-guia">Guía compatible</label><select id="ruta-guia" name="guia"></select>
        <button type="submit">Asignar a la ruta</button>
      </fieldset></form>
      <div class="acciones">
        <button type="button" id="ruta-cerrar">Cerrar ruta y despachar</button>
        <button type="button" id="ruta-imprimir">Imprimir guía de despacho</button>
      </div>
    </article>`);

  const crear = seccion.querySelector('#crear-ruta');
  const lista = seccion.querySelector('#rutas-despacho tbody');
  const detalle = seccion.querySelector('#detalle-ruta');
  const carga = detalle.querySelector('tbody');
  const asignar = detalle.querySelector('form');
  const cerrar = detalle.querySelector('#ruta-cerrar');

  function prepararOrigen() {
    const origen = sucursales.find(item => item.id === crear.elements.sucursalOrigen.value);
    crear.elements.sucursalDestino.innerHTML = opciones(sucursales.filter(item => item.id !== origen.id));
    crear.elements.modalidad.innerHTML = opciones(modalidades.filter(item => origen.modalidades.includes(item.id)));
  }

  function mostrarRuta() {
    const ruta = ctx.estado.rutas.find(item => item.codigo === seleccion);
    detalle.hidden = !ruta;
    if (!ruta) { seleccion = null; return; }
    const abierta = ruta.estado === 'abierta';
    // Las guías devueltas y eliminadas siguen formando parte del despacho histórico.
    const archivados = abierta ? [] : ctx.estado.eliminaciones.map(baja => baja.envio).filter(Boolean);
    const porGuia = new Map([...ctx.estado.envios, ...archivados].map(envio => [envio.codigoGuia, envio]));
    const envios = ruta.guias.map(guia => porGuia.get(guia)).filter(Boolean);
    const peso = envios.reduce((suma, envio) => suma + envio.pesoFacturableKg, 0);
    detalle.querySelector('h3').textContent = `Guía de despacho ${ruta.codigo}`;
    detalle.querySelector('#ruta-trayecto').textContent =
      `${sucursal(ruta.sucursalOrigen)} a ${sucursal(ruta.sucursalDestino)} · ${modalidad(ruta.modalidad)} · ${fecha(ruta.fechaSalida)} · Ruta ${ruta.estado}`;
    detalle.querySelector('#ruta-capacidad').textContent =
      `Capacidad libre: ${numero(ruta.capacidadKg - peso)} de ${numero(ruta.capacidadKg)} kg facturables y ${ruta.capacidadPaquetes - envios.length} de ${ruta.capacidadPaquetes} paquetes.`;
    detalle.querySelector('#ruta-emisiones').textContent =
      `Emisiones de la ruta: ${numero(ruta.emisionesKgCO2e, 3)} kg CO₂e. Ahorro frente a furgonetas individuales: ${numero(ruta.ahorroKgCO2e, 3)} kg CO₂e.`;
    filas(carga, envios, envio => envio.codigoGuia, envio =>
      `<td>${escapar(envio.codigoGuia)}</td><td>${escapar(envio.tipoContenido)}</td><td>${numero(envio.pesoFacturableKg)} kg</td>
       <td>${abierta ? `<button type="button" data-retirar="${escapar(envio.codigoGuia)}">Retirar</button>` : 'Despachado'}</td>`);
    detalle.querySelector('#ruta-vacia').hidden = envios.length > 0;
    asignar.hidden = !abierta;
    cerrar.hidden = !abierta;
    cerrar.disabled = !envios.length;
    if (!abierta) return;
    const compatibles = ctx.estado.envios.filter(envio => envio.estado === 'en bodega' &&
      envio.sucursalOrigen === ruta.sucursalOrigen && envio.sucursalDestino === ruta.sucursalDestino &&
      envio.modalidad === ruta.modalidad);
    asignar.elements.guia.innerHTML = compatibles.length
      ? opciones(compatibles.map(envio => ({ id: envio.codigoGuia, nombre: `${envio.codigoGuia} · ${numero(envio.pesoFacturableKg)} kg` })))
      : '<option value="">Sin envíos compatibles en bodega</option>';
    asignar.querySelector('button').disabled = compatibles.length === 0;
  }

  function actualizar() {
    const rutas = [...ctx.estado.rutas].sort((a, b) => b.fechaSalida.localeCompare(a.fechaSalida));
    filas(lista, rutas, ruta => ruta.codigo, ruta =>
      `<td><button type="button" data-ruta="${escapar(ruta.codigo)}">${escapar(ruta.codigo)}</button></td>
       <td>${escapar(sucursal(ruta.sucursalOrigen))}</td><td>${escapar(sucursal(ruta.sucursalDestino))}</td>
       <td>${escapar(modalidad(ruta.modalidad))}</td><td>${escapar(fecha(ruta.fechaSalida))}</td><td>${escapar(ruta.estado)}</td>`);
    seccion.querySelector('#rutas-vacias').hidden = rutas.length > 0;
    mostrarRuta();
  }

  prepararOrigen();
  crear.elements.sucursalOrigen.addEventListener('change', prepararOrigen);
  crear.addEventListener('submit', async evento => {
    evento.preventDefault();
    const entrada = Object.fromEntries(new FormData(crear));
    const anioSalida = new Date(entrada.fechaSalida).getUTCFullYear();
    if (!Number.isInteger(anioSalida) || anioSalida < 0 || anioSalida > 9999) {
      ctx.avisar('Indique una fecha de salida válida con un año de cuatro dígitos.');
      crear.elements.fechaSalida.focus();
      return;
    }
    try {
      let codigo;
      await ctx.guardar(s => { codigo = crearRuta(s, ctx.catalogo, entrada).codigo; });
      seleccion = codigo;
      mostrarRuta();
      detalle.querySelector('h3').focus();
      ctx.avisar(`Se creó la ruta ${codigo}.`);
    } catch (error) { ctx.avisar(error.message); }
  });
  lista.addEventListener('click', evento => {
    const boton = evento.target.closest('[data-ruta]');
    if (!boton) return;
    seleccion = boton.dataset.ruta;
    mostrarRuta();
    detalle.querySelector('h3').focus();
  });
  asignar.addEventListener('submit', async evento => {
    evento.preventDefault();
    try {
      const guia = asignar.elements.guia.value;
      const ruta = seleccion;
      await ctx.guardar(s => asignarEnvio(s, ctx.catalogo, ruta, guia));
      ctx.avisar(`${guia} se asignó a la ruta ${ruta}.`);
    } catch (error) { ctx.avisar(error.message); }
  });
  carga.addEventListener('click', async evento => {
    const boton = evento.target.closest('[data-retirar]');
    if (!boton) return;
    try {
      const guia = boton.dataset.retirar;
      const ruta = seleccion;
      await ctx.guardar(s => retirarEnvio(s, ctx.catalogo, ruta, guia));
      ctx.avisar(`${guia} volvió a bodega.`);
    } catch (error) { ctx.avisar(error.message); }
  });
  cerrar.addEventListener('click', async () => {
    const ruta = seleccion;
    if (!window.confirm(`¿Cerrar ${ruta} y poner sus envíos en ruta?`)) return;
    try {
      await ctx.guardar(s => cerrarRuta(s, ctx.catalogo, ruta));
      ctx.avisar(`Se despacharon los envíos de la ruta ${ruta}.`);
    } catch (error) { ctx.avisar(error.message); }
  });
  detalle.querySelector('#ruta-imprimir').addEventListener('click', () => {
    detalle.classList.add('imprimible-current');
    window.print();
    detalle.classList.remove('imprimible-current');
  });
  return actualizar;
}

function iniciarInventario(ctx) {
  const seccion = document.querySelector('#inventario');
  const { sucursales, politica } = ctx.catalogo;
  const nombre = id => sucursales.find(item => item.id === id)?.nombre || id;
  seccion.insertAdjacentHTML('beforeend', `
    ${tabla('inv-sucursales', 'Ocupación de bodegas', ['Sucursal', 'Paquetes', 'Peso real', 'Capacidad', 'Ocupación'])}
    <p id="inv-alerta" class="aviso" aria-live="polite"></p>
    ${tabla('inv-paquetes', 'Paquetes almacenados, del más antiguo al más reciente',
      ['Guía', 'Bodega', 'Ingreso', 'Días', 'Condición'])}
    <p id="inv-vacio">No hay paquetes almacenados.</p>
    ${tabla('inv-distribucion', 'Distribución de paquetes por contenido y destino', ['Contenido', 'Sucursal de destino', 'Paquetes'])}`);
  return function actualizar() {
    const ahora = Date.now();
    // Un paquete asignado sigue ocupando espacio hasta la salida de su ruta.
    const enBodega = ctx.estado.envios
      .filter(envio => ['en bodega', 'asignado a ruta'].includes(envio.estado))
      .map(envio => {
        const ingreso = envio.ingresoBodega || envio.historial.find(paso => paso.estado === 'en bodega').fecha;
        const antiguedad = (ahora - Date.parse(ingreso)) / 86400000;
        const limite = envio.tipoContenido === 'frío' ? politica.diasFrio : politica.diasBodega;
        return { envio, ingreso, dias: Math.max(0, Math.floor(antiguedad)), retenido: antiguedad > limite };
      }).sort((a, b) => Date.parse(a.ingreso) - Date.parse(b.ingreso));
    const ocupacion = sucursales.map(sucursal => {
      const almacenados = enBodega.filter(({ envio }) => envio.sucursalOrigen === sucursal.id);
      const peso = almacenados.reduce((suma, { envio }) => suma + envio.pesoRealKg, 0);
      return { sucursal, cantidad: almacenados.length, peso, porcentaje: peso * 100 / sucursal.capacidadKg };
    });
    filas(seccion.querySelector('#inv-sucursales tbody'), ocupacion, fila => fila.sucursal.id, fila =>
      `<td>${escapar(fila.sucursal.nombre)}</td><td>${fila.cantidad}</td><td>${numero(fila.peso)} kg</td>
       <td>${numero(fila.sucursal.capacidadKg)} kg</td><td>${numero(fila.porcentaje, 1)} %</td>`);
    const alertas = ocupacion.filter(fila => fila.porcentaje > politica.umbralOcupacion);
    seccion.querySelector('#inv-alerta').textContent = alertas.length
      ? `Alerta: superan el umbral de ${numero(politica.umbralOcupacion)} %: ${alertas.map(fila => fila.sucursal.nombre).join(', ')}.`
      : `Ninguna bodega supera el umbral de ${numero(politica.umbralOcupacion)} %.`;
    filas(seccion.querySelector('#inv-paquetes tbody'), enBodega, fila => fila.envio.codigoGuia, fila =>
      `<td>${escapar(fila.envio.codigoGuia)}</td><td>${escapar(nombre(fila.envio.sucursalOrigen))}</td>
       <td>${escapar(fecha(fila.ingreso))}</td><td>${fila.dias}</td>
       <td>${fila.retenido ? '<strong>Retenido por exceso de permanencia</strong>' : 'Dentro del plazo'}</td>`);
    seccion.querySelector('#inv-vacio').hidden = enBodega.length > 0;
    const grupos = new Map();
    for (const { envio } of enBodega) {
      const clave = `${envio.tipoContenido}/${envio.sucursalDestino}`;
      const cantidad = grupos.get(clave)?.cantidad || 0;
      grupos.set(clave, { clave, tipo: envio.tipoContenido, destino: nombre(envio.sucursalDestino), cantidad: cantidad + 1 });
    }
    filas(seccion.querySelector('#inv-distribucion tbody'), [...grupos.values()], grupo => grupo.clave, grupo =>
      `<td>${escapar(grupo.tipo)}</td><td>${escapar(grupo.destino)}</td><td>${grupo.cantidad}</td>`);
  };
}

export function iniciarOperacion(ctx) {
  const vistas = {
    despacho: iniciarDespacho(ctx),
    seguimiento: iniciarSeguimiento(ctx),
    inventario: iniciarInventario(ctx)
  };
  return vista => vistas[vista]?.();
}
