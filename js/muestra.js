import { nuevoEstado } from './persistencia.js';
import { cotizar, registrarEnvio, pasarEstado, crearRuta, asignarEnvio, cerrarRuta } from './negocio.js';

const nombres = [
  'Andrea Solís', 'Luis Mora', 'Valeria Chacón', 'José Campos', 'Carolina Alfaro',
  'David Salas', 'Ana Vargas', 'Mariela Soto', 'Fabián Castro', 'Raquel Araya',
  'Daniel Rojas', 'Paula Ruiz', 'Sofía Arias', 'Mario Núñez', 'Laura Zúñiga'
];

const trayectos = [
  { origen: 'SJO', destino: 'LIM', modalidad: 'camion-consolidado', cantidad: 3, dias: 18 },
  { origen: 'HER', destino: 'SJO', modalidad: 'bicicleta', cantidad: 1, dias: 15 },
  { origen: 'CAR', destino: 'SJO', modalidad: 'furgoneta', cantidad: 1, dias: 12 },
  { origen: 'ALA', destino: 'SJO', modalidad: 'camion-consolidado', cantidad: 3, dias: 3 },
  { origen: 'HER', destino: 'SJO', modalidad: 'furgoneta', cantidad: 1, dias: 1 }
];

export function crearMuestra(catalogo, anterior = nuevoEstado(), ahora = new Date()) {
  const muestra = nuevoEstado();
  muestra.secuencia = anterior.secuencia;
  muestra.secuenciaRuta = anterior.secuenciaRuta;
  muestra.tema = anterior.tema;

  const hora = 60 * 60 * 1000;
  const fecha = horasAtras => new Date(ahora.getTime() - horasAtras * hora).toISOString();
  const provincias = ['San José', 'Alajuela', 'Cartago', 'Heredia', 'Guanacaste', 'Puntarenas', 'Limón'];
  muestra.clientes = nombres.map((nombre, i) => ({
    identificacion: '1-0900-' + (1001 + i),
    nombre,
    telefono: String(80001001 + i),
    correo: 'cliente' + (i + 1) + '@example.test',
    direccion: 'Calle Central, casa ' + (10 + i),
    provincia: provincias[i % provincias.length],
    codigoPostal: String((1 + i % provincias.length) * 10000 + 101),
    activo: true,
    fechaRegistro: fecha(24 * 25)
  }));

  trayectos.forEach((trayecto, grupo) => {
    const enMarcha = grupo < 3;
    const inicio = trayecto.dias * 24;
    const salida = enMarcha ? fecha(inicio - 8) : fecha(-24);
    const ruta = crearRuta(muestra, catalogo, {
      sucursalOrigen: trayecto.origen,
      sucursalDestino: trayecto.destino,
      modalidad: trayecto.modalidad,
      fechaSalida: salida
    });

    for (let posicion = 0; posicion < 8; posicion++) {
      const i = grupo * 8 + posicion;
      const asignar = posicion < trayecto.cantidad;
      const origen = i % catalogo.sucursales.length;
      const destino = (origen + 1 + i % (catalogo.sucursales.length - 1)) % catalogo.sucursales.length;
      const entrada = {
        clienteRemitente: muestra.clientes[i % nombres.length].identificacion,
        clienteDestinatario: muestra.clientes[(i + 4) % nombres.length].identificacion,
        sucursalOrigen: asignar ? trayecto.origen : catalogo.sucursales[origen].id,
        sucursalDestino: asignar ? trayecto.destino : catalogo.sucursales[destino].id,
        pesoRealKg: asignar ? 3 + posicion : 3 + (i % 12),
        dimensionesCm: { largo: 30, ancho: 22, alto: 15 },
        tipoContenido: !asignar && i % 7 === 0 ? 'frío' : (i % 4 === 0 ? 'frágil' : 'general'),
        urgente: i % 6 === 1,
        autorizado: false
      };
      if (asignar) {
        entrada.modalidad = trayecto.modalidad;
      } else {
        const opciones = cotizar(catalogo, entrada);
        entrada.modalidad = opciones[i % opciones.length].modalidad;
      }
      const envio = registrarEnvio(muestra, catalogo, entrada, null, fecha(inicio - posicion / 4));
      if (asignar || posicion % 2 === 0) {
        pasarEstado(muestra, envio.codigoGuia, 'en bodega', fecha(inicio - 3));
      }
      if (asignar) {
        asignarEnvio(muestra, catalogo, ruta.codigo, envio.codigoGuia, fecha(inicio - 5));
      }
    }

    if (enMarcha) {
      cerrarRuta(muestra, catalogo, ruta.codigo, salida);
      ruta.guias.forEach((guia, i) => {
        if (grupo === 2) return;
        const estadoFinal = grupo === 0 && i === 2 ? 'devuelto' : 'entregado';
        pasarEstado(muestra, guia, estadoFinal, fecha(inicio - 12));
      });
    }
  });
  return muestra;
}
