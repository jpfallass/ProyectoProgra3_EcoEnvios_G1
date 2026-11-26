import { escapar, fecha, filas, moneda, numero } from './ui.js';
import { eliminarEnvio, pasarEstado, transicionesManuales } from './negocio.js';

const columnas = {
  codigoGuia: 'Guía', fechaRegistro: 'Fecha de registro', estado: 'Estado',
  sucursalOrigen: 'Origen', sucursalDestino: 'Destino', modalidad: 'Modalidad', total: 'Tarifa'
};
const estados = Object.keys(transicionesManuales);

function opciones(datos) {
  return datos.map(({ id, nombre }) =>
    `<option value="${escapar(id)}">${escapar(nombre)}</option>`).join('');
}

function datosCliente(ctx, id) {
  const persona = ctx.estado.clientes.find(cliente => cliente.identificacion === id);
  if (!persona) return escapar(id);
  return `${escapar(persona.nombre)} (${escapar(id)})<br>${escapar(persona.telefono)} · ${escapar(persona.correo)}
    <br>${escapar(persona.direccion)}, ${escapar(persona.provincia)} ${escapar(persona.codigoPostal)}`;
}

export function iniciarSeguimiento(ctx) {
  const seccion = document.querySelector('#seguimiento');
  const sucursales = ctx.catalogo.sucursales;
  const modalidades = ctx.catalogo.modalidades;
  const nombreSucursal = id => sucursales.find(sucursal => sucursal.id === id)?.nombre || id;
  const nombreModalidad = id => modalidades.find(modo => modo.id === id)?.nombre || id;
  let pagina = 1;
  let orden = 'fechaRegistro';
  let sentido = -1;
  let seleccion = null;

  seccion.insertAdjacentHTML('beforeend', `
    <form id="filtros-seguimiento">
      <fieldset><legend>Filtrar envíos</legend>
        <label for="seg-texto">Guía o texto</label><input id="seg-texto" name="texto" type="search">
        <label for="seg-estado">Estado</label><select id="seg-estado" name="estado"><option value="">Todos</option>${opciones(estados.map(id => ({ id, nombre: id })))}</select>
        <label for="seg-sucursal">Sucursal de origen o destino</label><select id="seg-sucursal" name="sucursal"><option value="">Todas</option>${opciones(sucursales)}</select>
        <label for="seg-modalidad">Modalidad</label><select id="seg-modalidad" name="modalidad"><option value="">Todas</option>${opciones(modalidades)}</select>
        <label for="seg-desde">Desde</label><input id="seg-desde" name="desde" type="date">
        <label for="seg-hasta">Hasta</label><input id="seg-hasta" name="hasta" type="date">
        <button type="reset">Limpiar filtros</button>
      </fieldset>
    </form>
    <div class="tabla-scroll"><table id="seg-tabla">
      <caption>Solicitudes de envío</caption>
      <thead><tr>${Object.entries(columnas).map(([clave, titulo]) =>
        `<th scope="col"><button type="button" data-orden="${clave}">${titulo}</button></th>`).join('')}</tr></thead>
      <tbody></tbody>
    </table></div>
    <div class="acciones">
      <label for="seg-tamano">Envíos por página</label>
      <select id="seg-tamano"><option>5</option><option selected>10</option><option>20</option></select>
      <button type="button" id="seg-anterior">Anterior</button><button type="button" id="seg-siguiente">Siguiente</button>
      <span id="seg-pagina" aria-live="polite"></span>
    </div>
    <article id="seg-ficha" hidden></article>`);

  const filtros = seccion.querySelector('form');
  const tabla = seccion.querySelector('table');
  const detalle = seccion.querySelector('#seg-ficha');
  const tamano = seccion.querySelector('#seg-tamano');
  const anterior = seccion.querySelector('#seg-anterior');
  const siguiente = seccion.querySelector('#seg-siguiente');

  function valor(envio, clave) {
    if (clave === 'total') return envio.tarifa.total;
    if (clave === 'sucursalOrigen' || clave === 'sucursalDestino') return nombreSucursal(envio[clave]);
    if (clave === 'modalidad') return nombreModalidad(envio.modalidad);
    return envio[clave];
  }

  function mostrarTabla() {
    const f = Object.fromEntries(new FormData(filtros));
    const texto = f.texto.trim().toLocaleLowerCase('es');
    const nombres = new Map(ctx.estado.clientes.map(cliente => [cliente.identificacion, cliente.nombre]));
    const desde = f.desde && new Date(f.desde + 'T00:00:00').getTime();
    const hasta = f.hasta && new Date(f.hasta + 'T23:59:59.999').getTime();
    const resultados = ctx.estado.envios.filter(envio => {
      if (f.estado && envio.estado !== f.estado) return false;
      if (f.sucursal && envio.sucursalOrigen !== f.sucursal && envio.sucursalDestino !== f.sucursal) return false;
      if (f.modalidad && envio.modalidad !== f.modalidad) return false;
      const instante = Date.parse(envio.fechaRegistro);
      if ((desde && instante < desde) || (hasta && instante > hasta)) return false;
      const campos = [envio.codigoGuia, envio.estado, envio.tipoContenido, envio.clienteRemitente,
        envio.clienteDestinatario, nombres.get(envio.clienteRemitente), nombres.get(envio.clienteDestinatario),
        nombreSucursal(envio.sucursalOrigen), nombreSucursal(envio.sucursalDestino), nombreModalidad(envio.modalidad)];
      return !texto || campos.join(' ').toLocaleLowerCase('es').includes(texto);
    }).sort((a, b) => {
      const x = valor(a, orden);
      const y = valor(b, orden);
      const comparacion = typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'es', { numeric: true });
      return sentido * comparacion || a.codigoGuia.localeCompare(b.codigoGuia);
    });

    const porPagina = Number(tamano.value);
    const ultima = Math.max(1, Math.ceil(resultados.length / porPagina));
    pagina = Math.min(pagina, ultima);
    const visibles = resultados.slice((pagina - 1) * porPagina, pagina * porPagina);
    filas(tabla.tBodies[0], visibles, envio => envio.codigoGuia, envio =>
      `<td><button type="button" data-guia="${escapar(envio.codigoGuia)}">${escapar(envio.codigoGuia)}</button></td>
       <td>${escapar(fecha(envio.fechaRegistro))}</td><td>${escapar(envio.estado)}</td>
       <td>${escapar(nombreSucursal(envio.sucursalOrigen))}</td><td>${escapar(nombreSucursal(envio.sucursalDestino))}</td>
       <td>${escapar(nombreModalidad(envio.modalidad))}</td><td>${moneda(envio.tarifa.total)}</td>`);
    for (const boton of tabla.querySelectorAll('[data-orden]')) {
      const clave = boton.dataset.orden;
      const activo = clave === orden;
      boton.textContent = columnas[clave] + (activo ? (sentido === 1 ? ' ↑' : ' ↓') : '');
      if (activo) boton.parentElement.setAttribute('aria-sort', sentido === 1 ? 'ascending' : 'descending');
      else boton.parentElement.removeAttribute('aria-sort');
    }
    anterior.disabled = pagina === 1;
    siguiente.disabled = pagina === ultima;
    let resumen = resultados.length ? `${resultados.length} envíos. Página ${pagina} de ${ultima}.` : 'Sin envíos para estos filtros.';
    if (f.desde && f.hasta && f.desde > f.hasta) resumen = 'La fecha final debe ser igual o posterior a la inicial.';
    seccion.querySelector('#seg-pagina').textContent = resumen;
  }

  function mostrarFicha() {
    const envio = ctx.estado.envios.find(item => item.codigoGuia === seleccion);
    detalle.hidden = !envio;
    if (!envio) { seleccion = null; detalle.replaceChildren(); return; }
    const d = envio.dimensionesCm;
    const cambios = transicionesManuales[envio.estado];
    detalle.innerHTML = `
      <h3 tabindex="-1">Ficha de envío ${escapar(envio.codigoGuia)}</h3>
      <dl>
        <dt>Remitente</dt><dd>${datosCliente(ctx, envio.clienteRemitente)}</dd>
        <dt>Destinatario</dt><dd>${datosCliente(ctx, envio.clienteDestinatario)}</dd>
        <dt>Trayecto</dt><dd>${escapar(nombreSucursal(envio.sucursalOrigen))} a ${escapar(nombreSucursal(envio.sucursalDestino))} · ${numero(envio.distanciaKm)} km</dd>
        <dt>Contenido y dimensiones</dt><dd>${escapar(envio.tipoContenido)} · ${numero(d.largo)} × ${numero(d.ancho)} × ${numero(d.alto)} cm</dd>
        <dt>Peso real / volumétrico / facturable</dt><dd>${numero(envio.pesoRealKg)} / ${numero(envio.pesoVolumetricoKg)} / ${numero(envio.pesoFacturableKg)} kg</dd>
        <dt>Servicio</dt><dd>${escapar(nombreModalidad(envio.modalidad))} · ${envio.urgente ? 'Urgente' : 'Regular'}${envio.autorizado ? ' · Sobredimensión autorizada' : ''}</dd>
        <dt>Fecha de registro</dt><dd>${escapar(fecha(envio.fechaRegistro))}</dd>
        <dt>Tiempo estimado de entrega</dt><dd>${numero(envio.tiempoHoras)} horas</dd>
        <dt>Emisiones estimadas</dt><dd>${numero(envio.emisionesKgCO2e, 3)} kg CO₂e</dd>
        <dt>Emisiones evitadas</dt><dd>${numero(envio.ahorroLimpioKgCO2e, 3)} kg CO₂e por modalidad limpia y ${numero(envio.ahorroConsolidacionKgCO2e, 3)} kg CO₂e por consolidación</dd>
        <dt>Ruta asignada</dt><dd>${escapar(envio.rutaAsignada || 'Sin asignar')}</dd>
        <dt>Estado actual</dt><dd>${escapar(envio.estado)}</dd>
      </dl>
      <h4>Desglose de la tarifa</h4>
      <ul>${envio.tarifa.detalle.map(linea => `<li>${escapar(linea.concepto)}: ${moneda(linea.monto)}</li>`).join('')}</ul>
      <p><strong>Total: ${moneda(envio.tarifa.total)}</strong></p>
      <h4>Historial de estados</h4>
      <ol>${envio.historial.map(paso =>
        `<li><time datetime="${escapar(paso.fecha)}">${escapar(fecha(paso.fecha))}</time> · ${paso.anterior ? escapar(paso.anterior) + ' → ' : ''}${escapar(paso.estado)}</li>`).join('')}</ol>
      <div class="acciones">
        ${cambios.map(nuevo => `<button type="button" data-estado="${escapar(nuevo)}">Pasar a ${escapar(nuevo)}</button>`).join('')}
        ${envio.estado === 'registrado' ? '<button type="button" data-accion="editar">Corregir solicitud</button>' : ''}
        ${!['asignado a ruta', 'en ruta', 'entregado'].includes(envio.estado) ? '<button type="button" data-accion="eliminar">Eliminar envío</button>' : ''}
        <button type="button" data-accion="imprimir">Imprimir ficha</button>
      </div>`;
  }

  filtros.addEventListener('submit', evento => evento.preventDefault());
  filtros.addEventListener('input', () => { pagina = 1; mostrarTabla(); });
  filtros.addEventListener('reset', () => {
    pagina = 1;
    // El navegador restaura los controles después del evento reset.
    queueMicrotask(mostrarTabla);
  });
  tamano.addEventListener('change', () => { pagina = 1; mostrarTabla(); });
  anterior.addEventListener('click', () => { pagina--; mostrarTabla(); });
  siguiente.addEventListener('click', () => { pagina++; mostrarTabla(); });
  tabla.addEventListener('click', evento => {
    const boton = evento.target.closest('button');
    if (!boton) return;
    if (boton.dataset.guia) {
      seleccion = boton.dataset.guia;
      mostrarFicha();
      detalle.querySelector('h3').focus();
    } else if (boton.dataset.orden) {
      const clave = boton.dataset.orden;
      sentido = orden === clave ? -sentido : 1;
      orden = clave;
      pagina = 1;
      mostrarTabla();
    }
  });
  detalle.addEventListener('click', async evento => {
    const boton = evento.target.closest('button');
    if (!boton) return;
    try {
      if (boton.dataset.estado) {
        const nuevo = boton.dataset.estado;
        const guia = seleccion;
        await ctx.guardar(s => pasarEstado(s, guia, nuevo));
        ctx.avisar(`El envío ${guia} pasó al estado ${nuevo}.`);
      } else if (boton.dataset.accion === 'editar') {
        ctx.edicion = seleccion;
        ctx.ir('registro');
      } else if (boton.dataset.accion === 'eliminar') {
        const motivo = window.prompt('Indique el motivo de la eliminación:');
        if (motivo === null) return;
        if (!motivo.trim()) throw new Error('Debe indicar el motivo de la eliminación.');
        if (window.confirm(`¿Eliminar el envío ${seleccion}? Motivo: ${motivo.trim()}`)) {
          const guia = seleccion;
          await ctx.guardar(s => eliminarEnvio(s, guia, motivo.trim()));
          ctx.avisar(`Se eliminó el envío ${guia}.`);
        }
      } else if (boton.dataset.accion === 'imprimir') {
        detalle.classList.add('imprimible-current');
        window.print();
        detalle.classList.remove('imprimible-current');
      }
    } catch (error) { ctx.avisar(error.message); }
  });
  return () => { mostrarTabla(); mostrarFicha(); };
}
