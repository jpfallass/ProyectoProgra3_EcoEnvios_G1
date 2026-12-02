// Estados a los que un usuario puede mover un envío manualmente desde seguimiento
export const transicionesManuales = {
  'registrado': ['en bodega'],
  'en bodega': ['devuelto'],
  'asignado a ruta': [],
  'en ruta': ['entregado', 'devuelto'],
  'entregado': [],
  'devuelto': []
};
// Grafo completo de transiciones válidas (incluye transiciones automáticas por gestión de rutas)
export const transiciones = {
  ...transicionesManuales,
  'en bodega': ['asignado a ruta', 'devuelto'],
  'asignado a ruta': ['en bodega', 'en ruta']
};
/**
 * Aserción de regla de negocio: lanza un Error asociado al campo de formulario específico si falla.
 */
function exigir(condicion, mensaje, campo) {
  if (!condicion) {
    const error = new Error(mensaje);
    error.campo = campo;
    throw error;
  }
}

function buscarEnvio(estado, guia) {
  const envio = estado.envios.find(item => item.codigoGuia === guia);
  exigir(envio, 'No se encontró el código de guía indicado.', 'codigoGuia');
  return envio;
}

function sucursal(catalogo, id, campo) {
  const resultado = catalogo.sucursales.find(sede => sede.id === id);
  exigir(resultado, 'Seleccione una sucursal del catálogo.', campo);
  return resultado;
}

function modoPorId(catalogo, id) {
  const modo = catalogo.modalidades.find(item => item.id === id);
  exigir(modo, 'Seleccione una modalidad del catálogo.', 'modalidad');
  return modo;
}
/**
 * Valida que origen y destino sean distintos y retorna la distancia en km desde la matriz del catálogo.
 */
function distanciaTrayecto(catalogo, origen, destino) {
  sucursal(catalogo, destino, 'sucursalDestino');
  exigir(origen !== destino, 'El destino debe ser distinto del origen.', 'sucursalDestino');
  return catalogo.distancias[origen][destino];
}
/**
 * Valida peso real, dimensiones y sobredimensión; calcula el peso volumétrico y facturable.
 */
function verificarPaquete(politica, entrada) {
  const { pesoRealKg, dimensionesCm, tipoContenido, autorizado } = entrada;
  exigir(Number.isFinite(pesoRealKg) && pesoRealKg >= politica.pesoMinimoKg &&
    pesoRealKg <= politica.pesoMaximoKg,
    `El peso real debe estar entre ${politica.pesoMinimoKg} y ${politica.pesoMaximoKg} kg.`, 'pesoRealKg');
  for (const campo of ['largo', 'ancho', 'alto']) {
    const cm = dimensionesCm?.[campo];
    exigir(Number.isFinite(cm) && cm > 0 && cm <= politica.dimensionMaximaCm,
      `El ${campo} debe ser mayor que cero y como máximo ${politica.dimensionMaximaCm} cm.`, campo);
    exigir(cm <= politica.dimensionNormalCm || autorizado === true,
      `El ${campo} supera ${politica.dimensionNormalCm} cm. Se requiere autorización por sobredimensión.`, 'autorizado');
  }
  exigir(['general', 'frágil', 'frío'].includes(tipoContenido),
    'Seleccione un tipo de contenido válido.', 'tipoContenido');
  const { largo, ancho, alto } = dimensionesCm;
    // Peso volumétrico estándar: (L × A × H) / divisor logístico

  const pesoVolumetricoKg = largo * ancho * alto / politica.divisorVolumetrico;
    // Se factura el mayor entre el peso físico y el espacio volumétrico ocupado
  const pesoFacturableKg = Math.max(pesoRealKg, pesoVolumetricoKg);
  exigir(pesoFacturableKg <= politica.pesoMaximoKg,
    `El volumen supera el límite de ${politica.pesoMaximoKg} kg facturables. Revise las dimensiones.`, 'largo');
  return { pesoVolumetricoKg, pesoFacturableKg, dimensionMayor: Math.max(largo, ancho, alto) };
}
/**
 * Evalúa si una modalidad de transporte opera en el rango de kilómetros del trayecto.
 */
function cubreDistancia(modo, distancia) {
  if (modo.id === 'bicicleta') return distancia < modo.maxKm;
  return distancia > modo.minKm && distancia <= modo.maxKm;
}

/**
 * Calcula la huella de carbono (kg CO2e) según la unidad de emisión del vehículo (por viaje o tonelada-km).
 */
function emisiones(modo, distancia, pesoRealKg) {
  const carga = modo.unidad === 'tonelada-km' ? pesoRealKg / 1000 : 1;
  return modo.factorEmision * distancia * carga;
}

/**
 * Calcula el desglose económico completo (base, peso, distancia, recargos y descuentos).
 * Cada componente se cobra en colones enteros para que el desglose coincida con el total.
 */
function calcularTarifa(politica, base, modo, entrada, paquete, distancia, consolidado) {
  const porPeso = Math.round(modo.porKg * paquete.pesoFacturableKg);
  const porDistancia = Math.round(modo.porKm * distancia);
  const transporte = base + porPeso + porDistancia;
    // Aplicación de recargos operativos según características especiales del envío
  const extras = [];
  if (entrada.urgente) extras.push({ concepto: 'Urgencia', monto: politica.recargoUrgente });
  if (entrada.tipoContenido === 'frágil') extras.push({ concepto: 'Manejo frágil', monto: politica.recargoFragil });
  if (entrada.tipoContenido === 'frío') extras.push({ concepto: 'Cadena de frío', monto: politica.recargoFrio });
  if (paquete.dimensionMayor > politica.dimensionNormalCm) {
    extras.push({ concepto: 'Sobredimensión autorizada', monto: politica.recargoDimension });
  }
  const recargos = extras.reduce((suma, rubro) => suma + rubro.monto, 0);
    // Descuentos ambientales o por consolidación (no aplican en envíos urgentes; prevalece el mayor porcentaje)
  const tasaLimpia = modo.bajaEmision ? politica.descuentoLimpio : 0;
  const tasaConsolidada = consolidado ? politica.descuentoConsolidado : 0;
  const descuento = entrada.urgente ? 0 : Math.round(transporte * Math.max(tasaLimpia, tasaConsolidada));
  const detalle = [
    { concepto: 'Tarifa base', monto: base },
    { concepto: 'Peso facturable', monto: porPeso },
    { concepto: 'Distancia', monto: porDistancia },
    ...extras
  ];
  if (descuento) detalle.push({
    concepto: tasaConsolidada > tasaLimpia ? 'Descuento por consolidación' : 'Descuento por modalidad limpia',
    monto: -descuento
  });
  return { base, porPeso, porDistancia, recargos, descuento, total: transporte + recargos - descuento, detalle };
}
/**
 * Filtra las modalidades compatibles con el trayecto y características del paquete,
 * devolviendo opciones cotizadas y ordenadas de menor a mayor impacto ambiental.
 */
export function cotizar(catalogo, entrada) {
  const origen = sucursal(catalogo, entrada.sucursalOrigen, 'sucursalOrigen');
  const distanciaKm = distanciaTrayecto(catalogo, origen.id, entrada.sucursalDestino);
  const paquete = verificarPaquete(catalogo.politica, entrada);
  const { pesoVolumetricoKg, pesoFacturableKg, dimensionMayor } = paquete;
    // Línea base ambiental: cuánto emitiría una furgoneta estándar realizando el viaje individual
  const referenciaKgCO2e = emisiones(modoPorId(catalogo, 'furgoneta'), distanciaKm, entrada.pesoRealKg);
  const campoDimension = ['largo', 'ancho', 'alto'].find(campo => entrada.dimensionesCm[campo] === dimensionMayor);
  const campoPeso = pesoVolumetricoKg > entrada.pesoRealKg ? campoDimension : 'pesoRealKg';
  // Filtros sucesivos de viabilidad operativa
  let viables = catalogo.modalidades.filter(modo =>
    origen.modalidades.includes(modo.id) && cubreDistancia(modo, distanciaKm));
  exigir(viables.length, 'Ninguna modalidad de la sucursal de origen cubre la distancia hasta el destino.', 'sucursalDestino');

  viables = viables.filter(modo => modo.id === 'bicicleta'
    ? pesoFacturableKg < modo.capacidadKg : pesoFacturableKg <= modo.capacidadKg);
  exigir(viables.length, 'Ninguna modalidad para este trayecto admite el peso facturable. Revise el peso y las dimensiones.', campoPeso);

  viables = viables.filter(modo => dimensionMayor <= modo.dimensionCm);
  exigir(viables.length, 'Las dimensiones del paquete superan el límite de las modalidades disponibles para este trayecto.', campoDimension);

  viables = viables.filter(modo => entrada.tipoContenido !== 'frío' || modo.refrigerada);
  exigir(viables.length, 'Ninguna modalidad compatible con este trayecto y paquete admite cadena de frío.', 'tipoContenido');
  // Cálculo de tarifas, tiempos y emisiones para cada modalidad viable
  return viables.map(modo => {
    const emisionesKgCO2e = emisiones(modo, distanciaKm, entrada.pesoRealKg);
    const ahorroLimpioKgCO2e = modo.bajaEmision ? Math.max(0, referenciaKgCO2e - emisionesKgCO2e) : 0;
    return {
      modalidad: modo.id, pesoVolumetricoKg, pesoFacturableKg, distanciaKm,
      tarifa: calcularTarifa(catalogo.politica, origen.base, modo, entrada, paquete, distanciaKm, false),
      tiempoHoras: modo.preparacionHoras + distanciaKm / modo.velocidadKmh,
      emisionesKgCO2e, referenciaKgCO2e, ahorroLimpioKgCO2e, ahorroConsolidacionKgCO2e: 0,
      emisionesEvitadasKgCO2e: ahorroLimpioKgCO2e
    };
  }).sort((a, b) => a.emisionesKgCO2e - b.emisionesKgCO2e);
}
/**
 * Normaliza y valida cadenas de fecha a formato estándar ISO-8601.
 */
function fechaIso(valor, campo = 'fecha') {
  const local = /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor + 'T00:00:00' : valor;
  const fecha = new Date(local);
  exigir(typeof valor === 'string' && Number.isFinite(fecha.getTime()), 'Indique una fecha válida.', campo);
  const iso = fecha.toISOString();
  exigir(/^\d{4}-/.test(iso), 'Indique una fecha con un año de cuatro dígitos.', campo);
  return iso;
}
/**
 * Crea un nuevo envío con guía correlativa (ENV-AAAA-00001) o actualiza uno existente en estado 'registrado'.
 */
export function registrarEnvio(estado, catalogo, entrada, guia = null, fecha = new Date().toISOString()) {
  const existente = guia ? buscarEnvio(estado, guia) : null;
  exigir(!existente || existente.estado === 'registrado', 'Solo se puede corregir un envío registrado.');
  for (const campo of ['clienteRemitente', 'clienteDestinatario']) {
    const cliente = estado.clientes.find(item => item.identificacion === entrada[campo]);
    const rol = campo === 'clienteRemitente' ? 'remitente' : 'destinatario';
    exigir(cliente && (cliente.activo || existente?.[campo] === cliente.identificacion),
      `Seleccione un ${rol} registrado y activo.`, campo);
  }
  const opciones = cotizar(catalogo, entrada);
  const opcion = opciones.find(item => item.modalidad === entrada.modalidad);
  exigir(opcion, 'Seleccione una de las modalidades viables.', 'modalidad');
  const datos = {
    clienteRemitente: entrada.clienteRemitente, clienteDestinatario: entrada.clienteDestinatario,
    sucursalOrigen: entrada.sucursalOrigen, sucursalDestino: entrada.sucursalDestino,
    dimensionesCm: { ...entrada.dimensionesCm }, pesoRealKg: entrada.pesoRealKg,
    tipoContenido: entrada.tipoContenido, urgente: entrada.urgente === true, autorizado: entrada.autorizado === true,
    ...opcion
  };
  if (existente) {
    Object.assign(existente, datos);
    return existente;
  }
  const fechaRegistro = fechaIso(fecha);
  exigir(estado.secuencia < 99999, 'Se agotó el correlativo de cinco dígitos; no se puede reutilizar una guía.');
  const numero = estado.secuencia + 1;
  const anio = new Date(fechaRegistro).getFullYear();
  const codigoGuia = `ENV-${anio}-${String(numero).padStart(5, '0')}`;
  const envio = {
    ...datos, codigoGuia, fechaRegistro, estado: 'registrado', rutaAsignada: null, ingresoBodega: null,
    historial: [{ estado: 'registrado', anterior: null, fecha: fechaRegistro }]
  };
  estado.secuencia = numero;
  estado.envios.push(envio);
  return envio;
}

function validarCambio(envio, nuevo, fecha, permitidas) {
  exigir(permitidas[envio.estado]?.includes(nuevo),
    `No se permite pasar de «${envio.estado}» a «${nuevo}».`, 'estado');
  const ultimo = envio.historial[envio.historial.length - 1];
  exigir(Date.parse(fecha) >= Date.parse(ultimo.fecha), 'El cambio no puede ser anterior al estado actual.', 'fecha');
}

function cambiarEstado(envio, nuevo, fecha) {
  if (nuevo === 'en bodega' && !envio.ingresoBodega) envio.ingresoBodega = fecha;
  envio.historial.push({ estado: nuevo, anterior: envio.estado, fecha });
  envio.estado = nuevo;
}

export function pasarEstado(estado, guia, nuevo, fecha = new Date().toISOString()) {
  const envio = buscarEnvio(estado, guia);
  const instante = fechaIso(fecha);
  validarCambio(envio, nuevo, instante, transicionesManuales);
  cambiarEstado(envio, nuevo, instante);
  return envio;
}

export function eliminarEnvio(estado, guia, motivo) {
  const envio = buscarEnvio(estado, guia);
  exigir(!['en ruta', 'entregado'].includes(envio.estado), 'No se puede eliminar un envío en ruta o entregado.');
  exigir(envio.estado !== 'asignado a ruta', 'Retire primero el envío de la ruta abierta.');
  exigir(typeof motivo === 'string' && motivo.trim().length > 0, 'Indique el motivo de la eliminación.', 'motivo');
  // Una guía devuelta puede formar parte de una ruta ya cerrada: se conserva su ficha.
  estado.eliminaciones.push({ codigoGuia: guia, motivo: motivo.trim(), fecha: new Date().toISOString(), envio });
  estado.envios = estado.envios.filter(item => item.codigoGuia !== guia);
}

export function crearRuta(estado, catalogo, entrada) {
  const { sucursalOrigen, sucursalDestino, modalidad, fechaSalida } = entrada;
  const origen = sucursal(catalogo, sucursalOrigen, 'sucursalOrigen');
  const distancia = distanciaTrayecto(catalogo, origen.id, sucursalDestino);
  const modo = modoPorId(catalogo, modalidad);
  exigir(origen.modalidades.includes(modalidad), 'Esta modalidad no está disponible en la sucursal de origen.', 'modalidad');
  exigir(cubreDistancia(modo, distancia), 'La modalidad no cubre la distancia del trayecto.', 'modalidad');
  const salida = fechaIso(fechaSalida, 'fechaSalida');
  exigir(estado.secuenciaRuta < 99999, 'Se agotó el correlativo de rutas.');
  const numero = estado.secuenciaRuta + 1;
  const ruta = {
    codigo: 'RUT-' + String(numero).padStart(5, '0'), sucursalOrigen, sucursalDestino, modalidad,
    fechaSalida: salida, capacidadKg: modo.capacidadKg, capacidadPaquetes: modo.capacidadPaquetes,
    guias: [], estado: 'abierta', emisionesKgCO2e: 0, ahorroKgCO2e: 0
  };
  estado.secuenciaRuta = numero;
  estado.rutas.push(ruta);
  return ruta;
}

function buscarRutaAbierta(estado, codigo) {
  const ruta = estado.rutas.find(item => item.codigo === codigo);
  exigir(ruta, 'Seleccione una ruta existente.', 'ruta');
  exigir(ruta.estado === 'abierta', 'La ruta ya salió; no admite cambios.', 'ruta');
  return ruta;
}

function validarFrio(catalogo, envio, salida) {
  if (envio.tipoContenido !== 'frío') return;
  const limite = Date.parse(envio.ingresoBodega) + catalogo.politica.diasFrio * 86400000;
  exigir(Date.parse(salida) <= limite,
    `La guía ${envio.codigoGuia} excede el plazo de cadena de frío en bodega; debe devolverse.`);
}

function enviosDeRuta(estado, ruta) {
  return ruta.guias.map(guia => buscarEnvio(estado, guia));
}

function actualizarRuta(estado, catalogo, ruta) {
  const envios = enviosDeRuta(estado, ruta);
  if (!envios.length) {
    ruta.emisionesKgCO2e = 0;
    ruta.ahorroKgCO2e = 0;
    return;
  }
  const modo = modoPorId(catalogo, ruta.modalidad);
  const origen = sucursal(catalogo, ruta.sucursalOrigen, 'sucursalOrigen');
  const distancia = catalogo.distancias[origen.id][ruta.sucursalDestino];
  const pesoTotal = envios.reduce((suma, envio) => suma + envio.pesoRealKg, 0);
  const referencia = envios.reduce((suma, envio) => suma + envio.referenciaKgCO2e, 0);
  const individuales = envios.reduce((suma, envio) => suma + emisiones(modo, distancia, envio.pesoRealKg), 0);
  ruta.emisionesKgCO2e = emisiones(modo, distancia, pesoTotal);
  ruta.ahorroKgCO2e = referencia - ruta.emisionesKgCO2e;
  // El ahorro atribuible a agrupar no debe incluir el que ya daba elegir una modalidad limpia.
  const ahorroPositivo = Math.max(0, ruta.ahorroKgCO2e);
  const ahorroLimpio = modo.bajaEmision ? Math.min(ahorroPositivo, Math.max(0, referencia - individuales)) : 0;
  const ahorroAgrupado = Math.min(ahorroPositivo - ahorroLimpio, Math.max(0, individuales - ruta.emisionesKgCO2e));
  for (const envio of envios) {
    const proporcion = envio.pesoRealKg / pesoTotal;
    envio.emisionesKgCO2e = ruta.emisionesKgCO2e * proporcion;
    envio.ahorroLimpioKgCO2e = ahorroLimpio * proporcion;
    envio.ahorroConsolidacionKgCO2e = ahorroAgrupado * proporcion;
    envio.emisionesEvitadasKgCO2e = envio.ahorroLimpioKgCO2e + envio.ahorroConsolidacionKgCO2e;
    const paquete = {
      pesoFacturableKg: envio.pesoFacturableKg,
      dimensionMayor: Math.max(...Object.values(envio.dimensionesCm))
    };
    envio.tarifa = calcularTarifa(catalogo.politica, origen.base, modo, envio, paquete, distancia, envios.length > 1);
  }
}

export function asignarEnvio(estado, catalogo, codigoRuta, guia, fecha = new Date().toISOString()) {
  const ruta = buscarRutaAbierta(estado, codigoRuta);
  const envio = buscarEnvio(estado, guia);
  const instante = fechaIso(fecha);
  validarCambio(envio, 'asignado a ruta', instante, transiciones);
  exigir(envio.sucursalOrigen === ruta.sucursalOrigen && envio.sucursalDestino === ruta.sucursalDestino &&
    envio.modalidad === ruta.modalidad, 'El origen, el destino y la modalidad deben coincidir con la ruta.', 'ruta');
  validarFrio(catalogo, envio, instante);
  validarFrio(catalogo, envio, ruta.fechaSalida);
  const pesoUsado = enviosDeRuta(estado, ruta).reduce((suma, item) => suma + item.pesoFacturableKg, 0);
  const pesoLibre = ruta.capacidadKg - pesoUsado;
  const cupos = ruta.capacidadPaquetes - ruta.guias.length;
  exigir(cupos > 0 && envio.pesoFacturableKg <= pesoLibre + 1e-8,
    `Capacidad insuficiente. Quedan ${pesoLibre.toFixed(2)} kg facturables y ${cupos} espacios.`, 'ruta');
  ruta.guias.push(guia);
  envio.rutaAsignada = ruta.codigo;
  cambiarEstado(envio, 'asignado a ruta', instante);
  actualizarRuta(estado, catalogo, ruta);
  return ruta;
}

export function retirarEnvio(estado, catalogo, codigoRuta, guia, fecha = new Date().toISOString()) {
  const ruta = buscarRutaAbierta(estado, codigoRuta);
  const envio = buscarEnvio(estado, guia);
  exigir(envio.rutaAsignada === codigoRuta && ruta.guias.includes(guia), 'La guía no pertenece a esta ruta.', 'codigoGuia');
  const instante = fechaIso(fecha);
  validarCambio(envio, 'en bodega', instante, transiciones);
  const individual = cotizar(catalogo, envio).find(opcion => opcion.modalidad === envio.modalidad);
  exigir(individual, 'El catálogo no permite cotizar el envío en su modalidad original.');
  ruta.guias = ruta.guias.filter(codigo => codigo !== guia);
  envio.rutaAsignada = null;
  Object.assign(envio, individual);
  cambiarEstado(envio, 'en bodega', instante);
  actualizarRuta(estado, catalogo, ruta);
  return ruta;
}

export function cerrarRuta(estado, catalogo, codigoRuta, fecha = new Date().toISOString()) {
  const ruta = buscarRutaAbierta(estado, codigoRuta);
  const instante = fechaIso(fecha);
  exigir(ruta.guias.length > 0, 'Agregue al menos un envío antes de cerrar la ruta.', 'ruta');
  exigir(Date.parse(instante) >= Date.parse(ruta.fechaSalida), 'Aún no se ha alcanzado la salida programada.', 'fechaSalida');
  const envios = enviosDeRuta(estado, ruta);
  for (const envio of envios) {
    validarCambio(envio, 'en ruta', instante, transiciones);
    validarFrio(catalogo, envio, instante);
  }
  envios.forEach(envio => cambiarEstado(envio, 'en ruta', instante));
  ruta.estado = 'cerrada';
  return ruta;
}
