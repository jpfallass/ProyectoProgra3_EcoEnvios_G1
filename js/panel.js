import { escapar, filas, moneda, numero } from './ui.js';

import { transiciones } from './negocio.js';

const estados = Object.keys(transiciones);

function sumar(envios, obtenerValor) {
  return envios.map(obtenerValor).reduce((total, valor) => total + valor, 0);
}

function resumenSucursal(sucursal, envios, despachados) {
  const delOrigen = despachados.filter(envio => envio.sucursalOrigen === sucursal.id);
  const ahorro = sumar(delOrigen, envio => envio.referenciaKgCO2e - envio.emisionesKgCO2e);
  return {
    nombre: sucursal.nombre,
    cantidad: envios.filter(envio => envio.sucursalOrigen === sucursal.id).length,
    despachados: delOrigen.length,
    ahorroPromedio: delOrigen.length ? ahorro / delOrigen.length : 0
  };
}

function indicadores(datos) {
  return datos.map(([nombre, valor]) =>
    `<div><dt>${escapar(nombre)}</dt><dd>${escapar(valor)}</dd></div>`
  ).join('');
}

function barras(datos, maximo, unidad) {
  return datos.map(({ nombre, cantidad }) => `
    <li><span>${escapar(nombre)}</span>
      <meter aria-label="${escapar(nombre)}" value="${cantidad}" min="0" max="${maximo}"></meter>
      <span>${numero(cantidad, 1)}${unidad}</span></li>`).join('');
}

export function iniciarPanel(ctx) {
  const panel = document.getElementById('panel');
  const { sucursales, modalidades } = ctx.catalogo;
  panel.insertAdjacentHTML('beforeend', `
    <form id="filtros-panel" class="filtros">
      <fieldset><legend>Filtrar indicadores</legend>
        <label for="panel-desde">Fecha de registro desde</label>
        <input id="panel-desde" name="desde" type="date">
        <label for="panel-hasta">Hasta</label>
        <input id="panel-hasta" name="hasta" type="date">
        <label for="panel-sucursal">Sucursal de origen</label>
        <select id="panel-sucursal" name="sucursal"><option value="">Todas</option>
          ${sucursales.map(s => `<option value="${escapar(s.id)}">${escapar(s.nombre)}</option>`).join('')}
        </select>
      </fieldset>
    </form>
    <p id="panel-resultado" role="status" aria-live="polite"></p>
    <div id="panel-indicadores">
      <article><h3>Operación</h3><dl class="tarjetas" id="panel-operacion"></dl>
        <table><caption>Envíos por estado</caption>
          <thead><tr><th scope="col">Estado</th><th scope="col">Cantidad</th></tr></thead>
          <tbody id="panel-estados"></tbody>
        </table>
      </article>
      <article><h3>Indicadores ambientales</h3><dl class="tarjetas" id="panel-ambiente"></dl>
      </article>
      <article><h3>Distribución de los envíos</h3>
        <figure class="grafico"><figcaption>Envíos por sucursal de origen</figcaption>
          <ul id="panel-barras-sucursal"></ul></figure>
        <figure class="grafico"><figcaption>Participación por modalidad elegida</figcaption>
          <ul id="panel-barras-modalidad"></ul></figure>
      </article>
      <article><h3>Desempeño ambiental por sucursal</h3>
        <p>Se comparan los kilogramos de CO₂e evitados por envío despachado para evaluar sucursales de distinto volumen.</p>
        <table><caption>Tres mayores promedios de ahorro frente a la furgoneta individual</caption>
          <thead><tr><th scope="col">Sucursal de origen</th><th scope="col">kg CO₂e por envío</th></tr></thead>
          <tbody id="panel-ranking"></tbody>
        </table>
        <p id="panel-sin-despachos" hidden>No hay despachos en el período seleccionado.</p>
      </article>
    </div>`);

  const filtros = panel.querySelector('#filtros-panel');
  const porId = id => document.getElementById(id);

  function actualizar(vista) {
    if (vista !== 'panel') return;
    const { desde, hasta, sucursal } = filtros.elements;
    const rangoInvalido = desde.value && hasta.value && desde.value > hasta.value;
    hasta.setCustomValidity(rangoInvalido ? 'La fecha final debe ser igual o posterior a la inicial.' : '');
    porId('panel-indicadores').hidden = Boolean(rangoInvalido);
    if (rangoInvalido) {
      porId('panel-resultado').textContent = hasta.validationMessage;
      return;
    }

    // Los límites corresponden al día local completo, inclusive al filtrar una sola fecha.
    const inicio = desde.value ? new Date(desde.value + 'T00:00:00').getTime() : -Infinity;
    const fin = hasta.value ? new Date(hasta.value + 'T23:59:59.999').getTime() : Infinity;
    const envios = ctx.estado.envios.filter(envio => {
      const registro = Date.parse(envio.fechaRegistro);
      return registro >= inicio && registro <= fin &&
        (!sucursal.value || envio.sucursalOrigen === sucursal.value);
    });
    const despachados = envios.filter(envio => envio.historial.some(paso => paso.estado === 'en ruta'));
    const modosLimpios = modalidades.filter(m => m.bajaEmision).map(m => m.id);
    const limpios = despachados.filter(envio => modosLimpios.includes(envio.modalidad));
    const total = envios.length;
    const facturacion = sumar(envios, envio => envio.tarifa.total);
    const ahorroRuta = sumar(envios, envio => envio.ahorroConsolidacionKgCO2e);
    const ahorroLimpio = sumar(envios, envio => envio.ahorroLimpioKgCO2e);

    porId('panel-resultado').textContent = total
      ? `Envíos que coinciden con los filtros: ${total}.`
      : 'Ningún envío coincide con los filtros.';
    porId('panel-operacion').innerHTML = indicadores([
      ['Envíos', numero(total)],
      ['Peso real movilizado en despachos', numero(sumar(despachados, envio => envio.pesoRealKg)) + ' kg'],
      ['Monto facturado', moneda(facturacion)],
      ['Tarifa promedio', total ? moneda(facturacion / total) : 'Sin envíos']
    ]);
    filas(porId('panel-estados'), estados, estado => estado, estado =>
      `<th scope="row">${estado}</th><td>${envios.filter(envio => envio.estado === estado).length}</td>`
    );
    porId('panel-ambiente').innerHTML = indicadores([
      ['Emisiones estimadas', numero(sumar(envios, envio => envio.emisionesKgCO2e)) + ' kg CO₂e'],
      ['Emisiones evitadas por consolidación', numero(ahorroRuta) + ' kg CO₂e'],
      ['Emisiones evitadas por modalidad limpia', numero(ahorroLimpio) + ' kg CO₂e'],
      ['Despachos en modalidad de baja emisión', despachados.length
        ? numero(100 * limpios.length / despachados.length, 1) + ' %' : 'Sin despachos']
    ]);

    const porSucursal = sucursales.filter(s => !sucursal.value || s.id === sucursal.value)
      .map(s => resumenSucursal(s, envios, despachados));
    const porModalidad = modalidades.map(m => ({
      nombre: m.nombre,
      cantidad: total ? 100 * envios.filter(envio => envio.modalidad === m.id).length / total : 0
    }));
    const mayorCantidad = Math.max(1, ...porSucursal.map(s => s.cantidad));
    porId('panel-barras-sucursal').innerHTML = barras(porSucursal, mayorCantidad, '');
    porId('panel-barras-modalidad').innerHTML = barras(porModalidad, 100, ' %');

    const mejores = porSucursal.filter(s => s.despachados > 0)
      .sort((a, b) => b.ahorroPromedio - a.ahorroPromedio || a.nombre.localeCompare(b.nombre, 'es'))
      .slice(0, 3);
    filas(porId('panel-ranking'), mejores, s => s.nombre, s =>
      `<th scope="row">${escapar(s.nombre)}</th><td>${numero(s.ahorroPromedio)}</td>`
    );
    porId('panel-sin-despachos').hidden = mejores.length > 0;
  }

  filtros.addEventListener('input', () => actualizar('panel'));
  filtros.addEventListener('submit', evento => evento.preventDefault());
  return actualizar;
}
