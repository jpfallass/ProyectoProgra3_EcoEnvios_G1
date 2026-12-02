import { cotizar, registrarEnvio } from "./negocio.js";
import { escapar, fecha, filas, moneda, numero } from "./ui.js";

const provincias = ["San José", "Alajuela", "Cartago", "Heredia", "Guanacaste", "Puntarenas", "Limón"];
const partes = ["clienteRemitente", "clienteDestinatario"];
const camposCliente = ["identificacion", "nombre", "telefono", "correo", "direccion", "provincia", "codigoPostal"];
const porId = id => document.getElementById(id);
const nombresPartes = { clienteRemitente: "Remitente", clienteDestinatario: "Destinatario" };
const patronIdentificacion = "[1-9]-[0-9]{4}-[0-9]{4}";

function campo(id, etiqueta, control) {
  return `<div class="campo"><label for="${id}">${etiqueta}</label>${control}</div>`;
}

function opciones(lista) {
  return lista.map(item => `<option value="${escapar(item.id)}">${escapar(item.nombre)}</option>`).join("");
}

function mostrarError(formulario, zona, error) {
  zona.textContent = error.message;
  const control = formulario.elements.namedItem(error.campo);
  if (typeof control?.focus === "function") control.focus();
  else formulario.querySelector('button[type="submit"]').focus();
}

function avisarRestriccion(formulario, zona) {
  formulario.addEventListener("invalid", evento => {
    if (evento.target !== formulario.querySelector("input:invalid, select:invalid, textarea:invalid")) return;
    const campo = evento.target;
    zona.textContent = `${campo.labels[0].textContent}: ${campo.validationMessage}`;
  }, true);
}

function iniciarClientes(ctx) {
  const seccion = porId("clientes");
  const entrada = (nombre, etiqueta, atributos) => campo(`cl-${nombre}`, etiqueta,
    `<input id="cl-${nombre}" name="${nombre}" required ${atributos}>`);
  seccion.insertAdjacentHTML("beforeend", `
    <form id="form-cliente">
      <fieldset><legend id="leyenda-cliente">Nuevo cliente</legend>
        ${entrada("identificacion", "Identificación (1-1111-1111)", `type="text" maxlength="11" pattern="${patronIdentificacion}" title="Use el formato 1-1111-1111" autocomplete="off"`)}
        ${entrada("nombre", "Nombre completo", 'type="text" maxlength="90" autocomplete="name"')}
        ${entrada("telefono", "Teléfono (8888-8888 u 88888888)", 'type="tel" maxlength="9" pattern="[0-9]{4}-?[0-9]{4}" title="Escriba ocho dígitos, con o sin guion" autocomplete="tel"')}
        ${entrada("correo", "Correo electrónico", 'type="email" maxlength="100" autocomplete="email"')}
        ${campo("cl-direccion", "Dirección", '<textarea id="cl-direccion" name="direccion" required maxlength="250" autocomplete="street-address"></textarea>')}
        ${campo("cl-provincia", "Provincia", `<select id="cl-provincia" name="provincia" required autocomplete="address-level1">
          <option value="">Seleccione una provincia</option>${provincias.map(p => `<option>${p}</option>`).join("")}</select>`)}
        ${entrada("codigoPostal", "Código postal (5 dígitos)", 'type="text" inputmode="numeric" maxlength="5" pattern="[0-9]{5}" autocomplete="postal-code"')}
      </fieldset>
      <div class="acciones"><button type="submit">Guardar cliente</button>
        <button id="cancelar-cliente" type="button" hidden>Cancelar edición</button></div>
      <p id="error-cliente" class="error" aria-live="polite"></p>
    </form>
    ${campo("buscar-cliente", "Buscar por nombre, identificación, teléfono o correo", '<input id="buscar-cliente" type="search">')}
    <div class="tabla-scroll"><table><caption>Directorio de clientes</caption>
      <thead><tr><th scope="col">Identificación</th><th scope="col">Nombre</th><th scope="col">Contacto</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead>
      <tbody id="filas-clientes"></tbody></table></div>
    <p id="sin-clientes" role="status" aria-live="polite"></p>
    <section id="historial-cliente" hidden aria-labelledby="titulo-historial-cliente">
      <h3 id="titulo-historial-cliente" tabindex="-1">Historial de envíos</h3>
      <p id="facturado-cliente"></p>
      <div class="tabla-scroll"><table><caption>Envíos relacionados con el cliente</caption>
        <thead><tr><th scope="col">Guía</th><th scope="col">Participación</th><th scope="col">Registro</th><th scope="col">Estado</th><th scope="col">Tarifa</th></tr></thead>
        <tbody id="filas-historial-cliente"></tbody></table></div>
    </section>`);

  const formulario = porId("form-cliente");
  const errorCliente = porId("error-cliente");
  const busqueda = porId("buscar-cliente");
  let enEdicion = null;
  let historialDe = null;
  const guardarCliente = formulario.querySelector('button[type="submit"]');
  avisarRestriccion(formulario, errorCliente);
  formulario.addEventListener("input", () => { errorCliente.textContent = ""; });

  function terminarEdicion() {
    enEdicion = null;
    formulario.reset();
    formulario.elements.identificacion.readOnly = false;
    porId("cancelar-cliente").hidden = true;
    porId("leyenda-cliente").textContent = "Nuevo cliente";
    errorCliente.textContent = "";
  }

  function actualizar() {
    if (enEdicion && !ctx.estado.clientes.some(c => c.identificacion === enEdicion && !c.eliminado)) terminarEdicion();
    const texto = busqueda.value.trim().toLocaleLowerCase("es");
    const visibles = ctx.estado.clientes.filter(cliente => !cliente.eliminado &&
      [cliente.identificacion, cliente.nombre, cliente.telefono, cliente.correo]
        .some(valor => valor.toLocaleLowerCase("es").includes(texto)));
    filas(porId("filas-clientes"), visibles, c => c.identificacion, c => `
      <th scope="row">${escapar(c.identificacion)}</th><td>${escapar(c.nombre)}</td>
      <td>${escapar(c.telefono)}<br>${escapar(c.correo)}</td><td>${c.activo ? "Activo" : "Inactivo"}</td>
      <td><div class="acciones" data-cliente="${escapar(c.identificacion)}">
        <button type="button" data-accion="editar">Editar</button>
        <button type="button" data-accion="historial">Historial</button>
        <button type="button" data-accion="eliminar">Eliminar</button></div></td>`);
    const aviso = porId("sin-clientes");
    const mensaje = visibles.length ? "" : "No hay clientes que coincidan.";
    if (aviso.textContent !== mensaje) aviso.textContent = mensaje;
    const cliente = ctx.estado.clientes.find(c => c.identificacion === historialDe && !c.eliminado);
    porId("historial-cliente").hidden = !cliente;
    if (!cliente) return;
    const envios = ctx.estado.envios.filter(e => partes.some(parte => e[parte] === historialDe));
    const facturado = envios.filter(e => e.clienteRemitente === historialDe)
      .reduce((total, e) => total + e.tarifa.total, 0);
    porId("titulo-historial-cliente").textContent = `Historial de ${cliente.nombre}`;
    porId("facturado-cliente").textContent = `Envíos relacionados: ${envios.length}. Facturado como remitente: ${moneda(facturado)}.`;
    filas(porId("filas-historial-cliente"), envios, e => e.codigoGuia, e => `
      <th scope="row">${escapar(e.codigoGuia)}</th>
      <td>${partes.filter(parte => e[parte] === historialDe).map(parte => nombresPartes[parte]).join(" y ")}</td>
      <td>${escapar(fecha(e.fechaRegistro))}</td><td>${escapar(e.estado)}</td><td>${moneda(e.tarifa.total)}</td>`);
  }

  formulario.addEventListener("submit", async evento => {
    evento.preventDefault();
    if (guardarCliente.disabled) return;
    const editando = enEdicion;
    const datos = {};
    for (const nombre of camposCliente) {
      datos[nombre] = formulario.elements[nombre].value.trim();
      if (!datos[nombre]) {
        mostrarError(formulario, errorCliente, { campo: nombre, message: "Complete el campo sin dejarlo en blanco." });
        return;
      }
    }
    guardarCliente.disabled = true;
    try {
      await ctx.guardar(estado => {
        const existente = estado.clientes.find(c => c.identificacion === datos.identificacion);
        if (editando) {
          if (!existente || existente.eliminado) throw new Error("El cliente ya no está disponible para editar.");
          Object.assign(existente, datos);
        } else {
          if (existente) {
            const error = new Error("La identificación ya está registrada.");
            error.campo = "identificacion";
            throw error;
          }
          estado.clientes.push({ ...datos, activo: true, fechaRegistro: new Date().toISOString() });
        }
      });
      terminarEdicion();
      ctx.avisar(`Cliente guardado: ${datos.nombre}.`);
    } catch (error) {
      mostrarError(formulario, errorCliente, error);
    } finally {
      guardarCliente.disabled = false;
    }
  });

  busqueda.addEventListener("input", actualizar);
  porId("cancelar-cliente").addEventListener("click", terminarEdicion);
  porId("filas-clientes").addEventListener("click", async evento => {
    const boton = evento.target.closest("button[data-accion]");
    if (!boton) return;
    const id = boton.closest("[data-cliente]").dataset.cliente;
    const cliente = ctx.estado.clientes.find(c => c.identificacion === id);
    if (!cliente) return;
    if (boton.dataset.accion === "editar") {
      enEdicion = id;
      for (const nombre of camposCliente) formulario.elements[nombre].value = cliente[nombre];
      formulario.elements.identificacion.readOnly = true;
      porId("leyenda-cliente").textContent = `Editar cliente ${id}`;
      porId("cancelar-cliente").hidden = false;
      errorCliente.textContent = "";
      formulario.elements.nombre.focus();
    } else if (boton.dataset.accion === "historial") {
      historialDe = id;
      actualizar();
      porId("titulo-historial-cliente").focus();
    } else {
      const relacionados = ctx.estado.envios.filter(e => partes.some(parte => e[parte] === id));
      const activo = relacionados.some(e => !["entregado", "devuelto"].includes(e.estado));
      if (activo && !cliente.activo) {
        ctx.avisar("El cliente ya está inactivo. Tiene envíos activos y debe conservarse en el directorio.");
        return;
      }
      const pregunta = activo
        ? `${cliente.nombre} tiene envíos activos. ¿Desea marcar este cliente como inactivo?`
        : `¿Desea eliminar a ${cliente.nombre} del directorio?`;
      if (!window.confirm(pregunta)) return;
      try {
        await ctx.guardar(estado => {
          const registro = estado.clientes.find(c => c.identificacion === id);
          if (!registro || registro.eliminado) throw new Error("El cliente ya no figura en el directorio.");
          const actuales = estado.envios.filter(e => partes.some(parte => e[parte] === id));
          const tieneActivos = actuales.some(e => !["entregado", "devuelto"].includes(e.estado));
          if (tieneActivos !== activo) throw new Error("Los envíos del cliente cambiaron. Revise el directorio antes de continuar.");
          if (!actuales.length) estado.clientes = estado.clientes.filter(c => c.identificacion !== id);
          else {
            // Los envíos conservan la referencia al cliente para consultar su historial.
            registro.activo = false;
            if (!activo) registro.eliminado = true;
          }
        });
        if (enEdicion === id) terminarEdicion();
        ctx.avisar(activo ? "Cliente marcado como inactivo." : "Cliente eliminado del directorio.");
      } catch (error) {
        ctx.avisar(error.message);
      }
    }
  });
  return actualizar;
}

function iniciarEnvios(ctx) {
  const catalogo = ctx.catalogo;
  const politica = catalogo.politica;
  const seccion = porId("registro");
  const rutas = opciones(catalogo.sucursales);
  const selector = (nombre, titulo) => campo(`reg-${nombre}`, titulo,
    `<select id="reg-${nombre}" name="${nombre}" required><option value="">Seleccione una sucursal</option>${rutas}</select>`);
  const medida = (nombre, titulo, minimo, maximo) => campo(`reg-${nombre}`, titulo,
    `<input id="reg-${nombre}" name="${nombre}" type="number" required min="${minimo}" max="${maximo}" step="any">`);
  const fichaParte = nombre => `<fieldset><legend>${nombresPartes[nombre]}</legend>
    ${campo(`reg-${nombre}`, "Buscar por identificación o nombre",
      `<input id="reg-${nombre}" name="${nombre}" list="opciones-clientes" pattern="${patronIdentificacion}" maxlength="11" required autocomplete="off" aria-describedby="datos-${nombre}" title="Seleccione una identificación registrada con el formato 1-1111-1111">`)}
    <p id="datos-${nombre}" aria-live="polite"></p></fieldset>`;
  seccion.insertAdjacentHTML("beforeend", `
    <p id="nota-registro">Seleccione clientes del directorio. <a href="#clientes">Registrar un cliente</a></p>
    <form id="form-envio">
      <datalist id="opciones-clientes"></datalist>
      ${fichaParte("clienteRemitente")}${fichaParte("clienteDestinatario")}
      <fieldset><legend>Trayecto</legend>
        ${selector("sucursalOrigen", "Sucursal de origen")}${selector("sucursalDestino", "Sucursal de destino")}
      </fieldset>
      <fieldset><legend>Paquete</legend>
        ${medida("pesoRealKg", "Peso real (kg)", politica.pesoMinimoKg, politica.pesoMaximoKg)}
        ${medida("largo", "Largo (cm)", 0.1, politica.dimensionMaximaCm)}
        ${medida("ancho", "Ancho (cm)", 0.1, politica.dimensionMaximaCm)}
        ${medida("alto", "Alto (cm)", 0.1, politica.dimensionMaximaCm)}
        ${campo("reg-tipoContenido", "Tipo de contenido", `<select id="reg-tipoContenido" name="tipoContenido">
          <option value="general">General</option><option value="frágil">Frágil</option><option value="frío">Cadena de frío</option></select>`)}
        <label for="reg-urgente"><input type="checkbox" id="reg-urgente" name="urgente"> Envío urgente</label>
        <label for="reg-autorizado"><input type="checkbox" id="reg-autorizado" name="autorizado"> Sobredimensión autorizada (más de ${numero(politica.dimensionNormalCm)} cm por lado)</label>
      </fieldset>
      <div class="acciones"><button type="submit">Comparar modalidades</button>
        <button id="cancelar-envio" type="button" hidden>Cancelar edición</button></div>
      <p id="error-envio" class="error" aria-live="polite"></p>
    </form>
    <form id="form-confirmar" hidden>
      <fieldset><legend>Modalidades disponibles</legend>
        <div id="comparacion-envio" class="tabla-scroll" tabindex="0" role="region" aria-labelledby="titulo-comparacion">
          <table><caption id="titulo-comparacion">Comparación para este envío</caption>
          <thead><tr><th scope="col">Modalidad</th><th scope="col">Tarifa</th><th scope="col">Emisiones (kg CO₂e)</th><th scope="col">Tiempo estimado (h)</th></tr></thead>
          <tbody id="filas-modalidades"></tbody></table></div>
      </fieldset>
      <article aria-labelledby="titulo-resumen"><h3 id="titulo-resumen">Resumen de la solicitud</h3>
        <div id="resumen-envio" aria-live="polite"></div></article>
      <button id="confirmar-envio" type="submit">Confirmar registro</button>
    </form>`);

  const formulario = porId("form-envio");
  const confirmar = porId("form-confirmar");
  const errorEnvio = porId("error-envio");
  const campos = formulario.elements;
  const guardarEnvio = porId("confirmar-envio");
  avisarRestriccion(formulario, errorEnvio);
  const sucursal = id => catalogo.sucursales.find(s => s.id === id).nombre;
  const modalidad = id => catalogo.modalidades.find(m => m.id === id).nombre;
  let editando = null;
  let opcionesEnvio = [];
  let modoAnterior = null;

  function clienteDe(parte) {
    return ctx.estado.clientes.find(c => c.identificacion === campos[parte].value.trim());
  }

  function actualizarFicha(parte) {
    const cliente = clienteDe(parte);
    porId(`datos-${parte}`).textContent = cliente && !cliente.eliminado
      ? `${cliente.nombre} · ${cliente.telefono} · ${cliente.correo} · ${cliente.direccion}, ${cliente.provincia} (${cliente.codigoPostal})`
      : "";
  }

  function leerEntrada() {
    const entrada = {};
    const anterior = ctx.estado.envios.find(e => e.codigoGuia === editando);
    for (const parte of partes) {
      const cliente = clienteDe(parte);
      if (!cliente || cliente.eliminado || (!cliente.activo && anterior?.[parte] !== cliente.identificacion)) {
        const error = new Error(`${nombresPartes[parte]}: seleccione un cliente activo del directorio.`);
        error.campo = parte;
        throw error;
      }
      entrada[parte] = cliente.identificacion;
    }
    return {
      ...entrada, sucursalOrigen: campos.sucursalOrigen.value, sucursalDestino: campos.sucursalDestino.value,
      pesoRealKg: campos.pesoRealKg.valueAsNumber,
      dimensionesCm: { largo: campos.largo.valueAsNumber, ancho: campos.ancho.valueAsNumber, alto: campos.alto.valueAsNumber },
      tipoContenido: campos.tipoContenido.value, urgente: campos.urgente.checked, autorizado: campos.autorizado.checked
    };
  }

  function mostrarResumen() {
    const elegida = opcionesEnvio.find(o => o.modalidad === confirmar.elements.modalidad.value);
    if (!elegida) return;
    const remitente = clienteDe("clienteRemitente");
    const destinatario = clienteDe("clienteDestinatario");
    porId("resumen-envio").innerHTML = `
      <p>${escapar(remitente.nombre)} (${escapar(remitente.identificacion)}) → ${escapar(destinatario.nombre)} (${escapar(destinatario.identificacion)}).</p>
      <p>${escapar(sucursal(campos.sucursalOrigen.value))} → ${escapar(sucursal(campos.sucursalDestino.value))} · ${numero(elegida.distanciaKm)} km.</p>
      <p>${escapar(campos.tipoContenido.selectedOptions[0].textContent)}${campos.urgente.checked ? " · Urgente" : ""} ·
        ${numero(campos.largo.value)} × ${numero(campos.ancho.value)} × ${numero(campos.alto.value)} cm.
        Peso real: ${numero(campos.pesoRealKg.value)} kg · Volumétrico: ${numero(elegida.pesoVolumetricoKg)} kg · Facturable: ${numero(elegida.pesoFacturableKg)} kg.</p>
      <p>${escapar(modalidad(elegida.modalidad))} · ${numero(elegida.emisionesKgCO2e, 3)} kg CO₂e · Entrega estimada en ${numero(elegida.tiempoHoras)} h.</p>
      <dl>${elegida.tarifa.detalle.map(linea => `<dt>${escapar(linea.concepto)}</dt><dd>${moneda(linea.monto)}</dd>`).join("")}
        <dt>Total a cobrar</dt><dd><strong>${moneda(elegida.tarifa.total)}</strong></dd></dl>`;
  }

  function ocultarCotizacion() {
    opcionesEnvio = [];
    confirmar.hidden = true;
    errorEnvio.textContent = "";
  }

  formulario.addEventListener("input", evento => {
    ocultarCotizacion();
    if (partes.includes(evento.target.name)) actualizarFicha(evento.target.name);
  });
  formulario.addEventListener("submit", evento => {
    evento.preventDefault();
    ocultarCotizacion();
    try {
      opcionesEnvio = cotizar(catalogo, leerEntrada());
      const seleccion = opcionesEnvio.some(o => o.modalidad === modoAnterior) ? modoAnterior : opcionesEnvio[0].modalidad;
      filas(porId("filas-modalidades"), opcionesEnvio, o => o.modalidad, o => `
        <th scope="row"><input id="modo-${escapar(o.modalidad)}" type="radio" name="modalidad" required value="${escapar(o.modalidad)}">
          <label for="modo-${escapar(o.modalidad)}">${escapar(modalidad(o.modalidad))}${o.emisionesKgCO2e === opcionesEnvio[0].emisionesKgCO2e ? " (menor emisión)" : ""}</label></th>
        <td>${moneda(o.tarifa.total)}</td><td>${numero(o.emisionesKgCO2e, 3)}</td><td>${numero(o.tiempoHoras)}</td>`);
      const control = porId(`modo-${seleccion}`);
      control.checked = true;
      confirmar.hidden = false;
      mostrarResumen();
      porId("comparacion-envio").focus();
    } catch (error) {
      mostrarError(formulario, errorEnvio, error);
    }
  });
  confirmar.addEventListener("change", mostrarResumen);
  confirmar.addEventListener("submit", async evento => {
    evento.preventDefault();
    if (guardarEnvio.disabled || !formulario.reportValidity() || confirmar.hidden) return;
    guardarEnvio.disabled = true;
    const guiaEditada = editando;
    try {
      const entrada = { ...leerEntrada(), modalidad: confirmar.elements.modalidad.value };
      let guardado;
      await ctx.guardar(estado => { guardado = registrarEnvio(estado, catalogo, entrada, guiaEditada); });
      const accion = guiaEditada ? "actualizado" : "registrado";
      terminarEdicion();
      campos.clienteRemitente.focus();
      ctx.avisar(`Envío ${accion}. Guía ${guardado.codigoGuia}.`);
    } catch (error) {
      ocultarCotizacion();
      mostrarError(formulario, errorEnvio, error);
    } finally {
      guardarEnvio.disabled = false;
    }
  });

  function terminarEdicion() {
    editando = null;
    modoAnterior = null;
    formulario.reset();
    partes.forEach(actualizarFicha);
    ocultarCotizacion();
    porId("titulo-registro").textContent = "Registro de envíos";
    porId("cancelar-envio").hidden = true;
    porId("confirmar-envio").textContent = "Confirmar registro";
  }
  porId("cancelar-envio").addEventListener("click", () => {
    terminarEdicion();
    campos.clienteRemitente.focus();
  });

  return function actualizar() {
    const visibles = ctx.estado.clientes.filter(c => c.activo && !c.eliminado);
    porId("opciones-clientes").innerHTML = visibles.map(c => `<option value="${escapar(c.identificacion)}" label="${escapar(c.nombre)}"></option>`).join("");
    ocultarCotizacion();
    if (editando && !ctx.estado.envios.some(e => e.codigoGuia === editando && e.estado === "registrado")) terminarEdicion();
    if (ctx.edicion) {
      const envio = ctx.estado.envios.find(e => e.codigoGuia === ctx.edicion);
      ctx.edicion = null;
      if (!envio || envio.estado !== "registrado") {
        terminarEdicion();
        ctx.avisar("Solo se pueden corregir envíos en estado registrado.");
        return;
      }
      editando = envio.codigoGuia;
      modoAnterior = envio.modalidad;
      for (const nombre of [...partes, "sucursalOrigen", "sucursalDestino", "pesoRealKg", "tipoContenido"]) campos[nombre].value = envio[nombre];
      for (const nombre of ["largo", "ancho", "alto"]) campos[nombre].value = envio.dimensionesCm[nombre];
      campos.urgente.checked = envio.urgente;
      campos.autorizado.checked = envio.autorizado;
      porId("titulo-registro").textContent = `Corregir envío ${editando}`;
      porId("cancelar-envio").hidden = false;
      porId("confirmar-envio").textContent = "Confirmar corrección";
    }
    partes.forEach(actualizarFicha);
  };
}

export function iniciarRegistro(ctx) {
  const clientes = iniciarClientes(ctx);
  const envios = iniciarEnvios(ctx);
  return function actualizar(vista) {
    if (vista === "clientes") clientes();
    if (vista === "registro") envios();
  };
}
