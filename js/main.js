import { validarCatalogo } from "./catalogo.js";
import { cargar, guardarEstado, CLAVE } from "./persistencia.js";
import { escapar, filas, moneda, numero } from "./ui.js";
import { iniciarRegistro } from "./registro.js";
import { iniciarOperacion } from "./operacion.js";
import { iniciarPanel } from "./panel.js";
import { iniciarConfiguracion } from "./configuracion.js";

// Referencias a los elementos estructurales del DOM principal
const menu = document.querySelector("nav");
const secciones = [...document.querySelectorAll("main > section")];
const reintentar = document.querySelector("#reintentar");
const mensaje = document.querySelector("#mensaje");

/**
 * Muestra notificaciones o mensajes de estado en la barra de avisos global.
 */
function avisar(texto) {
  mensaje.textContent = texto;
}
/**
 * Renderiza la tabla informativa del catálogo de sucursales, capacidades y tarifas base.
 */
function mostrarSucursales(catalogo) {
  const nombres = new Map(catalogo.modalidades.map(modo => [modo.id, modo.nombre]));
  filas(document.querySelector("#catalogo tbody"), catalogo.sucursales, sucursal => sucursal.id, sucursal => {
    const modos = sucursal.modalidades.map(id => nombres.get(id)).join(", ");
    return `<th scope="row">${escapar(sucursal.id)}</th><td>${escapar(sucursal.nombre)}</td>
      <td>${numero(sucursal.capacidadKg)} kg</td><td>${escapar(modos)}</td><td>${moneda(sucursal.base)}</td>`;
  });
}
/**
 * Inicializa el estado global de la aplicación, conecta las vistas y configura
 * la navegación y sincronización multi-pestaña.
 */
function conectar(catalogo) {
  let sesion = cargar(catalogo);
  let estado = sesion.estado;
  let vista = "";
  let copiaGuardada;

    // Se guarda una instantánea en texto del estado inicial para detectar conflictos entre pestañas
  try {
    copiaGuardada = localStorage.getItem(CLAVE);
  } catch {
    copiaGuardada = null;
  }

    // Objeto de contexto compartido con todos los submódulos de interfaz
  const contexto = { catalogo, get estado() { return estado; }, guardar, ir, avisar, edicion: null };
  const vistas = [iniciarRegistro, iniciarOperacion, iniciarPanel, iniciarConfiguracion].map(iniciar => iniciar(contexto));
  mostrarSucursales(catalogo);
 /**
   * Aplica el tema visual seleccionado (claro, oscuro o automático) y refresca la vista activa.
   */
  function actualizar() {
    document.documentElement.dataset.tema = estado.tema;
    const mediosPorTema = { automatico: "(prefers-color-scheme: dark)", claro: "not all", oscuro: "all" };
    document.querySelector("#estilo-oscuro").media = mediosPorTema[estado.tema];
    vistas.forEach(actualizarVista => actualizarVista(vista));
  }
  /**
   * Gestiona el enrutamiento basado en hash (#vista), oculta secciones inactivas
   * y actualiza atributos de accesibilidad (aria-current y foco).
   */
  function mostrar(enfocar) {
    const solicitada = location.hash.slice(1);
    vista = secciones.some(seccion => seccion.id === solicitada) ? solicitada : "registro";
    secciones.forEach(seccion => { seccion.hidden = seccion.id !== vista; });
    menu.querySelectorAll("a").forEach(enlace => {
      if (enlace.hash === "#" + vista) enlace.setAttribute("aria-current", "page");
      else enlace.removeAttribute("aria-current");
    });
    avisar("");
    actualizar();
    const titulo = document.querySelector("#" + vista + " h2");
    document.title = titulo.textContent + " | EcoEnvíos S.A.";
    if (enfocar) {
      titulo.tabIndex = -1;
      titulo.focus();
    }
  }

  /**
   * Navega programáticamente a otra sección de la aplicación.
   */
  function ir(destino) {
    if (location.hash !== "#" + destino) location.hash = destino;
    else mostrar(true);
  }
  /**
   * Recarga el estado desde localStorage cuando otra pestaña del navegador realiza cambios.
   */
  function sincronizar() {
    sesion = cargar(catalogo);
    estado = sesion.estado;
    copiaGuardada = localStorage.getItem(CLAVE);
    actualizar();
    avisar(sesion.aviso || "La operación se actualizó desde otra pestaña.");
  }
  /**
   * Ejecuta una mutación atómica sobre el estado, verifica concurrencia optimista
   * y persiste en localStorage utilizando Web Locks API para evitar condiciones de carrera.
   */
  async function guardar(cambiar) {
    function escribir() {
            // Control de concurrencia: aborta si el almacenamiento cambió desde la última lectura
      if (localStorage.getItem(CLAVE) !== copiaGuardada) {
        sincronizar();
        throw new Error("Los datos cambiaron en otra pestaña. Revise el cambio y vuelva a intentar.");
      }
      // Clonación profunda para garantizar inmutabilidad si ocurre un error durante el cambio
      const siguiente = JSON.parse(JSON.stringify(estado));
      cambiar(siguiente);
      guardarEstado(siguiente);
      estado = siguiente;
      copiaGuardada = JSON.stringify(estado);
      actualizar();
    }
    // El turno de escritura evita que dos pestañas emitan la misma guía a la vez.
    if (navigator.locks) await navigator.locks.request(CLAVE, escribir);
    else escribir();
  }
  // Escucha cambios en localStorage realizados desde otras pestañas abiertas
  window.addEventListener("storage", evento => {
    if (evento.key === CLAVE || evento.key === null) {
      try { sincronizar(); } catch { avisar("No se pudo actualizar la operación desde otra pestaña."); }
    }
  });

  window.addEventListener("hashchange", () => mostrar(true));
  document.querySelector(".saltar-contenido").addEventListener("click", evento => {
    evento.preventDefault();
    document.querySelector("main").focus();
  });
  menu.hidden = false;
  mostrar(false);
  if (sesion.aviso) avisar(sesion.aviso);
}
/**
 * Punto de entrada asíncrono: descarga y valida el archivo JSON del catálogo inicial.
 */
async function iniciar() {
  reintentar.hidden = true;
  avisar("Cargando el catálogo de sucursales…");
  try {
    const respuesta = await fetch("./datos/datos.json");
    if (!respuesta.ok) throw new Error("El servidor respondió con el estado " + respuesta.status + ".");
    const catalogo = validarCatalogo(await respuesta.json());
    conectar(catalogo);
  } catch (error) {
    avisar("No se pudo iniciar la aplicación. " + error.message);
    reintentar.hidden = false;
  }
}

reintentar.addEventListener("click", iniciar);
iniciar();
