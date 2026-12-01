import { nuevoEstado, validarRespaldo, espacioUtilizado } from './persistencia.js';
import { crearMuestra } from './muestra.js';

function descargar(estado) {
  const archivo = new Blob([JSON.stringify(estado, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(archivo);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = 'ecoenvios-' + new Date().toISOString().slice(0, 10) + '.json';
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function reemplazar(actual, nuevo) {
  // Una restauración o un reinicio no deben volver a emitir números de guía.
  const secuencia = Math.max(actual.secuencia, nuevo.secuencia);
  const secuenciaRuta = Math.max(actual.secuenciaRuta, nuevo.secuenciaRuta);
  for (const campo of Object.keys(nuevoEstado())) actual[campo] = nuevo[campo];
  actual.secuencia = secuencia;
  actual.secuenciaRuta = secuenciaRuta;
}

export function iniciarConfiguracion(ctx) {
  const seccion = document.querySelector('#configuracion');
  seccion.insertAdjacentHTML('beforeend', `
    <article>
      <h3>Apariencia</h3>
      <label for="tema">Tema de la aplicación</label>
      <select id="tema">
        <option value="automatico">Automático (según el dispositivo)</option>
        <option value="claro">Claro</option>
        <option value="oscuro">Oscuro</option>
      </select>
    </article>
    <article>
      <h3>Respaldo de la operación</h3>
      <p>El respaldo incluye clientes, envíos, rutas, eliminaciones y preferencias.</p>
      <button id="exportar" type="button">Descargar respaldo JSON</button>
      <form id="restaurar">
        <label for="archivo-respaldo">Archivo de respaldo JSON</label>
        <input id="archivo-respaldo" type="file" accept=".json,application/json" required>
        <button type="submit">Restaurar respaldo</button>
      </form>
    </article>
    <article>
      <h3>Datos locales</h3>
      <p id="espacio-ocupado" role="status" aria-live="polite"></p>
      <div class="acciones">
        <button id="cargar-muestra" type="button">Cargar datos de demostración</button>
        <button id="reiniciar" type="button">Reiniciar aplicación</button>
      </div>
    </article>`);

  const tema = seccion.querySelector('#tema');
  const archivo = seccion.querySelector('#archivo-respaldo');
  const espacio = seccion.querySelector('#espacio-ocupado');
  const informarError = error => ctx.avisar(error.message || 'No se pudo completar la operación.');

  tema.addEventListener('change', async () => {
    const preferencia = tema.value;
    try {
      await ctx.guardar(estado => { estado.tema = preferencia; });
    } catch (error) {
      tema.value = ctx.estado.tema;
      informarError(error);
    }
  });
  seccion.querySelector('#exportar').addEventListener('click', () => {
    try {
      descargar(ctx.estado);
    } catch (error) {
      informarError(error);
    }
  });
  seccion.querySelector('#restaurar').addEventListener('submit', async evento => {
    evento.preventDefault();
    try {
      const texto = await archivo.files[0].text();
      let respaldo;
      try {
        respaldo = JSON.parse(texto);
      } catch {
        throw new Error('El archivo seleccionado no contiene JSON válido.');
      }
      validarRespaldo(respaldo, ctx.catalogo);
      if (!confirm('Restaurar este respaldo reemplazará todos los datos actuales. ¿Desea continuar?')) return;
      await ctx.guardar(estado => reemplazar(estado, respaldo));
      archivo.value = '';
      ctx.avisar('Respaldo restaurado.');
    } catch (error) {
      informarError(error);
    }
  });
  seccion.querySelector('#cargar-muestra').addEventListener('click', async () => {
    if (!confirm('Se reemplazará la operación por 40 envíos, 15 clientes y 5 rutas de demostración. ¿Continuar?')) return;
    try {
      await ctx.guardar(estado => reemplazar(estado, crearMuestra(ctx.catalogo, estado)));
      archivo.value = '';
      ctx.avisar('Datos de demostración cargados.');
    } catch (error) {
      informarError(error);
    }
  });
  seccion.querySelector('#reiniciar').addEventListener('click', async () => {
    if (!confirm('Se eliminarán de este navegador los clientes, envíos y rutas. ¿Desea reiniciar?')) return;
    if (!confirm('Esta es la confirmación definitiva. ¿Desea borrar los datos de la operación?')) return;
    try {
      await ctx.guardar(estado => reemplazar(estado, nuevoEstado()));
      archivo.value = '';
      ctx.avisar('La operación está vacía. Los números de guía anteriores siguen reservados.');
    } catch (error) {
      informarError(error);
    }
  });

  return function actualizar(vista) {
    if (vista !== 'configuracion') return;
    tema.value = ctx.estado.tema;
    const bytes = espacioUtilizado();
    if (bytes === null) {
      espacio.textContent = 'El navegador no permite consultar el espacio utilizado.';
      return;
    }
    // localStorage guarda cadenas UTF-16. La cuota efectiva depende del navegador.
    const limiteEstimado = 5 * 1024 * 1024;
    const uso = (bytes / 1024).toLocaleString('es-CR', { maximumFractionDigits: 1 });
    const advertencia = bytes >= limiteEstimado * 0.8;
    espacio.textContent = 'Espacio utilizado por EcoEnvíos: aproximadamente ' + uso + ' KiB.' +
      (advertencia ? ' Advertencia: se acerca al límite estimado de 5 MiB. Descargue un respaldo.' : '');
    espacio.classList.toggle('aviso', advertencia);
  };
}
