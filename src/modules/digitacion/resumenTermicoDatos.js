// EVAP v58 - Limites compartidos y criterios de cumplimiento diferenciados para agua.
// `timestamp` representa el RELOJ CIVIL de Chile con Date.UTC(componentes).
// No es el instante UTC original de la medición (la API no lo proporciona).
// Para mostrarlo, utilizar fechas/horas UTC: no volver a aplicar America/Santiago.
// Las ventanas móviles se miden sobre ese mismo reloj civil, de forma independiente
// de la zona horaria del dispositivo y coherente con los turnos del control.

const HORA = 60 * 60 * 1000;
const DIA = 24 * HORA;
const ZONA_CHILE = 'America/Santiago';

export const THERMAL_POINTS = Object.freeze([
  { codigo: 'agua-variado', nombre: 'T° Agua Vaciado', corto: 'Vaciado', categoria: 'agua', color: '#0284C7', min: 8, max: 17, minExclusive: false, maxExclusive: false, orden: 1 },
  { codigo: 'pulpa-ingreso', nombre: 'T° Pulpa Ingreso', corto: 'Ingreso', categoria: 'pulpa', color: '#B91C1C', min: 2, max: 5, maxExclusive: false, orden: 2 },
  { codigo: 'agua-cort-pedicelo', nombre: 'T° Agua Cort. Pedicelo', corto: 'Cort. Pedicelo', categoria: 'agua', color: '#2563EB', min: 2, max: 4, maxExclusive: false, orden: 3 },
  { codigo: 'pulpa-cort-pedicelo', nombre: 'T° Pulpa Cort. Pedicelo', corto: 'Cort. Pedicelo', categoria: 'pulpa', color: '#991B1B', min: 4, max: 6, maxExclusive: false, orden: 4 },
  { codigo: 'agua-est-fungicida', nombre: 'T° Agua Est. Fungicida', corto: 'Fungicida', categoria: 'agua', color: '#1E3A8A', min: 0, max: 2, maxExclusive: false, orden: 5 },
  { codigo: 'pulpa-est-fungicida', nombre: 'T° Pulpa Est. Fungicida', corto: 'Fungicida', categoria: 'pulpa', color: '#8B1E2D', min: 4, max: 6, maxExclusive: false, orden: 6 },
  { codigo: 'pulpa-sellado', nombre: 'T° Pulpa Sellado', corto: 'Sellado', categoria: 'pulpa', color: '#7F1D1D', min: 4, max: 6, maxExclusive: false, orden: 7 },
  { codigo: 'ambiente-sellado', nombre: 'T° Ambiente Sellado', corto: 'Sala de proceso', categoria: 'ambiente', color: '#EA580C', min: 10.1, max: 15, maxExclusive: false, orden: 8 },
  { codigo: 'amb-palletizaje', nombre: 'T° Amb. Palletizaje', corto: 'Paletizado', categoria: 'ambiente', color: '#059669', min: 4, max: 6, maxExclusive: false, orden: 9 },
].map(punto => Object.freeze(punto)));

const objeto = valor => valor !== null && typeof valor === 'object' && !Array.isArray(valor);
const texto = valor => typeof valor === 'string' || typeof valor === 'number' ? String(valor).trim() : '';
const nombreVisible = valor => texto(valor).replace(/\bcortador\b/gi, 'Cort. Pedicelo');
const numero = valor => {
  if ((typeof valor !== 'number' && typeof valor !== 'string') || String(valor).trim() === '') return null;
  const convertido = Number(String(valor).trim().replace(',', '.'));
  return Number.isFinite(convertido) ? convertido : null;
};
const fechaValida = valor => {
  if (typeof valor !== 'string') return null;
  const fecha = valor.trim();
  const partes = fecha.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!partes) return null;
  const timestamp = Date.UTC(Number(partes[1]), Number(partes[2]) - 1, Number(partes[3]));
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === fecha
    ? { fecha, timestamp } : null;
};
const turnoValido = valor => {
  const turno = texto(valor).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return turno === 'dia' ? 'Dia' : turno === 'noche' ? 'Noche' : null;
};
const horaValida = valor => {
  const partes = texto(valor).match(/^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/);
  return partes ? `${partes[1]}:${partes[2]}` : null;
};
const idValido = valor => {
  if (typeof valor === 'number') return Number.isSafeInteger(valor) && valor >= 0 ? valor : null;
  return typeof valor === 'string' && valor.trim() ? valor.trim() : null;
};
const procesoIdValido = valor => {
  const id = numero(valor);
  return id !== null && Number.isSafeInteger(id) && id > 0 ? id : null;
};
const codigoValido = valor => typeof valor === 'string' && valor.trim() ? valor.trim() : null;
const puntoSinRango = (codigo, datos = {}) => ({
  codigo,
  nombre: nombreVisible(datos.nombre) || codigo,
  corto: nombreVisible(datos.corto) || nombreVisible(datos.nombre) || codigo,
  categoria: texto(datos.categoria) || 'otro',
  color: '#64748B',
  min: null,
  max: null,
  minExclusive: false,
  maxExclusive: false,
  orden: numero(datos.orden) ?? 1000,
});
const fechaCorta = fecha => `${fecha.slice(8, 10)}/${fecha.slice(5, 7)}/${fecha.slice(0, 4)}`;

function claveRegistro(registro) {
  const id = idValido(registro.id);
  if (id !== null) return `id:${id}`;
  return `hora:${registro.fechaOperativa || ''}|${registro.turno || ''}|${registro.hora || ''}|${registro.timestamp}`;
}

function fusionarMediciones(destino, origen, diagnostico = null) {
  if (!objeto(origen)) return;
  for (const [codigoRaw, valorRaw] of Object.entries(origen)) {
    const codigo = codigoValido(codigoRaw);
    if (!codigo) continue;
    const valor = numero(valorRaw);
    if (diagnostico && valor === null) {
      if (valorRaw == null || (typeof valorRaw === 'string' && !valorRaw.trim())) diagnostico.medicionesVacias += 1;
      else diagnostico.medicionesInvalidas += 1;
    }
    if (destino.has(codigo)) {
      if (diagnostico) diagnostico.medicionesDuplicadas += 1;
      if (valor !== null && destino.get(codigo) !== null && valor !== destino.get(codigo) && diagnostico) diagnostico.valoresEnConflicto += 1;
    }
    // Una repetición parcial o vacía nunca borra el valor válido ya recibido.
    // Ante dos valores válidos distintos del mismo registro/punto prevalece el
    // último del payload y se contabiliza el conflicto en el diagnóstico.
    if (valor !== null || !destino.has(codigo)) destino.set(codigo, valor);
  }
}

function ordenarRegistros(registros) {
  return registros.sort((a, b) => a.timestamp - b.timestamp || a.clave.localeCompare(b.clave, 'es', { numeric: true }));
}

// También protege las funciones de cálculo si reciben accidentalmente la misma
// lista normalizada dos veces. Dos registros distintos a la misma hora se mantienen.
function registrosUnicos(registros) {
  const mapa = new Map();
  for (const registro of Array.isArray(registros) ? registros : []) {
    if (!objeto(registro) || typeof registro.timestamp !== 'number' || !Number.isFinite(registro.timestamp)) continue;
    const clave = texto(registro.clave) || claveRegistro(registro);
    if (!mapa.has(clave)) mapa.set(clave, { ...registro, clave, valores: new Map() });
    const actual = mapa.get(clave);
    fusionarMediciones(actual.valores, registro.mediciones);
    if (actual.procesoId == null && procesoIdValido(registro.procesoId) !== null) actual.procesoId = procesoIdValido(registro.procesoId);
  }
  return ordenarRegistros([...mapa.values()].map(({ valores, ...registro }) => ({ ...registro, mediciones: Object.fromEntries(valores) })));
}

/** Normaliza exclusivamente el detalle original de /temperaturas/exportar. */
export function normalizarDatosTermicos(payload) {
  if (!objeto(payload) || !Array.isArray(payload.detalle)) {
    throw new TypeError('La respuesta de temperaturas no contiene un detalle completo válido.');
  }
  const diagnostico = {
    registrosRecibidos: payload.detalle.length,
    registrosInvalidos: 0,
    registrosDuplicados: 0,
    fechasEnConflicto: 0,
    medicionesVacias: 0,
    medicionesInvalidas: 0,
    medicionesDuplicadas: 0,
    valoresEnConflicto: 0,
    puntosSinCatalogo: [],
  };
  const puntos = new Map(THERMAL_POINTS.map(punto => [punto.codigo, { ...punto }]));
  for (const punto of Array.isArray(payload.puntos) ? payload.puntos : []) {
    const codigo = codigoValido(punto?.codigo);
    if (!codigo) continue;
    const configurado = puntos.get(codigo);
    if (configurado) {
      // El catálogo aporta identidad, no reemplaza los límites acordados del resumen.
      puntos.set(codigo, { ...configurado, id: idValido(punto.id), nombre: nombreVisible(punto.nombre) || configurado.nombre });
    } else puntos.set(codigo, { ...puntoSinRango(codigo, punto), id: idValido(punto.id) });
  }
  const mapa = new Map();
  for (const fila of payload.detalle) {
    const fecha = fechaValida(fila?.fecha ?? fila?.fechaOperativa);
    const turno = turnoValido(fila?.turno);
    const hora = horaValida(fila?.hora);
    if (!objeto(fila) || !fecha || !turno || !hora) { diagnostico.registrosInvalidos += 1; continue; }
    const [horas, minutos] = hora.split(':').map(Number);
    const fechaBase = fecha.timestamp + (turno === 'Noche' && horas < 12 ? DIA : 0);
    const registro = {
      id: idValido(fila.id),
      fechaOperativa: fecha.fecha,
      fechaCivil: new Date(fechaBase).toISOString().slice(0, 10),
      hora,
      turno,
      timestamp: fechaBase + horas * HORA + minutos * 60 * 1000,
      procesoId: procesoIdValido(fila.procesoId),
      numProceso: typeof fila.numProceso === 'string' || typeof fila.numProceso === 'number' ? fila.numProceso : null,
      estadoAsociacion: texto(fila.estadoAsociacion) || null,
    };
    const clave = claveRegistro(registro);
    if (!mapa.has(clave)) mapa.set(clave, { ...registro, clave, valores: new Map() });
    else {
      diagnostico.registrosDuplicados += 1;
      const anterior = mapa.get(clave);
      if (anterior.timestamp !== registro.timestamp) diagnostico.fechasEnConflicto += 1;
      if (anterior.procesoId === null && registro.procesoId !== null) {
        anterior.procesoId = registro.procesoId;
        anterior.numProceso = registro.numProceso;
        anterior.estadoAsociacion = registro.estadoAsociacion;
      }
    }
    const actual = mapa.get(clave);
    fusionarMediciones(actual.valores, fila.mediciones, diagnostico);
    for (const codigo of actual.valores.keys()) {
      if (!puntos.has(codigo)) {
        puntos.set(codigo, puntoSinRango(codigo));
        diagnostico.puntosSinCatalogo.push(codigo);
      }
    }
  }
  const registros = ordenarRegistros([...mapa.values()].map(({ valores, ...registro }) => ({ ...registro, mediciones: Object.fromEntries(valores) })));
  const actualizacion = typeof payload.ultimaActualizacion === 'string' ? Date.parse(payload.ultimaActualizacion) : NaN;
  return {
    registros,
    puntos: [...puntos.values()].sort((a, b) => a.orden - b.orden || a.codigo.localeCompare(b.codigo, 'es')),
    ultimaActualizacion: Number.isFinite(actualizacion) ? new Date(actualizacion).toISOString() : null,
    diagnostico,
  };
}

const formateadorChile = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA_CHILE, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
function relojCivilChile(ahora) {
  const fecha = new Date(ahora);
  if (!Number.isFinite(fecha.getTime())) throw new TypeError('La referencia de fecha y hora no es válida.');
  const partes = Object.fromEntries(formateadorChile.formatToParts(fecha).map(parte => [parte.type, parte.value]));
  const fechaTexto = `${partes.year}-${partes.month}-${partes.day}`;
  return {
    fecha: fechaTexto,
    timestamp: Date.UTC(Number(partes.year), Number(partes.month) - 1, Number(partes.day), Number(partes.hour) % 24, Number(partes.minute), Number(partes.second), fecha.getUTCMilliseconds()),
  };
}

export function fechaActualChile(ahora = Date.now()) {
  return relojCivilChile(ahora).fecha;
}

/** Ventanas inclusivas sobre timestamps civiles, con corte de hoy a la hora real de Chile. */
export function resolverPeriodoTermico({ periodo = '24h', fecha, ahora = Date.now(), inicioTemporada } = {}) {
  const reloj = relojCivilChile(ahora);
  const seleccion = fechaValida(fecha ?? reloj.fecha);
  if (!seleccion) throw new TypeError('Selecciona una fecha válida para el resumen térmico.');
  const hasta = seleccion.fecha === reloj.fecha ? reloj.timestamp : seleccion.timestamp + DIA - 1;
  let desde, etiqueta;
  if (periodo === '24h' || periodo === '48h' || periodo === '7d') {
    const horas = periodo === '24h' ? 24 : periodo === '48h' ? 48 : 7 * 24;
    desde = hasta - horas * HORA;
    etiqueta = periodo === '7d' ? 'Últimos 7 días' : `Últimas ${horas} horas`;
  } else if (periodo === 'mes') {
    desde = Date.UTC(Number(seleccion.fecha.slice(0, 4)), Number(seleccion.fecha.slice(5, 7)) - 1, 1);
    etiqueta = `Mes de ${seleccion.fecha.slice(5, 7)}/${seleccion.fecha.slice(0, 4)}`;
  } else if (periodo === 'temporada') {
    const inicio = fechaValida(inicioTemporada);
    if (!inicio) throw new TypeError('Selecciona la fecha de inicio de la temporada.');
    if (inicio.timestamp > hasta) throw new RangeError('El inicio de temporada no puede ser posterior a la fecha seleccionada.');
    desde = inicio.timestamp;
    etiqueta = `Temporada ${fechaCorta(inicio.fecha)} a ${fechaCorta(seleccion.fecha)}`;
  } else throw new RangeError('El periodo térmico seleccionado no es válido.');
  return { desde, hasta, etiqueta };
}

export function filtrarRegistrosTermicos(registros, { desde = -Infinity, hasta = Infinity, estado = 'todos' } = {}) {
  if (typeof desde !== 'number' || Number.isNaN(desde) || typeof hasta !== 'number' || Number.isNaN(hasta)) throw new TypeError('El intervalo térmico no es válido.');
  if (!['todos', 'con-proceso', 'sin-proceso'].includes(estado)) throw new RangeError('El filtro de asociación del proceso no es válido.');
  return registrosUnicos(registros).filter(registro => {
    const asociado = procesoIdValido(registro.procesoId) !== null;
    return registro.timestamp >= desde && registro.timestamp <= hasta
      && (estado === 'todos' || (estado === 'con-proceso' ? asociado : !asociado));
  });
}

function puntosParaCalculo(puntos, registros, incluirDesconocidos) {
  const mapa = new Map();
  for (const punto of Array.isArray(puntos) ? puntos : THERMAL_POINTS) {
    const codigo = codigoValido(punto?.codigo);
    if (codigo) mapa.set(codigo, { ...puntoSinRango(codigo), ...punto, codigo });
  }
  if (incluirDesconocidos) for (const registro of registros) for (const codigo of Object.keys(registro.mediciones || {})) {
    if (!mapa.has(codigo)) mapa.set(codigo, puntoSinRango(codigo));
  }
  return [...mapa.values()];
}

function limitesPunto(punto) {
  const minimo = punto.min == null ? null : numero(punto.min);
  const maximo = punto.max == null ? null : numero(punto.max);
  const valido = (punto.min == null || minimo !== null) && (punto.max == null || maximo !== null)
    && (minimo !== null || maximo !== null) && (minimo === null || maximo === null || minimo <= maximo);
  return { minimo, maximo, valido };
}
// Fuente unica de evaluacion: usada por las tarjetas y por el cumplimiento historico.
export function evaluarRangoTermico(valor, punto, limites = limitesPunto(punto || {})) {
  if (!Number.isFinite(valor) || !limites.valido) return null;
  return (limites.minimo === null || (punto.minExclusive ? valor > limites.minimo : valor >= limites.minimo))
    && (limites.maximo === null || (punto.maxExclusive ? valor < limites.maximo : valor <= limites.maximo));
}
// Los tres estanques tienen criterios de cumplimiento propios; pulpa y ambiente conservan los anteriores.
const ESTANQUES_AGUA = new Set(['agua-variado', 'agua-cort-pedicelo', 'agua-est-fungicida']);
const CRITERIOS_AGUA = Object.freeze({ optimo: 90, regular: 85 });
const CRITERIOS_GENERALES = Object.freeze({ optimo: 85, regular: 70 });
export function criteriosCumplimientoTermico(punto) {
  return ESTANQUES_AGUA.has(punto?.codigo) ? CRITERIOS_AGUA : CRITERIOS_GENERALES;
}
export function estadoCumplimiento(cumplimiento, punto) {
  if (!Number.isFinite(cumplimiento)) return 'Sin datos';
  const { optimo, regular } = criteriosCumplimientoTermico(punto);
  return cumplimiento > optimo ? 'Óptimo' : cumplimiento >= regular ? 'Regular' : 'Crítico';
}

/** Estadísticas de lecturas originales; nunca recibe promedios de la serie diaria. */
export function resumirDatosTermicos(registros, puntos = THERMAL_POINTS) {
  const unicos = registrosUnicos(registros);
  const catalogo = puntosParaCalculo(puntos, unicos, true);
  let muestras = 0;
  const porPunto = Object.fromEntries(catalogo.map(punto => {
    const limites = limitesPunto(punto);
    let n = 0, suma = 0, minimo = null, maximo = null, ultimo = null, dentro = 0;
    for (const registro of unicos) {
      const valor = numero(registro.mediciones?.[punto.codigo]);
      if (valor === null) continue;
      n += 1; suma += valor; muestras += 1;
      minimo = minimo === null ? valor : Math.min(minimo, valor);
      maximo = maximo === null ? valor : Math.max(maximo, valor);
      ultimo = { valor, timestamp: registro.timestamp, fechaCivil: registro.fechaCivil, hora: registro.hora, fechaOperativa: registro.fechaOperativa };
      if (evaluarRangoTermico(valor, punto, limites) === true) dentro += 1;
    }
    const cumplimiento = n && limites.valido ? (dentro / n) * 100 : null;
    return [punto.codigo, {
      codigo: punto.codigo, n, promedio: n ? suma / n : null, minimo, maximo, ultimo,
      dentro: limites.valido ? dentro : null,
      fuera: limites.valido ? n - dentro : null,
      cumplimiento, estado: estadoCumplimiento(cumplimiento, punto),
    }];
  }));
  return { porPunto, rondas: unicos.length, muestras };
}

/** A la misma hora agrupa lecturas; por día suma originales, sin promediar promedios. */
export function construirSerieTermica(registros, { diaria = false, puntos } = {}) {
  const unicos = registrosUnicos(registros);
  const catalogo = puntosParaCalculo(puntos ?? THERMAL_POINTS, unicos, puntos == null);
  const grupos = new Map();
  for (const registro of unicos) {
    const timestamp = diaria ? Math.floor(registro.timestamp / DIA) * DIA : registro.timestamp;
    if (!grupos.has(timestamp)) grupos.set(timestamp, new Map());
    const acumulados = grupos.get(timestamp);
    for (const punto of catalogo) {
      const valor = numero(registro.mediciones?.[punto.codigo]);
      if (valor === null) continue;
      const acumulado = acumulados.get(punto.codigo) || { suma: 0, n: 0 };
      acumulado.suma += valor; acumulado.n += 1;
      acumulados.set(punto.codigo, acumulado);
    }
  }
  return [...grupos.entries()].sort(([a], [b]) => a - b).map(([timestamp, acumulados]) => ({
    ...Object.fromEntries(catalogo.map(punto => {
      const acumulado = acumulados.get(punto.codigo);
      return [punto.codigo, acumulado?.n ? acumulado.suma / acumulado.n : null];
    })),
    timestamp,
  }));
}
