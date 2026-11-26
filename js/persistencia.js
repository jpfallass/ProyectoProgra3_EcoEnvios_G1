import { cotizar, transiciones } from './negocio.js';

export const CLAVE = 'ecoenvios.operacion';

const patronGuia = /^ENV-\d{4}-\d{5}$/;
const patronRuta = /^RUT-\d{5}$/;
const esTexto = valor => typeof valor === 'string' && valor.trim().length > 0;
function esFecha(valor) {
  if (!esTexto(valor) || !/^\d{4}-\d{2}-\d{2}T/.test(valor)) return false;
  const instante = Date.parse(valor);
  return Number.isFinite(instante) && new Date(instante).toISOString() === valor;
}
const noNegativo = valor => Number.isFinite(valor) && valor >= 0;
const esContador = valor => Number.isSafeInteger(valor) && valor >= 0 && valor <= 99999;
const esObjeto = valor => valor !== null && typeof valor === 'object' && !Array.isArray(valor);

export function nuevoEstado() {
  return {
    version: 1,
    secuencia: 0,
    secuenciaRuta: 0,
    clientes: [],
    envios: [],
    rutas: [],
    eliminaciones: [],
    tema: 'automatico'
  };
}

function verificar(condicion, campo) {
  if (!condicion) throw new Error('El respaldo contiene un valor inválido en ' + campo + '.');
}

function indice(registros, campo) {
  const mapa = new Map();
  for (const registro of registros) {
    verificar(esObjeto(registro) && esTexto(registro[campo]), campo);
    verificar(!mapa.has(registro[campo]), campo + ' (duplicado)');
    mapa.set(registro[campo], registro);
  }
  return mapa;
}

const provincias = ['San José', 'Alajuela', 'Cartago', 'Heredia', 'Guanacaste', 'Puntarenas', 'Limón'];

function validarCliente(cliente) {
  const id = cliente.identificacion;
  verificar(/^[1-9]-\d{4}-\d{4}$/.test(id), 'identificación');
  verificar([cliente.nombre, cliente.direccion, cliente.correo, cliente.telefono, cliente.codigoPostal].every(esTexto), id);
  verificar(/^[^\s@]+@[^\s@]+$/.test(cliente.correo) && /^\d{4}-?\d{4}$/.test(cliente.telefono), id + ', contacto');
  verificar(provincias.includes(cliente.provincia) && /^\d{5}$/.test(cliente.codigoPostal), id + ', dirección');
  verificar(typeof cliente.activo === 'boolean' && esFecha(cliente.fechaRegistro), id + ', registro');
  if (cliente.eliminado !== undefined) {
    verificar(typeof cliente.eliminado === 'boolean' && !(cliente.eliminado && cliente.activo), id + ', activo');
  }
}

function validarEnvio(envio, catalogo) {
  const guia = envio.codigoGuia;
  verificar(patronGuia.test(guia) && esFecha(envio.fechaRegistro), guia);
  verificar([envio.clienteRemitente, envio.clienteDestinatario].every(esTexto), guia + ', clientes');
  const origen = catalogo.sucursales.find(sucursal => sucursal.id === envio.sucursalOrigen);
  verificar(origen?.modalidades.includes(envio.modalidad) && origen.id !== envio.sucursalDestino &&
    catalogo.sucursales.some(sucursal => sucursal.id === envio.sucursalDestino), guia + ', trayecto');
  verificar(['general', 'frágil', 'frío'].includes(envio.tipoContenido) && typeof envio.urgente === 'boolean' &&
    typeof envio.autorizado === 'boolean', guia + ', contenido');
  verificar([envio.pesoRealKg, envio.pesoVolumetricoKg, envio.pesoFacturableKg, envio.distanciaKm,
    envio.dimensionesCm?.largo, envio.dimensionesCm?.ancho, envio.dimensionesCm?.alto]
    .every(valor => Number.isFinite(valor) && valor > 0), guia + ', peso, medidas o distancia');
  verificar(envio.pesoFacturableKg === Math.max(envio.pesoRealKg, envio.pesoVolumetricoKg), guia + ', peso facturable');
  const opcion = cotizar(catalogo, envio).find(item => item.modalidad === envio.modalidad);
  verificar(opcion && envio.distanciaKm === opcion.distanciaKm && envio.pesoVolumetricoKg === opcion.pesoVolumetricoKg,
    guia + ', modalidad o medidas');
  const tarifa = envio.tarifa;
  verificar(esObjeto(tarifa) && ['base', 'porPeso', 'porDistancia', 'recargos', 'descuento', 'total']
    .every(campo => noNegativo(tarifa[campo])), guia + ', tarifa');
  verificar(Array.isArray(tarifa.detalle) && tarifa.detalle.length > 0 &&
    tarifa.detalle.every(linea => esObjeto(linea) && esTexto(linea.concepto) && Number.isFinite(linea.monto)), guia + ', desglose');
  verificar(tarifa.total === tarifa.base + tarifa.porPeso + tarifa.porDistancia + tarifa.recargos - tarifa.descuento &&
    tarifa.total === tarifa.detalle.reduce((total, linea) => total + linea.monto, 0) &&
    (!envio.urgente || tarifa.descuento === 0), guia + ', total de la tarifa');
  verificar([envio.emisionesKgCO2e, envio.referenciaKgCO2e, envio.tiempoHoras].every(noNegativo) &&
    [envio.ahorroLimpioKgCO2e, envio.ahorroConsolidacionKgCO2e, envio.emisionesEvitadasKgCO2e].every(noNegativo), guia + ', indicadores');
  verificar(Array.isArray(envio.historial) && envio.historial.length > 0, guia + ', historial');
  let anterior = null;
  let instante = Date.parse(envio.fechaRegistro);
  for (const paso of envio.historial) {
    verificar(esObjeto(paso) && esFecha(paso.fecha) && Date.parse(paso.fecha) >= instante, guia + ', fecha de cambio');
    verificar(paso.anterior === anterior &&
      (anterior === null ? paso.estado === 'registrado' : transiciones[anterior]?.includes(paso.estado)), guia + ', transición');
    anterior = paso.estado;
    instante = Date.parse(paso.fecha);
  }
  verificar(anterior === envio.estado && envio.historial[0].fecha === envio.fechaRegistro, guia + ', estado actual');
  const ingreso = envio.historial.find(paso => paso.estado === 'en bodega');
  verificar(envio.ingresoBodega === (ingreso?.fecha ?? null), guia + ', ingreso a bodega');
  verificar(envio.rutaAsignada === null || patronRuta.test(envio.rutaAsignada), guia + ', ruta asignada');
}

export function validarRespaldo(estado, catalogo) {
  verificar(esObjeto(estado) && estado.version === 1, 'versión del esquema');
  verificar(esContador(estado.secuencia) && esContador(estado.secuenciaRuta), 'correlativos');
  verificar(['automatico', 'claro', 'oscuro'].includes(estado.tema), 'tema');
  verificar(['clientes', 'envios', 'rutas', 'eliminaciones'].every(campo => Array.isArray(estado[campo])), 'listas');
  const clientes = indice(estado.clientes, 'identificacion');
  const envios = indice(estado.envios, 'codigoGuia');
  const rutas = indice(estado.rutas, 'codigo');
  const eliminados = indice(estado.eliminaciones, 'codigoGuia');
  estado.clientes.forEach(validarCliente);

  for (const registro of eliminados.values()) {
    verificar(!envios.has(registro.codigoGuia) && esTexto(registro.motivo) && esFecha(registro.fecha) &&
      registro.envio?.codigoGuia === registro.codigoGuia, 'eliminación de ' + registro.codigoGuia);
    validarEnvio(registro.envio, catalogo);
  }
  for (const envio of envios.values()) {
    validarEnvio(envio, catalogo);
    verificar(clientes.has(envio.clienteRemitente) && clientes.has(envio.clienteDestinatario), envio.codigoGuia + ', cliente inexistente');
    if (envio.rutaAsignada !== null) {
      verificar(rutas.get(envio.rutaAsignada)?.guias?.includes(envio.codigoGuia), envio.codigoGuia + ', pertenencia a ruta');
    } else {
      verificar(!['asignado a ruta', 'en ruta', 'entregado'].includes(envio.estado), envio.codigoGuia + ', ruta faltante');
    }
  }
  for (const guia of [...envios.keys(), ...eliminados.keys()]) {
    verificar(Number(guia.slice(-5)) > 0 && Number(guia.slice(-5)) <= estado.secuencia, guia + ', correlativo');
  }
  for (const ruta of rutas.values()) {
    const codigo = ruta.codigo;
    verificar(patronRuta.test(codigo) && Number(codigo.slice(-5)) > 0 &&
      Number(codigo.slice(-5)) <= estado.secuenciaRuta, codigo + ', correlativo');
    verificar(['abierta', 'cerrada'].includes(ruta.estado) && esFecha(ruta.fechaSalida), codigo + ', estado o fecha');
    const origen = catalogo.sucursales.find(sucursal => sucursal.id === ruta.sucursalOrigen);
    verificar(origen?.modalidades.includes(ruta.modalidad) && origen.id !== ruta.sucursalDestino &&
      catalogo.sucursales.some(sucursal => sucursal.id === ruta.sucursalDestino), codigo + ', trayecto');
    verificar(Number.isFinite(ruta.capacidadKg) && ruta.capacidadKg > 0 &&
      Number.isInteger(ruta.capacidadPaquetes) && ruta.capacidadPaquetes > 0, codigo + ', capacidad');
    const modo = catalogo.modalidades.find(item => item.id === ruta.modalidad);
    verificar(ruta.capacidadKg <= modo.capacidadKg && ruta.capacidadPaquetes <= modo.capacidadPaquetes, codigo + ', capacidad de la modalidad');
    verificar(noNegativo(ruta.emisionesKgCO2e) && Number.isFinite(ruta.ahorroKgCO2e), codigo + ', emisiones');
    verificar(Array.isArray(ruta.guias) && new Set(ruta.guias).size === ruta.guias.length &&
      ruta.guias.length <= ruta.capacidadPaquetes, codigo + ', lista de guías');
    let peso = 0;
    for (const guia of ruta.guias) {
      const envio = envios.get(guia) || eliminados.get(guia)?.envio;
      verificar(envio && envio.rutaAsignada === codigo && envio.modalidad === ruta.modalidad &&
        envio.sucursalOrigen === ruta.sucursalOrigen && envio.sucursalDestino === ruta.sucursalDestino, codigo + ', guía ' + guia);
      const estados = ruta.estado === 'abierta' ? ['asignado a ruta'] : ['en ruta', 'entregado', 'devuelto'];
      verificar(estados.includes(envio.estado), codigo + ', estado de ' + guia);
      peso += envio.pesoFacturableKg;
    }
    verificar(peso <= ruta.capacidadKg + 0.000001, codigo + ', peso máximo');
  }
  return estado;
}

export function cargar(catalogo) {
  try {
    const texto = localStorage.getItem(CLAVE);
    const estado = texto === null ? nuevoEstado() : validarRespaldo(JSON.parse(texto), catalogo);
    return { estado, aviso: '' };
  } catch (error) {
    return { estado: nuevoEstado(), aviso: 'No se pudo leer la operación guardada. Se abrió una sesión vacía. ' +
      'Puede restaurar un respaldo en Configuración. ' + error.message };
  }
}

export function guardarEstado(estado) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(estado));
  } catch {
    throw new Error('El navegador no pudo guardar la operación. Revise el espacio y los permisos de almacenamiento.');
  }
}

export function espacioUtilizado() {
  try {
    const texto = localStorage.getItem(CLAVE);
    return texto === null ? 0 : (CLAVE.length + texto.length) * 2;
  } catch {
    return null;
  }
}
