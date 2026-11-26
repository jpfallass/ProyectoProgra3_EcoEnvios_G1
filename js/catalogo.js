function exigir(condicion, campo, esperado) {
  if (!condicion) throw new Error(`Catálogo: ${campo} debe ${esperado}.`);
}

function objeto(valor, campo) {
  exigir(valor !== null && typeof valor === 'object' && !Array.isArray(valor), campo, 'ser un objeto');
}

function texto(valor, campo) {
  exigir(typeof valor === 'string' && valor.trim() !== '', campo, 'ser texto con contenido');
}

function numero(valor, campo, minimo, maximo = Infinity) {
  exigir(Number.isFinite(valor) && valor >= minimo && valor <= maximo, campo,
    `ser un número entre ${minimo} y ${Number.isFinite(maximo) ? maximo : 'el máximo admitido'}`);
}

function identificadores(filas, nombre) {
  exigir(Array.isArray(filas) && filas.length > 0, nombre, 'ser una lista con datos');
  const ids = filas.map((fila, indice) => {
    objeto(fila, `${nombre}[${indice}]`);
    texto(fila.id, `${nombre}[${indice}].id`);
    texto(fila.nombre, `${nombre}[${indice}].nombre`);
    return fila.id;
  });
  exigir(new Set(ids).size === ids.length, nombre, 'contener códigos únicos');
  return ids;
}

export function validarCatalogo(catalogo) {
  objeto(catalogo, 'raíz');
  const { modalidades, sucursales, politica, distancias, referencias } = catalogo;
  const medios = identificadores(modalidades, 'modalidades');
  const sedes = identificadores(sucursales, 'sucursales');
  for (const id of ['bicicleta', 'furgoneta', 'camion-consolidado', 'aereo']) {
    exigir(medios.includes(id), 'modalidades', `incluir ${id}`);
  }
  for (const modo of modalidades) {
    const prefijo = `modalidades.${modo.id}.`;
    for (const campo of ['capacidadKg', 'dimensionCm', 'velocidadKmh', 'maxKm']) {
      numero(modo[campo], prefijo + campo, Number.EPSILON);
    }
    numero(modo.capacidadPaquetes, prefijo + 'capacidadPaquetes', 1);
    exigir(Number.isInteger(modo.capacidadPaquetes), prefijo + 'capacidadPaquetes', 'ser entero');
    for (const campo of ['minKm', 'preparacionHoras', 'porKg', 'porKm', 'factorEmision']) {
      numero(modo[campo], prefijo + campo, 0);
    }
    exigir(modo.minKm < modo.maxKm, prefijo + 'minKm', 'ser menor que maxKm');
    for (const campo of ['bajaEmision', 'refrigerada']) {
      exigir(typeof modo[campo] === 'boolean', prefijo + campo, 'ser verdadero o falso');
    }
    exigir(['vehículo-km', 'tonelada-km'].includes(modo.unidad), prefijo + 'unidad',
      'indicar vehículo-km o tonelada-km');
  }

  objeto(distancias, 'distancias');
  for (const sede of sucursales) {
    const prefijo = `sucursales.${sede.id}.`;
    numero(sede.capacidadKg, prefijo + 'capacidadKg', Number.EPSILON);
    numero(sede.base, prefijo + 'base', 0);
    exigir(Array.isArray(sede.modalidades) && sede.modalidades.length > 0 &&
      sede.modalidades.every(id => medios.includes(id)), prefijo + 'modalidades',
      'contener códigos de modalidades existentes');
    objeto(distancias[sede.id], `distancias.${sede.id}`);
    for (const destino of sedes) {
      const campo = `distancias.${sede.id}.${destino}`;
      if (destino === sede.id) exigir(distancias[sede.id][destino] === 0, campo, 'ser cero');
      else numero(distancias[sede.id][destino], campo, Number.EPSILON);
    }
  }

  objeto(politica, 'politica');
  for (const campo of ['pesoMinimoKg', 'pesoMaximoKg', 'dimensionNormalCm',
    'dimensionMaximaCm', 'divisorVolumetrico', 'diasBodega', 'diasFrio']) {
    numero(politica[campo], 'politica.' + campo, Number.EPSILON);
  }
  numero(politica.pesoMaximoKg, 'politica.pesoMaximoKg', politica.pesoMinimoKg);
  numero(politica.dimensionMaximaCm, 'politica.dimensionMaximaCm', politica.dimensionNormalCm);
  numero(politica.diasFrio, 'politica.diasFrio', Number.EPSILON, politica.diasBodega);
  numero(politica.umbralOcupacion, 'politica.umbralOcupacion', 0, 100);
  for (const campo of ['recargoUrgente', 'recargoFragil', 'recargoFrio', 'recargoDimension']) {
    numero(politica[campo], 'politica.' + campo, 0);
  }
  for (const campo of ['descuentoLimpio', 'descuentoConsolidado']) {
    numero(politica[campo], 'politica.' + campo, 0, 1);
  }
  objeto(referencias, 'referencias');
  for (const campo of ['vehiculos', 'aereo', 'fechaConsulta', 'alcance', 'supuestos']) {
    texto(referencias[campo], 'referencias.' + campo);
  }
  return catalogo;
}
