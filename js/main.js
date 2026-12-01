import { validarCatalogo } from "./catalogo.js";
import { cargar, guardarEstado, CLAVE } from "./persistencia.js";
import { escapar, filas, moneda, numero } from "./ui.js";
import { iniciarRegistro } from "./registro.js";
import { iniciarOperacion } from "./operacion.js";
import { iniciarPanel } from "./panel.js";
import { iniciarConfiguracion } from "./configuracion.js";

const menu = document.querySelector("nav");
const secciones = [...document.querySelectorAll("main > section")];
const reintentar = document.querySelector("#reintentar");
const mensaje = document.querySelector("#mensaje");

function avisar(texto) {
  mensaje.textContent = texto;
}

function mostrarSucursales(catalogo) {
  const nombres = new Map(catalogo.modalidades.map(modo => [modo.id, modo.nombre]));
  filas(document.querySelector("#catalogo tbody"), catalogo.sucursales, sucursal => sucursal.id, sucursal => {
    const modos = sucursal.modalidades.map(id => nombres.get(id)).join(", ");
    return `<th scope="row">${escapar(sucursal.id)}</th><td>${escapar(sucursal.nombre)}</td>
      <td>${numero(sucursal.capacidadKg)} kg</td><td>${escapar(modos)}</td><td>${moneda(sucursal.base)}</td>`;
  });
}

function conectar(catalogo) {
  let sesion = cargar(catalogo);
  let estado = sesion.estado;
  let vista = "";
  let copiaGuardada;
  try {
    copiaGuardada = localStorage.getItem(CLAVE);
  } catch {
    copiaGuardada = null;
  }
  const contexto = { catalogo, get estado() { return estado; }, guardar, ir, avisar, edicion: null };
  const vistas = [iniciarRegistro, iniciarOperacion, iniciarPanel, iniciarConfiguracion].map(iniciar => iniciar(contexto));
  mostrarSucursales(catalogo);

  function actualizar() {
    document.documentElement.dataset.tema = estado.tema;
    const mediosPorTema = { automatico: "(prefers-color-scheme: dark)", claro: "not all", oscuro: "all" };
    document.querySelector("#estilo-oscuro").media = mediosPorTema[estado.tema];
    vistas.forEach(actualizarVista => actualizarVista(vista));
  }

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

  function ir(destino) {
    if (location.hash !== "#" + destino) location.hash = destino;
    else mostrar(true);
  }

  function sincronizar() {
    sesion = cargar(catalogo);
    estado = sesion.estado;
    copiaGuardada = localStorage.getItem(CLAVE);
    actualizar();
    avisar(sesion.aviso || "La operación se actualizó desde otra pestaña.");
  }

  async function guardar(cambiar) {
    function escribir() {
      if (localStorage.getItem(CLAVE) !== copiaGuardada) {
        sincronizar();
        throw new Error("Los datos cambiaron en otra pestaña. Revise el cambio y vuelva a intentar.");
      }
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
