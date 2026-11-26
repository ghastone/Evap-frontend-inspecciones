// EVAP v67 - PDF: GRAFICO BRIX PNG Y CAPTURA COMPLETA
// EVAP v65 - EDITOR DE CAJAS MOVIL Y REAPERTURA DE PROCESOS
// EVAP v45 - VISOR TÁCTIL SIN BARRA DE ZOOM Y PDF OPTIMIZADO CON LA MISMA CALIDAD
// Conserva la calificación con parámetros vigentes de EVAP v42.
import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Search, Filter, MoreVertical, Edit3, Trash2,
  ChevronLeft, ChevronRight, ArrowLeft, Save, AlertTriangle, Plus, X, Check, Download, Eye, RefreshCw, Loader2, Menu,
  Share2, ExternalLink
} from 'lucide-react';
import jsPDF from 'jspdf';
import html2canvas from 'html2canvas-pro';
import PlantillaInforme, { parametrosCalificacionCompletos } from './PlantillaInforme';
import FotografiasProceso from '../inspeccion/FotografiasProceso';
import { API_URL } from '../../config/api.js';

// Clasificación comercial del proceso, independiente de la calificación A1/A2/A3.
const CATEGORIAS_PROCESO = ['CAT-1', 'CAT 1,5', 'COMERCIAL'];
const categoriaNormalizada = valor => {
  const categoria = String(valor ?? 'CAT-1').trim().toUpperCase();
  return CATEGORIAS_PROCESO.includes(categoria) ? categoria : 'CAT-1';
};
// Evita caracteres reservados en Windows/macOS, sin recurrir a guiones bajos.
const limpiarNombreArchivo = (valor) => String(valor ?? '')
  .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
  .replace(/_/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
  .replace(/[. ]+$/g, '')
  .slice(0, 90) || 'Sin dato';
// Exportación XLSX sin dependencias adicionales. El archivo ZIP contiene OpenXML válido.
const excelXmlEscape = valor => String(valor ?? '')
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const excelColumna = posicion => {
  let n = posicion;
  let columna = '';
  while (n > 0) {
    n -= 1;
    columna = String.fromCharCode(65 + (n % 26)) + columna;
    n = Math.floor(n / 26);
  }
  return columna;
};
const excelHojaXml = ({ encabezados, filas }) => {
  const totalColumnas = encabezados.length;
  const ultimaCelda = `${excelColumna(totalColumnas)}${filas.length + 1}`;
  const anchuras = encabezados.map((encabezado, indice) => {
    let ancho = Math.max(13, String(encabezado).length + 3);
    filas.slice(0, 250).forEach(fila => { ancho = Math.max(ancho, String(fila[indice] ?? '').length + 2); });
    return Math.min(48, ancho);
  });
  const columnasXml = anchuras.map((ancho, indice) =>
    `<col min="${indice + 1}" max="${indice + 1}" width="${ancho}" customWidth="1"/>`
  ).join('');
  const crearCelda = (valor, fila, columna, estilo) => {
    const referencia = `${excelColumna(columna + 1)}${fila}`;
    if (valor === null || valor === undefined || valor === '') return '';
    if (typeof valor === 'number' && Number.isFinite(valor)) {
      return `<c r="${referencia}" s="${estilo}"><v>${valor}</v></c>`;
    }
    return `<c r="${referencia}" s="${estilo}" t="inlineStr"><is><t>${excelXmlEscape(valor)}</t></is></c>`;
  };
  const cabecera = `<row r="1" ht="29" customHeight="1">${encabezados.map((titulo, indice) => crearCelda(titulo, 1, indice, 1)).join('')}</row>`;
  const contenido = filas.map((fila, indice) => {
    const numeroFila = indice + 2;
    return `<row r="${numeroFila}">${fila.map((valor, columna) => crearCelda(valor, numeroFila, columna, indice % 2 === 0 ? 0 : 2)).join('')}</row>`;
  }).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${ultimaCelda}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="17"/><cols>${columnasXml}</cols><sheetData>${cabecera}${contenido}</sheetData><autoFilter ref="A1:${ultimaCelda}"/></worksheet>`;
};
const excelStylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F172A"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="0" fillId="3" borderId="0" xfId="0" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
const crearZipXlsx = entradas => {
  const encoder = new TextEncoder();
  const crcTabla = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let valor = i;
    for (let bit = 0; bit < 8; bit += 1) valor = (valor & 1) ? (0xEDB88320 ^ (valor >>> 1)) : (valor >>> 1);
    crcTabla[i] = valor >>> 0;
  }
  const crc32 = bytes => {
    let crc = 0xFFFFFFFF;
    for (const byte of bytes) crc = crcTabla[(crc ^ byte) & 255] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
  };
  const locales = [];
  const centrales = [];
  let posicion = 0;
  entradas.forEach(([nombre, contenido]) => {
    const nombreBytes = encoder.encode(nombre);
    const datos = encoder.encode(contenido);
    const checksum = crc32(datos);
    const local = new Uint8Array(30 + nombreBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034B50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, datos.length, true);
    lv.setUint32(22, datos.length, true);
    lv.setUint16(26, nombreBytes.length, true);
    local.set(nombreBytes, 30);
    const central = new Uint8Array(46 + nombreBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014B50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, datos.length, true);
    cv.setUint32(24, datos.length, true);
    cv.setUint16(28, nombreBytes.length, true);
    cv.setUint32(42, posicion, true);
    central.set(nombreBytes, 46);
    locales.push(local, datos);
    centrales.push(central);
    posicion += local.length + datos.length;
  });
  const tamanoDirectorio = centrales.reduce((total, parte) => total + parte.length, 0);
  const fin = new Uint8Array(22);
  const fv = new DataView(fin.buffer);
  fv.setUint32(0, 0x06054B50, true);
  fv.setUint16(8, entradas.length, true);
  fv.setUint16(10, entradas.length, true);
  fv.setUint32(12, tamanoDirectorio, true);
  fv.setUint32(16, posicion, true);
  return new Blob([...locales, ...centrales, fin], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
};
const crearLibroExcelHistorial = hojas => {
  const workbookSheets = hojas.map((hoja, indice) =>
    `<sheet name="${excelXmlEscape(hoja.nombre)}" sheetId="${indice + 1}" r:id="rId${indice + 1}"/>`
  ).join('');
  const relaciones = hojas.map((_, indice) =>
    `<Relationship Id="rId${indice + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${indice + 1}.xml"/>`
  ).join('');
  const contenidoTipos = hojas.map((_, indice) =>
    `<Override PartName="/xl/worksheets/sheet${indice + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
  ).join('');
  const entradas = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${contenidoTipos}</Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${workbookSheets}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relaciones}<Relationship Id="rId${hojas.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', excelStylesXml],
    ...hojas.map((hoja, indice) => [`xl/worksheets/sheet${indice + 1}.xml`, excelHojaXml(hoja)]),
  ];
  return crearZipXlsx(entradas);
};
// Identidad para los informes: estas tablas NO seleccionan otra API.
// Todas las consultas usan exclusivamente API_URL de config/api.js.
const PLANTAS_INFORME = Object.freeze({ MAQ: 'Maquehua', ROS: 'Rosario' });
const PLANTA_INFORME_POR_HOST = Object.freeze({
  'evap.maq.goldanda.cl': 'MAQ',
  '192.168.0.10': 'MAQ',
  'evap.ros.goldanda.cl': 'ROS',
  '192.168.10.10': 'ROS',
});
async function consultarConfiguracionInforme(ruta) {
  const controller = new AbortController();
  let tiempoAgotado = false;
  const temporizador = setTimeout(() => {
    tiempoAgotado = true;
    controller.abort();
  }, 15000);
  try {
    const respuesta = await fetch(`${API_URL}${ruta}`, {
      method: 'GET', cache: 'no-store', redirect: 'error', signal: controller.signal,
    });
    if (!respuesta.ok) {
      throw new Error(`No se pudo consultar ${ruta} (HTTP ${respuesta.status}). Revisa el backend de esta planta.`);
    }
    const contenido = await respuesta.json();
    if (!contenido || typeof contenido !== 'object' || Array.isArray(contenido)) {
      throw new Error(`La respuesta de ${ruta} no tiene el formato esperado.`);
    }
    return contenido;
  } catch (error) {
    if (tiempoAgotado) {
      throw new Error(`El servidor no respondio a tiempo en ${ruta}. Reintenta sin cambiar de planta.`);
    }
    if (error instanceof SyntaxError) {
      throw new Error(`El servidor no devolvio JSON valido en ${ruta}. Revisa el proxy /api.`);
    }
    if (error instanceof TypeError) {
      throw new Error(`No se pudo conectar con ${ruta}. Revisa la conexion con el backend de esta planta.`);
    }
    throw error;
  } finally {
    clearTimeout(temporizador);
  }
}
async function obtenerPlantaInforme() {
  const datos = await consultarConfiguracionInforme('/api/planta');
  const plantaId = String(datos.plantaId || '').trim().toUpperCase();
  if (!Object.prototype.hasOwnProperty.call(PLANTAS_INFORME, plantaId)) {
    throw new Error('El backend no informo una planta valida (MAQ o ROS). No se puede preparar el informe.');
  }
  const plantaNombre = PLANTAS_INFORME[plantaId];
  if (datos.plantaNombre != null && String(datos.plantaNombre).trim()
      && String(datos.plantaNombre).trim().toLowerCase() !== plantaNombre.toLowerCase()) {
    throw new Error('El identificador y el nombre de planta del backend no coinciden. Revisa /api/planta.');
  }
  // En localhost la identidad viene del backend, nunca de una suposicion.
  for (const valor of [window.location.hostname, new URL(API_URL).hostname]) {
    const host = String(valor || '').toLowerCase().replace(/\.$/, '');
    const esperada = Object.prototype.hasOwnProperty.call(PLANTA_INFORME_POR_HOST, host)
      ? PLANTA_INFORME_POR_HOST[host] : null;
    if (esperada && esperada !== plantaId) {
      throw new Error(`La direccion corresponde a ${PLANTAS_INFORME[esperada]}, pero el backend informa ${plantaNombre}. Revisa el proxy y PLANTA_ID antes de generar informes.`);
    }
  }
  return { plantaId, plantaNombre };
}
function validarPlantaDatosInforme(datos, planta) {
  // Si algun dato ya declara una planta, no se lo cambia silenciosamente.
  for (const valor of [datos.planta, datos.plantaNombre, datos.plantaId, datos.planta_id]) {
    if (valor == null || String(valor).trim() === '') continue;
    const texto = String(valor).trim().toLowerCase();
    if (texto !== planta.plantaId.toLowerCase() && texto !== planta.plantaNombre.toLowerCase()) {
      throw new Error(`El proceso declara la planta "${String(valor)}", pero el backend informa ${planta.plantaNombre}. Se detuvo el informe para no cambiar su identificacion.`);
    }
  }
}
async function obtenerParametrosInforme() {
  const parametros = await consultarConfiguracionInforme('/api/parametros');
  if (!parametrosCalificacionCompletos(parametros)) {
    throw new Error('No se pudieron obtener parámetros de calificación vigentes y completos. Revisa las dos sumatorias y sus límites en Parámetros de Calificación.');
  }
  return { calidad: parametros.calidad, condicion: parametros.condicion };
}
const SUM_CALIDAD = 'Sumatoria de calidad';
const SUM_CONDICION = 'Sumatoria de condición';
// Lectura compatible con registros anteriores que no tenían Temp pulpa.
const leerTempPulpa = valor => {
  if (valor == null || String(valor).trim() === '') return null;
  const texto = String(valor).trim().replace(',', '.');
  if (!/^-?\d{1,4}(?:\.\d{1,2})?$/.test(texto)) return null;
  const numero = Number(texto);
  return Number.isFinite(numero) ? numero : null;
};
// Helpers del catálogo común.
const crearMapaDefectos = nombres => Object.fromEntries(nombres.map(nombre => [nombre, 0]));
const completarMapa = (actual, nombres) => ({ ...crearMapaDefectos(nombres), ...(actual || {}) });
const numeroParametro = valor => {
  const n = Number(String(valor ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const nivelPorLimite = (pct, lim1, lim2) => {
  if (lim1 === null || lim2 === null) return 1;
  return pct > lim2 ? 3 : pct > lim1 ? 2 : 1;
};
const nombreUsuarioCaja = caja => {
  const nombre = String(caja?.usuario || caja?.usuarioNombre || caja?.username || '').trim();
  return nombre && nombre.toLowerCase() !== 'usuario' ? nombre : 'Sin registro';
};

// Una fotografía fallida ya tiene complete=true. Esperar otro onerror en ese
// caso bloqueaba la generación para siempre. Cada espera tiene un límite y no
// sustituye los handlers de la plantilla.
const esperarImagenInforme = (imagen, timeoutMs = 15000) => new Promise((resolve, reject) => {
  let temporizador;
  const limpiar = () => {
    clearTimeout(temporizador);
    imagen.removeEventListener('load', finalizar);
    imagen.removeEventListener('error', fallar);
  };
  const fallar = () => {
    limpiar();
    if (imagen.dataset?.pdfOpcional === 'true') return resolve();
    reject(new Error(`No se pudo cargar ${imagen.alt || 'una fotografía del informe'}. Revisa la conexión y vuelve a preparar el PDF.`));
  };
  const finalizar = () => {
    if (!(imagen.naturalWidth > 0)) return fallar();
    limpiar();
    resolve();
  };
  if (imagen.complete) return finalizar();
  imagen.addEventListener('load', finalizar, { once: true });
  imagen.addEventListener('error', fallar, { once: true });
  temporizador = setTimeout(fallar, timeoutMs);
  // Cubre la carga que termina entre la comprobación y el registro de listeners.
  if (imagen.complete) finalizar();
});

const esperarFuentesInforme = async () => {
  if (!document.fonts?.ready) return;
  let temporizador;
  try {
    await Promise.race([
      document.fonts.ready.catch(() => {}),
      new Promise(resolve => { temporizador = setTimeout(resolve, 4000); }),
    ]);
  } finally { clearTimeout(temporizador); }
};

// PDF: dibujar las barras de la misma distribucion que la vista previa,
// sin depender del ResizeObserver, de SVG fuera de pantalla o de animaciones.
// La imagen se crea a 3x en el navegador, sin consultar otra API ni la red.
const crearImagenBrixInforme = (datos, ancho, alto) => {
  const rangos = ['< 14', '14 - 16', '16 - 18', '> 18'];
  if (!Array.isArray(datos) || datos.length !== rangos.length ||
      datos.some((fila, i) => !fila || fila.name !== rangos[i] ||
        ['Light', 'Dark'].some(color => !Number.isFinite(fila[color]) || fila[color] < 0 || fila[color] > 100 + 1e-8))) {
    throw new Error('La distribucion de solidos solubles no es valida.');
  }
  if (!Number.isFinite(ancho) || !Number.isFinite(alto) || ancho < 180 || alto < 50) {
    throw new Error('No se pudo dimensionar el grafico de solidos solubles del informe.');
  }
  const canvas = document.createElement('canvas');
  const escala = 3;
  canvas.width = Math.ceil(ancho * escala);
  canvas.height = Math.ceil(alto * escala);
  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo preparar el grafico de solidos solubles.');
    ctx.scale(canvas.width / ancho, canvas.height / alto);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, ancho, alto);
    const margen = 8;
    const arriba = 15;
    const base = alto - 19;
    const altura = base - arriba;
    const paso = (ancho - 2 * margen) / rangos.length;
    const distancia = Math.min(29, paso * 0.46);
    const barra = Math.min(16, distancia - 3);
    // Porcentajes sobre una escala comun 0-100; no se recalculan los datos.
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 0.8;
    ctx.setLineDash([3, 3]);
    for (let i = 0; i <= 4; i += 1) {
      const y = base - altura * i / 4;
      ctx.beginPath(); ctx.moveTo(margen, y); ctx.lineTo(ancho - margen, y); ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const colores = { Light: '#fca5a5', Dark: '#650a0a' };
    datos.forEach((fila, indice) => {
      const centro = margen + paso * (indice + 0.5);
      ['Light', 'Dark'].forEach((color, j) => {
        const valor = Math.min(100, fila[color]);
        if (valor === 0) return;
        const h = altura * valor / 100;
        const xCentro = centro + (j === 0 ? -distancia / 2 : distancia / 2);
        const x = xCentro - barra / 2;
        const y = base - h;
        const r = Math.min(2, h, barra / 2);
        ctx.fillStyle = colores[color];
        ctx.beginPath();
        ctx.moveTo(x, base); ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.lineTo(x + barra - r, y);
        ctx.quadraticCurveTo(x + barra, y, x + barra, y + r);
        ctx.lineTo(x + barra, base); ctx.closePath(); ctx.fill();
        ctx.font = '700 10px Inter, Arial, sans-serif';
        ctx.fillStyle = '#0f172a';
        ctx.fillText(`${valor.toFixed(0)}%`, xCentro, Math.max(6, y - 6));
      });
      ctx.font = '500 10px Inter, Arial, sans-serif';
      ctx.fillStyle = '#64748b';
      ctx.fillText(fila.name, centro, base + 12);
    });
    const imagen = canvas.toDataURL('image/png');
    if (!imagen.startsWith('data:image/png;base64,') || imagen.length < 100) {
      throw new Error('El grafico de solidos solubles no pudo convertirse a PNG.');
    }
    return imagen;
  } finally {
    canvas.width = 1; canvas.height = 1;
  }
};

// Solo se modifica el contenedor vacio del informe de captura. La vista
// previa y sus graficos no se tocan. Esperar la imagen antes de html2canvas.
const prepararGraficoBrixInforme = async reporte => {
  const contenedor = reporte.querySelector('[data-informe-brix-pdf]');
  if (!contenedor) throw new Error('Actualiza tambien PlantillaInforme.jsx a v67 antes de preparar el PDF.');
  const datos = JSON.parse(contenedor.getAttribute('data-informe-brix-pdf'));
  const ancho = contenedor.clientWidth;
  const alto = contenedor.clientHeight;
  const imagen = reporte.ownerDocument.createElement('img');
  imagen.alt = 'Distribucion de solidos solubles (Light y Dark)';
  imagen.setAttribute('data-informe-brix-imagen', 'true');
  imagen.width = ancho;
  imagen.height = alto;
  Object.assign(imagen.style, { display: 'block', width: `${ancho}px`, height: `${alto}px`, maxWidth: '100%' });
  imagen.src = crearImagenBrixInforme(datos, ancho, alto);
  // El contenedor es deliberadamente vacio en modoPdf; no pertenece a la
  // vista previa interactiva. Reemplazar una imagen previa permite reintentos.
  contenedor.replaceChildren(imagen);
  await esperarImagenInforme(imagen);
  if (!imagen.isConnected || imagen.naturalWidth < ancho || imagen.naturalHeight < alto) {
    throw new Error('El grafico de solidos solubles no esta listo para la captura.');
  }
};

// Mantiene PNG sin pérdida. La vía binaria evita crear una cadena base64
// grande para que jsPDF vuelva a convertirla inmediatamente a bytes.
const convertirCanvasAPngInforme = async canvas => {
  if (typeof canvas.toBlob === 'function' && typeof Blob !== 'undefined'
      && typeof Blob.prototype.arrayBuffer === 'function') {
    const imagen = await new Promise((resolve, reject) => {
      try {
        canvas.toBlob(blob => {
          if (!blob || !blob.size || blob.type !== 'image/png') {
            reject(new Error('El dispositivo no pudo completar la imagen del informe. Vuelve a intentarlo.'));
            return;
          }
          resolve(blob);
        }, 'image/png');
      } catch (error) { reject(error); }
    });
    const bytes = new Uint8Array(await imagen.arrayBuffer());
    if (!bytes.byteLength) throw new Error('La imagen del informe quedó vacía. Vuelve a intentarlo.');
    return bytes;
  }
  // Compatibilidad con navegadores antiguos; tampoco cambia el formato PNG.
  const imagen = canvas.toDataURL('image/png');
  if (!imagen || imagen === 'data:,') throw new Error('El dispositivo no pudo completar la captura del informe. Vuelve a intentarlo.');
  return imagen;
};

const puedeCompartirArchivoPdf = archivo => {
  if (!archivo || typeof navigator === 'undefined' || typeof navigator.share !== 'function' ||
      typeof navigator.canShare !== 'function' || window.isSecureContext === false) return false;
  try { return navigator.canShare({ files: [archivo] }); } catch (_) { return false; }
};

// En móviles se evita el canvas de más de 13 millones de píxeles de scale:4.
// La dimensión de la hoja y el diseño del PDF siguen siendo los mismos.
const escalaCapturaInforme = () => {
  const tactil = window.matchMedia?.('(pointer: coarse)')?.matches;
  const ios = typeof navigator !== 'undefined' && (/iPad|iPhone|iPod/.test(navigator.userAgent || '') ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  return ios || tactil || window.innerWidth < 768 ? 2 : 3;
};

// Integrar antes del export default de HistorialProcesosView.
// Usa React, useState, useEffect, useLayoutEffect, useRef, createPortal,
// PlantillaInforme y los iconos X y Download que ya utiliza Historial.
function VisorInformeProceso({ datos, parametros, onCerrar, onPrepararPdf, generandoPdf = false }) {
  const ANCHO_PAPEL = 816;
  const ALTO_PAPEL = 1056;
  const MARGEN_PAPEL = 12;
  const ZOOM_MAXIMO = 2;
  const scrollRef = useRef(null);
  const papelRef = useRef(null);
  const cerrarRef = useRef(null);
  const accionCerrarRef = useRef(onCerrar);
  const [zoom, setZoom] = useState(1);
  const [medidas, setMedidas] = useState({ ancho: 0, alto: 0 });
  const zoomRef = useRef(1);
  const zoomAjustadoRef = useRef(1);
  const medidasRef = useRef({ ancho: 0, alto: 0 });
  const mantenerAjusteRef = useRef(true);
  const puntoPendienteRef = useRef(null);
  const pellizcoRef = useRef(null);
  const aplicarZoomRef = useRef(null);
  accionCerrarRef.current = onCerrar;

  const posicionPapel = (escala, viewport) => {
    const ancho = ANCHO_PAPEL * escala;
    const anchoSuperficie = Math.max(viewport.ancho, ancho + MARGEN_PAPEL * 2);
    return {
      izquierda: Math.max(MARGEN_PAPEL, (anchoSuperficie - ancho) / 2),
      arriba: MARGEN_PAPEL,
      anchoSuperficie,
      altoSuperficie: Math.max(viewport.alto, ALTO_PAPEL * escala + MARGEN_PAPEL * 2),
    };
  };

  const restaurarPunto = (punto, escala) => {
    const scroll = scrollRef.current;
    if (!scroll || !punto) return;
    if (punto.inicio) {
      scroll.scrollLeft = 0;
      scroll.scrollTop = 0;
      return;
    }
    const posicion = posicionPapel(escala, medidasRef.current);
    const izquierda = posicion.izquierda + punto.papelX * escala - punto.visorX;
    const arriba = posicion.arriba + punto.papelY * escala - punto.visorY;
    scroll.scrollLeft = Math.max(0, Math.min(izquierda, scroll.scrollWidth - scroll.clientWidth));
    scroll.scrollTop = Math.max(0, Math.min(arriba, scroll.scrollHeight - scroll.clientHeight));
  };

  const puntoCentral = () => {
    const scroll = scrollRef.current;
    const papel = papelRef.current;
    if (!scroll || !papel) return { inicio: true };
    const rectVisor = scroll.getBoundingClientRect();
    const rectPapel = papel.getBoundingClientRect();
    const visorX = scroll.clientWidth / 2;
    const visorY = scroll.clientHeight / 2;
    return {
      papelX: Math.max(0, Math.min(ANCHO_PAPEL, (rectVisor.left + visorX - rectPapel.left) / zoomRef.current)),
      papelY: Math.max(0, Math.min(ALTO_PAPEL, (rectVisor.top + visorY - rectPapel.top) / zoomRef.current)),
      visorX,
      visorY,
    };
  };

  const aplicarZoom = (valor, punto = puntoCentral(), ajustar = false) => {
    const nuevo = Math.min(ZOOM_MAXIMO, Math.max(zoomAjustadoRef.current, valor));
    mantenerAjusteRef.current = ajustar || Math.abs(nuevo - zoomAjustadoRef.current) < 0.001;
    if (Math.abs(nuevo - zoomRef.current) < 0.0001) {
      // Un pellizco en el límite de zoom aún puede desplazar el punto anclado.
      restaurarPunto(punto, nuevo);
      return;
    }
    puntoPendienteRef.current = punto;
    zoomRef.current = nuevo;
    setZoom(nuevo);
  };
  aplicarZoomRef.current = aplicarZoom;

  useLayoutEffect(() => {
    const scroll = scrollRef.current;
    if (!scroll) return;
    const medir = () => {
      const nuevas = { ancho: scroll.clientWidth, alto: scroll.clientHeight };
      if (!nuevas.ancho || !nuevas.alto) return;
      const anteriores = medidasRef.current;
      if (nuevas.ancho === anteriores.ancho && nuevas.alto === anteriores.alto) return;
      const inicial = !anteriores.ancho;
      const cambiaAncho = nuevas.ancho !== anteriores.ancho;
      const ancla = puntoCentral();
      medidasRef.current = nuevas;
      setMedidas(nuevas);
      zoomAjustadoRef.current = Math.min(1, Math.max(0.1, (nuevas.ancho - MARGEN_PAPEL * 2) / ANCHO_PAPEL));
      if (inicial || cambiaAncho) {
        const ajustado = mantenerAjusteRef.current;
        const nuevo = ajustado
          ? zoomAjustadoRef.current
          : Math.min(ZOOM_MAXIMO, Math.max(zoomAjustadoRef.current, zoomRef.current));
        puntoPendienteRef.current = inicial || ajustado
          ? { inicio: true }
          : { ...ancla, visorX: nuevas.ancho / 2, visorY: nuevas.alto / 2 };
        zoomRef.current = nuevo;
        setZoom(nuevo);
      }
      // Un cambio sólo de alto (barra de Safari) no vuelve al inicio del informe.
    };
    medir();
    const observador = typeof ResizeObserver === 'function' ? new ResizeObserver(medir) : null;
    observador?.observe(scroll);
    window.addEventListener('resize', medir);
    window.addEventListener('orientationchange', medir);
    return () => {
      observador?.disconnect();
      window.removeEventListener('resize', medir);
      window.removeEventListener('orientationchange', medir);
    };
  }, []);

  useLayoutEffect(() => {
    const punto = puntoPendienteRef.current;
    puntoPendienteRef.current = null;
    restaurarPunto(punto, zoom);
  }, [zoom, medidas.ancho, medidas.alto]);

  useEffect(() => {
    const papel = papelRef.current;
    const scroll = scrollRef.current;
    if (!papel || !scroll) return;
    const centro = touches => ({
      x: (touches[0].clientX + touches[1].clientX) / 2,
      y: (touches[0].clientY + touches[1].clientY) / 2,
    });
    const distancia = touches => Math.hypot(
      touches[0].clientX - touches[1].clientX,
      touches[0].clientY - touches[1].clientY,
    );
    const iniciar = evento => {
      pellizcoRef.current = null;
      if (evento.touches.length !== 2 || !evento.cancelable) return;
      const separacion = distancia(evento.touches);
      if (!separacion) return;
      const punto = centro(evento.touches);
      const rect = papel.getBoundingClientRect();
      pellizcoRef.current = {
        distancia: separacion,
        zoom: zoomRef.current,
        papelX: (punto.x - rect.left) / zoomRef.current,
        papelY: (punto.y - rect.top) / zoomRef.current,
      };
      evento.preventDefault();
    };
    const mover = evento => {
      if (evento.touches.length !== 2) {
        pellizcoRef.current = null;
        return;
      }
      const gesto = pellizcoRef.current;
      if (!gesto || !evento.cancelable) return;
      evento.preventDefault();
      const punto = centro(evento.touches);
      const rectVisor = scroll.getBoundingClientRect();
      aplicarZoomRef.current(gesto.zoom * distancia(evento.touches) / gesto.distancia, {
        papelX: gesto.papelX,
        papelY: gesto.papelY,
        visorX: punto.x - rectVisor.left,
        visorY: punto.y - rectVisor.top,
      });
    };
    const terminar = () => { pellizcoRef.current = null; };
    // Solamente se intercepta el pellizco de dos dedos sobre el papel.
    // Un dedo y los gestos fuera del papel conservan el comportamiento nativo.
    papel.addEventListener('touchstart', iniciar, { passive: false });
    papel.addEventListener('touchmove', mover, { passive: false });
    papel.addEventListener('touchend', terminar, { passive: true });
    papel.addEventListener('touchcancel', terminar, { passive: true });
    return () => {
      papel.removeEventListener('touchstart', iniciar);
      papel.removeEventListener('touchmove', mover);
      papel.removeEventListener('touchend', terminar);
      papel.removeEventListener('touchcancel', terminar);
      pellizcoRef.current = null;
    };
  }, []);

  useEffect(() => {
    const anterior = document.activeElement;
    cerrarRef.current?.focus({ preventScroll: true });
    const escapar = evento => {
      if (evento.key !== 'Escape' || document.querySelector('[data-evap-pdf-dialog]')) return;
      evento.stopPropagation();
      accionCerrarRef.current?.();
    };
    document.addEventListener('keydown', escapar);
    return () => {
      document.removeEventListener('keydown', escapar);
      if (!document.querySelector('[data-evap-pdf-dialog]') && anterior?.isConnected) {
        anterior.focus?.({ preventScroll: true });
      }
    };
  }, []);

  const documento = React.useMemo(() => (
    <PlantillaInforme datos={datos} parametros={parametros} usarParametrosVigentes />
  ), [datos, parametros]);
  const posicion = posicionPapel(zoom, medidas);
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div className="evap-visor-capa fixed inset-0 z-[400] flex items-center justify-center bg-slate-900/80 backdrop-blur-sm box-border" onClick={evento => evento.stopPropagation()}>
      <style>{`
        .evap-visor-capa {
          height: 100vh;
          height: 100dvh;
          padding-top: env(safe-area-inset-top, 0px);
          padding-right: env(safe-area-inset-right, 0px);
          padding-bottom: env(safe-area-inset-bottom, 0px);
          padding-left: env(safe-area-inset-left, 0px);
        }
        @media (min-width: 640px) {
          .evap-visor-capa {
            padding-top: max(16px, env(safe-area-inset-top, 0px));
            padding-right: max(16px, env(safe-area-inset-right, 0px));
            padding-bottom: max(16px, env(safe-area-inset-bottom, 0px));
            padding-left: max(16px, env(safe-area-inset-left, 0px));
          }
        }
      `}</style>
      <section role="dialog" aria-modal="true" aria-labelledby="evap-visor-titulo" className="flex h-full max-h-full w-full max-w-5xl min-h-0 min-w-0 flex-col overflow-hidden bg-white shadow-2xl sm:rounded-2xl">
        <header className="shrink-0 border-b border-slate-200 bg-white px-3 py-2.5 sm:px-5 sm:py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 id="evap-visor-titulo" className="text-base font-black leading-6 text-slate-900 sm:text-lg">Vista previa del informe</h2>
              <p className="text-xs text-slate-500">Proceso N° {datos.numProceso || datos.id || datos._id}</p>
            </div>
            <button ref={cerrarRef} type="button" onClick={onCerrar} aria-label="Cerrar vista previa" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="mt-2 flex justify-end">
            <button type="button" onClick={onPrepararPdf} disabled={generandoPdf || datos.estado === 'En curso'} className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-green-600 px-3 py-2 text-xs font-bold text-white shadow-sm hover:bg-green-700 disabled:opacity-50 sm:w-auto">
              <Download className="h-4 w-4 shrink-0" /> {generandoPdf ? 'Preparando PDF...' : 'Guardar o compartir PDF'}
            </button>
          </div>
          <p className="mt-2 text-[11px] leading-4 text-slate-500">Desliza con un dedo para recorrer el informe. Usa dos dedos para ampliar o reducir.</p>
        </header>
        <div ref={scrollRef} tabIndex={0} aria-label="Documento desplazable horizontal y verticalmente" className="min-h-0 min-w-0 flex-1 overflow-auto bg-slate-200 custom-scrollbar" style={{ WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain' }}>
          <div className="relative" style={{ width: posicion.anchoSuperficie, height: posicion.altoSuperficie }}>
            <div ref={papelRef} className="absolute overflow-hidden bg-white shadow-xl" style={{ left: posicion.izquierda, top: posicion.arriba, width: ANCHO_PAPEL * zoom, height: ALTO_PAPEL * zoom, touchAction: 'pan-x pan-y' }}>
              <div className="absolute left-0 top-0 origin-top-left" style={{ width: ANCHO_PAPEL, height: ALTO_PAPEL, transform: `scale(${zoom})` }}>
                {documento}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>,
    document.body,
  );
}

function DialogoPdfInforme({ documento, onCerrar, onCompartir, onReintentar, onValidarEnlace, compartiendo, mensaje, desactualizado }) {
  const dialogoRef = useRef(null);
  const cerrarRef = useRef(null);
  useEffect(() => {
    const anterior = document.activeElement;
    cerrarRef.current?.focus({ preventScroll: true });
    return () => {
      if (anterior?.isConnected) anterior.focus?.({ preventScroll: true });
    };
  }, []);
  const teclado = evento => {
    if (evento.key === 'Escape') {
      evento.preventDefault();
      evento.stopPropagation();
      if (!compartiendo) onCerrar();
      return;
    }
    if (evento.key !== 'Tab') return;
    const elementos = Array.from(dialogoRef.current?.querySelectorAll('button:not([disabled]), a[href], [tabindex="0"]') || []);
    if (!elementos.length) return;
    const primero = elementos[0], ultimo = elementos[elementos.length - 1];
    if (evento.shiftKey && document.activeElement === primero) { evento.preventDefault(); ultimo.focus(); }
    else if (!evento.shiftKey && document.activeElement === ultimo) { evento.preventDefault(); primero.focus(); }
  };
  const listo = documento.estado === 'listo';
  return createPortal(
    <div data-evap-pdf-dialog="true" className="fixed inset-0 z-[450] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm" style={{ height: '100dvh', paddingTop: 'max(16px, env(safe-area-inset-top, 0px))', paddingBottom: 'max(16px, env(safe-area-inset-bottom, 0px))' }} onClick={evento => evento.stopPropagation()} onKeyDown={teclado}>
      <section ref={dialogoRef} role="dialog" aria-modal="true" aria-labelledby="evap-pdf-titulo" className="max-h-full w-full max-w-md overflow-y-auto rounded-3xl border border-slate-100 bg-white p-5 shadow-2xl sm:p-6" style={{ WebkitOverflowScrolling: 'touch', overscrollBehavior: 'contain' }}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="evap-pdf-titulo" className="text-lg font-bold text-slate-900">{listo ? 'PDF listo' : documento.estado === 'error' ? 'No se pudo preparar el PDF' : 'Preparando PDF'}</h2>
            <p className="mt-1 text-xs text-slate-500">Proceso N° {documento.numProceso}</p>
          </div>
          <button ref={cerrarRef} type="button" onClick={onCerrar} disabled={compartiendo} aria-label="Cerrar opciones del PDF" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 disabled:opacity-40"><X className="h-5 w-5" /></button>
        </div>
        {documento.estado === 'preparando' && (
          <div role="status" className="flex items-center gap-3 py-8 text-sm leading-6 text-slate-600"><Loader2 className="h-6 w-6 shrink-0 animate-spin text-orange-600" /><p>Estamos preparando el informe. Al terminar podrás guardarlo o compartirlo.</p></div>
        )}
        {documento.estado === 'error' && (
          <div className="mt-5 space-y-4"><p role="alert" className="rounded-xl border border-rose-100 bg-rose-50 p-3 text-sm leading-6 text-rose-700">{documento.error}</p><button type="button" onClick={onReintentar} className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-3 text-sm font-semibold text-white hover:bg-orange-700"><RefreshCw className="h-4 w-4" /> Volver a preparar</button></div>
        )}
        {listo && (
          <>
            <p className="mt-4 break-words rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">{documento.nombre}</p>
            {desactualizado ? (
              <div className="mt-4 space-y-3"><p role="status" className="text-sm leading-6 text-amber-800">Los parámetros de calificación cambiaron. Prepara nuevamente el PDF para incluir la calificación actual.</p><button type="button" onClick={onReintentar} className="min-h-[44px] w-full rounded-xl bg-orange-600 px-4 py-3 text-sm font-semibold text-white hover:bg-orange-700">Actualizar PDF</button></div>
            ) : (
              <div className="mt-4 space-y-2.5">
                {documento.puedeCompartir && <button type="button" onClick={onCompartir} disabled={compartiendo} className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-3 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50">{compartiendo ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />} {compartiendo ? 'Abriendo opciones...' : 'Compartir PDF'}</button>}
                <a href={documento.url} download={documento.nombre} target="_blank" rel="noopener noreferrer" type="application/pdf" onClick={onValidarEnlace} className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"><Download className="h-4 w-4" /> Descargar PDF</a>
                <a href={documento.url} target="_blank" rel="noopener noreferrer" type="application/pdf" onClick={onValidarEnlace} className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-50"><ExternalLink className="h-4 w-4" /> Abrir PDF</a>
              </div>
            )}
            {!desactualizado && <p className="mt-4 text-xs leading-5 text-slate-500">{documento.puedeCompartir ? 'En iPhone puedes usar Compartir PDF y elegir Guardar en Archivos o una aplicación.' : 'Si el PDF se abre en el navegador, utiliza sus opciones para compartirlo o guardarlo.'}</p>}
          </>
        )}
        {mensaje && <p role="status" className="mt-4 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">{mensaje}</p>}
      </section>
    </div>,
    document.body,
  );
}


export default function HistorialProcesosView({ onVerResumen, onAbrirMenu = null, userRole, usuarioId, usuarioNombre, puedeEditar = false, puedeEliminar = false, puedeRetomar = false, usuarioActual = null, onRetomarProceso = null }) {
  const [procesos, setProcesos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [procesoSeleccionado, setProcesoSeleccionado] = useState(null);
  // Estados de Búsqueda y Filtros
  const [filtroNumProceso, setFiltroNumProceso] = useState('');
  const [filtroCsgHuerto, setFiltroCsgHuerto] = useState('');
  const [mostrarFiltrosAvanzados, setMostrarFiltrosAvanzados] = useState(false);
  const [filtroVariedad, setFiltroVariedad] = useState('');
  const [filtroFecha, setFiltroFecha] = useState('');
  const [filtroCalificacion, setFiltroCalificacion] = useState('');
  const [filtroTemporada, setFiltroTemporada] = useState('');
  const esAdministrador = ['admin', 'administrador'].includes(String(userRole ?? '').trim().toLowerCase());
  const [exportandoExcel, setExportandoExcel] = useState(false);
  const [errorSincronizacion, setErrorSincronizacion] = useState('');
  const [ultimaSincronizacion, setUltimaSincronizacion] = useState(null);
  // Listas maestras
  const [exportadoras, setExportadoras] = useState([]);
  const [variedades, setVariedades] = useState([]);
  const [huertos, setHuertos] = useState([]);
  const [parametrosActuales, setParametrosActuales] = useState({ calidad: [], condicion: [] });
  const [errorParametrosActuales, setErrorParametrosActuales] = useState('');
  const parametrosActualesRef = useRef(null);
  const solicitudParametrosRef = useRef(null);
  const historialMontadoRef = useRef(false);
  // Menús y modales
  const [menuProcesoAbiertoId, setMenuProcesoAbiertoId] = useState(null);
  const [menuEscritorioPosicion, setMenuEscritorioPosicion] = useState(null);
  const menuEscritorioRef = useRef(null);
  const botonMenuEscritorioRef = useRef(null);

  // Posiciona las opciones fuera del contenedor con overflow-x-auto de la tabla.
  const alternarMenuEscritorio = (evento, id) => {
    evento.stopPropagation();
    if (menuProcesoAbiertoId === id) {
      setMenuProcesoAbiertoId(null);
      setMenuEscritorioPosicion(null);
      return;
    }
    const rect = evento.currentTarget.getBoundingClientRect();
    const ancho = 256;
    const altoEstimado = (puedeEditar ? 56 : 0) + (puedeEliminar ? 56 : 0) + (puedeRetomar && onRetomarProceso ? 56 : 0) + 62;
    const margen = 10;
    const izquierda = Math.max(margen, Math.min(rect.right - ancho, window.innerWidth - ancho - margen));
    const cabeAbajo = window.innerHeight - rect.bottom >= altoEstimado + margen;
    const arriba = rect.top >= altoEstimado + margen;
    const superior = cabeAbajo || !arriba
      ? Math.max(margen, Math.min(rect.bottom + 6, window.innerHeight - Math.min(altoEstimado, window.innerHeight - 2 * margen) - margen))
      : Math.max(margen, rect.top - altoEstimado - 6);
    botonMenuEscritorioRef.current = evento.currentTarget;
    setMenuEscritorioPosicion({ top: superior, left: izquierda });
    setMenuProcesoAbiertoId(id);
  };

  useEffect(() => {
    if (!menuEscritorioPosicion || menuProcesoAbiertoId == null) return;
    const cerrar = () => {
      setMenuProcesoAbiertoId(null);
      setMenuEscritorioPosicion(null);
    };
    const cerrarSiFuera = (evento) => {
      if (menuEscritorioRef.current?.contains(evento.target)) return;
      if (botonMenuEscritorioRef.current?.contains(evento.target)) return;
      cerrar();
    };
    document.addEventListener('pointerdown', cerrarSiFuera);
    window.addEventListener('scroll', cerrar, true);
    window.addEventListener('resize', cerrar);
    return () => {
      document.removeEventListener('pointerdown', cerrarSiFuera);
      window.removeEventListener('scroll', cerrar, true);
      window.removeEventListener('resize', cerrar);
    };
  }, [menuProcesoAbiertoId, menuEscritorioPosicion]);
  const [procesoAEliminar, setProcesoAEliminar] = useState(null);
  const [procesoARetomar, setProcesoARetomar] = useState(null);
  const [retomando, setRetomando] = useState(false);
  const [errorRetomar, setErrorRetomar] = useState('');
  const retomarEnCursoRef = useRef(false);
  // Paginación de lista
  const [paginaActual, setPaginaActual] = useState(1);
  const [busquedaMovil, setBusquedaMovil] = useState('');
  const [esMovil, setEsMovil] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches);
  const [confirmacionResumenMovilId, setConfirmacionResumenMovilId] = useState(null);
  const listaMovilRef = useRef(null);
  const procesosPorPagina = 15;
  // Vistas: 'lista' | 'editar'
  const [vistaActual, setVistaActual] = useState('lista');
  const [procesoEnEdicion, setProcesoEnEdicion] = useState(null);
  const [categoriaPersistida, setCategoriaPersistida] = useState('CAT-1');
  const [guardandoCategoria, setGuardandoCategoria] = useState(false);
  const [cajaIndexEditandoModal, setCajaIndexEditandoModal] = useState(null);
  const [tabDefectosModal, setTabDefectosModal] = useState('calidad');
  // ================= ESTADOS PARA REPORTE PDF Y VISTA PREVIA =================
  const [datosReporte, setDatosReporte] = useState(null);
  const [generandoReporteId, setGenerandoReporteId] = useState(null);
  const [datosVistaPrevia, setDatosVistaPrevia] = useState(null);
  const [fotosEdicion, setFotosEdicion] = useState({ procesoId: null, light: false, dark: false, cargando: false, error: '' });
  const [cargandoVistaPreviaId, setCargandoVistaPreviaId] = useState(null);
  const reporteRef = useRef();
  const [panelPdf, setPanelPdf] = useState(null);
  const [compartiendoPdf, setCompartiendoPdf] = useState(false);
  const [mensajePdf, setMensajePdf] = useState('');
  const generacionPdfRef = useRef(null);
  const pdfPreparadoRef = useRef(null);
  const compartiendoPdfRef = useRef(false);
  const urlsPdfRef = useRef(new Set());
  const temporizadoresPdfRef = useRef(new Set());
  const informeModalAbierto = Boolean(datosVistaPrevia || panelPdf || procesoARetomar || cajaIndexEditandoModal !== null);
  useEffect(() => {
    if (!informeModalAbierto) return;
    const anterior = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = anterior; };
  }, [informeModalAbierto]);
  useEffect(() => () => {
    if (generacionPdfRef.current) generacionPdfRef.current.cancelada = true;
    temporizadoresPdfRef.current.forEach(temporizador => clearTimeout(temporizador));
    urlsPdfRef.current.forEach(url => URL.revokeObjectURL(url));
    temporizadoresPdfRef.current.clear();
    urlsPdfRef.current.clear();
    pdfPreparadoRef.current = null;
  }, []);
  // Una sola consulta de parámetros en curso para carga, refresco y documentos.
  // Todas las rutas comparten esta promesa: una respuesta anterior nunca puede
  // llegar después de otra más reciente y sustituir su catálogo.
  const solicitarParametrosVigentes = () => {
    if (solicitudParametrosRef.current) return solicitudParametrosRef.current;
    const solicitud = obtenerParametrosInforme()
      .then(parametros => {
        if (historialMontadoRef.current) {
          const cambio = JSON.stringify(parametrosActualesRef.current) !== JSON.stringify(parametros);
          parametrosActualesRef.current = parametros;
          if (cambio) setParametrosActuales(parametros);
          setErrorParametrosActuales('');
        }
        return parametros;
      })
      .catch(error => {
        if (historialMontadoRef.current) {
          const respaldo = parametrosActualesRef.current
            ? ' Se conserva la última configuración válida recibida.'
            : ' Las calificaciones permanecerán sin evaluación hasta recuperar la configuración.';
          setErrorParametrosActuales(`No se pudieron actualizar los parámetros vigentes. ${error.message || 'Revisa la conexión con el servidor.'}${respaldo}`);
        }
        throw error;
      })
      .finally(() => {
        if (solicitudParametrosRef.current === solicitud) solicitudParametrosRef.current = null;
      });
    solicitudParametrosRef.current = solicitud;
    return solicitud;
  };
  // Las acciones explícitas deben iniciar una lectura posterior al clic. Un
  // polling pendiente puede haber leído una configuración anterior a la acción.
  const solicitarParametrosRecientes = async () => {
    const pendiente = solicitudParametrosRef.current;
    if (pendiente) {
      try { await pendiente; } catch (_) { /* Reintentar con una lectura nueva. */ }
    }
    return solicitarParametrosVigentes();
  };
  const cargarDatos = async () => {
    setCargando(true);
    try {
      const [inspRes, expRes, varRes, hueRes] = await Promise.all([
        fetch(`${API_URL}/api/inspecciones`, { cache: 'no-store' }).catch(() => null),
        fetch(`${API_URL}/api/exportadoras`, { cache: 'no-store' }).catch(() => null),
        fetch(`${API_URL}/api/variedades`, { cache: 'no-store' }).catch(() => null),
        fetch(`${API_URL}/api/huertos`, { cache: 'no-store' }).catch(() => null),
        solicitarParametrosVigentes().catch(() => null)
      ]);
      if (!inspRes?.ok) throw new Error('No fue posible consultar el historial de inspecciones.');
      const data = await inspRes.json();
      if (!Array.isArray(data)) throw new Error('El servidor devolvió un historial con formato incorrecto.');
      setProcesos([...data].reverse());
      setUltimaSincronizacion(new Date());
      setErrorSincronizacion('');
      if (expRes && expRes.ok) {
        const dataExp = await expRes.json();
        setExportadoras(Array.isArray(dataExp) ? dataExp : []);
      }
      if (varRes && varRes.ok) {
        const dataVar = await varRes.json();
        setVariedades(Array.isArray(dataVar) ? dataVar : []);
      }
      if (hueRes && hueRes.ok) {
        const dataHue = await hueRes.json();
        setHuertos(Array.isArray(dataHue) ? dataHue : []);
      }
    } catch (err) {
      console.error('Error cargando datos:', err);
      setErrorSincronizacion(err.message || 'No se pudo sincronizar el historial.');
    } finally {
      setCargando(false);
    }
  };
  useEffect(() => {
    historialMontadoRef.current = true;
    cargarDatos();
    const refrescarParametros = () => {
      if (document.visibilityState === 'hidden') return;
      solicitarParametrosVigentes().catch(() => {});
    };
    const intervalo = setInterval(refrescarParametros, 3000);
    window.addEventListener('focus', refrescarParametros);
    window.addEventListener('online', refrescarParametros);
    document.addEventListener('visibilitychange', refrescarParametros);
    return () => {
      historialMontadoRef.current = false;
      clearInterval(intervalo);
      window.removeEventListener('focus', refrescarParametros);
      window.removeEventListener('online', refrescarParametros);
      document.removeEventListener('visibilitychange', refrescarParametros);
    };
  }, []);
  // La vista previa abierta sigue la configuración vigente. El documento PDF
  // conserva, en datosReporte, el catálogo capturado al preparar su descarga.
  useEffect(() => {
    if (!parametrosCalificacionCompletos(parametrosActuales)) return;
    setDatosVistaPrevia(actual => actual ? { ...actual, parametrosInforme: parametrosActuales } : actual);
  }, [parametrosActuales]);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)');
    const actualizar = () => setEsMovil(media.matches);
    actualizar();
    if (media.addEventListener) media.addEventListener('change', actualizar);
    else media.addListener(actualizar);
    return () => {
      if (media.removeEventListener) media.removeEventListener('change', actualizar);
      else media.removeListener(actualizar);
    };
  }, []);
  useEffect(() => {
    setPaginaActual(1);
  }, [filtroNumProceso, filtroCsgHuerto, filtroVariedad, filtroFecha, filtroCalificacion, filtroTemporada, busquedaMovil, esMovil]);
  // ==========================================
  // FUNCIÓN INFALIBLE PARA ZONA HORARIA
  // ==========================================
  const obtenerFechaProceso = (proc) => {
    if (!proc) return { texto: 'Sin fecha', valorFiltro: '' };
    if (proc.fecha) {
      try {
        const f = new Date(proc.fecha);
        if (!isNaN(f.getTime())) {
          const dia = String(f.getUTCDate()).padStart(2, '0');
          const mes = String(f.getUTCMonth() + 1).padStart(2, '0');
          const anio = f.getUTCFullYear();
          return { texto: `${dia}-${mes}-${anio}`, valorFiltro: `${anio}-${mes}-${dia}` };
        }
      } catch(e) {}
    }
    const fallback = proc.horaInicio || proc.created_at || proc.createdAt || proc.fecha_creacion || proc.date;
    if (fallback) {
      try {
        const d = new Date(fallback);
        if (!isNaN(d.getTime())) {
          const texto = new Intl.DateTimeFormat('es-CL', {
            timeZone: 'America/Santiago', day: '2-digit', month: '2-digit', year: 'numeric'
          }).format(d).replace(/\//g, '-');
          const valorFiltro = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit'
          }).format(d);
          return { texto, valorFiltro };
        }
      } catch(e) {}
    }
    return { texto: 'Sin fecha', valorFiltro: '' };
  };
  const obtenerParametrosProceso = (proceso, parametrosOverride) => {
    // El snapshot original se conserva en el proceso, pero la evaluación de
    // Historial siempre utiliza Ajustes vigentes o un catálogo explícito fresco.
    const elegidos = parametrosOverride === undefined ? parametrosActuales : parametrosOverride;
    return parametrosCalificacionCompletos(elegidos) ? elegidos : { calidad: [], condicion: [] };
  };
  const obtenerCatalogoProceso = (proceso, parametrosOverride) => {
    const params = obtenerParametrosProceso(proceso, parametrosOverride);
    const calidad = params.calidad.filter(p => p?.nombre && p.nombre !== SUM_CALIDAD);
    const condicion = params.condicion.filter(p => p?.nombre && p.nombre !== SUM_CONDICION);
    const nombresCalidad = [...new Set([
      ...calidad.map(p => p.nombre),
      ...(proceso?.cajas || []).flatMap(c => Object.keys(c?.defCalidad || {}))
    ])];
    const nombresCondicion = [...new Set([
      ...condicion.map(p => p.nombre),
      ...(proceso?.cajas || []).flatMap(c => Object.keys(c?.defCondicion || {}))
    ])];
    return { params, calidad, condicion, nombresCalidad, nombresCondicion };
  };
  const calcularMetricas = (proceso, parametrosOverride) => {
    if (!proceso) return { pExp: '100,0', pExpNum: 100, pCal: '0.0', pCond: '0.0', nota: '-', estado: 'Sin evaluación', promLight: '0,0', promDark: '0,0', acumuladoFrutos: 0 };
    const { params, calidad, condicion } = obtenerCatalogoProceso(proceso, parametrosOverride);
    const cajas = Array.isArray(proceso.cajas) ? proceso.cajas : [];
    let totalFrutos = 0, totalCal = 0, totalCond = 0;
    let sumBrixLight = 0, countBrixLight = 0, sumBrixDark = 0, countBrixDark = 0;
    const agregadoCal = {}, agregadoCond = {};
    cajas.forEach(c => {
      if (!c) return;
      totalFrutos += parseInt(c.frutos) || 0;
      Object.entries(c.defCalidad || {}).forEach(([nombre, valor]) => {
        if (nombre === SUM_CALIDAD || nombre === SUM_CONDICION) return;
        const v = parseInt(valor) || 0;
        totalCal += v;
        agregadoCal[nombre] = (agregadoCal[nombre] || 0) + v;
      });
      Object.entries(c.defCondicion || {}).forEach(([nombre, valor]) => {
        if (nombre === SUM_CALIDAD || nombre === SUM_CONDICION) return;
        const v = parseInt(valor) || 0;
        totalCond += v;
        agregadoCond[nombre] = (agregadoCond[nombre] || 0) + v;
      });
      const brix = parseFloat(c.brix);
      if (brix > 0 && c.color === 'Light') { sumBrixLight += brix; countBrixLight++; }
      if (brix > 0 && c.color === 'Dark') { sumBrixDark += brix; countBrixDark++; }
    });
    const pCal = totalFrutos ? (totalCal / totalFrutos) * 100 : 0;
    const pCond = totalFrutos ? (totalCond / totalFrutos) * 100 : 0;
    const pExp = totalFrutos ? Math.max(0, 100 - pCal - pCond) : 100;
    let nivelCalidad = 1, nivelCondicion = 1;
    const sumCal = params.calidad.find(p => p.nombre === SUM_CALIDAD);
    const sumCond = params.condicion.find(p => p.nombre === SUM_CONDICION);
    const tieneParametros = parametrosCalificacionCompletos(params);
    if (totalFrutos > 0 && tieneParametros) {
      nivelCalidad = Math.max(nivelCalidad, nivelPorLimite(pCal, numeroParametro(sumCal.limAB), numeroParametro(sumCal.limBC)));
      calidad.forEach(p => {
        const pct = ((agregadoCal[p.nombre] || 0) / totalFrutos) * 100;
        nivelCalidad = Math.max(nivelCalidad, nivelPorLimite(pct, numeroParametro(p.limAB), numeroParametro(p.limBC)));
      });
      nivelCondicion = Math.max(nivelCondicion, nivelPorLimite(pCond, numeroParametro(sumCond.lim12), numeroParametro(sumCond.lim23)));
      condicion.forEach(p => {
        const pct = ((agregadoCond[p.nombre] || 0) / totalFrutos) * 100;
        nivelCondicion = Math.max(nivelCondicion, nivelPorLimite(pct, numeroParametro(p.lim12), numeroParametro(p.lim23)));
      });
    }
    const notaCalculada = totalFrutos > 0 && tieneParametros
      ? `${nivelCalidad === 3 ? 'C' : nivelCalidad === 2 ? 'B' : 'A'}${nivelCondicion}`
      : '-';
    const nota = notaCalculada;
    const objetado = nota !== '-' && (nota.startsWith('C') || nota.endsWith('3'));
    const estado = proceso.estado === 'En curso' ? 'En curso' : proceso.estado === 'Cancelado' ? 'Cancelado' : nota === '-' ? 'Sin evaluación' : objetado ? 'Objetado' : 'Aprobado';
    return {
      pExp: pExp.toFixed(1).replace('.', ','), pExpNum: pExp,
      pCal: pCal.toFixed(1), pCond: pCond.toFixed(1), nota, estado,
      promLight: countBrixLight ? (sumBrixLight / countBrixLight).toFixed(1).replace('.', ',') : '0,0',
      promDark: countBrixDark ? (sumBrixDark / countBrixDark).toFixed(1).replace('.', ',') : '0,0',
      acumuladoFrutos: totalFrutos
    };
  };
  const calcularTotalesCaja = (caja) => {
    if (!caja) return { tCal: 0, tCond: 0, pCal: '0.0', pCond: '0.0', pExp: '100.0' };
    const sumarDefectos = valores => Object.entries(valores || {}).reduce((suma, [nombre, cantidad]) =>
      nombre === SUM_CALIDAD || nombre === SUM_CONDICION ? suma : suma + (parseInt(cantidad) || 0), 0);
    const tCal = sumarDefectos(caja.defCalidad);
    const tCond = sumarDefectos(caja.defCondicion);
    const f = parseInt(caja.frutos) || 0;
    const pCal = f ? ((tCal / f) * 100).toFixed(1) : '0.0';
    const pCond = f ? ((tCond / f) * 100).toFixed(1) : '0.0';
    const pExp = f ? Math.max(0, 100 - (tCal / f) * 100 - (tCond / f) * 100).toFixed(1) : '100.0';
    return { tCal, tCond, pCal, pCond, pExp };
  };
  // ================= FUNCIONES PARA INFORME PDF Y VISTA PREVIA =================
  const obtenerDatosInforme = async proceso => {
    if (!proceso) throw new Error('No se encontro el proceso para preparar el informe.');
    const id = proceso.id || proceso._id;
    const consultarDetalle = async () => {
      try {
        const res = await fetch(`${API_URL}/api/procesos/${id}/informe`, { cache: 'no-store', redirect: 'error' });
        if (res.ok) {
          const detalle = await res.json();
          return { ...proceso, ...detalle, id: proceso.id || detalle.proceso_id, fotoLight: detalle.fotoLight || null, fotoDark: detalle.fotoDark || null };
        }
      } catch (_) {
        // Se conserva el mismo respaldo de la lista si falla el detalle.
      }
      return proceso;
    };
    // Son lecturas independientes de la misma API. Se ejecutan a la vez y
    // TODAS las validaciones siguen ocurriendo antes de montar el informe.
    const [plantaInforme, datosCompletos, parametrosInforme] = await Promise.all([
      obtenerPlantaInforme(), consultarDetalle(), solicitarParametrosRecientes(),
    ]);
    validarPlantaDatosInforme(proceso, plantaInforme);
    validarPlantaDatosInforme(datosCompletos, plantaInforme);
    return {
      ...datosCompletos,
      planta: plantaInforme.plantaNombre,
      plantaId: plantaInforme.plantaId,
      plantaNombre: plantaInforme.plantaNombre,
      // Solo para renderizar este informe; no se guarda ni se envia a PostgreSQL.
      parametrosInforme,
    };
  };
  const abrirVistaPrevia = async (procesoId) => {
    setCargandoVistaPreviaId(procesoId);
    try {
      const procesoEncontrado = procesos.find(p => p.id === procesoId || p._id === procesoId);
      setDatosVistaPrevia(await obtenerDatosInforme(procesoEncontrado));
    } catch (error) {
      setDatosVistaPrevia(null);
      console.error('Error preparando la vista previa:', error);
      alert(`No se pudo abrir el informe: ${error.message}`);
    } finally { setCargandoVistaPreviaId(null); }
  };
  const retirarPdfPreparado = () => {
    const anterior = pdfPreparadoRef.current;
    pdfPreparadoRef.current = null;
    if (!anterior?.url) return;
    // El enlace abierto en otra pestaña necesita seguir existiendo al cerrar
    // este panel. No revocar justo después de click, share o window.open.
    const temporizador = setTimeout(() => {
      URL.revokeObjectURL(anterior.url);
      urlsPdfRef.current.delete(anterior.url);
      temporizadoresPdfRef.current.delete(temporizador);
    }, 120000);
    temporizadoresPdfRef.current.add(temporizador);
  };
  const cerrarPanelPdf = () => {
    if (compartiendoPdfRef.current) return;
    if (generacionPdfRef.current) generacionPdfRef.current.cancelada = true;
    retirarPdfPreparado();
    setPanelPdf(null);
    setMensajePdf('');
  };
  const pdfTieneParametrosVigentes = documento => {
    const vigentes = parametrosActualesRef.current;
    return !vigentes || JSON.stringify(documento?.parametrosInforme) === JSON.stringify(vigentes);
  };
  const validarAccionPdf = evento => {
    const documento = pdfPreparadoRef.current;
    if (!documento || !pdfTieneParametrosVigentes(documento)) {
      evento?.preventDefault();
      setMensajePdf('Los parámetros cambiaron. Prepara nuevamente el PDF para usar la calificación actual.');
      return false;
    }
    return true;
  };
  // Se llama directamente desde un toque sobre el PDF YA preparado. No hay
  // fetch, rasterización ni await antes de navigator.share: iOS exige un gesto
  // reciente del usuario. Cancelar el menú nativo no inicia otra descarga.
  const compartirPDF = () => {
    if (compartiendoPdfRef.current || !validarAccionPdf()) return;
    const documento = pdfPreparadoRef.current;
    if (!puedeCompartirArchivoPdf(documento.archivo)) {
      setMensajePdf(window.isSecureContext === false
        ? 'Para compartir desde este navegador, abre EVAP con HTTPS. También puedes descargar o abrir el PDF.'
        : 'Este navegador no permite compartir archivos. Utiliza Descargar PDF o Abrir PDF.');
      return;
    }
    compartiendoPdfRef.current = true;
    setCompartiendoPdf(true);
    setMensajePdf('');
    const finalizar = () => {
      compartiendoPdfRef.current = false;
      if (historialMontadoRef.current) setCompartiendoPdf(false);
    };
    const informarError = error => {
      if (error?.name !== 'AbortError' && historialMontadoRef.current) {
        console.error('No se pudo compartir el PDF:', error);
        setMensajePdf('No se pudo abrir el menú para compartir. Puedes intentarlo de nuevo, descargar el archivo o abrir el PDF.');
      }
    };
    try {
      const resultado = navigator.share({ files: [documento.archivo], title: documento.nombre });
      Promise.resolve(resultado).catch(informarError).finally(finalizar);
    } catch (error) { informarError(error); finalizar(); }
  };
  const descargarPDF = async (procesoId) => {
    // Solo se prepara una captura a la vez, incluso ante toques rápidos.
    if (generacionPdfRef.current || compartiendoPdfRef.current) return;
    const trabajo = { cancelada: false };
    generacionPdfRef.current = trabajo;
    retirarPdfPreparado();
    setMensajePdf('');
    setMenuProcesoAbiertoId(null);
    setGenerandoReporteId(procesoId);
    const procesoEncontrado = procesos.find(p => p.id === procesoId || p._id === procesoId);
    setPanelPdf({ estado: 'preparando', procesoId, numProceso: procesoEncontrado?.numProceso || procesoId });
    let canvas;
    const comprobarTrabajo = () => {
      if (trabajo.cancelada || !historialMontadoRef.current) {
        const error = new Error('Preparación cancelada.');
        error.name = 'AbortError';
        throw error;
      }
    };
    try {
      if (!procesoEncontrado) throw new Error('No se encontró el proceso para preparar el informe.');
      if (procesoEncontrado.estado === 'En curso') throw new Error('Finaliza el proceso antes de generar su informe.');
      const datosCompletos = await obtenerDatosInforme(procesoEncontrado);
      comprobarTrabajo();
      setDatosReporte(datosCompletos);
      // Espera el montaje real, sin suponer que React terminó a los 300 ms.
      await new Promise(resolve => setTimeout(resolve, 50));
      for (let intento = 0; !reporteRef.current && intento < 39; intento += 1) {
        comprobarTrabajo();
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      if (!reporteRef.current) throw new Error("El componente PDF no se pudo montar.");
      comprobarTrabajo();
      const imagenes = Array.from(reporteRef.current.querySelectorAll('img'));
      // Tipografía e imágenes se esperan juntas, conservando los controles de
      // carga y los tiempos límite de v43, sin añadir esperas secuenciales.
      await Promise.all([esperarFuentesInforme(), ...imagenes.map(imagen => esperarImagenInforme(imagen))]);
      comprobarTrabajo();
      await prepararGraficoBrixInforme(reporteRef.current);
      comprobarTrabajo();
      await new Promise(resolve => {
        const temporizador = setTimeout(resolve, 400);
        requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(temporizador); resolve(); }));
      });
      comprobarTrabajo();
      canvas = await html2canvas(reporteRef.current, {
        scale: escalaCapturaInforme(),
        useCORS: true,
        allowTaint: false,
        logging: false,
        backgroundColor: '#ffffff',
        imageTimeout: 15000,
        removeContainer: true,
        scrollX: 0,
        scrollY: 0,
        width: 816,
        height: 1056,
        windowWidth: 816,
        windowHeight: 1056
      });
      comprobarTrabajo();
      if (!canvas?.width || !canvas?.height) throw new Error('La captura del informe quedó vacía. Vuelve a preparar el PDF.');
      const imgData = await convertirCanvasAPngInforme(canvas);
      comprobarTrabajo();
      const pdf = new jsPDF({ orientation: 'p', unit: 'mm', format: 'letter', compress: true, precision: 16 });
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfPageHeight = pdf.internal.pageSize.getHeight();
      const margenX = pdfWidth * 0.04;
      const margenY = pdfPageHeight * 0.04;
      const anchoDisponible = pdfWidth - (margenX * 2);
      const altoDisponible = pdfPageHeight - (margenY * 2);
      const escala = Math.min(anchoDisponible / canvas.width, altoDisponible / canvas.height);
      const anchoInforme = canvas.width * escala;
      const altoInforme = canvas.height * escala;
      const posX = (pdfWidth - anchoInforme) / 2;
      const posY = (pdfPageHeight - altoInforme) / 2;
      // FAST cambia el esfuerzo de compresión PNG, no sus píxeles. Evita el
      // SLOW implícito de jsPDF cuando el documento activa compress:true.
      pdf.addImage(imgData, 'PNG', posX, posY, anchoInforme, altoInforme, undefined, 'FAST');
      const nombreProceso = limpiarNombreArchivo(datosCompletos.numProceso || procesoEncontrado?.numProceso || procesoId);
      const nombreHuerto = limpiarNombreArchivo(datosCompletos.huerto || datosCompletos.productor || procesoEncontrado?.huerto || procesoEncontrado?.productor || 'Sin huerto');
      const nombre = `Informe de calidad, proceso N°${nombreProceso}, Huerto：${nombreHuerto}.pdf`;
      const blob = pdf.output('blob');
      if (!blob || blob.size === 0) throw new Error('No se pudo crear el archivo PDF. Vuelve a intentarlo.');
      comprobarTrabajo();
      const archivo = typeof File === 'function' ? new File([blob], nombre, { type: 'application/pdf', lastModified: Date.now() }) : null;
      const url = URL.createObjectURL(blob);
      urlsPdfRef.current.add(url);
      const documento = {
        estado: 'listo', procesoId, numProceso: datosCompletos.numProceso || procesoId,
        nombre, blob, archivo, url, parametrosInforme: datosCompletos.parametrosInforme,
        puedeCompartir: puedeCompartirArchivoPdf(archivo),
      };
      pdfPreparadoRef.current = documento;
      setPanelPdf(documento);
    } catch (error) {
      if (error?.name !== 'AbortError' && !trabajo.cancelada && historialMontadoRef.current) {
        console.error('No se pudo preparar el PDF:', error);
        setPanelPdf({ estado: 'error', procesoId, numProceso: procesoEncontrado?.numProceso || procesoId, error: error.message || 'Revisa la conexión y vuelve a intentarlo.' });
      }
    } finally {
      // Libera la memoria de la captura en cuanto el Blob está terminado.
      if (canvas) { canvas.width = 1; canvas.height = 1; }
      if (generacionPdfRef.current === trabajo) {
        generacionPdfRef.current = null;
        if (historialMontadoRef.current) {
          setDatosReporte(null);
          setGenerandoReporteId(null);
        }
      }
    }
  };
  const abrirEdicionProceso = (proceso) => {
    if (!proceso || proceso.estado === 'En curso') return;
    const categoriaOriginal = categoriaNormalizada(proceso.categoria);
    setCategoriaPersistida(categoriaOriginal);
    const idFotos = proceso.id || proceso._id;
    // La lista /api/inspecciones no incluye las imágenes completas; consultamos
    // solo el estado al abrir edición para no descargar fotos de todos los procesos.
    setFotosEdicion({ procesoId: idFotos, light: false, dark: false, cargando: true, error: '' });
    fetch(`${API_URL}/api/procesos/${idFotos}/informe`, { cache: 'no-store' })
      .then(async respuesta => {
        if (!respuesta.ok) throw new Error(`No se pudieron consultar las fotografías (HTTP ${respuesta.status}).`);
        return respuesta.json();
      })
      .then(datos => setFotosEdicion(actual => actual.procesoId !== idFotos ? actual : {
        procesoId: idFotos, light: Boolean(datos.fotoLight), dark: Boolean(datos.fotoDark), cargando: false, error: ''
      }))
      .catch(error => setFotosEdicion(actual => actual.procesoId !== idFotos ? actual : {
        ...actual, cargando: false, error: error.message || 'No se pudo cargar el estado de las fotografías.'
      }));
    const listaCajas = Array.isArray(proceso.cajas) ? proceso.cajas : [];
    const { nombresCalidad, nombresCondicion } = obtenerCatalogoProceso(proceso);
    const cajasNormalizadas = listaCajas.map((c, i) => ({
      numCaja: i + 1,
      frutos: c?.frutos ?? '100', calibre: c?.calibre || '', tempPulpa: c?.tempPulpa ?? '', color: c?.color || '', brix: c?.brix ?? '', observacion: c?.observacion || '', usuarioId: c?.usuarioId || null, usuario: nombreUsuarioCaja(c),
      defCalidad: completarMapa(c?.defCalidad, nombresCalidad),
      defCondicion: completarMapa(c?.defCondicion, nombresCondicion)
    }));
    setProcesoEnEdicion({
      ...proceso,
      numProceso: proceso.numProceso || '',
      exportadora: proceso.exportadora || '',
      csg: proceso.csg || '',
      productor: proceso.productor || '',
      huerto: proceso.huerto || '',
      variedad: proceso.variedad || '',
      categoria: categoriaOriginal,
      cajas: cajasNormalizadas.length ? cajasNormalizadas : [{
        numCaja: 1, esNuevaCaja: true, frutos: '100', calibre: '', tempPulpa: '', color: '', brix: '', observacion: '', usuarioId: usuarioId || null, usuario: usuarioNombre || 'Edición historial',
        defCalidad: crearMapaDefectos(nombresCalidad), defCondicion: crearMapaDefectos(nombresCondicion)
      }]
    });
    setVistaActual('editar');
    setMenuProcesoAbiertoId(null);
  };
  const cerrarEdicion = () => {
    if (guardandoCategoria) return;
    setProcesoEnEdicion(null);
    setCajaIndexEditandoModal(null);
    setVistaActual('lista');
  };
  // Actualiza solamente la columna procesos.categoria: NO toca cajas,
  // defectos, fotos, temperaturas, calificación ni otros datos del proceso.
  const guardarCategoriaProceso = async () => {
    if (!puedeEditar || guardandoCategoria || !procesoEnEdicion) return;
    const id = Number(procesoEnEdicion.id ?? procesoEnEdicion._id);
    const categoriaNueva = categoriaNormalizada(procesoEnEdicion.categoria);
    if (!Number.isSafeInteger(id) || id <= 0) {
      alert('No se pudo identificar el proceso que deseas actualizar.');
      return;
    }
    if (categoriaNueva === categoriaPersistida) return;

    setGuardandoCategoria(true);
    try {
      // Reutiliza la sesión autenticada de EVAP (emitida al iniciar sesión).
      // La cookie es alternativa cuando frontend y API comparten origen.
      let token = '';
      try {
        const sesion = JSON.parse(localStorage.getItem('qc_user_session') || '{}');
        token = typeof sesion.tokenTemperaturas === 'string'
          ? sesion.tokenTemperaturas.trim() : '';
      } catch (_) { /* Se intentará mediante la cookie HTTP-only. */ }

      const respuesta = await fetch(`${API_URL}/api/procesos/${id}/categoria`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ categoria: categoriaNueva })
      });
      const resultado = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) {
        throw new Error(resultado.error || `Error HTTP ${respuesta.status} al actualizar la categoría.`);
      }
      const categoriaGuardada = categoriaNormalizada(resultado.categoria);
      setCategoriaPersistida(categoriaGuardada);
      setProcesoEnEdicion(prev => prev && Number(prev.id ?? prev._id) === id
        ? { ...prev, categoria: categoriaGuardada } : prev);
      setProcesos(prev => prev.map(p => Number(p.id ?? p._id) === id
        ? { ...p, categoria: categoriaGuardada } : p));
      alert(`Categoría del proceso actualizada a ${categoriaGuardada}.`);
    } catch (error) {
      console.error('Error actualizando categoría del proceso:', error);
      alert(error.message || 'No fue posible guardar la categoría.');
    } finally {
      setGuardandoCategoria(false);
    }
  };

  const guardarCambiosProceso = async () => {
    if (!procesoEnEdicion || guardandoCategoria) return;
    const invalida = (procesoEnEdicion.cajas || []).find(c => c.tempPulpa != null && String(c.tempPulpa).trim() !== '' && leerTempPulpa(c.tempPulpa) === null);
    if (invalida) return alert('Hay una Temp pulpa no válida. Utiliza números con hasta dos decimales.');
    const nuevaSinTemp = (procesoEnEdicion.cajas || []).some(c => c.esNuevaCaja && leerTempPulpa(c.tempPulpa) === null);
    if (nuevaSinTemp) return alert('Registra Temp pulpa (°C) en las cajas nuevas antes de guardar.');
    try {
      const parametrosEdicion = await solicitarParametrosRecientes();
      const metricas = calcularMetricas(procesoEnEdicion, parametrosEdicion);
      const payload = {
        numProceso: procesoEnEdicion.numProceso,
        exportadora: procesoEnEdicion.exportadora,
        csg: procesoEnEdicion.csg,
        variedad: procesoEnEdicion.variedad,
        categoria: categoriaNormalizada(procesoEnEdicion.categoria),
        estado: ['En curso', 'Cancelado'].includes(procesoEnEdicion.estado) ? procesoEnEdicion.estado : metricas.nota !== '-' ? metricas.nota : 'Sin evaluación',
        revisionReapertura: Number(procesoEnEdicion.revisionReapertura ?? 0),
        cajas: (procesoEnEdicion.cajas || []).map(({ esNuevaCaja, ...c }) => c),
        productor: procesoEnEdicion.productor,
        huerto: procesoEnEdicion.huerto
      };
      const response = await fetch(`${API_URL}/api/inspecciones/${procesoEnEdicion.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (response.ok) {
        alert("¡Proceso e inspecciones actualizados exitosamente!");
        cerrarEdicion();
        cargarDatos();
      } else {
        const data = await response.json().catch(() => ({}));
        alert("❌ Error al guardar: " + (data.error || "No se pudo actualizar el proceso."));
      }
    } catch (err) {
      console.error(err);
      alert(`❌ No se pudo guardar el proceso: ${err.message || 'Error de conexión al servidor backend.'}`);
    }
  };
  const handleCSGChange = (codigoCsg) => {
    const encontrado = huertos.find(h => h.csg === codigoCsg);
    setProcesoEnEdicion(prev => ({
      ...prev,
      csg: codigoCsg,
      productor: encontrado ? encontrado.productor : prev.productor,
      huerto: encontrado ? (encontrado.huerto || encontrado.nombre) : prev.huerto
    }));
  };
  const handleCajaCampoModalChange = (campo, valor) => {
    if (cajaIndexEditandoModal === null) return;
    setProcesoEnEdicion(prev => {
      const nuevasCajas = [...prev.cajas];
      nuevasCajas[cajaIndexEditandoModal] = {
        ...nuevasCajas[cajaIndexEditandoModal],
        [campo]: valor
      };
      return { ...prev, cajas: nuevasCajas };
    });
  };
  const handleDefectoModalChange = (tipoDef, defectoNombre, valor) => {
    if (cajaIndexEditandoModal === null) return;
    const val = valor === '' ? '' : Math.max(0, parseInt(valor) || 0);
    setProcesoEnEdicion(prev => {
      const nuevasCajas = [...prev.cajas];
      const caja = nuevasCajas[cajaIndexEditandoModal];
      nuevasCajas[cajaIndexEditandoModal] = {
        ...caja,
        [tipoDef]: {
          ...(caja[tipoDef] || {}),
          [defectoNombre]: val
        }
      };
      return { ...prev, cajas: nuevasCajas };
    });
  };
  const agregarNuevaCaja = () => {
    let nuevoIndex = 0;
    setProcesoEnEdicion(prev => {
      const listaPrev = Array.isArray(prev?.cajas) ? prev.cajas : [];
      const { nombresCalidad, nombresCondicion } = obtenerCatalogoProceso(prev);
      nuevoIndex = listaPrev.length;
      const nuevaCaja = {
        numCaja: listaPrev.length + 1, esNuevaCaja: true, frutos: '100', calibre: '', tempPulpa: '', color: '', brix: '', observacion: '', usuarioId: usuarioId || null, usuario: usuarioNombre || 'Edición historial',
        defCalidad: crearMapaDefectos(nombresCalidad), defCondicion: crearMapaDefectos(nombresCondicion)
      };
      return { ...prev, cajas: [...listaPrev, nuevaCaja] };
    });
    setCajaIndexEditandoModal(procesoEnEdicion?.cajas?.length || nuevoIndex);
    setTabDefectosModal('calidad');
  };
  const eliminarCaja = (index) => {
    const listaCajas = Array.isArray(procesoEnEdicion?.cajas) ? procesoEnEdicion.cajas : [];
    if (listaCajas.length <= 1) return alert("El proceso debe contener al menos una caja.");
    if (!window.confirm(`¿Eliminar Caja N° ${listaCajas[index]?.numCaja || index + 1}?`)) return;
    setProcesoEnEdicion(prev => {
      const filtradas = (prev.cajas || []).filter((_, i) => i !== index);
      const reordenadas = filtradas.map((c, i) => ({ ...c, numCaja: i + 1 }));
      return { ...prev, cajas: reordenadas };
    });
    if (cajaIndexEditandoModal === index) setCajaIndexEditandoModal(null);
  };
  const solicitarRetomarProceso = proceso => {
    if (!puedeRetomar || !onRetomarProceso || !proceso || proceso.estado === 'En curso' || retomarEnCursoRef.current) return;
    setMenuProcesoAbiertoId(null);
    setMenuEscritorioPosicion(null);
    setErrorRetomar('');
    setProcesoARetomar(proceso);
  };
  const ejecutarRetomarProceso = async () => {
    if (!puedeRetomar || !onRetomarProceso || !procesoARetomar || retomarEnCursoRef.current) return;
    const id = Number(procesoARetomar.id ?? procesoARetomar._id);
    const numero = Number(procesoARetomar.numProceso);
    retomarEnCursoRef.current = true;
    setRetomando(true); setErrorRetomar('');
    try {
      const plantaSesion = String(usuarioActual?.plantaId ?? usuarioActual?.planta_id ?? '').trim().toUpperCase();
      const token = usuarioActual?.tokenTemperaturas;
      if (!['MAQ', 'ROS'].includes(plantaSesion) || typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
        throw new Error('Vuelve a iniciar sesión en esta planta para retomar el proceso.');
      }
      if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(numero) || numero < 1) throw new Error('No se pudo identificar el proceso. Recarga el historial.');
      const planta = await obtenerPlantaInforme();
      if (planta.plantaId !== plantaSesion) throw new Error('La planta de tu sesión no coincide con la del backend. No se enviaron cambios.');
      validarPlantaDatosInforme(procesoARetomar, planta);
      const respuesta = await fetch(`${API_URL}/api/procesos/${id}/retomar`, {
        method: 'POST', cache: 'no-store', redirect: 'error', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ plantaId: plantaSesion, numProceso: numero,
          estadoEsperado: procesoARetomar.estado, revisionReapertura: Number(procesoARetomar.revisionReapertura ?? 0) })
      });
      const datos = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok || datos.success !== true) throw new Error(datos.error || `No se pudo retomar el proceso (HTTP ${respuesta.status}). Comprueba que el backend v65 esté instalado.`);
      if (datos.plantaId !== plantaSesion || Number(datos.procesoId) !== id || Number(datos.numProceso) !== numero || datos.estado !== 'En curso' || !Array.isArray(datos.cajasPrevias) || !datos.clientId) {
        throw new Error('El servidor devolvió datos inesperados. Comprueba Nuevo proceso antes de volver a intentar.');
      }
      // Las cajas se toman del servidor, no del listado ni del borrador del historial.
      onRetomarProceso({
        numProceso: String(datos.numProceso), exportadoraSel: datos.exportadora, csgSel: datos.csg,
        variedadSel: datos.variedad, categoria: datos.categoria, productorNombre: datos.productor,
        huertoNombre: datos.huerto, procesoIdBD: datos.procesoId,
        nextCajaColaborativa: Number(datos.nextCajaVisual || datos.nextCaja) || 1,
        cajasPreviasColaborativas: datos.cajasPrevias, clientIdColaborativo: datos.clientId,
        isColaborativo: true, horaInicioAsignada: datos.horaInicio, plantaId: datos.plantaId,
        usuarioId: usuarioActual.id, username: usuarioActual.username
      });
      setProcesoARetomar(null);
    } catch (error) {
      setErrorRetomar(error.message || 'No se pudo retomar. Comprueba Nuevo proceso antes de reintentar.');
    } finally {
      retomarEnCursoRef.current = false;
      setRetomando(false);
    }
  };
  const solicitarEliminarProceso = (proceso) => {
    if (!puedeEliminar) return;
    setProcesoAEliminar(proceso);
    setMenuProcesoAbiertoId(null);
  };
  const ejecutarEliminacionProceso = async () => {
    if (!procesoAEliminar || !puedeEliminar) return;
    const id = procesoAEliminar.id || procesoAEliminar._id;
    try {
      const response = await fetch(`${API_URL}/api/inspecciones/${id}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuarioId, revisionReapertura: Number(procesoAEliminar.revisionReapertura ?? 0) }) });
      if (response.ok) {
        setProcesos(prev => prev.filter(p => (p.id || p._id) !== id));
        if (procesoSeleccionado?.id === id) setProcesoSeleccionado(null);
        setProcesoAEliminar(null);
      } else {
        const data = await response.json().catch(() => ({}));
        alert("❌ Error del servidor: " + (data.error || "No se pudo eliminar."));
      }
    } catch (err) {
      console.error(err);
      alert('❌ Error de conexión al intentar eliminar el proceso.');
    }
  };
  // Exporta todos los procesos del servidor, incluidos los fuera de la página o filtros activos.
  // El backend de cada planta determina los datos: no se mezclan instalaciones.
  const exportarHistorialCompletoExcel = async () => {
    if (exportandoExcel) return;
    setExportandoExcel(true);
    try {
      const [respuesta, planta, parametrosExportacion] = await Promise.all([
        fetch(`${API_URL}/api/inspecciones`, { cache: 'no-store' }),
        obtenerPlantaInforme(),
        solicitarParametrosRecientes(),
      ]);
      if (!respuesta.ok) throw new Error(`No se pudo obtener el historial completo (HTTP ${respuesta.status}).`);
      const lista = await respuesta.json();
      if (!Array.isArray(lista)) throw new Error('El servidor no devolvió una lista válida de procesos.');
      if (!lista.length) throw new Error('No existen procesos para exportar en esta planta.');
      lista.forEach(proceso => validarPlantaDatosInforme(proceso, planta));
      const procesosOrdenados = [...lista].sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
      const registrosProcesos = [];
      const registrosCajas = [];
      const registrosDefectos = [];
      const convertirNumero = valor => {
        const numero = Number(String(valor ?? '').replace(',', '.'));
        return Number.isFinite(numero) ? numero : null;
      };
      const contar = valores => Object.entries(valores || {}).reduce((suma, [nombre, cantidad]) =>
        nombre === SUM_CALIDAD || nombre === SUM_CONDICION ? suma : suma + (parseInt(cantidad, 10) || 0), 0);
      const formatearHoraChile = valor => {
        if (!valor) return '';
        const fecha = new Date(valor);
        return Number.isNaN(fecha.getTime()) ? '' : new Intl.DateTimeFormat('es-CL', {
          timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hour12: false,
        }).format(fecha);
      };
      procesosOrdenados.forEach(proceso => {
        const cajasProceso = Array.isArray(proceso.cajas) ? proceso.cajas : [];
        const fechaProceso = obtenerFechaProceso(proceso).texto;
        const metricas = calcularMetricas(proceso, parametrosExportacion);
        const frutos = cajasProceso.reduce((suma, caja) => suma + (parseInt(caja?.frutos, 10) || 0), 0);
        const identificador = convertirNumero(proceso.numProceso) ?? String(proceso.numProceso || '');
        registrosProcesos.push([
          identificador, fechaProceso, metricas.estado, metricas.nota,
          proceso.exportadora || '', proceso.csg || '', proceso.productor || '', proceso.huerto || '',
          proceso.variedad || '', cajasProceso.length, frutos,
          convertirNumero(metricas.pExpNum), convertirNumero(metricas.pCal), convertirNumero(metricas.pCond),
          convertirNumero(metricas.promLight), convertirNumero(metricas.promDark),
          formatearHoraChile(proceso.horaInicio), formatearHoraChile(proceso.horaFin),
          convertirNumero(proceso.id) ?? '',
        ]);
        cajasProceso.forEach((caja, indice) => {
          const totalCalidad = contar(caja.defCalidad);
          const totalCondicion = contar(caja.defCondicion);
          const muestra = parseInt(caja.frutos, 10) || 0;
          const porcentajeExportable = muestra
            ? Math.max(0, 100 - (totalCalidad / muestra) * 100 - (totalCondicion / muestra) * 100)
            : null;
          const numeroCaja = Number(caja.numCaja) || indice + 1;
          registrosCajas.push([
            identificador, fechaProceso, numeroCaja, caja.usuario || caja.usuarioNombre || 'Sin registro',
            muestra, caja.calibre || '', caja.tempPulpa == null || String(caja.tempPulpa).trim() === '' ? '' : convertirNumero(caja.tempPulpa), caja.color || '', convertirNumero(caja.brix),
            totalCalidad, totalCondicion,
            porcentajeExportable === null ? null : Number(porcentajeExportable.toFixed(1)),
            String(caja.observacion || ''),
          ]);
          [['Calidad', caja.defCalidad], ['Condición', caja.defCondicion]].forEach(([tipo, defectos]) => {
            Object.entries(defectos || {}).forEach(([nombre, cantidadRaw]) => {
              if (nombre === SUM_CALIDAD || nombre === SUM_CONDICION) return;
              const cantidad = parseInt(cantidadRaw, 10) || 0;
              if (cantidad <= 0) return;
              registrosDefectos.push([
                identificador, fechaProceso, numeroCaja, tipo, nombre, cantidad,
                muestra ? Number(((cantidad / muestra) * 100).toFixed(2)) : null,
              ]);
            });
          });
        });
      });
      const libro = crearLibroExcelHistorial([
        {
          nombre: 'Procesos',
          encabezados: ['N° proceso', 'Fecha', 'Estado', 'Calificación', 'Exportadora', 'CSG', 'Productor', 'Huerto', 'Variedad', 'Cajas', 'Frutos evaluados', '% Exportable', '% Calidad', '% Condición', 'SS Light (°Bx)', 'SS Dark (°Bx)', 'Hora inicio', 'Hora fin', 'ID BD'],
          filas: registrosProcesos,
        },
        {
          nombre: 'Cajas',
          encabezados: ['N° proceso', 'Fecha', 'N° caja', 'Inspector', 'Frutos evaluados', 'Calibre', 'Temp pulpa (°C)', 'Embalaje', '°Brix', 'Def. calidad', 'Def. condición', '% Exportable', 'Observación'],
          filas: registrosCajas,
        },
        {
          nombre: 'Defectos',
          encabezados: ['N° proceso', 'Fecha', 'N° caja', 'Categoría', 'Defecto', 'Cantidad', '% Muestra caja'],
          filas: registrosDefectos,
        },
      ]);
      const hoy = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit',
      }).format(new Date());
      const nombre = `EVAP_Historial_Completo_${planta.plantaId}_${hoy}.xlsx`;
      const url = URL.createObjectURL(libro);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = nombre;
      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      setProcesos([...lista].reverse());
      setUltimaSincronizacion(new Date());
      setErrorSincronizacion('');
    } catch (error) {
      console.error('No se pudo exportar el historial Excel:', error);
      alert(error.message || 'No fue posible generar el archivo Excel.');
    } finally {
      setExportandoExcel(false);
    }
  };
  const temporadasDisponibles = [...new Set(procesos.map(proceso => obtenerFechaProceso(proceso).valorFiltro.slice(0, 4)).filter(anio => /^\d{4}$/.test(anio)))].sort((a, b) => Number(b) - Number(a));
  const filtrados = procesos.filter(p => {
    if (!p) return false;
    if (esMovil) {
      const buscar = busquedaMovil.trim().toLocaleLowerCase('es-CL');
      if (buscar && ![p.numProceso, p.csg, p.huerto, p.productor, p.exportadora, p.variedad]
        .some(valor => String(valor ?? '').toLocaleLowerCase('es-CL').includes(buscar))) return false;
    } else {
      const numP = (p.numProceso || '').toString().toLowerCase();
      const queryNumP = filtroNumProceso.toLowerCase();
      if (queryNumP && !numP.includes(queryNumP)) return false;
      const csgStr = (p.csg || '').toLowerCase();
      const prodStr = (p.productor || '').toLowerCase();
      const huertoStr = (p.huerto || '').toLowerCase();
      const queryHuerto = filtroCsgHuerto.toLowerCase();
      if (queryHuerto && !csgStr.includes(queryHuerto) && !prodStr.includes(queryHuerto) && !huertoStr.includes(queryHuerto)) return false;
    }
    if (filtroVariedad && p.variedad !== filtroVariedad) return false;
    if (filtroTemporada && !obtenerFechaProceso(p).valorFiltro.startsWith(filtroTemporada)) return false;
    if (filtroFecha) {
      const fechaInfo = obtenerFechaProceso(p);
      if (fechaInfo.valorFiltro !== filtroFecha) return false;
    }
    if (filtroCalificacion) {
      const met = calcularMetricas(p);
      if (met.nota !== filtroCalificacion) return false;
    }
    return true;
  });
  const totalPaginas = Math.ceil(filtrados.length / procesosPorPagina) || 1;
  const procesosPaginados = filtrados.slice((paginaActual - 1) * procesosPorPagina, paginaActual * procesosPorPagina);
  const filasVaciasPagina = Math.max(0, procesosPorPagina - procesosPaginados.length);
  useEffect(() => {
    if (paginaActual > totalPaginas) setPaginaActual(totalPaginas);
  }, [paginaActual, totalPaginas]);
  const errorEstadoSincronizacion = errorSincronizacion || errorParametrosActuales;
  const estadoSincronizacionTexto = cargando ? 'Sincronizando...' : errorEstadoSincronizacion ? 'Error de sincronización' : 'Sincronizado';
  const horaUltimaSincronizacion = ultimaSincronizacion ? new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hour12: false }).format(ultimaSincronizacion) : null;
  const obtenerBadgeCalificacion = (nota, estado) => {
    if (estado === 'En curso' || estado === 'Cancelado' || !nota || nota === '-') {
      return 'bg-slate-100 text-slate-500 border border-slate-200';
    }
    if (nota === 'A1') return 'bg-emerald-100 text-emerald-700 border border-emerald-200';
    if (nota === 'A2') return 'bg-sky-100 text-sky-700 border border-sky-200';
    if (nota === 'B1') return 'bg-amber-100 text-amber-700 border border-amber-200';
    return 'bg-red-100 text-red-700 border border-red-200';
  };
  const obtenerBadgeVariedad = variedad => {
    const valor = String(variedad || '').toLowerCase();
    if (valor === 'kordia') return 'bg-violet-50 text-violet-600 border border-violet-100';
    if (valor === 'lapins') return 'bg-pink-50 text-pink-700 border border-pink-100';
    if (valor === 'regina') return 'bg-emerald-50 text-emerald-700 border border-emerald-100';
    if (valor === 'santina') return 'bg-sky-50 text-sky-600 border border-sky-100';
    return 'bg-slate-100 text-slate-600 border border-slate-200';
  };
  const obtenerColorExportable = valor => {
    const numero = Number(String(valor ?? '').replace(',', '.'));
    if (!Number.isFinite(numero)) return { barra: 'bg-slate-300', texto: 'text-slate-600' };
    if (numero >= 90) return { barra: 'bg-emerald-600', texto: 'text-slate-900' };
    if (numero >= 80) return { barra: 'bg-sky-600', texto: 'text-slate-900' };
    if (numero >= 65) return { barra: 'bg-amber-600', texto: 'text-slate-900' };
    return { barra: 'bg-red-600', texto: 'text-slate-900' };
  };
  const construirPaginas = (actual, total) => {
    if (total <= 1) return [1];
    const paginas = new Set([1, total, actual, actual - 1, actual + 1, 2, total - 1]);
    return Array.from(paginas).filter(n => n >= 1 && n <= total).sort((a, b) => a - b)
      .reduce((acc, n) => {
        if (acc.length && n - acc[acc.length - 1] > 1) acc.push('...');
        acc.push(n);
        return acc;
      }, []);
  };
  const paginasVisibles = construirPaginas(paginaActual, totalPaginas);
  const colorExportableMovil = valor => {
    if (valor < 80) return 'bg-red-500';
    if (valor <= 85) return 'bg-amber-500';
    return 'bg-emerald-500';
  };
  const horaProcesoMovil = valor => {
    if (!valor) return '';
    const fecha = new Date(valor);
    if (Number.isNaN(fecha.getTime())) return '';
    return new Intl.DateTimeFormat('es-CL', {
      timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(fecha);
  };
  const hayFiltrosAvanzados = Boolean(filtroTemporada || filtroVariedad || filtroFecha || filtroCalificacion);
  const limpiarFiltrosMoviles = () => {
    setFiltroTemporada('');
    setFiltroVariedad('');
    setFiltroFecha('');
    setFiltroCalificacion('');
  };
  const cambiarPaginaMovil = pagina => {
    setPaginaActual(pagina);
    setMenuProcesoAbiertoId(null);
    setConfirmacionResumenMovilId(null);
    listaMovilRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  // ================= VISTA 1: LISTA PRINCIPAL =================
  if (vistaActual === 'lista') {
    return (
      <div
        className="w-full h-full bg-[#f8faff] md:bg-slate-50 p-0 md:p-6 xl:p-8 overflow-y-auto animate-fade-in font-sans relative"
        onClick={() => { setMenuProcesoAbiertoId(null); setConfirmacionResumenMovilId(null); }}
      >
        <style>{`
          @keyframes evapFilaEntrada { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }
          @keyframes evapBarraEntrada { from { transform: scaleX(0); } to { transform: scaleX(1); } }
          .evap-historial-fila { animation: evapFilaEntrada 350ms cubic-bezier(0.16, 1, 0.3, 1) both; }
          .evap-historial-barra { transform-origin: left center; animation: evapBarraEntrada 800ms cubic-bezier(0.16, 1, 0.3, 1) both; }
          .evap-historial-fila > td { transition: background-color 160ms ease, box-shadow 160ms ease; }
          .evap-historial-fila:hover > td { background-color: #fff0d8; }
          .evap-historial-fila:hover > td:first-child { box-shadow: inset 3px 0 0 #f59e0b; }
          @keyframes evapTarjetaMovil { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
          @keyframes evapBarraMovil { from { transform: scaleX(0); } to { transform: scaleX(1); } }
          @keyframes evapRadarMovil { 75%, 100% { transform: scale(2); opacity: 0; } }
          .evap-tarjeta-movil { animation: evapTarjetaMovil 400ms cubic-bezier(0.16, 1, 0.3, 1) both; }
          .evap-barra-movil { transform-origin: left center; animation: evapBarraMovil 800ms cubic-bezier(0.4, 0, 0.2, 1) both; }
          .evap-radar-movil { animation: evapRadarMovil 1.5s cubic-bezier(0, 0, 0.2, 1) infinite; }
          @media (prefers-reduced-motion: reduce) {
            .evap-historial-fila, .evap-historial-barra, .evap-tarjeta-movil, .evap-barra-movil, .evap-radar-movil { animation: none !important; transition: none !important; }
          }
        `}</style>
        {/* Vista móvil: independiente del diseño de escritorio, comparte sus datos y acciones. */}
        <div className="md:hidden mx-auto max-w-md min-h-full pb-8" style={{ fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" }} onClick={(e) => { e.stopPropagation(); setMenuProcesoAbiertoId(null); setConfirmacionResumenMovilId(null); }}>
          <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-[#f8faff]/95 px-4 py-4 backdrop-blur-md">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onAbrirMenu?.(); }}
                aria-label="Abrir menú lateral"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 shadow-sm transition-all hover:bg-slate-50 active:scale-95"
              >
                <Menu className="h-[18px] w-[18px]" />
              </button>
              <h1 className="min-w-0 flex-1 truncate text-[20px] font-extrabold tracking-tight text-slate-900">Historial de procesos</h1>
            </div>
          </header>

          <div className="space-y-3 px-4 pt-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={busquedaMovil}
                onChange={e => setBusquedaMovil(e.target.value)}
                placeholder="Buscar N° proceso, huerto o productor..."
                aria-label="Buscar procesos"
                className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-10 text-[13px] font-medium text-slate-800 shadow-sm outline-none transition-all placeholder:text-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
              />
              {busquedaMovil && (
                <button
                  type="button"
                  onClick={() => setBusquedaMovil('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 active:scale-95"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex items-center justify-start">
              <button
                type="button"
                onClick={() => { setMostrarFiltrosAvanzados(v => !v); setMenuProcesoAbiertoId(null); setConfirmacionResumenMovilId(null); }}
                aria-expanded={mostrarFiltrosAvanzados}
                className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-[12px] font-semibold shadow-sm transition-all active:scale-95 ${mostrarFiltrosAvanzados ? 'border-amber-300 bg-amber-50 text-amber-800' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
              >
                <Filter className="h-3.5 w-3.5 text-slate-500" />
                Filtros
                <span className={`h-2 w-2 rounded-full ${hayFiltrosAvanzados ? 'bg-amber-500 animate-pulse' : 'bg-amber-500'}`}></span>
              </button>
            </div>

            {mostrarFiltrosAvanzados && (
              <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-xs font-bold text-slate-800">Filtrar historial</h2>
                  <button type="button" onClick={limpiarFiltrosMoviles} disabled={!hayFiltrosAvanzados} className="text-[11px] font-semibold text-amber-700 disabled:opacity-40">Limpiar filtros</button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="col-span-2 text-[11px] font-semibold text-slate-500">
                    Temporada
                    <select value={filtroTemporada} onChange={e => setFiltroTemporada(e.target.value)} className="mt-1 block h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 outline-none focus:border-amber-500">
                      <option value="">Todas las temporadas</option>
                      {temporadasDisponibles.map(anio => <option key={anio} value={anio}>Temporada {anio}</option>)}
                    </select>
                  </label>
                  <label className="text-[11px] font-semibold text-slate-500">
                    Variedad
                    <select value={filtroVariedad} onChange={e => setFiltroVariedad(e.target.value)} className="mt-1 block h-10 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800 outline-none focus:border-amber-500">
                      <option value="">Todas</option>
                      {variedades.map((v, i) => <option key={v.id || i} value={v.nombre || v}>{v.nombre || v}</option>)}
                    </select>
                  </label>
                  <label className="text-[11px] font-semibold text-slate-500">
                    Calificación
                    <select value={filtroCalificacion} onChange={e => setFiltroCalificacion(e.target.value)} className="mt-1 block h-10 w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-800 outline-none focus:border-amber-500">
                      <option value="">Todas</option>
                      {['A1','A2','A3','B1','B2','B3','C1','C2','C3'].map(nota => <option key={nota} value={nota}>{nota}</option>)}
                    </select>
                  </label>
                  <label className="col-span-2 text-[11px] font-semibold text-slate-500">
                    Fecha de proceso
                    <input type="date" value={filtroFecha} onChange={e => setFiltroFecha(e.target.value)} className="mt-1 block h-10 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-800 outline-none focus:border-amber-500" />
                  </label>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400"></span>
                <span className="truncate">{filtrados.length} procesos registrados</span>
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={cargarDatos}
                  disabled={cargando}
                  className="group inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[12px] font-semibold text-slate-700 shadow-sm transition-all hover:border-amber-300 hover:bg-amber-50 active:scale-95 disabled:cursor-wait disabled:opacity-60"
                  aria-label="Actualizar historial"
                >
                  <RefreshCw className={`h-3.5 w-3.5 text-amber-400 transition-transform duration-500 ${cargando ? 'animate-spin' : 'group-hover:rotate-180'}`} />
                  {cargando ? 'Cargando' : 'Actualizar'}
                  {!cargando && <span className="h-1.5 w-1.5 rounded-full bg-amber-400"></span>}
                </button>
                {esAdministrador && (
                  <button
                    type="button"
                    onClick={exportarHistorialCompletoExcel}
                    disabled={exportandoExcel}
                    aria-label="Exportar historial completo a Excel"
                    title="Exportar todos los procesos de la planta a Excel"
                    className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-sm transition-all hover:bg-slate-50 active:scale-95 disabled:cursor-wait disabled:opacity-60"
                  >
                    {exportandoExcel ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                  </button>
                )}
              </div>
            </div>

            <p className="text-[10px] text-slate-500">Calificación con parámetros vigentes</p>
            {errorEstadoSincronizacion && (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{errorEstadoSincronizacion}</p>
            )}
          </div>

          <main ref={listaMovilRef} className="scroll-mt-[72px] space-y-2.5 px-4 pt-3">
            {cargando && procesos.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white px-4 py-9 text-center text-xs font-medium text-slate-500">Sincronizando procesos con PostgreSQL...</div>
            ) : procesosPaginados.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white px-4 py-9 text-center text-xs font-medium text-slate-500">No se encontraron procesos con esos filtros.</div>
            ) : procesosPaginados.map((proc, index) => {
              const id = proc.id || proc._id;
              const metricas = calcularMetricas(proc);
              const isEnCurso = metricas.estado === 'En curso';
              const isCancelado = metricas.estado === 'Cancelado';
              const notaVisible = isCancelado ? '—' : metricas.nota;
              const fechaData = obtenerFechaProceso(proc);
              const badgeNota = obtenerBadgeCalificacion(notaVisible, isEnCurso ? 'Aprobado' : metricas.estado);
              const badgeVariedad = obtenerBadgeVariedad(proc.variedad);
              const hora = horaProcesoMovil(proc.horaInicio || proc.created_at || proc.createdAt);
              const menuAbierto = menuProcesoAbiertoId === id;
              const confirmarAbierto = confirmacionResumenMovilId === id;
              return (
                <article
                  key={`movil-${paginaActual}-${id || proc.numProceso}`}
                  className={`evap-tarjeta-movil relative rounded-[14px] border p-2.5 shadow-sm transition-colors duration-200 ${isEnCurso ? 'border-emerald-300 bg-emerald-50/80' : 'border-slate-200 bg-white'} ${menuAbierto || confirmarAbierto ? 'z-40' : 'z-0'}`}
                  style={{ animationDelay: `${index * 35}ms` }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[13px] font-extrabold leading-5 text-slate-900">Proceso N°: {proc.numProceso}</span>
                        {isCancelado && <span className="rounded-md border border-red-200 bg-red-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-red-700">Cancelado</span>}
                        {!isEnCurso && !isCancelado && <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500">{fechaData.texto}</span>}
                      </div>
                      {isEnCurso && (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-200 bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-emerald-800">
                            <span className="relative flex h-2 w-2">
                              <span className="evap-radar-movil absolute inset-0 rounded-full bg-emerald-500/80"></span>
                              <span className="relative h-2 w-2 rounded-full bg-emerald-600"></span>
                            </span>
                            Inspección en curso
                          </span>
                          <span className="rounded-md bg-white/60 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">{fechaData.texto}</span>
                        </div>
                      )}
                      {isCancelado && <span className="mt-1 block text-[10px] font-medium text-slate-400">{fechaData.texto}</span>}
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {hora && <span className="text-[10px] font-medium text-slate-400">{hora} hrs</span>}
                      <div className="relative">
                        <button
                          type="button"
                          aria-label={`Acciones del proceso ${proc.numProceso}`}
                          aria-expanded={menuAbierto}
                          onClick={(e) => { e.stopPropagation(); setMenuProcesoAbiertoId(menuAbierto ? null : id); setConfirmacionResumenMovilId(null); }}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 active:scale-95"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>
                        {menuAbierto && (
                          <div className="absolute right-0 top-8 z-50 w-56 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white text-left shadow-xl" onClick={e => e.stopPropagation()}>
                            {puedeEditar && (
                              <button type="button" disabled={isEnCurso} onClick={() => abrirEdicionProceso(proc)} className="flex w-full items-center gap-2.5 px-3 py-3 text-[12px] font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">
                                <Edit3 className="h-4 w-4 text-blue-600" /> Editar proceso {isEnCurso ? '(En curso)' : ''}
                              </button>
                            )}
                            {puedeRetomar && onRetomarProceso && !isEnCurso && (
                              <button type="button" onClick={() => solicitarRetomarProceso(proc)} className="flex w-full items-center gap-2.5 px-3 py-3 text-[12px] font-semibold text-emerald-700 hover:bg-emerald-50">
                                <RefreshCw className="h-4 w-4" /> Retomar proceso
                              </button>
                            )}
                            <button type="button" disabled={isEnCurso || generandoReporteId !== null} onClick={() => { setMenuProcesoAbiertoId(null); descargarPDF(id); }} className="flex w-full items-center gap-2.5 px-3 py-3 text-[12px] font-semibold text-slate-700 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-40">
                              <Download className="h-4 w-4 text-emerald-600" /> {generandoReporteId === id ? 'Preparando PDF...' : 'Guardar o compartir PDF'}
                            </button>
                            {puedeEliminar && (
                              <button type="button" disabled={isEnCurso} onClick={() => solicitarEliminarProceso(proc)} className="flex w-full items-center gap-2.5 px-3 py-3 text-[12px] font-semibold text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40">
                                <Trash2 className="h-4 w-4" /> Eliminar proceso {isEnCurso ? '(En curso)' : ''}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className={`mt-2 flex items-center justify-between gap-2 border-t pt-2 ${isEnCurso ? 'border-emerald-200/80' : 'border-slate-100'}`}>
                    <div className="min-w-0 flex-1">
                      <span className="block text-[9px] font-bold uppercase tracking-wider text-slate-400">Huerto / Productor</span>
                      <p className="truncate text-[13px] font-extrabold uppercase leading-5 text-slate-900" title={proc.huerto || proc.productor || '-'}>{proc.huerto || proc.productor || '-'}</p>
                      <p className="truncate text-[11px] font-medium text-slate-500" title={proc.exportadora || 'Sin exportadora'}>Exportadora {proc.exportadora || '—'}</p>
                    </div>
                    <div className="flex max-w-[47%] shrink-0 flex-wrap items-center justify-end gap-1.5">
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${badgeNota}`}>{notaVisible}</span>
                      <span className={`max-w-[92px] truncate rounded-full px-2 py-0.5 text-[11px] font-semibold ${badgeVariedad}`}>{proc.variedad || '-'}</span>
                    </div>
                  </div>

                  <div className={`mt-2 flex items-center gap-3 border-t pt-2 ${isEnCurso ? 'border-emerald-200/80' : 'border-slate-100'}`}>
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex items-baseline justify-between gap-2">
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Exportable</span>
                        <span className="text-[12px] font-extrabold text-slate-900">{metricas.pExp}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                        <div className={`evap-barra-movil h-full rounded-full ${colorExportableMovil(metricas.pExpNum)}`} style={{ width: `${Math.max(0, Math.min(100, metricas.pExpNum || 0))}%`, animationDelay: `${index * 35 + 120}ms` }}></div>
                      </div>
                    </div>
                    <div className="min-w-[40px] text-center">
                      <span className="block text-[9px] font-semibold uppercase tracking-wide text-slate-400">Cajas</span>
                      <span className="block text-[14px] font-bold leading-5 text-slate-900">{Array.isArray(proc.cajas) ? proc.cajas.length : 0}</span>
                    </div>
                    <div className="relative shrink-0">
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setConfirmacionResumenMovilId(confirmarAbierto ? null : id); setMenuProcesoAbiertoId(null); }}
                        aria-label={`Ver informe resumen del proceso ${proc.numProceso}`}
                        aria-expanded={confirmarAbierto}
                        disabled={cargandoVistaPreviaId === id}
                        className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#2563EB] text-white shadow-sm transition-all hover:bg-[#1D4ED8] active:scale-95 disabled:cursor-wait disabled:opacity-60"
                      >
                        {cargandoVistaPreviaId === id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
                      </button>
                      {confirmarAbierto && (
                        <div
                          role="dialog"
                          aria-label={`Confirmar vista previa del proceso ${proc.numProceso}`}
                          className="absolute bottom-[46px] right-0 z-50 w-[240px] max-w-[calc(100vw-40px)] rounded-2xl border border-slate-200 bg-white p-3.5 text-left text-[12px] text-slate-700 shadow-[0_10px_30px_rgba(15,23,42,0.14)]"
                          onClick={e => e.stopPropagation()}
                        >
                          <div className="flex items-start gap-2">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-[#EA580C]">
                              <Eye className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-[12px] font-bold leading-4 text-slate-800">
                                {isEnCurso ? 'Informe no disponible' : 'Ver resumen de inspección'}
                              </p>
                              <p className="mt-1 text-[11px] leading-4 text-slate-500">
                                {isEnCurso ? 'Disponible cuando termine la inspección.' : '¿Deseas abrir el informe del proceso?'}
                              </p>
                            </div>
                          </div>
                          <div className="mt-3 flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmacionResumenMovilId(null)}
                              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                            >
                              Cerrar
                            </button>
                            {!isEnCurso && (
                              <button
                                type="button"
                                onClick={() => { setConfirmacionResumenMovilId(null); abrirVistaPrevia(id); }}
                                className="rounded-lg bg-[#EA580C] px-3 py-2 text-[11px] font-bold text-white shadow-sm transition-colors hover:bg-[#C2410C]"
                              >
                                Ver informe
                              </button>
                            )}
                          </div>
                          <span className="pointer-events-none absolute -bottom-[5px] right-3 h-2.5 w-2.5 rotate-45 border-b border-r border-slate-200 bg-white" />
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </main>

          <footer className="space-y-2 px-4 pt-4">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
              <span className="min-w-0 text-[11px] font-medium text-slate-500">
                Mostrando {filtrados.length ? (paginaActual - 1) * procesosPorPagina + 1 : 0}-{Math.min(paginaActual * procesosPorPagina, filtrados.length)} de {filtrados.length}
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                <button type="button" onClick={() => cambiarPaginaMovil(Math.max(1, paginaActual - 1))} disabled={paginaActual === 1} aria-label="Página anterior" className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700 transition-all hover:bg-slate-200 active:scale-95 disabled:cursor-not-allowed disabled:text-slate-300">
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500 text-xs font-bold text-white shadow-sm" aria-label={`Página ${paginaActual} de ${totalPaginas}`}>{paginaActual}</span>
                <button type="button" onClick={() => cambiarPaginaMovil(Math.min(totalPaginas, paginaActual + 1))} disabled={paginaActual === totalPaginas} aria-label="Página siguiente" className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700 transition-all hover:bg-slate-200 active:scale-95 disabled:cursor-not-allowed disabled:text-slate-300">
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
            <p className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-500">
              <span className={`h-2 w-2 rounded-full ${errorEstadoSincronizacion ? 'bg-red-500' : cargando ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}`}></span>
              {horaUltimaSincronizacion ? `Última sincronización: ${horaUltimaSincronizacion} hrs` : 'Esperando sincronización'}
            </p>
          </footer>
        </div>
        <div className="hidden md:flex max-w-7xl mx-auto flex-col gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 md:p-7 flex flex-col gap-5">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0">
                <div className="flex items-center gap-3 flex-wrap">
                  <div className="w-1.5 h-8 rounded-full bg-amber-500 shrink-0"></div>
                  <h1 className="text-2xl md:text-[26px] font-extrabold tracking-tight text-slate-900">Historial de procesos finalizados</h1>
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold border ${errorEstadoSincronizacion ? 'bg-red-50 text-red-700 border-red-200' : cargando ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-emerald-100 text-emerald-700 border-emerald-200'}`}>
                    <span className={`w-2 h-2 rounded-full ${errorEstadoSincronizacion ? 'bg-red-500' : cargando ? 'bg-amber-500 animate-pulse' : 'bg-emerald-500'}`}></span>
                    {estadoSincronizacionTexto}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-500">Módulo de gestión y revisión de procesos sincronizados</p>
                <p className="mt-1 text-xs text-slate-500">Calificación con parámetros vigentes</p>
                {errorEstadoSincronizacion && <p role="alert" className="mt-2 text-xs text-red-700">{errorEstadoSincronizacion}</p>}
              </div>
              <div className="flex flex-wrap items-center gap-3 lg:justify-end">
                {esAdministrador && (
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); exportarHistorialCompletoExcel(); }}
                    disabled={exportandoExcel}
                    className="group inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-sm transition-all hover:-translate-y-[1px] hover:border-slate-300 hover:bg-slate-50 active:scale-[0.97] disabled:cursor-wait disabled:opacity-60"
                  >
                    {exportandoExcel ? <Loader2 className="w-4 h-4 animate-spin text-emerald-600" /> : <Download className="w-4 h-4 text-emerald-600 transition-transform duration-300 group-hover:translate-y-0.5" />}
                    {exportandoExcel ? 'Generando Excel...' : 'Exportar Planilla'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); cargarDatos(); }}
                  disabled={cargando}
                  className="group inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition-all duration-200 hover:-translate-y-[1px] hover:bg-slate-800 hover:shadow-md active:scale-[0.96] disabled:cursor-wait disabled:opacity-70"
                >
                  <RefreshCw className={`w-4 h-4 text-amber-400 transition-transform duration-500 ${cargando ? 'animate-spin' : 'group-hover:rotate-180'}`} />
                  {cargando ? 'Sincronizando...' : 'Sincronizar ahora'}
                </button>
              </div>
            </div>
            <div className="flex flex-col xl:flex-row xl:items-center gap-3">
              <div className="relative xl:w-64 shrink-0">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Buscar N° proceso..."
                  value={filtroNumProceso}
                  onChange={(e) => setFiltroNumProceso(e.target.value)}
                  className="w-full h-11 rounded-xl border border-slate-200 bg-white pl-11 pr-4 text-sm text-slate-800 outline-none transition-all placeholder:text-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                />
              </div>
              <div className="relative flex-1 min-w-[240px]">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input
                  type="text"
                  placeholder="Buscar Huerto, CSG o Productor..."
                  value={filtroCsgHuerto}
                  onChange={(e) => setFiltroCsgHuerto(e.target.value)}
                  className="w-full h-11 rounded-xl border border-slate-200 bg-white pl-11 pr-4 text-sm text-slate-800 outline-none transition-all placeholder:text-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
                />
              </div>
              <select
                value={filtroTemporada}
                onChange={e => setFiltroTemporada(e.target.value)}
                aria-label="Filtrar por año de temporada"
                className="h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 outline-none transition-all focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20"
              >
                <option value="">Todas las temporadas</option>
                {temporadasDisponibles.map(anio => <option key={anio} value={anio}>Temporada {anio}</option>)}
              </select>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setMostrarFiltrosAvanzados(!mostrarFiltrosAvanzados); }}
                className={`inline-flex h-11 items-center justify-center gap-2 rounded-xl border px-4 text-sm font-medium transition-all ${mostrarFiltrosAvanzados ? 'border-amber-500 bg-amber-50 text-amber-700' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
              >
                <Filter className="w-4 h-4" />
                Filtros
                {(filtroVariedad || filtroFecha || filtroCalificacion) && <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse"></span>}
              </button>
            </div>
            {mostrarFiltrosAvanzados && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 animate-fade-in">
                <div>
                  <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">Variedad</label>
                  <select value={filtroVariedad} onChange={e => setFiltroVariedad(e.target.value)} className="w-full h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20">
                    <option value="">Todas las variedades</option>
                    {variedades.map((v, i) => <option key={v.id || i} value={v.nombre || v}>{v.nombre || v}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">Fecha de proceso</label>
                  <input type="date" value={filtroFecha} onChange={e => setFiltroFecha(e.target.value)} className="w-full h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20" />
                </div>
                <div>
                  <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-slate-500">Calificación</label>
                  <select value={filtroCalificacion} onChange={e => setFiltroCalificacion(e.target.value)} className="w-full h-11 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/20">
                    <option value="">Todas las calificaciones</option>
                    {['A1','A2','A3','B1','B2','B3','C1','C2','C3'].map(nota => <option key={nota} value={nota}>{nota}</option>)}
                  </select>
                </div>
              </div>
            )}
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full min-w-[1280px] border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80">
                    {['RESUMEN','FECHA','N° PROCESO','HUERTO','EXPORTADORA','CALIFICACIÓN','VARIEDAD','% EXPORTABLE','CAJAS','ACCIONES'].map((item) => (
                      <th key={item} className="px-4 py-3.5 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        {item}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="text-sm text-slate-700">
                  {cargando ? (
                    <tr>
                      <td colSpan="10" className="py-14 text-center text-sm font-medium text-slate-400">Sincronizando procesos con PostgreSQL...</td>
                    </tr>
                  ) : procesosPaginados.length === 0 ? (
                    <tr>
                      <td colSpan="10" className="py-14 text-center text-sm font-medium text-slate-400">No se encontraron procesos registrados con esos filtros.</td>
                    </tr>
                  ) : (
                    <>
                      {procesosPaginados.map((proc, index) => {
                        const metricas = calcularMetricas(proc);
                        const isSelected = procesoSeleccionado?.id === proc.id;
                        const fechaData = obtenerFechaProceso(proc);
                        const isEnCurso = metricas.estado === 'En curso';
                        const isCancelado = metricas.estado === 'Cancelado';
                        const badgeNota = obtenerBadgeCalificacion(metricas.nota, metricas.estado);
                        const badgeVariedad = obtenerBadgeVariedad(proc.variedad);
                        const colorExp = obtenerColorExportable(metricas.pExpNum);
                        const resumenNota = isEnCurso || isCancelado ? '—' : metricas.nota;
                        return (
                          <tr
                            key={`${paginaActual}-${proc.id || proc.numProceso}`}
                            onClick={() => setProcesoSeleccionado(proc)}
                            className={`evap-historial-fila group border-b border-slate-100 transition-colors duration-150 ${isSelected ? 'bg-amber-50/50' : 'bg-white'}`}
                            style={{ animationDelay: `${index * 40}ms` }}
                          >
                            <td className="px-4 py-3 text-center align-middle">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!isEnCurso) abrirVistaPrevia(proc.id);
                                }}
                                disabled={cargandoVistaPreviaId === proc.id || isEnCurso}
                                className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-all ${isEnCurso ? 'cursor-not-allowed border-slate-200 bg-slate-50 text-slate-300' : 'border-slate-200 bg-white text-slate-400 hover:scale-[1.08] hover:bg-slate-100 hover:text-slate-700'}`}
                                title={isEnCurso ? 'No disponible (En curso)' : 'Ver resumen'}
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                            </td>
                            <td className="px-4 py-3 text-center align-middle">
                              <span className="inline-flex rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">
                                {fechaData.texto}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-center align-middle">
                              <div className="flex flex-col items-center gap-1">
                                <span className="text-[15px] font-bold text-slate-900">{proc.numProceso}</span>
                                {isCancelado && (
                                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-600">Cancelado</span>
                                )}
                                {isEnCurso && (
                                  <span className="inline-flex items-center gap-1 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-blue-700">
                                    <span className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-pulse"></span>
                                    En curso
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-center align-middle">
                              <span className="text-[13px] font-bold uppercase tracking-tight text-slate-900">{proc.huerto || proc.productor || '-'}</span>
                            </td>
                            <td className="px-4 py-3 text-center align-middle">
                              <span className="text-[12px] font-semibold uppercase text-slate-700">{proc.exportadora || '-'}</span>
                            </td>
                            <td className="px-4 py-3 text-center align-middle">
                              <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${badgeNota}`}>
                                {resumenNota}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-center align-middle">
                              <span className={`inline-flex rounded-full px-3 py-1 text-xs font-medium ${badgeVariedad}`}>
                                {proc.variedad || '-'}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-center align-middle">
                              <div className="mx-auto flex w-20 flex-col items-center">
                                <span className={`text-[13px] font-bold ${colorExp.texto}`}>{metricas.pExp}%</span>
                                <div className="mt-1.5 h-1.5 w-20 overflow-hidden rounded-full bg-slate-100">
                                  <div className={`evap-historial-barra h-full rounded-full ${colorExp.barra}`} style={{ width: `${Math.max(0, Math.min(100, metricas.pExpNum || 0))}%`, animationDelay: `${index * 40 + 120}ms` }}></div>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-center align-middle text-sm font-medium text-slate-900">
                              {proc.cajas ? proc.cajas.length : 0}
                            </td>
                            <td className="relative px-4 py-3 text-center align-middle">
                              <button type="button" onClick={(e) => alternarMenuEscritorio(e, proc.id)} aria-haspopup="menu" aria-expanded={menuProcesoAbiertoId === proc.id} className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600" title="Opciones del proceso">
                                <MoreVertical className="w-4 h-4" />
                              </button>
                              {menuProcesoAbiertoId === proc.id && menuEscritorioPosicion && typeof document !== 'undefined' && createPortal(
                                <div
                                  ref={menuEscritorioRef}
                                  role="menu"
                                  aria-label={`Acciones del proceso ${proc.numProceso}`}
                                  className="fixed z-[200] flex w-64 flex-col overflow-y-auto rounded-2xl border border-slate-200 bg-white text-left shadow-2xl divide-y divide-slate-100"
                                  style={{ top: menuEscritorioPosicion.top, left: menuEscritorioPosicion.left, maxHeight: 'calc(100dvh - 20px)' }}
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  {puedeEditar && (
                                    <button
                                      onClick={() => !isEnCurso && abrirEdicionProceso(proc)}
                                      disabled={isEnCurso}
                                      className={`flex w-full items-center gap-3 px-4 py-3.5 text-xs font-bold transition-colors ${isEnCurso ? 'cursor-not-allowed bg-slate-50 opacity-50' : 'text-slate-700 hover:bg-slate-50'}`}
                                    >
                                      <Edit3 className={`w-4 h-4 ${isEnCurso ? 'text-slate-400' : 'text-blue-600'}`} />
                                      <div className="flex flex-col text-left">
                                        <span className={isEnCurso ? 'text-slate-500' : ''}>Editar proceso</span>
                                        {isEnCurso && <span className="mt-0.5 text-[9px] font-bold uppercase text-rose-600">Bloqueado (En curso)</span>}
                                      </div>
                                    </button>
                                  )}
                                  {puedeRetomar && onRetomarProceso && !isEnCurso && (
                                    <button type="button" onClick={() => solicitarRetomarProceso(proc)} className="flex w-full items-center gap-3 px-4 py-3.5 text-xs font-bold text-emerald-700 transition-colors hover:bg-emerald-50">
                                      <RefreshCw className="w-4 h-4" /> Retomar proceso
                                    </button>
                                  )}
                                  <button
                                    onClick={() => !isEnCurso && descargarPDF(proc.id)}
                                    disabled={generandoReporteId !== null || isEnCurso}
                                    className={`flex w-full items-center gap-3 px-4 py-3.5 text-xs font-bold transition-colors ${isEnCurso ? 'cursor-not-allowed bg-slate-50 opacity-50' : 'text-slate-700 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-50'}`}
                                  >
                                    <Download className={`w-4 h-4 ${isEnCurso ? 'text-slate-400' : 'text-emerald-600'}`} />
                                    <div className="flex flex-col text-left">
                                      <span className={isEnCurso ? 'text-slate-500' : ''}>{generandoReporteId === proc.id ? 'Preparando PDF...' : 'Guardar o compartir PDF'}</span>
                                      {isEnCurso && <span className="mt-0.5 text-[9px] font-bold uppercase text-rose-600">Cerrar para descargar</span>}
                                    </div>
                                  </button>
                                  {puedeEliminar && (
                                    <button
                                      onClick={() => !isEnCurso && solicitarEliminarProceso(proc)}
                                      disabled={isEnCurso}
                                      className={`flex w-full items-center gap-3 px-4 py-3.5 text-xs font-bold transition-colors ${isEnCurso ? 'cursor-not-allowed bg-slate-50 opacity-50' : 'text-red-600 hover:bg-red-50'}`}
                                    >
                                      <Trash2 className={`w-4 h-4 ${isEnCurso ? 'text-slate-400' : 'text-red-600'}`} />
                                      <div className="flex flex-col text-left">
                                        <span className={isEnCurso ? 'text-slate-500' : ''}>Eliminar proceso</span>
                                        {isEnCurso && <span className="mt-0.5 text-[9px] font-bold uppercase text-rose-600">Bloqueado (En curso)</span>}
                                      </div>
                                    </button>
                                  )}
                                </div>,
                                document.body
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {Array.from({ length: filasVaciasPagina }).map((_, index) => (
                        <tr key={`fila-vacia-${paginaActual}-${index}`} aria-hidden="true" className="h-[60px] bg-white pointer-events-none select-none border-b border-slate-100 last:border-b-0">
                          <td colSpan="10" className="px-4 py-0">&nbsp;</td>
                        </tr>
                      ))}
                    </>
                  )}
                </tbody>
              </table>
            </div>
            <div className="flex flex-col gap-4 border-t border-slate-200 bg-white px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-col gap-2 text-xs text-slate-500 sm:flex-row sm:items-center sm:gap-4">
                <div className="flex items-center gap-2">
                  <span>Mostrar</span>
                  <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 shadow-sm">
                    15 por página
                  </div>
                </div>
                <span>Mostrando {filtrados.length === 0 ? 0 : (paginaActual - 1) * procesosPorPagina + 1} a {Math.min(paginaActual * procesosPorPagina, filtrados.length)} de {filtrados.length} procesos registrados</span>
              </div>
              <div className="flex flex-wrap items-center gap-2 lg:justify-end">
                <button onClick={() => setPaginaActual(p => Math.max(1, p - 1))} disabled={paginaActual === 1} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 transition-all hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">
                  Anterior
                </button>
                {paginasVisibles.map((pagina, index) => pagina === '...' ? (
                  <span key={`dots-${index}`} className="px-1 text-slate-400">...</span>
                ) : (
                  <button
                    key={pagina}
                    onClick={() => setPaginaActual(pagina)}
                    className={`min-w-[36px] rounded-lg px-3 py-2 text-xs font-bold transition-all active:scale-95 ${paginaActual === pagina ? 'bg-amber-500 text-white shadow-sm' : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
                  >
                    {pagina}
                  </button>
                ))}
                <button onClick={() => setPaginaActual(p => Math.min(totalPaginas, p + 1))} disabled={paginaActual === totalPaginas} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 transition-all hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40">
                  Siguiente
                </button>
              </div>
            </div>
            <div className="border-t border-slate-100 bg-slate-50/70 px-5 py-3 text-xs text-slate-500">
              <span className="inline-flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></span>
                {horaUltimaSincronizacion ? `Última sincronización: ${horaUltimaSincronizacion} hrs (Chile)` : 'Sin sincronización reciente'}
              </span>
            </div>
          </div>
        </div>
        {procesoARetomar && puedeRetomar && createPortal(
          <div className="fixed inset-0 z-[500] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm" style={{ height: '100dvh' }} onClick={e => e.stopPropagation()}>
            <div role="dialog" aria-modal="true" aria-labelledby="evap-retomar-titulo" className="w-full max-w-md max-h-full overflow-y-auto rounded-[2rem] border border-slate-200 bg-white p-5 shadow-2xl sm:p-7">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-100 bg-emerald-50 text-emerald-700"><RefreshCw className="h-6 w-6" /></div>
              <h3 id="evap-retomar-titulo" className="text-lg font-black text-slate-900">Retomar proceso N° {procesoARetomar.numProceso}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">La inspección volverá a estar En curso y se activará el Dashboard en vivo. Se conservarán las cajas guardadas, los defectos, las fotografías y la categoría.</p>
              <p className="mt-3 rounded-xl border border-amber-100 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">No puede existir otro proceso activo en esta planta. Cierra las pestañas antiguas de esta inspección. Se descartará cualquier borrador local anterior de este proceso en este dispositivo; las cajas guardadas se mantienen.</p>
              {errorRetomar && <p role="alert" className="mt-3 rounded-xl border border-rose-100 bg-rose-50 p-3 text-xs leading-relaxed text-rose-700">{errorRetomar}</p>}
              <div className="mt-5 grid grid-cols-2 gap-2">
                <button type="button" disabled={retomando} onClick={() => { setProcesoARetomar(null); setErrorRetomar(''); }} className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50">Cancelar</button>
                <button type="button" disabled={retomando} onClick={ejecutarRetomarProceso} className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#E96008] px-3 py-2 text-xs font-bold text-white disabled:opacity-60">{retomando ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} {retomando ? 'Retomando...' : 'Retomar inspección'}</button>
              </div>
            </div>
          </div>, document.body
        )}
        {/* MODAL ELIMINAR Y VISTA PREVIA */}
        {procesoAEliminar && puedeEliminar && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
            <div className="bg-white rounded-[2rem] shadow-2xl w-full max-w-md p-6 md:p-8 border border-red-100 flex flex-col items-center text-center">
              <div className="w-16 h-16 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mb-4 border border-red-100 shadow-sm"><AlertTriangle className="w-8 h-8" /></div>
              <h3 className="text-xl font-black text-slate-800 mb-2">Eliminar Inspección</h3>
              <p className="text-slate-600 text-sm mb-6 leading-relaxed">¿Estás seguro de eliminar el proceso N° <span className="font-black text-slate-900">{procesoAEliminar.numProceso}</span>? Esta acción eliminará permanentemente toda su inspeccion.</p>
              <div className="flex gap-3 w-full">
                <button onClick={() => setProcesoAEliminar(null)} className="flex-1 py-3 px-4 rounded-full border border-slate-200 text-slate-700 font-bold hover:bg-slate-50 transition-colors text-sm">Cancelar</button>
                <button onClick={ejecutarEliminacionProceso} className="flex-1 py-3 px-4 rounded-full bg-red-600 hover:bg-red-700 text-white font-bold shadow-md transition-colors text-sm flex items-center justify-center gap-2"><Trash2 className="w-4 h-4" /> Sí, eliminar</button>
              </div>
            </div>
          </div>
        )}
        {datosVistaPrevia && (
          <VisorInformeProceso
            datos={datosVistaPrevia}
            parametros={datosVistaPrevia.parametrosInforme}
            onCerrar={() => setDatosVistaPrevia(null)}
            onPrepararPdf={() => descargarPDF(datosVistaPrevia.id || datosVistaPrevia._id)}
            generandoPdf={generandoReporteId !== null}
          />
        )}
        {panelPdf && (
          <DialogoPdfInforme
            documento={panelPdf}
            onCerrar={cerrarPanelPdf}
            onCompartir={compartirPDF}
            onReintentar={() => descargarPDF(panelPdf.procesoId)}
            onValidarEnlace={validarAccionPdf}
            compartiendo={compartiendoPdf}
            mensaje={mensajePdf}
            desactualizado={panelPdf.estado === 'listo' && !pdfTieneParametrosVigentes(panelPdf)}
          />
        )}
        {/* El render de captura queda fuera de ancestros con transform/overflow. */}
        {datosReporte && createPortal(
          <div aria-hidden="true" style={{ position: 'fixed', top: 0, left: '-10000px', width: 816, height: 1056, zIndex: -1000, pointerEvents: 'none' }}>
            <PlantillaInforme ref={reporteRef} datos={datosReporte} parametros={datosReporte.parametrosInforme} usarParametrosVigentes modoPdf />
          </div>,
          document.body,
        )}
      </div>
    );
  }
  // ================= VISTA 2: EDICIÓN COMPLETA =================
  const metricasLive = calcularMetricas(procesoEnEdicion);
  const catalogoEdicion = obtenerCatalogoProceso(procesoEnEdicion);
  const nombresCalidadEdicion = catalogoEdicion.nombresCalidad;
  const nombresCondicionEdicion = catalogoEdicion.nombresCondicion;
  const listaCajasEnEdicion = Array.isArray(procesoEnEdicion?.cajas) ? procesoEnEdicion.cajas : [];
  const cajaEditandoModal = cajaIndexEditandoModal !== null ? listaCajasEnEdicion[cajaIndexEditandoModal] : null;
  return (
    <div className="w-full h-full bg-[#F4F7FA] overflow-y-auto custom-scrollbar animate-fade-in relative pb-28">
      <div className="max-w-[1600px] mx-auto flex flex-col gap-5 py-6 px-4 md:px-8 font-sans w-full">
        <div className="flex items-center justify-between w-full">
          <div className="flex items-center gap-4">
            <button onClick={cerrarEdicion} className="p-2.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-full transition-colors shadow-sm"><ArrowLeft className="w-5 h-5" /></button>
            <div>
              <h1 className="text-xl md:text-2xl font-black text-slate-900">Editando Proceso N° #{procesoEnEdicion?.numProceso || '-'}</h1>
              <p className="text-xs text-slate-500 font-medium">Modifica los datos del proceso y gestiona la lista de cajas inspeccionadas</p>
              <p className="mt-1 text-[11px] text-slate-500">Calificación con parámetros vigentes</p>
              {errorParametrosActuales && <p role="alert" className="mt-1 text-xs text-red-700">{errorParametrosActuales}</p>}
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button onClick={cerrarEdicion} className="px-5 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold rounded-full text-xs transition-colors hidden md:block">Cancelar</button>
            <button onClick={guardarCambiosProceso} disabled={guardandoCategoria} className="px-6 py-2.5 bg-[#00A859] hover:bg-[#008f4c] text-white font-bold rounded-full text-xs shadow-md transition-all flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"><Save className="w-4 h-4" /> <span className="hidden sm:inline">Guardar Todo el Proceso</span></button>
          </div>
        </div>
        {/* SECCIÓN 1: DATOS GENERALES DEL PROCESO */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <h2 className="text-sm font-extrabold text-slate-800 uppercase tracking-wider mb-4 border-b border-slate-100 pb-2">1. Datos Generales del Proceso</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-4">
            <div><label className="text-xs font-bold text-slate-500 block mb-1">N° Proceso</label><input type="number" value={procesoEnEdicion?.numProceso || ''} onChange={(e) => setProcesoEnEdicion({ ...procesoEnEdicion, numProceso: e.target.value })} className="w-full h-10 border border-slate-300 rounded-xl px-3 font-bold text-sm outline-none focus:border-[#E96008]" /></div>
            <div><label className="text-xs font-bold text-slate-500 block mb-1">Exportadora</label><select value={procesoEnEdicion?.exportadora || ''} onChange={(e) => setProcesoEnEdicion({ ...procesoEnEdicion, exportadora: e.target.value })} className="w-full h-10 border border-slate-300 rounded-xl px-3 font-bold text-xs bg-white outline-none focus:border-[#E96008]">{exportadoras.map((e, idx) => <option key={idx} value={e.nombre || e}>{e.nombre || e}</option>)}</select></div>
            <div>
              <label className="text-xs font-bold text-slate-500 block mb-1">CSG / Huerto</label>
              <select value={procesoEnEdicion?.csg || ''} onChange={(e) => handleCSGChange(e.target.value)} className="w-full h-10 border border-slate-300 rounded-xl px-3 font-bold text-xs bg-white outline-none focus:border-[#E96008]">
                {huertos.map((h, idx) => (
                  <option key={idx} value={h.csg}>{h.csg} - {h.huerto || h.nombre}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-slate-500 block mb-1">Huerto</label>
              <input
                type="text" readOnly
                value={procesoEnEdicion?.huerto || procesoEnEdicion?.productor || ''}
                className="w-full h-10 bg-slate-100 border border-slate-200 rounded-xl px-3 font-medium text-slate-500 text-xs cursor-not-allowed"
              />
            </div>
            <div><label className="text-xs font-bold text-slate-500 block mb-1">Variedad</label><select value={procesoEnEdicion?.variedad || ''} onChange={(e) => setProcesoEnEdicion({ ...procesoEnEdicion, variedad: e.target.value })} className="w-full h-10 border border-slate-300 rounded-xl px-3 font-bold text-xs bg-white outline-none focus:border-[#E96008]">{variedades.map((v, idx) => <option key={idx} value={v.nombre || v}>{v.nombre || v}</option>)}</select></div>
            <div className="flex flex-col gap-1">
              <label htmlFor="categoria-proceso-edicion" className="text-xs font-bold text-slate-500 block mb-1">Categoría del proceso</label>
              <select
                id="categoria-proceso-edicion"
                value={categoriaNormalizada(procesoEnEdicion?.categoria)}
                onChange={e => setProcesoEnEdicion(prev => ({ ...prev, categoria: e.target.value }))}
                disabled={guardandoCategoria}
                className="w-full h-10 border border-slate-300 rounded-xl px-3 font-bold text-xs bg-white outline-none focus:border-[#E96008] disabled:opacity-60"
              >
                {CATEGORIAS_PROCESO.map(categoria => <option key={categoria} value={categoria}>{categoria}</option>)}
              </select>
              <p className="text-[10px] leading-tight text-slate-500">Clasificación comercial, independiente de A1/A2/A3.</p>
              <button
                type="button"
                onClick={guardarCategoriaProceso}
                disabled={guardandoCategoria || !puedeEditar || categoriaNormalizada(procesoEnEdicion?.categoria) === categoriaPersistida}
                className="mt-1 flex min-h-8 items-center justify-center gap-1.5 rounded-lg bg-[#EA580C] px-3 py-2 text-[11px] font-bold text-white shadow-sm transition-colors hover:bg-[#C2410C] disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 disabled:shadow-none"
              >
                {guardandoCategoria ? 'Guardando categoría...' : 'Guardar categoría'}
              </button>
            </div>
          </div>
        </div>
        {puedeEditar && procesoEnEdicion?.estado !== 'En curso' && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <h2 className="mb-1 text-sm font-extrabold uppercase tracking-wider text-slate-800">Fotografías del proceso</h2>
            <p className="mb-3 text-xs text-slate-500">Agrega o reemplaza las fotografías Light y Dark del proceso cerrado. Se guardan inmediatamente en el servidor, sin alterar las cajas ni la calificación.</p>
            {fotosEdicion.error && <p role="alert" className="mb-2 rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-700">{fotosEdicion.error}</p>}
            {fotosEdicion.cargando ? (
              <p className="text-xs font-medium text-slate-500">Consultando fotografías guardadas...</p>
            ) : (
              <FotografiasProceso
                apiUrl={API_URL}
                procesoId={procesoEnEdicion.id || procesoEnEdicion._id}
                modoHistorial
                lightOk={fotosEdicion.light}
                darkOk={fotosEdicion.dark}
                onPhotoSaved={({ tipo }) => setFotosEdicion(prev => ({ ...prev, [tipo]: true }))}
              />
            )}
          </div>
        )}

        {/* RESTO DE LA VISTA DE EDICIÓN */}
        <div className="bg-[#E96008] rounded-2xl px-5 py-4 text-white shadow-md w-full">
          <h2 className="font-extrabold mb-3 text-xs md:text-sm tracking-wide uppercase opacity-95">Resumen de Proceso en Tiempo Real</h2>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-x-6 gap-y-3 text-xs md:text-sm">
            <div className="flex flex-col gap-1"><div className="flex justify-between items-center"><span className="opacity-80">Proceso:</span> <span className="font-black text-base">#{procesoEnEdicion?.numProceso || '-'}</span></div><div className="flex justify-between items-center"><span className="opacity-80">Muestra:</span> <span className="font-black text-base">{metricasLive.acumuladoFrutos}</span></div></div>
            <div className="flex flex-col gap-1"><div className="flex justify-between items-center"><span className="opacity-80">Cajas:</span> <span className="font-black text-base">{listaCajasEnEdicion.length}</span></div><div className="flex justify-between items-center"><span className="opacity-80">Exportable:</span> <span className="font-black text-base">{metricasLive.pExp}%</span></div></div>
            <div className="flex flex-col gap-1"><div className="flex justify-between items-center"><span className="opacity-80">Sólidos (L/D):</span> <span className="font-black text-base">{metricasLive.promLight} / {metricasLive.promDark}</span></div><div className="flex justify-between items-center"><span className="opacity-80">Calificación:</span> <span className="font-black text-base">{metricasLive.nota}</span></div></div>
            <div className="flex flex-col gap-1"><div className="flex justify-between items-center"><span className="opacity-80">Def. calidad:</span> <span className="font-black text-base">{metricasLive.pCal}%</span></div><div className="flex justify-between items-center"><span className="opacity-80">Estado:</span> <span className={`font-black px-2 py-0.5 rounded text-xs ${metricasLive.estado === 'Objetado' ? 'bg-red-900/40 text-red-200' : 'text-white'}`}>{metricasLive.estado}</span></div></div>
            <div className="flex flex-col gap-1"><div className="flex justify-between items-center"><span className="opacity-80">Def. condición:</span> <span className="font-black text-base">{metricasLive.pCond}%</span></div></div>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
            <h2 className="text-sm font-extrabold text-slate-800 uppercase tracking-wider">2. Cajas Analizadas ({listaCajasEnEdicion.length})</h2>
            <button onClick={agregarNuevaCaja} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-sm transition-colors flex items-center gap-1.5"><Plus className="w-4 h-4" /> Agregar Nueva Caja</button>
          </div>
          <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
            <div className="w-full overflow-x-auto custom-scrollbar">
              <table className="w-full min-w-[980px] text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider">
                    <th className="py-3 px-4">N° Caja</th><th className="py-3 px-4">Usuario</th><th className="py-3 px-4">Calibre</th><th className="py-3 px-4">Temp pulpa</th><th className="py-3 px-4">Color</th><th className="py-3 px-4">°Brix</th><th className="py-3 px-4 text-center">Def. Calidad</th><th className="py-3 px-4 text-center">Def. Condición</th><th className="py-3 px-4 text-center">% Exportable</th><th className="py-3 px-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {listaCajasEnEdicion.length === 0 ? (
                    <tr><td colSpan="10" className="py-8 text-center text-slate-400 font-medium">No hay cajas registradas en este proceso. Presiona "Agregar Nueva Caja".</td></tr>
                  ) : (
                    listaCajasEnEdicion.map((c, idx) => {
                      const totales = calcularTotalesCaja(c);
                      return (
                        <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4 font-black text-slate-900">Caja #{idx + 1}</td>
                          <td className="py-3 px-4 font-semibold text-slate-700">{nombreUsuarioCaja(c)}</td>
                          <td className="py-3 px-4 font-bold text-[#E96008]">{c.calibre || '-'}</td>
                          <td className="py-3 px-4 font-bold text-slate-700">{c.tempPulpa == null || c.tempPulpa === '' ? '-' : `${String(c.tempPulpa).replace('.', ',')} °C`}</td>
                          <td className="py-3 px-4"><span className="bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-bold">{c.color || '-'}</span></td>
                          <td className="py-3 px-4 font-bold">{c.brix ? `${c.brix}°` : '-'}</td>
                          <td className="py-3 px-4 text-center font-semibold text-slate-700">{totales.tCal} ({totales.pCal}%)</td>
                          <td className="py-3 px-4 text-center font-semibold text-slate-700">{totales.tCond} ({totales.pCond}%)</td>
                          <td className="py-3 px-4 text-center"><span className={`font-black ${parseFloat(totales.pExp) >= 90 ? 'text-emerald-600' : 'text-red-600'}`}>{totales.pExp}%</span></td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button onClick={() => { setCajaIndexEditandoModal(idx); setTabDefectosModal('calidad'); }} className="px-3 py-1.5 bg-slate-100 hover:bg-orange-50 hover:text-[#E96008] text-slate-700 font-bold rounded-lg transition-colors flex items-center gap-1" title="Editar inspección de esta caja"><Edit3 className="w-3.5 h-3.5" /> Editar</button>
                              <button onClick={() => eliminarCaja(idx)} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors" title="Eliminar caja"><Trash2 className="w-4 h-4" /></button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
      {/* MODAL DETALLADO PARA EDITAR LA REVISIÓN DE UNA CAJA */}
      {cajaEditandoModal && createPortal(
        <div className="fixed inset-0 z-[500] h-full bg-slate-900/60 backdrop-blur-sm flex items-center justify-center box-border p-3 sm:p-4" style={{ height: '100dvh', paddingTop: 'max(12px, env(safe-area-inset-top, 0px))', paddingBottom: 'max(12px, env(safe-area-inset-bottom, 0px))' }} onClick={e => e.stopPropagation()}>
          <div role="dialog" aria-modal="true" aria-labelledby="evap-editar-caja-titulo" className="bg-white rounded-[2rem] shadow-2xl w-full max-w-4xl max-h-full md:max-h-[90vh] min-h-0 overflow-hidden p-4 sm:p-6 md:p-8 flex flex-col gap-3 md:gap-5 border border-slate-100 relative">
            <div className="flex shrink-0 justify-between items-center gap-2 border-b border-slate-100 pb-3 md:pb-4">
              <div><h3 id="evap-editar-caja-titulo" className="font-black text-slate-900 text-lg md:text-xl">Editando Caja #{cajaIndexEditandoModal + 1}</h3><p className="text-xs text-slate-400 font-medium">Ajusta los parámetros técnicos y conteo de defectos para esta caja</p></div>
              <button type="button" aria-label="Cerrar editor de caja" onClick={() => setCajaIndexEditandoModal(null)} className="shrink-0 p-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors"><X className="w-5 h-5" /></button>
            </div>
            <div data-evap-editor-scroll="true" tabIndex={0} aria-label="Parámetros y defectos de la caja" className="flex-1 min-h-0 overflow-y-auto overscroll-contain custom-scrollbar pr-1 focus:outline-none" style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}>
              <div className="flex flex-col gap-4 md:gap-5 pb-1">
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 md:gap-4 bg-slate-50 p-3 md:p-4 rounded-2xl border border-slate-200/80">
              <div><label className="text-xs font-bold text-slate-700 block mb-1">Muestra (frutos)</label><input type="number" value={cajaEditandoModal.frutos ?? ''} onChange={(e) => handleCajaCampoModalChange('frutos', e.target.value)} className="min-w-0 w-full h-10 text-center font-bold text-[16px] md:text-sm bg-white border border-slate-300 rounded-xl outline-none focus:border-[#E96008]" /></div>
              <div><label className="text-xs font-bold text-slate-700 block mb-1">Calibre</label><select value={cajaEditandoModal.calibre ?? ''} onChange={(e) => handleCajaCampoModalChange('calibre', e.target.value)} className="min-w-0 w-full h-10 text-center font-bold text-[16px] md:text-xs bg-white border border-slate-300 rounded-xl outline-none focus:border-[#E96008]"><option value="">Seleccionar</option><option value="L">L</option><option value="XL">XL</option><option value="J">J</option><option value="2J">2J</option><option value="3J">3J</option><option value="4J">4J</option><option value="5J">5J</option></select></div>
              <div><label className="text-xs font-bold text-slate-700 block mb-1">Temp pulpa (°C)</label><input type="text" inputMode="decimal" maxLength={8} placeholder="Ej. 2,5" value={cajaEditandoModal.tempPulpa ?? ''} onChange={(e) => handleCajaCampoModalChange('tempPulpa', e.target.value)} className="w-full h-10 rounded-xl border border-slate-300 bg-white px-3 text-center text-[16px] md:text-sm font-bold outline-none focus:border-[#E96008]" /></div>
              <div><label className="text-xs font-bold text-slate-700 block mb-1">Color Embalaje</label><select value={cajaEditandoModal.color ?? ''} onChange={(e) => handleCajaCampoModalChange('color', e.target.value)} className="min-w-0 w-full h-10 text-center font-bold text-[16px] md:text-xs bg-white border border-slate-300 rounded-xl outline-none focus:border-[#E96008]"><option value="">Seleccionar</option><option value="Light">Light</option><option value="Dark">Dark</option></select></div>
              <div className="col-span-2 lg:col-span-1"><label className="text-xs font-bold text-slate-700 block mb-1">° Brix (Sólidos)</label><input type="number" step="0.1" value={cajaEditandoModal.brix ?? ''} onChange={(e) => handleCajaCampoModalChange('brix', e.target.value)} className="min-w-0 w-full h-10 text-center font-bold text-[16px] md:text-sm bg-white border border-slate-300 rounded-xl outline-none focus:border-[#E96008]" /></div>
            </div>
            <div className="flex border-b border-slate-200">
              <button type="button" onClick={() => setTabDefectosModal('calidad')} className={`flex-1 py-3 font-extrabold text-xs md:text-sm border-b-2 transition-all ${tabDefectosModal === 'calidad' ? 'border-[#E96008] text-[#E96008] bg-orange-50/50 rounded-t-xl' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>Defectos de Calidad</button>
              <button type="button" onClick={() => setTabDefectosModal('condicion')} className={`flex-1 py-3 font-extrabold text-xs md:text-sm border-b-2 transition-all ${tabDefectosModal === 'condicion' ? 'border-red-600 text-red-600 bg-red-50/50 rounded-t-xl' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>Defectos de Condición</button>
            </div>
            {tabDefectosModal === 'calidad' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3 md:max-h-[300px] md:overflow-y-auto md:pr-2 custom-scrollbar">
                {nombresCalidadEdicion.map(def => {
                  const cant = cajaEditandoModal.defCalidad?.[def] ?? 0;
                  return (
                    <div key={def} className="flex items-center justify-between gap-2 p-1.5 border-b border-slate-100">
                      <span className="text-xs font-medium text-slate-700 min-w-0 break-words flex-1">{def}</span>
                      <input type="number" value={cant === 0 ? '' : cant} onChange={(e) => handleDefectoModalChange('defCalidad', def, e.target.value)} className="shrink-0 w-16 h-9 border border-slate-300 rounded-lg text-center font-bold text-[16px] md:text-sm bg-white outline-none focus:border-[#E96008]" />
                    </div>
                  );
                })}
              </div>
            )}
            {tabDefectosModal === 'condicion' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-3 md:max-h-[300px] md:overflow-y-auto md:pr-2 custom-scrollbar">
                {nombresCondicionEdicion.map(def => {
                  const cant = cajaEditandoModal.defCondicion?.[def] ?? 0;
                  return (
                    <div key={def} className="flex items-center justify-between gap-2 p-1.5 border-b border-slate-100">
                      <span className="text-xs font-medium text-slate-700 min-w-0 break-words flex-1">{def}</span>
                      <input type="number" value={cant === 0 ? '' : cant} onChange={(e) => handleDefectoModalChange('defCondicion', def, e.target.value)} className="shrink-0 w-16 h-9 border border-slate-300 rounded-lg text-center font-bold text-[16px] md:text-sm bg-white outline-none focus:border-red-500" />
                    </div>
                  );
                })}
              </div>
            )}
              </div>
            </div>
            <div className="flex shrink-0 justify-end pt-3 border-t border-slate-100">
              <button type="button" onClick={() => setCajaIndexEditandoModal(null)} className="w-full sm:w-auto justify-center min-h-[44px] px-4 sm:px-6 py-2.5 bg-[#E96008] hover:bg-[#c74c04] text-white font-bold rounded-xl text-xs shadow-md transition-colors flex items-center gap-2">
                <Check className="w-4 h-4" /> Listo (Aplicar Cambios)
              </button>
            </div>
          </div>
        </div>, document.body
      )}
    </div>
  );
}
