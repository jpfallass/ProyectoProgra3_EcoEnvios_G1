const formatoMoneda = new Intl.NumberFormat("es-CR", {
  style: "currency", currency: "CRC", maximumFractionDigits: 2
});

export function moneda(valor) {
  return formatoMoneda.format(valor);
}

export function numero(valor, decimales = 2) {
  return Number(valor).toLocaleString("es-CR", { maximumFractionDigits: decimales });
}

export function fecha(valor) {
  return new Date(valor).toLocaleString("es-CR", { dateStyle: "short", timeStyle: "short" });
}

const entidades = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapar(valor) {
  return String(valor ?? "").replace(/[&<>"']/g, caracter => entidades[caracter]);
}

// Se conserva cada fila que sigue en la página, incluso si cambia su posición.
export function filas(cuerpo, elementos, clave, contenido) {
  const existentes = new Map(Array.from(cuerpo.rows, fila => [fila.dataset.clave, fila]));
  elementos.forEach((elemento, indice) => {
    const id = String(clave(elemento));
    const fila = existentes.get(id) || document.createElement("tr");
    const html = contenido(elemento);
    if (fila.contenidoAnterior !== html) {
      fila.innerHTML = html;
      fila.contenidoAnterior = html;
    }
    fila.dataset.clave = id;
    existentes.delete(id);
    if (fila !== cuerpo.rows[indice]) cuerpo.insertBefore(fila, cuerpo.rows[indice] || null);
  });
  existentes.forEach(fila => fila.remove());
}
