// EVAP v64 - Encabezado movil de dos filas; conserva los cambios v62. Requiere resumenTermicoDatos.js v58.
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Menu, Thermometer, History, Clock3, ShieldCheck, CalendarDays, RefreshCw, AlertCircle } from 'lucide-react';
import { API_URL } from '../../config/api.js';
import {
  THERMAL_POINTS, evaluarRangoTermico, criteriosCumplimientoTermico, estadoCumplimiento, normalizarDatosTermicos, fechaActualChile,
  resolverPeriodoTermico, filtrarRegistrosTermicos, resumirDatosTermicos, construirSerieTermica
} from './resumenTermicoDatos.js';

const PERIODOS = [
  { id: '24h', texto: '24 hrs' }, { id: '48h', texto: '48 hrs' },
  { id: '7d', texto: 'Semana' }, { id: 'mes', texto: 'Mes' }, { id: 'temporada', texto: 'Temporada' }
];
const PULPA = ['pulpa-ingreso', 'pulpa-cort-pedicelo', 'pulpa-est-fungicida', 'pulpa-sellado'];
const AGUA_AMBIENTE = ['agua-cort-pedicelo', 'agua-est-fungicida', 'ambiente-sellado', 'amb-palletizaje'];
const SELLADO = ['ambiente-sellado', 'pulpa-sellado', 'amb-palletizaje'];
const AGUA = ['agua-variado', 'agua-cort-pedicelo', 'agua-est-fungicida'];
const CUMPLIMIENTO = ['pulpa-ingreso', 'pulpa-sellado', 'ambiente-sellado', 'amb-palletizaje'];
const TITULOS = {
  'pulpa-ingreso': 'Pulpa · Vaciado', 'pulpa-cort-pedicelo': 'Pulpa · Cort. Pedicelo',
  'pulpa-est-fungicida': 'Pulpa · Fungicida', 'pulpa-sellado': 'Pulpa · Sellado',
  'agua-variado': 'Agua · Vaciado', 'agua-cort-pedicelo': 'Agua · Cort. Pedicelo',
  'agua-est-fungicida': 'Agua · Fungicida', 'ambiente-sellado': 'Ambiente · Sellado',
  'amb-palletizaje': 'Ambiente · Paletizado'
};
const ETIQUETAS_CORTAS = {
  'pulpa-ingreso': '1. Vaciado', 'pulpa-cort-pedicelo': '2. Cort. Pedicelo',
  'pulpa-est-fungicida': '3. Fungicida', 'pulpa-sellado': '4. Sellado',
  'agua-cort-pedicelo': 'Agua Cort. Pedicelo', 'agua-est-fungicida': 'Agua fungicida',
  'ambiente-sellado': 'Amb. sellado', 'amb-palletizaje': 'Amb. paletizado'
};
const COLORES_ESTADO = { 'Óptimo': '#0284c7', Regular: '#ea580c', 'Crítico': '#dc2626', 'Sin datos': '#94a3b8' };
const numero = (valor, decimales = 1) => typeof valor === 'number' && Number.isFinite(valor)
  ? valor.toLocaleString('es-CL', { minimumFractionDigits: decimales, maximumFractionDigits: decimales }) : '—';
const enRango = evaluarRangoTermico;
const textoRangoTermico = punto => {
  const min = Number.isFinite(punto?.min), max = Number.isFinite(punto?.max);
  if (min && max) return `${numero(punto.min)} a ${numero(punto.max)} °C`;
  if (max) return `${punto.maxExclusive ? '<' : '≤'} ${numero(punto.max)} °C`;
  if (min) return `${punto.minExclusive ? '>' : '≥'} ${numero(punto.min)} °C`;
  return 'Sin límite definido';
};
const horaCivil = timestamp => {
  if (!Number.isFinite(timestamp)) return '—';
  const d = new Date(timestamp);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};
const fechaCivilCorta = timestamp => {
  if (!Number.isFinite(timestamp)) return '—';
  const d = new Date(timestamp);
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const fechaVisible = fecha => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) return '—';
  return new Intl.DateTimeFormat('es-CL', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${fecha}T12:00:00Z`));
};
const fechaInicioCivil = fecha => {
  const [y, m, d] = fecha.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
// El modo 24 hrs representa la jornada de la fecha activa, no una ventana movil.
// Conservamos el corte civil chileno del resolvedor original y todos los demas periodos.
function resolverPeriodoResumenTermico(opciones) {
  const intervalo = resolverPeriodoTermico(opciones);
  if ((opciones.periodo ?? '24h') !== '24h') return intervalo;
  const fecha = opciones.fecha ?? fechaActualChile(opciones.ahora);
  return {
    ...intervalo,
    desde: fechaInicioCivil(fecha) + 7 * 60 * 60 * 1000,
    etiqueta: 'Jornada desde las 07:00',
  };
}
const resumenVacio = { n: 0, promedio: null, minimo: null, maximo: null, ultimo: null, dentro: 0, fuera: 0, cumplimiento: null, estado: 'Sin datos' };

function usePantallaCompacta() {
  const [compacta, setCompacta] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches);
  useEffect(() => {
    const consulta = window.matchMedia('(max-width: 767px)');
    const cambiar = () => setCompacta(consulta.matches);
    cambiar();
    if (consulta.addEventListener) consulta.addEventListener('change', cambiar);
    else consulta.addListener(cambiar);
    return () => {
      if (consulta.removeEventListener) consulta.removeEventListener('change', cambiar);
      else consulta.removeListener(cambiar);
    };
  }, []);
  return compacta;
}

export function ThermometerCard({ punto, datos = resumenVacio, indice = 0 }) {
  const valor = datos.ultimo?.valor ?? null;
  const dentro = enRango(valor, punto);
  const piso = Math.min(0, Number.isFinite(valor) ? valor : 0);
  const techo = Math.max(punto.categoria === 'ambiente' ? 30 : 15, Number.isFinite(valor) ? valor : 0);
  const nivel = Number.isFinite(valor) ? Math.max(0, Math.min(100, (valor - piso) / (techo - piso || 1) * 100)) : 0;
  return (
    <div className="rt-thermo-card" aria-label={`${TITULOS[punto.codigo] || punto.nombre}: ${numero(valor)} grados Celsius`}>
      <div className="rt-current-number rt-number" style={{ color: dentro === false ? '#dc2626' : '#0f172a' }}>
        {numero(valor)}<span>°C</span>
      </div>
      <div className="rt-sensor-label" style={{ color: dentro === false ? '#dc2626' : '#0f172a' }}>{ETIQUETAS_CORTAS[punto.codigo] || punto.corto || punto.nombre}</div>
      <div className="rt-thermo-track" aria-hidden="true">
        {Number.isFinite(valor) && <div className="rt-thermo-fill" style={{ height: `${nivel}%`, background: `linear-gradient(0deg, ${punto.color}, ${punto.color}b8)`, animationDelay: `${indice * 80}ms` }} />}
      </div>
      <div className="rt-observed-range" title="Límites permitidos de temperatura" aria-label={`Límites permitidos: ${textoRangoTermico(punto)}`}>
        {Number.isFinite(punto.min) && Number.isFinite(punto.max) && !punto.minExclusive && !punto.maxExclusive ? <>
          <span>Mín <b>{numero(punto.min)}°</b></span><span className="rt-range-separator" aria-hidden="true">·</span>
          <span>Máx <b>{numero(punto.max)}°</b></span>
        </> : <span>{textoRangoTermico(punto)}</span>}
      </div>
    </div>
  );
}

export function MetricCard({ punto, datos = resumenVacio, filaSeleccionada = null, diaria = false, compacta = false }) {
  const seleccionActiva = filaSeleccionada !== null;
  const valor = seleccionActiva ? filaSeleccionada[punto.codigo] : datos.promedio;
  const dentro = enRango(valor, punto);
  const etiqueta = seleccionActiva ? (diaria ? `Promedio del ${fechaCivilCorta(filaSeleccionada.timestamp)}` : `${fechaCivilCorta(filaSeleccionada.timestamp)} · ${horaCivil(filaSeleccionada.timestamp)} hrs`) : 'Promedio del período';
  // Variante compacta compartida: conserva el estado y el contexto sin apilar filas altas.
  if (compacta) {
    const estadoRango = dentro === true ? 'En rango' : dentro === false ? 'Fuera de rango' : Number.isFinite(valor) ? 'Sin límite' : 'Sin datos';
    return (
      <div className="rt-metric rt-metric-compact" style={{ borderTopColor: punto.color }} title={seleccionActiva ? etiqueta : undefined}>
        <div className="rt-metric-title" style={{ color: punto.color }}><i aria-hidden="true" style={{ background: punto.color }} />{TITULOS[punto.codigo] || punto.nombre}</div>
        <div key={seleccionActiva ? filaSeleccionada.timestamp : 'promedio'} className="rt-metric-number rt-number rt-metric-pop">{numero(valor)}<span>°C</span></div>
        <div className="rt-compact-limit-row">
          <p className="rt-limit">Rango: {textoRangoTermico(punto)}</p>
          <span className={`rt-range-badge ${dentro === true ? 'rt-in-range' : dentro === false ? 'rt-out-range' : 'rt-no-range'}`}>{estadoRango}</span>
        </div>
      </div>
    );
  }
  return (
    <div className="rt-metric" style={{ borderTopColor: punto.color }}>
      <div className="rt-metric-title" style={{ color: punto.color }}>{TITULOS[punto.codigo] || punto.nombre}</div>
      <div className="rt-average-label">{etiqueta}</div>
      <div key={seleccionActiva ? filaSeleccionada.timestamp : 'promedio'} className="rt-metric-number rt-number rt-metric-pop">{numero(valor)}<span>°C</span></div>
      <p className="rt-limit">{textoRangoTermico(punto)}</p>
      <span className={`rt-range-badge ${dentro === true ? 'rt-in-range' : dentro === false ? 'rt-out-range' : 'rt-no-range'}`}>
        {dentro === true ? 'En rango' : dentro === false ? 'Fuera de rango' : Number.isFinite(valor) ? 'Sin límite' : 'Sin datos'}
      </span>
      <div className="rt-samples">{seleccionActiva ? (Number.isFinite(valor) ? (diaria ? 'Promedio diario' : 'Valor de la hora seleccionada') : 'Sin medición en esta selección') : `${datos.n} ${datos.n === 1 ? 'lectura' : 'lecturas'}`}</div>
    </div>
  );
}

function useMovimientoReducido() {
  const [reducido, setReducido] = useState(() => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const actualizar = () => setReducido(media.matches);
    actualizar();
    if (media.addEventListener) media.addEventListener('change', actualizar); else media.addListener(actualizar);
    return () => { if (media.removeEventListener) media.removeEventListener('change', actualizar); else media.removeListener(actualizar); };
  }, []);
  return reducido;
}
// Curva cubic-bezier(.4,0,.2,1), resuelta por bisección en el eje X.
function suavizarCumplimiento(progreso) {
  if (progreso <= 0 || progreso >= 1) return progreso;
  let a = 0, b = 1;
  for (let i = 0; i < 12; i++) {
    const t = (a+b)/2, u = 1-t;
    const x = 3*u*u*t*.4 + 3*u*t*t*.2 + t*t*t;
    if (x < progreso) a=t; else b=t;
  }
  const t=(a+b)/2;
  return 3*(1-t)*t*t + t*t*t;
}
function useContadorTermico(objetivo) {
  const reducido = useMovimientoReducido();
  const [valor, setValor] = useState(objetivo === null ? null : reducido ? objetivo : 0);
  const previo = useRef(valor);
  useEffect(() => {
    if (objetivo === null || reducido) { previo.current=objetivo; setValor(objetivo); return; }
    const inicio = previo.current ?? 0;
    if (inicio === objetivo) { setValor(objetivo); return; }
    let frame=0, t0=null;
    const paso = t => {
      if (t0 === null) t0=t;
      const p = Math.min(1,(t-t0)/1200);
      const v = p === 1 ? objetivo : inicio+(objetivo-inicio)*suavizarCumplimiento(p);
      previo.current=v; setValor(v);
      if (p<1) frame=requestAnimationFrame(paso);
    };
    frame=requestAnimationFrame(paso);
    return () => cancelAnimationFrame(frame);
  }, [objetivo,reducido]);
  return objetivo === null ? null : reducido ? objetivo : valor ?? 0;
}

export function ComplianceCard({ punto, datos = resumenVacio, titulo }) {
  const porcentaje = Number.isFinite(datos.cumplimiento) ? Math.max(0, Math.min(100, datos.cumplimiento)) : null;
  const estado = estadoCumplimiento(porcentaje, punto);
  const color = COLORES_ESTADO[estado];
  const porcentajeAnimado = useContadorTermico(porcentaje);
  const radio = 40;
  const longitud = 2 * Math.PI * radio;
  return (
    <article className="rt-compliance-card" aria-label={`${titulo || TITULOS[punto.codigo]}: ${numero(porcentaje)} por ciento, ${estado}`}>
      <h3>{titulo || TITULOS[punto.codigo] || punto.nombre}</h3>
      <p className="rt-compliance-range">{textoRangoTermico(punto)}</p>
      <div className="rt-donut">
        <svg viewBox="0 0 128 128" role="img" aria-label={`Cumplimiento ${numero(porcentaje)} por ciento`}>
          <circle cx="64" cy="64" r="48" fill="none" stroke="#f0f5fb" strokeWidth="1" />
          <circle cx="64" cy="64" r={radio} fill="none" stroke="#e7eef7" strokeWidth="8" />
          {porcentajeAnimado > 0 && <circle className="rt-donut-value" cx="64" cy="64" r={radio} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round" strokeDasharray={longitud} strokeDashoffset={longitud * (1 - porcentajeAnimado / 100)} transform="rotate(-90 64 64)" />}
          <text x="64" y="62" textAnchor="middle" className="rt-svg-number" fill={porcentaje === null ? '#94a3b8' : '#0f172a'}>{porcentaje === null ? '—' : `${numero(porcentajeAnimado)}%`}</text>
          <text x="64" y="80" textAnchor="middle" fontSize="11" fontWeight="600" fill={color}>{estado}</text>
        </svg>
      </div>
      <p className="rt-compliance-count">{datos.n && Number.isFinite(datos.dentro) ? `${datos.dentro} de ${datos.n} mediciones en rango` : datos.n ? 'Sin límite definido' : 'Sin mediciones válidas'}</p>

    </article>
  );
}

// Una sola leyenda por grupo; sus umbrales provienen de la misma fuente que las donas.
function ComplianceLegend({ punto }) {
  const criterios = criteriosCumplimientoTermico(punto);
  return (
    <div className="rt-compliance-key" role="group" aria-label="Criterios del porcentaje de cumplimiento">
      <span><i aria-hidden="true" style={{ background: COLORES_ESTADO['Óptimo'] }} />Óptimo <b>&gt;{criterios.optimo}%</b></span>
      <span><i aria-hidden="true" style={{ background: COLORES_ESTADO.Regular }} />Regular <b>{criterios.regular}–{criterios.optimo}%</b></span>
      <span><i aria-hidden="true" style={{ background: COLORES_ESTADO['Crítico'] }} />Crítico <b>&lt;{criterios.regular}%</b></span>
    </div>
  );
}

// El eje conserva las horas reales de la API. No se generan lecturas ficticias.
const limitar = (v, a, b) => Math.min(b, Math.max(a, v));
const etiquetaTiempo = (t, diaria, mostrarFecha) => diaria ? fechaCivilCorta(t) : mostrarFecha ? `${fechaCivilCorta(t)} ${horaCivil(t)}` : horaCivil(t);

function useAnchoGrafico(ref, compacta) {
  const [ancho, setAncho] = useState(compacta ? 320 : 720);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const medir = () => {
      const w = Math.round(el.getBoundingClientRect().width);
      if (w > 0) setAncho(anterior => anterior === Math.max(220, w) ? anterior : Math.max(220, w));
    };
    medir();
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(medir);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', medir);
    return () => window.removeEventListener('resize', medir);
  }, [ref]);
  return ancho;
}

// Curvas suaves sin extrapolar ni sobrepasar los valores de sus extremos.
// Un valor nulo separa dos tramos; las mediciones aisladas mantienen su nodo.
function tramosTermicos(serie, codigo, x, y) {
  const tramos = [];
  let tramo = [];
  for (const fila of serie) {
    if (Number.isFinite(fila[codigo])) tramo.push({ x: x(fila.timestamp), y: y(fila[codigo]) });
    else if (tramo.length) { tramos.push(tramo); tramo = []; }
  }
  if (tramo.length) tramos.push(tramo);
  return tramos;
}
function curvaTermica(tramo) {
  if (!tramo.length) return '';
  let d = `M ${tramo[0].x} ${tramo[0].y}`;
  for (let i = 1; i < tramo.length; i++) {
    const a = tramo[i - 1], b = tramo[i], medio = (a.x + b.x) / 2;
    d += ` C ${medio} ${a.y}, ${medio} ${b.y}, ${b.x} ${b.y}`;
  }
  return d;
}
function indiceHoraMasCercana(serie, t) {
  if (!serie.length || !Number.isFinite(t)) return -1;
  let a = 0, b = serie.length - 1;
  while (a < b) {
    const m = Math.floor((a + b) / 2);
    if (serie[m].timestamp < t) a = m + 1; else b = m;
  }
  return a > 0 && Math.abs(serie[a - 1].timestamp - t) <= Math.abs(serie[a].timestamp - t) ? a - 1 : a;
}

// Las etiquetas se desplazan verticalmente y se limitan al lienzo.
// El tercer valor se coloca bajo su nodo si está cerca de otro punto.
function distribuirEtiquetasTermicas(items, arriba, abajo, separacion = 23) {
  const ordenados = items.map((p, i) => {
    const cerca = items.some((q, j) => j !== i && Math.abs(q.y - p.y) < 15 && q.y <= p.y);
    return { ...p, destino: p.y + (cerca ? 21 : -24) };
  }).sort((a, b) => a.destino - b.destino);
  if (!ordenados.length) return ordenados;
  const distancia = ordenados.length > 1 ? Math.min(separacion, (abajo - arriba) / (ordenados.length - 1)) : separacion;
  ordenados.forEach((p, i) => { p.cy = Math.max(arriba, Math.min(abajo, p.destino), i ? ordenados[i - 1].cy + distancia : arriba); });
  ordenados[ordenados.length - 1].cy = Math.min(abajo, ordenados[ordenados.length - 1].cy);
  for (let i = ordenados.length - 2; i >= 0; i--) ordenados[i].cy = Math.min(ordenados[i].cy, ordenados[i + 1].cy - distancia);
  return ordenados;
}

export function ThermalChart({ serie = [], puntos = [], compacta = false, diaria = false, variosDias = false, titulo = 'Evolución de temperaturas', seleccionada, onSeleccion, claveAnimacion = '', alturaEscritorio = 300 }) {
  const identificador = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const contenedor = useRef(null);
  const svgRef = useRef(null);
  const ancho = useAnchoGrafico(contenedor, compacta);
  const [local, setLocal] = useState(null);
  const timestampElegido = onSeleccion ? seleccionada : local;
  const filas = useMemo(() => serie.filter(f => Number.isFinite(f.timestamp)).slice().sort((a,b) => a.timestamp - b.timestamp), [serie]);
  const valores = useMemo(() => filas.flatMap(fila => puntos.map(p => fila[p.codigo]).filter(Number.isFinite)), [filas, puntos]);
  const altura = compacta ? 260 : alturaEscritorio;
  const izq = compacta ? 36 : 45, der = ancho - (compacta ? 20 : 28), arriba = 35, abajo = altura - 45;
  const anchoUtil = Math.max(1, der - izq);
  const maximo = valores.length ? Math.max(10, Math.ceil((valores.reduce((max,v) => Math.max(max,v), -Infinity) + 1) / 5) * 5) : 20;
  const minimo = valores.length ? Math.min(0, Math.floor((valores.reduce((min,v) => Math.min(min,v), Infinity) - 1) / 5) * 5) : 0;
  const t0 = filas[0]?.timestamp ?? 0, t1 = filas[filas.length - 1]?.timestamp ?? t0;
  const x = t => t1 === t0 ? izq + anchoUtil / 2 : izq + (t - t0) / (t1 - t0) * anchoUtil;
  const y = v => abajo - (v - minimo) / (maximo - minimo || 1) * (abajo - arriba);
  const mostrarFecha = variosDias || (filas.length > 1 && fechaCivilCorta(t0) !== fechaCivilCorta(t1));
  const indiceElegido = filas.findIndex(f => f.timestamp === timestampElegido);
  const indiceActivo = indiceElegido >= 0 ? indiceElegido : filas.length - 1;
  const filaActiva = filas[indiceActivo];
  const xActivo = filaActiva ? x(filaActiva.timestamp) : izq;
  const seleccionar = i => {
    if (i < 0 || i >= filas.length) return;
    const t = filas[i].timestamp;
    if (t === timestampElegido) return;
    if (onSeleccion) onSeleccion(t); else setLocal(t);
  };
  const seleccionarCoordenada = e => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect?.width || !rect.height || !filas.length) return;
    const px = (e.clientX - rect.left) * ancho / rect.width;
    const py = (e.clientY - rect.top) * altura / rect.height;
    if (px < izq - 12 || px > der + 12 || py < arriba - 16 || py > altura - 2) return;
    const t = t0 + limitar((px - izq) / anchoUtil, 0, 1) * (t1 - t0);
    seleccionar(indiceHoraMasCercana(filas, t));
  };
  const teclado = e => {
    let i = indiceActivo;
    if (e.key === 'ArrowLeft') i--; else if (e.key === 'ArrowRight') i++;
    else if (e.key === 'Home') i = 0; else if (e.key === 'End') i = filas.length - 1;
    else if (e.key === 'Escape') { e.preventDefault(); if (onSeleccion) onSeleccion(null); else setLocal(null); return; }
    else return;
    e.preventDefault(); svgRef.current?.focus(); seleccionar(limitar(i, 0, filas.length - 1));
  };
  const anchoTick = diaria ? 49 : mostrarFecha ? 88 : 49;
  const candidatos = [];
  // Mostrar todas las horas cuando caben; las restantes siguen siendo seleccionables.
  for (let i = 0; i < filas.length; i++) {
    if (i === indiceActivo) continue;
    const cx = x(filas[i].timestamp);
    if (filaActiva && Math.abs(cx - xActivo) < anchoTick) continue;
    if (!candidatos.length || cx - x(filas[candidatos[candidatos.length-1]].timestamp) >= anchoTick) candidatos.push(i);
  }
  if (indiceActivo >= 0) candidatos.push(indiceActivo);
  candidatos.sort((a,b) => a-b);
  const etiquetas = distribuirEtiquetasTermicas(puntos.flatMap(p => Number.isFinite(filaActiva?.[p.codigo]) ? [{punto:p, valor:filaActiva[p.codigo], y:y(filaActiva[p.codigo])}] : []), 12, abajo - 12);
  const anchoBadge = 57;
  const cxBadge = limitar(xActivo, izq + anchoBadge/2, der - anchoBadge/2);
  const paso = Math.max(5, Math.ceil((maximo - minimo) / 5 / 5) * 5);
  const ticksY = [];
  for (let v = minimo; v <= maximo && ticksY.length < 12; v += paso) ticksY.push(v);
  if (ticksY[ticksY.length-1] !== maximo) ticksY.push(maximo);
  return (
    <div className="rt-chart-shell" role="group" aria-label={titulo}>
      <div className="rt-chart" ref={contenedor} style={{height:altura}}>
        {!valores.length ? <div className="rt-chart-empty"><Thermometer size={26}/><span>Sin mediciones para este período</span><small>Selecciona otra fecha o amplía el período.</small></div> : (
          <svg ref={svgRef} className="rt-interactive-svg" viewBox={`0 0 ${ancho} ${altura}`} width="100%" height="100%" preserveAspectRatio="none" tabIndex={0} role="group" aria-label={`${titulo}. Selecciona una hora o usa las flechas izquierda y derecha.`} onKeyDown={teclado} onPointerMove={e => {if((e.pointerType === 'mouse' || e.pointerType === 'pen') && !e.target.closest?.('.rt-time-tick')) seleccionarCoordenada(e);}} onClick={seleccionarCoordenada}>
            <defs>{puntos.map(p => <linearGradient key={p.codigo} id={`rt-${identificador}-${p.codigo}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={p.color} stopOpacity="1"/><stop offset="100%" stopColor={p.color} stopOpacity=".02"/></linearGradient>)}</defs>
            {ticksY.map(v => <g key={v} aria-hidden="true"><line x1={izq} x2={der} y1={y(v)} y2={y(v)} stroke="#e2e8f0" strokeDasharray="3 4"/><text x={izq-8} y={y(v)+3.5} textAnchor="end" className="rt-axis-y">{v}°C</text></g>)}
            <line x1={izq} x2={der} y1={abajo} y2={abajo} stroke="#e2e8f0"/>
            <g key={`curvas-${claveAnimacion}`} aria-hidden="true">
              {puntos.map((p,i) => <g key={p.codigo} style={{'--rt-line-delay':`${i*150}ms`, '--rt-area-delay':`${1800+i*150}ms`}}>{tramosTermicos(filas,p.codigo,x,y).map((tramo,j) => tramo.length>1 ? <g key={j}><path className="rt-trend-area" d={`${curvaTermica(tramo)} L ${tramo[tramo.length-1].x} ${abajo} L ${tramo[0].x} ${abajo} Z`} fill={`url(#rt-${identificador}-${p.codigo})`}/><path className="rt-trend-line" pathLength={1} d={curvaTermica(tramo)} fill="none" stroke={p.color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></g> : null)}</g>)}
            </g>
            {filaActiva && <g className="rt-time-guide" style={{transform:`translateX(${xActivo}px)`}} aria-hidden="true"><line x1="0" x2="0" y1={arriba} y2={abajo} stroke="#94a3b8" strokeDasharray="3 3"/></g>}
            {puntos.map(p => <g key={p.codigo} aria-hidden="true" pointerEvents="none">{filas.map((f,i) => {
              if(!Number.isFinite(f[p.codigo])) return null;
              const activo = i === indiceActivo;
              const px = x(f.timestamp), py = y(f[p.codigo]);
              return <g key={f.timestamp}><circle cx={px} cy={py} r="10" fill={p.color} className={`rt-point-halo ${activo?'is-active':''}`}/><circle cx={px} cy={py} r={activo?6:filas.length>120?2:3.5} fill={p.color} stroke="white" strokeWidth={activo?1.5:.8} className={`rt-trend-point ${activo?'is-active':''}`}/></g>;
            })}</g>)}
            {filaActiva && <g key={filaActiva.timestamp} pointerEvents="none" aria-hidden="true">{etiquetas.map(({punto,valor,y:py,cy}) => <g key={punto.codigo} className="rt-value-badge"><line x1={xActivo} y1={py} x2={cxBadge} y2={cy} stroke={punto.color} strokeOpacity=".45"/><rect x={cxBadge-anchoBadge/2} y={cy-10} width={anchoBadge} height="20" rx="5" fill="white" stroke={punto.color} strokeOpacity=".45"/><text x={cxBadge} y={cy+3.5} textAnchor="middle" fill={punto.color} className="rt-number rt-badge-value">{numero(valor)}°C</text></g>)}</g>}
            {candidatos.map(i => {const f=filas[i], activo=i===indiceActivo, etiqueta=etiquetaTiempo(f.timestamp,diaria,mostrarFecha); const tx=limitar(x(f.timestamp),anchoTick/2,ancho-anchoTick/2); return <g key={f.timestamp} role="button" tabIndex={0} aria-label={etiqueta} aria-pressed={activo} className={`rt-time-tick ${activo?'is-active':''}`} onPointerEnter={e=>{if(e.pointerType==='mouse'||e.pointerType==='pen')seleccionar(i);}} onFocus={()=>seleccionar(i)} onClick={e=>{e.stopPropagation();seleccionar(i);}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();seleccionar(i);}}}><rect x={tx-anchoTick/2+2} y={abajo+8} width={anchoTick-4} height="27" rx="8"/><text x={tx} y={abajo+25} textAnchor="middle">{etiqueta}</text></g>;})}
          </svg>
        )}
      </div>
      <div className="rt-chart-legend">{puntos.map(p=><span key={p.codigo}><i style={{background:p.color}}/>{TITULOS[p.codigo]||p.nombre}</span>)}</div>
    </div>
  );
}

const estilos = `
.evap-resumen-termico{font-family:'Inter',-apple-system,BlinkMacSystemFont,sans-serif;color:#1e293b;background:#f8f9ff;width:100%;height:100%;min-height:0;display:flex;flex-direction:column;isolation:isolate}
.evap-resumen-termico *{box-sizing:border-box}.evap-resumen-termico button,.evap-resumen-termico input,.evap-resumen-termico select{font:inherit}
.evap-resumen-termico button{cursor:pointer}.evap-resumen-termico button:disabled{cursor:wait;opacity:.6}.evap-resumen-termico button:focus-visible,.evap-resumen-termico input:focus-visible,.evap-resumen-termico select:focus-visible{outline:2px solid #0284c7;outline-offset:3px}
.rt-number{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-variant-numeric:tabular-nums}
.rt-topbar{display:flex;align-items:center;gap:12px;padding:8px 24px;background:#fff;border-bottom:1px solid #e2e8f0;flex-shrink:0}.rt-heading{min-width:0;flex:1}.rt-heading h1{font-size:24px;font-weight:700;letter-spacing:-.6px;line-height:1.2;margin:0;color:#0f172a}.rt-heading p{font-size:12px;line-height:1.2;color:#64748b;margin:3px 0 0}.rt-topbar-actions{display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap}.rt-icon-button{border:1px solid #e2e8f0;background:#fff;border-radius:10px;width:38px;height:38px;display:inline-flex;align-items:center;justify-content:center;color:#64748b;flex-shrink:0}.rt-icon-button:hover{background:#f1f5f9;color:#0f4c81}
.rt-body{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding:20px 24px 36px}.rt-content{max-width:1440px;margin:0 auto;display:flex;flex-direction:column;gap:20px}
.rt-controls{display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap}.rt-control{display:flex;flex-direction:column;gap:5px}.rt-control>span{font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#64748b}.rt-field{display:flex;align-items:center;gap:8px;border:1px solid #e2e8f0;border-radius:10px;background:#fff;height:40px;padding:0 12px;color:#0f4c81}.rt-field input,.rt-field select{background:transparent;border:0;outline:none;color:#1e293b;font-size:12px;font-weight:600;min-width:0;max-width:100%}.rt-field input[type=date]{min-width:128px}.rt-sync{display:flex;align-items:center;gap:8px}.rt-sync-status{font-size:11px;color:#64748b;text-align:right;line-height:1.2}.rt-sync-status b{display:block;color:#0f4c81;font-weight:600}.rt-spin{animation:rt-spin 1s linear infinite}@keyframes rt-spin{to{transform:rotate(360deg)}}
.rt-notice{display:flex;align-items:flex-start;gap:9px;border:1px solid #fecaca;border-radius:12px;background:#fff5f5;color:#b91c1c;padding:12px 14px;font-size:12px;line-height:1.5}.rt-notice svg{flex-shrink:0;margin-top:1px}.rt-loading{border-color:#bfdbfe;color:#0f4c81;background:#eff6ff}.rt-data-notice{border-color:#fed7aa;color:#9a3412;background:#fff7ed}
.rt-current{border:1px solid #e1e9fa;border-radius:18px;background:#eff4ff;padding:16px;box-shadow:0 2px 4px #0f172a04}.rt-section-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px}.rt-section-heading h2{font-size:18px;font-weight:700;line-height:1.25;margin:0;display:flex;align-items:center;gap:8px;color:#1e293b}.rt-last-time{display:inline-flex;align-items:center;gap:6px;background:#fff;border:1px solid #e2e8f0;border-radius:999px;padding:6px 10px;font-size:10px;color:#64748b}.rt-last-time svg{color:#0284c7}.rt-last-time b{color:#0f4c81;font-weight:600}.rt-current-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.rt-thermo-panel{min-width:0;background:#fff;border:1px solid #e7edf5;border-radius:15px;padding:12px}.rt-thermo-panel h3{display:flex;align-items:center;gap:7px;font-size:13px;font-weight:600;margin:0 0 8px}.rt-thermo-panel h3 i{height:7px;width:7px;display:inline-block;border-radius:50%}.rt-thermo-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;border:1px solid #f0f4fa;border-radius:12px;padding:10px 4px}.rt-thermo-card{text-align:center;min-width:0}.rt-current-number{font-size:24px;font-weight:700;line-height:1.1;white-space:nowrap}.rt-current-number span{font-size:10px;font-weight:500;margin-left:2px}.rt-sensor-label{font-size:9px;line-height:1.3;text-transform:uppercase;font-weight:700;letter-spacing:.02em;min-height:26px;margin:5px 0 5px;display:flex;align-items:center;justify-content:center}.rt-thermo-track{height:66px;width:14px;background:#eaf1fa;border:1px solid #d6e4f5;border-radius:999px;overflow:hidden;position:relative;margin:0 auto 7px}.rt-thermo-fill{position:absolute;bottom:0;left:0;width:100%;border-radius:999px;transition:height .35s ease}.rt-observed-range{display:flex;align-items:center;justify-content:center;flex-wrap:nowrap;gap:6px;font-size:11px;line-height:1.4;color:#64748b;font-variant-numeric:tabular-nums;white-space:nowrap}.rt-observed-range>span{white-space:nowrap}.rt-observed-range b{font-weight:500}.rt-current-note{font-size:10px;color:#64748b;margin:10px 0 0;line-height:1.4}
.rt-history-header{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;border-top:1px solid #e5eaf3;padding-top:18px}.rt-history-header h2{display:flex;align-items:center;gap:8px;font-size:20px;font-weight:700;margin:0;color:#1e293b}.rt-history-header h2 svg{color:#0f4c81}.rt-periods{display:flex;gap:3px;padding:4px;background:#fff;border:1px solid #e2e8f0;border-radius:999px;max-width:100%}.rt-period{min-height:34px;padding:7px 13px;border:0;border-radius:999px;font-size:11px!important;font-weight:600!important;white-space:nowrap;color:#64748b;background:transparent}.rt-period[aria-pressed=true]{color:#fff;background:#0f4c81;box-shadow:0 2px 4px #0f4c8120}.rt-period:hover:not([aria-pressed=true]){background:#eff4ff;color:#0f4c81}.rt-period-info{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:11px;color:#64748b;margin-top:-8px}.rt-period-info strong{font-weight:600;color:#334155}.rt-season-date{display:flex;align-items:center;gap:8px}.rt-season-date input{border:1px solid #dbe3ef;border-radius:8px;padding:6px 8px;background:white;color:#334155;font-size:11px}
.rt-panel{background:#fff;border:1px solid #e2e8f0;border-radius:16px;box-shadow:0 1px 3px #0f172a06;padding:18px;min-width:0}.rt-panel-title{display:flex;align-items:center;gap:8px;font-size:18px;font-weight:600;line-height:1.3;margin:0 0 14px;color:#1e293b}.rt-panel-title svg{color:#0284c7;flex-shrink:0}.rt-analysis-grid{display:grid;grid-template-columns:185px minmax(0,1fr);gap:14px;align-items:stretch}.rt-water-grid{grid-template-columns:minmax(0,1fr) 185px}.rt-metrics{display:grid;grid-template-columns:1fr;gap:10px;align-content:start}.rt-metric{position:relative;border:1px solid #e2e8f0;border-top:3px solid;border-radius:13px;padding:11px 13px;background:white;min-width:0}.rt-metric-title{font-size:10px;line-height:1.35;font-weight:700;letter-spacing:.04em;text-transform:uppercase}.rt-average-label{font-size:10px;color:#64748b;margin-top:3px}.rt-metric-number{font-size:29px;font-weight:700;letter-spacing:-1px;color:#0f172a;line-height:1.15;margin:2px 0}.rt-metric-number>span{font-size:11px;letter-spacing:0;margin-left:3px}.rt-limit{font-size:12px;margin:5px 0 6px;color:#64748b;line-height:1.35}.rt-range-badge{display:inline-block;padding:2px 6px;font-size:9px;font-weight:600;border-radius:6px;line-height:1.3}.rt-in-range{background:#eff6ff;color:#0369a1}.rt-out-range{background:#fff1f2;color:#be123c}.rt-no-range{background:#f1f5f9;color:#64748b}.rt-samples{font-size:9px;color:#94a3b8;margin-top:5px}
.rt-chart-shell{min-width:0;border:1px solid #edf1f7;border-radius:13px;padding:10px 9px 8px;display:flex;flex-direction:column;justify-content:center;background:#fff}.rt-chart{min-width:0;width:100%;position:relative}.rt-chart-empty{height:100%;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:9px;color:#94a3b8;text-align:center;padding:20px;font-size:13px}.rt-chart-empty small{font-size:11px;color:#94a3b8}.rt-chart-legend{display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;border-top:1px solid #f1f5f9;padding-top:10px;margin:0 6px}.rt-chart-legend span{display:flex;align-items:center;gap:6px;padding:5px 9px;border:1px solid #edf1f7;border-radius:999px;font-size:9px;text-transform:uppercase;font-weight:600;color:#475569;white-space:nowrap}.rt-chart-legend i,.rt-tooltip-row i{height:8px;width:8px;border-radius:50%;display:inline-block;flex-shrink:0}.rt-tooltip{border:1px solid #dbe3ef;border-radius:12px;padding:10px 12px;box-shadow:0 8px 20px #0f172a18;background:#fffffffa;max-width:min(330px,80vw);font-size:11px}.rt-tooltip-date{font-weight:700;color:#0f4c81;border-bottom:1px solid #edf1f7;padding-bottom:6px;margin-bottom:6px}.rt-tooltip-row{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:5px 0}.rt-tooltip-row span{display:flex;align-items:center;gap:6px;color:#475569}.rt-tooltip-row b{white-space:nowrap}
.rt-compliance-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}.rt-compliance-card{min-width:0;border:1px solid #e2e8f0;border-radius:15px;padding:13px 14px 11px;background:#fff;box-shadow:0 1px 3px #0f172a04}.rt-compliance-card h3{font-size:15px;font-weight:600;color:#334155;margin:0;line-height:1.4}.rt-compliance-range{font-size:14px;color:#64748b;margin:3px 0 0}.rt-donut{width:118px;height:118px;margin:5px auto 0}.rt-donut svg{width:100%;height:100%;font-family:inherit}.rt-svg-number{font-size:21px;font-weight:700;font-family:ui-monospace,monospace;letter-spacing:-.8px}.rt-donut-value{transition:stroke-dasharray .4s ease}.rt-compliance-count{font-size:10px;color:#64748b;text-align:center;margin:0}.rt-water-compliance{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}.rt-compliance-section h2{display:flex;align-items:center;gap:8px;font-size:18px;font-weight:600;margin:0 0 12px}.rt-compliance-section h2 svg{color:#0f4c81}.rt-extra-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px}
@media(max-width:1023px){.rt-current-grid{grid-template-columns:1fr}.rt-analysis-grid,.rt-water-grid{grid-template-columns:1fr}.rt-water-grid .rt-metrics{grid-row:1}.rt-metrics{grid-template-columns:repeat(3,minmax(0,1fr))}.rt-compliance-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.rt-thermo-track{height:60px}}
@media(max-width:639px){.rt-topbar{padding:8px 12px;gap:9px}.rt-heading h1{font-size:21px}.rt-heading p{font-size:10px}.rt-body{padding:14px 12px 28px}.rt-content{gap:16px}.rt-controls{gap:9px}.rt-control{flex:1 1 200px;min-width:0;max-width:100%}.rt-field{padding:0 9px}.rt-field select{width:100%}.rt-field input,.rt-field select,.rt-season-date input{font-size:16px}.rt-sync{flex-basis:100%;justify-content:flex-end}.rt-sync-status{text-align:left;margin-right:auto}.rt-sync-status b{display:inline;margin-right:7px}.rt-current{padding:12px;border-radius:16px}.rt-section-heading h2{font-size:17px}.rt-last-time{padding:5px 8px;font-size:9px}.rt-current-grid{gap:10px}.rt-thermo-panel{padding:10px 7px}.rt-thermo-panel h3{font-size:12px;margin-left:3px}.rt-thermo-grid{gap:2px;padding:9px 2px}.rt-current-number{font-size:20px}.rt-current-number span{font-size:8px}.rt-sensor-label{font-size:8px;min-height:24px;letter-spacing:0}.rt-thermo-track{height:55px;width:12px}.rt-observed-range{font-size:10px;gap:1px}.rt-history-header h2{font-size:18px}.rt-periods{width:100%;justify-content:space-between;border-radius:12px}.rt-period{padding:7px 8px;font-size:10px!important;min-height:36px;border-radius:9px}.rt-panel{padding:12px}.rt-panel-title{font-size:16px;margin-bottom:12px}.rt-analysis-grid{gap:10px}.rt-metrics{gap:6px}.rt-metric{padding:8px 6px;border-radius:10px}.rt-metric-title{font-size:8px;letter-spacing:0;min-height:23px}.rt-average-label{font-size:9px}.rt-metric-number{font-size:22px;letter-spacing:-1px}.rt-metric-number>span{font-size:8px;margin-left:1px}.rt-limit{font-size:11px;min-height:24px;margin:4px 0}.rt-range-badge{font-size:8px;padding:2px 4px}.rt-samples{font-size:8px}.rt-chart-shell{padding:5px 0 8px;border-radius:11px}.rt-chart-legend{gap:5px;padding-top:8px;margin:0 4px}.rt-chart-legend span{font-size:8px;padding:4px 6px;gap:4px}.rt-chart-legend i{height:6px;width:6px}.rt-compliance-grid{gap:10px}.rt-compliance-card{padding:11px 8px}.rt-compliance-card h3{font-size:14px;min-height:2.8em;overflow-wrap:anywhere}.rt-compliance-range{font-size:13px}.rt-donut{width:108px;height:108px}.rt-compliance-count{font-size:9px}.rt-water-compliance{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.rt-water-compliance>article:last-child{grid-column:1/-1}.rt-water-compliance>article:last-child h3{min-height:0}.rt-compliance-section h2{font-size:16px}.rt-period-info{font-size:10px}}
@media(max-width:389px){.rt-thermo-grid{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:12px}.rt-observed-range{font-size:11px;gap:6px}}
@media(prefers-reduced-motion:reduce){.rt-spin{animation:none}.rt-thermo-fill,.rt-donut-value{transition:none}}

/* EVAP v51 — minimalismo y movimiento, sin fuentes externas. */
.rt-sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.evap-resumen-termico{background:#fff}
.rt-body{padding:16px 24px 32px;background:#fff}.rt-content{gap:15px}
.rt-title-strip{border:1px solid #e7edf5;border-radius:999px;padding:5px 12px;min-height:42px;gap:8px;box-shadow:0 1px 2px #0f172a05;flex-wrap:nowrap}
.rt-title-strip .rt-heading h1{font-size:15px;line-height:1.3;letter-spacing:-.24px;display:flex;align-items:center;gap:7px}
.rt-menu-compact{width:29px;height:29px;border:0;border-radius:50%;background:transparent;color:#64748b}
.rt-date-pill{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:6px 12px;border-radius:999px;background:#edf3fd;color:#0f4c81;font-size:12px;font-weight:700;white-space:nowrap;min-height:28px;cursor:pointer;flex-shrink:0}
.rt-date-pill input{position:absolute;inset:0;opacity:0;width:100%;height:100%;cursor:pointer;margin:0;padding:0;border:0;min-width:0}
.rt-date-pill input::-webkit-calendar-picker-indicator{position:absolute;inset:0;width:100%;height:100%;margin:0;cursor:pointer}
.rt-date-pill:focus-within{outline:2px solid #0284c7;outline-offset:2px}
.rt-live-dot{display:inline-block;flex-shrink:0;width:8px;height:8px;border-radius:50%;background:#94a3b8;--pulse:16,185,129}
.rt-live-dot.is-live{background:#10b981;animation:rt-heartbeat 1.9s ease-out infinite}
.rt-live-dot-blue{width:6px;height:6px;--pulse:2,132,199}.rt-live-dot-blue.is-live{background:#0284c7}
@keyframes rt-heartbeat{0%{transform:scale(1);box-shadow:0 0 0 0 rgba(var(--pulse),.45)}50%{transform:scale(1.13);box-shadow:0 0 0 6px rgba(var(--pulse),0)}100%{transform:scale(1);box-shadow:0 0 0 0 rgba(var(--pulse),0)}}
.rt-current{background:#eff3ff;padding:12px;border-color:#e3eafb;border-radius:16px}.rt-section-heading{margin-bottom:9px;gap:7px}.rt-section-heading h2{font-size:17px;letter-spacing:-.15px}.rt-last-time{padding:5px 9px;font-size:10px;gap:5px;white-space:nowrap}
.rt-current-grid{gap:12px;grid-template-columns:repeat(2,minmax(0,1fr))}.rt-thermo-panel{padding:9px;border-radius:13px}.rt-thermo-panel h3{font-size:13px;margin:0 0 6px;line-height:1.25}.rt-thermo-grid{padding:7px 2px 5px;gap:3px;border-radius:10px}.rt-current-number{font-size:21px;line-height:1.06;letter-spacing:-.7px}.rt-current-number span{font-size:9px;letter-spacing:0}.rt-sensor-label{font-size:9px;min-height:15px;margin:2px 0 3px;line-height:1.1;letter-spacing:0}.rt-thermo-track{height:49px;width:12px;margin:0 auto 5px;background:#e5edf9;border-color:#d4e2f7}.rt-observed-range{font-size:10.5px;gap:3px;line-height:1.2}.rt-range-separator{opacity:.6}.rt-thermo-fill{transform-origin:bottom center;animation:rt-fill-up .9s cubic-bezier(.34,1.56,.64,1) both;transition:height .35s ease}
@keyframes rt-fill-up{0%{transform:scaleY(0)}70%{transform:scaleY(1.05)}100%{transform:scaleY(1)}}
.rt-sync-status{font-size:10px}.rt-sync .rt-icon-button{width:33px;height:33px}.rt-history-header{padding-top:12px}
.rt-selection-info{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;border:1px solid #dbe7f6;border-radius:10px;background:#f6f9fe;color:#0f4c81;padding:7px 10px;font-size:11px}.rt-selection-info span{display:flex;align-items:center;gap:5px}.rt-selection-info button{border:1px solid #dbe3ef;background:white;border-radius:7px;padding:5px 9px;font-size:11px;font-weight:600;color:#0f4c81}
.rt-interactive-svg{display:block;overflow:hidden;touch-action:pan-y;user-select:none;-webkit-user-select:none;cursor:crosshair;outline:none}.rt-interactive-svg:focus-visible{outline:2px solid #0284c7;outline-offset:-2px;border-radius:8px}.rt-axis-y{fill:#64748b;font-size:10px;font-weight:500;font-family:ui-monospace,monospace}.rt-time-tick{cursor:pointer;outline:none}.rt-time-tick rect{fill:transparent;transition:fill .25s cubic-bezier(.4,0,.2,1)}.rt-time-tick text{fill:#94a3b8;font-size:10px;font-weight:600;pointer-events:none;transition:fill .25s cubic-bezier(.4,0,.2,1)}.rt-time-tick.is-active rect{fill:#0f172a}.rt-time-tick.is-active text{fill:#fff}.rt-time-tick:focus-visible rect{stroke:#0284c7;stroke-width:2}
.rt-trend-line{stroke-dasharray:1;stroke-dashoffset:1;animation:rt-draw-line 1.4s cubic-bezier(.25,1,.5,1) var(--rt-line-delay,0ms) forwards}.rt-trend-area{opacity:0;animation:rt-area-in .8s ease-in-out var(--rt-area-delay,1800ms) forwards}@keyframes rt-draw-line{to{stroke-dashoffset:0}}@keyframes rt-area-in{to{opacity:.12}}
.rt-time-guide{pointer-events:none;transition:transform .3s cubic-bezier(.16,1,.3,1)}.rt-trend-point{opacity:.85;transition:r .25s ease-out,opacity .25s ease-out}.rt-trend-point.is-active{opacity:1}.rt-point-halo{opacity:0;transition:opacity .25s ease-out}.rt-point-halo.is-active{opacity:.25}.rt-value-badge{animation:rt-badge-in .25s ease-out both;transform-box:fill-box;transform-origin:center}.rt-badge-value{font-size:10px;font-weight:700}@keyframes rt-badge-in{from{opacity:0;transform:translateY(4px) scale(.9)}to{opacity:1;transform:translateY(0) scale(1)}}
.rt-metric-pop{animation:rt-metric-pop .15s ease-in-out both}@keyframes rt-metric-pop{from{opacity:.4}to{opacity:1}}
.rt-donut-value{transition:none}.rt-svg-number{font-size:18px}.rt-panel,.rt-compliance-card,.rt-metric,.rt-thermo-panel{transition:transform .2s cubic-bezier(.4,0,.2,1),box-shadow .2s cubic-bezier(.4,0,.2,1)}
@media(hover:hover) and (pointer:fine){.rt-panel:hover,.rt-compliance-card:hover,.rt-metric:hover,.rt-thermo-panel:hover{transform:translateY(-2px);box-shadow:0 5px 14px #0f172a0d}}
@media(max-width:1023px){.rt-current-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.rt-thermo-grid{gap:2px}.rt-observed-range{font-size:10px;gap:2px}}
@media(max-width:767px){.rt-body{padding:12px 12px 28px}.rt-content{gap:12px}.rt-current-grid{grid-template-columns:1fr}.rt-title-strip{padding:6px 8px;gap:5px}.rt-title-strip .rt-heading h1{font-size:12px;gap:5px}.rt-topbar-actions{width:100%;justify-content:space-between}.rt-date-pill{padding:5px 7px;font-size:10px}.rt-date-pill svg{width:12px}.rt-menu-compact{width:24px;height:28px}.rt-section-heading h2{font-size:15px}.rt-current{padding:9px}.rt-thermo-panel{padding:8px}.rt-thermo-panel h3{font-size:12px}.rt-current-number{font-size:19px}.rt-sensor-label{font-size:8px;min-height:15px}.rt-thermo-track{height:46px}.rt-observed-range{font-size:10px;gap:2px}.rt-controls{gap:7px}.rt-control{flex:1 1 auto}.rt-control>span{font-size:9px}.rt-field select{font-size:12px}.rt-sync{flex-basis:auto;margin-left:auto}.rt-sync-status b{display:block;margin:0}.rt-sync-status{text-align:right}.rt-last-time{font-size:9px}.rt-selection-info{font-size:10px}.rt-time-tick text{font-size:9px}}
@media(max-width:389px){.rt-thermo-grid{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:9px}.rt-observed-range{font-size:11px;gap:4px}.rt-title-strip .rt-heading h1{font-size:11px}.rt-topbar-actions{flex-direction:column;align-items:stretch}.rt-date-pill{font-size:9px}.rt-controls .rt-control{flex-basis:100%}.rt-sync{justify-content:space-between;width:100%}}

@media(max-width:480px){.rt-observed-range{gap:1px;letter-spacing:-.12px}}
/* Mantener estable la zona de interacción al cambiar el contenido de las tarjetas. */
.rt-chart-shell{justify-content:flex-start}
.rt-average-label{min-height:24px;display:flex;align-items:center;line-height:1.2}.rt-samples{min-height:23px;line-height:1.25}
.rt-heading h1{overflow-wrap:anywhere}.rt-content{container-type:inline-size}.rt-thermo-panel{container-type:inline-size}
@container (max-width:700px){.rt-current-grid{grid-template-columns:1fr}.rt-analysis-grid,.rt-water-grid{grid-template-columns:1fr}.rt-water-grid .rt-metrics{grid-row:1}.rt-metrics{grid-template-columns:repeat(3,minmax(0,1fr))}}
@container (max-width:470px){.rt-thermo-grid{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:9px}}

/* EVAP v55 - Diseño compacto compartido: ambiente/pulpa y agua. */
:is(.rt-seal-panel,.rt-water-panel){padding:15px 16px}
:is(.rt-seal-panel,.rt-water-panel) .rt-panel-title{font-size:17px;margin-bottom:10px}
.rt-seal-grid{grid-template-columns:clamp(180px,21%,235px) minmax(0,1fr);gap:10px;align-items:stretch}
.rt-water-grid{grid-template-columns:minmax(0,1fr) clamp(180px,21%,235px);gap:10px;align-items:stretch}
:is(.rt-seal-grid,.rt-water-grid)>.rt-metrics{grid-template-rows:repeat(3,minmax(min-content,1fr));align-content:stretch;gap:7px;min-width:0}
:is(.rt-seal-grid,.rt-water-grid) .rt-metric-compact{padding:8px 10px;border-radius:12px;display:flex;flex-direction:column;justify-content:center;gap:3px;min-width:0}
.rt-metric-compact .rt-metric-title{display:flex;align-items:center;gap:5px;font-size:10px;line-height:1.2;letter-spacing:.02em;min-height:0}
.rt-metric-compact .rt-metric-title i{width:6px;height:6px;border-radius:50%;flex-shrink:0}
.rt-metric-compact .rt-metric-number{font-size:25px;line-height:1.07;margin:0;letter-spacing:-.8px}
.rt-metric-compact .rt-metric-number>span{font-size:10px}
.rt-compact-limit-row{display:flex;align-items:center;flex-wrap:wrap;gap:3px 5px;min-width:0}
.rt-metric-compact .rt-limit{margin:0;min-height:0;font-size:12px;line-height:1.25}
.rt-metric-compact .rt-range-badge{font-size:9px;line-height:1.15;padding:2px 5px;white-space:nowrap}
/* Si una etiqueta ocupa más líneas, el gráfico absorbe la diferencia, no queda un hueco inferior. */
:is(.rt-seal-grid,.rt-water-grid)>.rt-chart-shell{align-self:stretch;justify-content:flex-start;padding:7px 8px 6px;min-height:0}
:is(.rt-seal-grid,.rt-water-grid) .rt-chart{flex:1 0 auto}
:is(.rt-seal-grid,.rt-water-grid) .rt-chart-legend{flex-shrink:0;padding-top:7px}

@media(max-width:1023px){
  :is(.rt-seal-grid,.rt-water-grid){grid-template-columns:1fr}
  :is(.rt-seal-grid,.rt-water-grid)>.rt-metrics{grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:auto;gap:7px}
}
@container (max-width:700px){
  :is(.rt-seal-grid,.rt-water-grid){grid-template-columns:1fr}
  :is(.rt-seal-grid,.rt-water-grid)>.rt-metrics{grid-template-columns:repeat(3,minmax(0,1fr));grid-template-rows:auto;gap:7px}
}
@media(max-width:639px){
  :is(.rt-seal-panel,.rt-water-panel){padding:11px 9px}
  :is(.rt-seal-panel,.rt-water-panel) .rt-panel-title{font-size:15px;margin-bottom:9px}
  :is(.rt-seal-grid,.rt-water-grid){gap:8px}
  :is(.rt-seal-grid,.rt-water-grid)>.rt-metrics{gap:5px}
  :is(.rt-seal-grid,.rt-water-grid) .rt-metric-compact{padding:7px 5px;gap:3px;border-radius:9px;justify-content:flex-start}
  .rt-metric-compact .rt-metric-title{font-size:8px;min-height:20px;align-items:flex-start;gap:3px;overflow-wrap:anywhere;letter-spacing:0}
  .rt-metric-compact .rt-metric-title i{width:5px;height:5px;margin-top:2px}
  .rt-metric-compact .rt-metric-number{font-size:21px}
  .rt-metric-compact .rt-metric-number>span{font-size:8px;margin-left:2px}
  .rt-metric-compact .rt-limit{font-size:11px}
  .rt-metric-compact .rt-range-badge{font-size:8px;padding:2px 3px;white-space:normal}
  .rt-compact-context{font-size:8px}
  :is(.rt-seal-grid,.rt-water-grid)>.rt-chart-shell{padding:5px 0 6px}
}

@media(max-width:480px){.rt-thermo-grid{grid-template-columns:repeat(2,minmax(0,1fr));row-gap:9px}}

/* v58: banner compacto de separación entre temperatura actual e histórico. */
.rt-history-header.rt-history-banner{background:rgba(237,242,255,.7);border:1px solid #e2e8f0;border-top:4px solid #006a99;border-radius:16px;padding:10px 14px;gap:12px;box-shadow:0 1px 3px #0f172a06;min-width:0}
.rt-history-banner .rt-history-heading{display:flex;align-items:center;gap:9px;min-width:0;flex:1 1 290px}
.rt-history-banner .rt-history-icon{width:32px;height:32px;border-radius:50%;background:#006a99;color:#fff;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.rt-history-banner .rt-history-copy{min-width:0}
.rt-history-banner h2{font-size:20px;font-weight:700;line-height:1.15;letter-spacing:-.35px;color:#0f172a;margin:0}
.rt-history-banner p{font-size:11px;color:#475569;line-height:1.3;margin:3px 0 0;font-weight:400}
.rt-history-banner .rt-periods{width:auto;flex:0 1 auto;max-width:100%;gap:2px;padding:3px;border:1px solid #c5daef;border-radius:999px;background:#fff;box-shadow:0 1px 2px #0f172a06}
.rt-history-banner .rt-period{min-height:29px;border-radius:999px;padding:5px 12px;font-size:10px!important;font-weight:500!important;color:#475569}
.rt-history-banner .rt-period[aria-pressed=true]{background:#006a99;color:#fff;font-weight:700!important;box-shadow:0 1px 3px #006a9920}
.rt-history-banner .rt-period:focus-visible{outline:2px solid #0284c7;outline-offset:2px}
@container (max-width:700px){
  .rt-history-banner .rt-history-heading{flex:1 1 100%}
  .rt-history-banner .rt-periods{width:100%;flex:1 1 100%;justify-content:space-between}
  .rt-history-banner .rt-period{flex:1 1 auto;padding:6px 7px;min-height:33px}
}
@media(max-width:700px){
  .rt-history-header.rt-history-banner{padding:9px 10px;gap:8px;border-radius:12px}
  .rt-history-banner .rt-history-heading{flex:1 1 100%;gap:8px}
  .rt-history-banner .rt-history-icon{width:28px;height:28px}
  .rt-history-banner h2{font-size:16px}
  .rt-history-banner p{font-size:10px}
  .rt-history-banner .rt-periods{width:100%;flex:1 1 100%;justify-content:space-between}
  .rt-history-banner .rt-period{flex:1 1 auto;min-width:0;min-height:33px;padding:5px 4px;font-size:9px!important}
}

/* EVAP v60: separador discreto entre cumplimiento de pulpa/ambiente y curvas de agua. */
.rt-section-divider{border:0;border-top:1px solid #e2e8f0;height:0;width:100%;flex-shrink:0;margin:4px 0}
@media(max-width:639px){.rt-section-divider{margin:1px 0}}

/* EVAP v59: encabezado compartido, leyenda horizontal y tarjetas sin pie repetido. */
.rt-compliance-section-heading{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 16px;margin:0 0 12px;min-width:0}
.rt-compliance-section-heading h2{margin:0;min-width:0;line-height:1.3}
.rt-compliance-section-heading h2 svg{flex-shrink:0}
.rt-compliance-key{display:flex;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:6px 18px;margin-left:auto;min-width:0;max-width:100%}
.rt-compliance-key span{display:inline-flex;align-items:center;gap:5px;font-size:10px;font-weight:500;line-height:1.3;color:#64748b;white-space:nowrap;text-transform:uppercase}
.rt-compliance-key i{display:block;width:7px;height:7px;flex:0 0 7px;border-radius:50%}
.rt-compliance-key b{font-weight:700;color:#334155}
@media(max-width:639px){
  .rt-compliance-section-heading{align-items:flex-start;gap:7px;margin-bottom:9px}
  .rt-compliance-key{justify-content:flex-start;margin-left:0;gap:6px 10px}
  .rt-compliance-key span{font-size:9px;gap:4px}
}

/* EVAP v64: en movil, reservar toda la primera fila al titulo y menu. */
@media(max-width:767px){
  .rt-topbar.rt-title-strip{display:grid;grid-template-columns:32px minmax(0,1fr);align-items:center;column-gap:8px;row-gap:6px;padding:8px 10px;border-radius:15px;min-height:0}
  .rt-title-strip .rt-menu-compact{grid-column:1;grid-row:1;width:32px;height:32px}
  .rt-title-strip .rt-heading{grid-column:2;grid-row:1;min-width:0}
  .rt-title-strip .rt-heading:first-child{grid-column:1/-1}
  .rt-title-strip .rt-heading h1{font-size:15px;line-height:1.3;letter-spacing:-.2px;gap:6px;white-space:normal;word-break:normal;overflow-wrap:break-word}
  .rt-title-strip .rt-topbar-actions{grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:8px;width:100%;min-width:0}
  .rt-title-strip .rt-sync{width:auto;min-width:0;margin:0;gap:6px;justify-content:space-between}
  .rt-title-strip .rt-sync-status{min-width:0;text-align:left;font-size:10px;line-height:1.3;margin:0;white-space:normal;overflow-wrap:break-word}
  .rt-title-strip .rt-sync-status b{display:block;margin:0}
  .rt-title-strip .rt-sync .rt-icon-button{width:34px;height:34px}
  .rt-title-strip .rt-date-pill{min-height:34px;padding:5px 8px;font-size:10px;gap:5px}
}

@media(prefers-reduced-motion:reduce){.evap-resumen-termico *,.evap-resumen-termico *::before,.evap-resumen-termico *::after{animation:none!important;transition:none!important;scroll-behavior:auto!important}.rt-trend-line{stroke-dasharray:none;stroke-dashoffset:0}.rt-trend-area{opacity:.12}.rt-panel:hover,.rt-compliance-card:hover,.rt-metric:hover,.rt-thermo-panel:hover{transform:none}.rt-value-badge,.rt-metric-pop{opacity:1}.rt-thermo-fill{transform:none}}

`;

export default function ResumenTermicoModule({ usuario, onAbrirMenu }) {
  const compacta = usePantallaCompacta();
  const [modelo, setModelo] = useState(null);
  const [planta, setPlanta] = useState(null);
  const [fecha, setFecha] = useState(() => fechaActualChile());
  const [inicioTemporada, setInicioTemporada] = useState('');
  const [periodo, setPeriodo] = useState('24h');
  const estado = 'todos';
  const [seleccionHora, setSeleccionHora] = useState(null);
  const [ahora, setAhora] = useState(Date.now());
  const [sincronizacion, setSincronizacion] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const peticion = useRef(null);
  const secuencia = useRef(0);
  const activo = useRef(true);
  const fechaElegida = useRef(false);
  const primeraCarga = useRef(true);
  const plantaSesion = String(usuario?.planta_id ?? usuario?.plantaId ?? '').trim().toUpperCase();

  const cargarDatos = useCallback(async (manual = false) => {
    if (!manual && peticion.current) return;
    if (manual) peticion.current?.abort();
    const controlador = new AbortController();
    const id = ++secuencia.current;
    peticion.current = controlador;
    setCargando(true);
    let vencio = false;
    const tiempo = setTimeout(() => { vencio = true; controlador.abort(); }, 20000);
    try {
      const consultar = async ruta => {
        const respuesta = await fetch(`${API_URL}${ruta}`, { signal: controlador.signal, credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
        if (!respuesta.ok) throw new Error(`No fue posible consultar las temperaturas (${respuesta.status}).`);
        try {
          return await respuesta.json();
        } catch (e) {
          if (e.name === 'AbortError') throw e;
          throw new Error('El servidor no devolvió los datos de temperaturas en el formato esperado.');
        }
      };
      const [datos, identidad] = await Promise.all([
        consultar('/api/digitacion/temperaturas/exportar'), consultar('/api/planta')
      ]);
      if (!identidad?.plantaId) throw new Error('No fue posible verificar la planta del registro.');
      if (plantaSesion && String(identidad.plantaId).toUpperCase() !== plantaSesion) {
        throw new Error('La planta de la sesión no coincide con la conexión actual. Revisa la conexión de EVAP.');
      }
      const normalizado = normalizarDatosTermicos(datos);
      if (!activo.current || id !== secuencia.current) return;
      const fechaHoy = fechaActualChile();
      const fechas = normalizado.registros.map(r => r.fechaCivil).filter(f => f && f <= fechaHoy).sort();
      if (primeraCarga.current) {
        if (!fechaElegida.current && fechas.length) setFecha(fechas[fechas.length - 1]);
        setInicioTemporada(fechas[0] || fechaHoy);
        primeraCarga.current = false;
      }
      setModelo(normalizado);
      setPlanta(identidad);
      setSincronizacion(Date.now());
      setAhora(Date.now());
      setError('');
    } catch (e) {
      if (!activo.current || id !== secuencia.current) return;
      if (e.name === 'AbortError' && !vencio) return;
      controlador.abort();
      setError(vencio ? 'La consulta tardó demasiado. Puedes volver a actualizar.' : (e.message || 'No fue posible cargar las temperaturas.'));
    } finally {
      clearTimeout(tiempo);
      if (id === secuencia.current) {
        peticion.current = null;
        if (activo.current) setCargando(false);
      }
    }
  }, [plantaSesion]);

  useEffect(() => {
    activo.current = true;
    // Una sesión de otra planta nunca conserva las lecturas de la planta anterior.
    setModelo(null);
    setPlanta(null);
    setSincronizacion(null);
    setError('');
    setFecha(fechaActualChile());
    setInicioTemporada('');
    primeraCarga.current = true;
    fechaElegida.current = false;
    cargarDatos(true);
    const actualizarVisible = () => { if (!document.hidden) cargarDatos(); };
    const timer = setInterval(actualizarVisible, 30000);
    document.addEventListener('visibilitychange', actualizarVisible);
    window.addEventListener('focus', actualizarVisible);
    window.addEventListener('online', actualizarVisible);
    return () => {
      activo.current = false;
      ++secuencia.current;
      peticion.current?.abort();
      peticion.current = null;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', actualizarVisible);
      window.removeEventListener('focus', actualizarVisible);
      window.removeEventListener('online', actualizarVisible);
    };
  }, [cargarDatos]);

  const puntos = useMemo(() => {
    const conocidos = new Set(THERMAL_POINTS.map(p => p.codigo));
    const extras = (modelo?.puntos || []).filter(p => !conocidos.has(p.codigo)).map(p => ({ ...p, color: '#64748b', min: null, max: null }));
    return [...THERMAL_POINTS, ...extras];
  }, [modelo]);
  const porCodigo = useMemo(() => Object.fromEntries(puntos.map(p => [p.codigo, p])), [puntos]);
  const intervalo = useMemo(() => resolverPeriodoResumenTermico({ periodo, fecha, ahora, inicioTemporada: inicioTemporada && inicioTemporada <= fecha ? inicioTemporada : fecha }), [periodo, fecha, ahora, inicioTemporada]);
  const registros = modelo?.registros || [];
  const seleccion = useMemo(() => filtrarRegistrosTermicos(registros, { ...intervalo, estado }), [registros, intervalo, estado]);
  const registrosActuales = useMemo(() => filtrarRegistrosTermicos(registros, { desde: fechaInicioCivil(fecha), hasta: intervalo.hasta, estado }), [registros, fecha, intervalo.hasta, estado]);
  const resumen = useMemo(() => resumirDatosTermicos(seleccion, puntos), [seleccion, puntos]);
  const actual = useMemo(() => resumirDatosTermicos(registrosActuales, puntos), [registrosActuales, puntos]);
  const diaria = periodo === 'mes' || periodo === 'temporada';
  const serie = useMemo(() => construirSerieTermica(seleccion, { diaria, puntos }), [seleccion, diaria, puntos]);
  const claveFiltro = [planta?.plantaId || plantaSesion, fecha, periodo, estado, inicioTemporada].join('|');
  const filaSeleccionada = seleccionHora?.clave === claveFiltro ? serie.find(f => f.timestamp === seleccionHora.timestamp) || null : null;
  const elegirHora = useCallback(timestamp => {
    setSeleccionHora(anterior => timestamp === null ? null : anterior?.clave === claveFiltro && anterior.timestamp === timestamp ? anterior : { clave: claveFiltro, timestamp });
  }, [claveFiltro]);
  useEffect(() => { setSeleccionHora(null); }, [claveFiltro]);
  const ultimaRonda = registrosActuales[registrosActuales.length - 1];
  // El pulso representa sincronización del servidor, no sensores conectados directamente.
  const enVivo = Boolean(modelo && sincronizacion && !error && Date.now() - sincronizacion < 90000 && (typeof navigator === 'undefined' || navigator.onLine !== false) && fecha === fechaActualChile(ahora));
  const diagnostico = modelo?.diagnostico;
  const avisosDatos = [];
  if (diagnostico?.registrosInvalidos) avisosDatos.push(`${diagnostico.registrosInvalidos} registros con fecha, turno u hora inválidos`);
  if (diagnostico?.medicionesInvalidas) avisosDatos.push(`${diagnostico.medicionesInvalidas} valores de temperatura inválidos`);
  const conflictosDatos = (diagnostico?.valoresEnConflicto || 0) + (diagnostico?.fechasEnConflicto || 0);
  const extras = puntos.filter(p => !THERMAL_POINTS.some(t => t.codigo === p.codigo) && (resumen.porPunto[p.codigo]?.n || actual.porPunto[p.codigo]?.n));
  const cambiarFecha = nueva => {
    if (!nueva) return;
    fechaElegida.current = true;
    setFecha(nueva);
    setAhora(Date.now());
  };
  const syncHora = sincronizacion ? new Intl.DateTimeFormat('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(sincronizacion)) : '—';

  return (
    <div className="evap-resumen-termico">
      <style>{estilos}</style>
      <main className="rt-body"><div className="rt-content">
        <header className="rt-topbar rt-title-strip">
          {onAbrirMenu && <button type="button" className="rt-icon-button rt-menu-compact" onClick={onAbrirMenu} aria-label="Abrir menú lateral"><Menu size={17}/></button>}
          <div className="rt-heading"><h1><i className={`rt-live-dot ${enVivo ? 'is-live' : ''}`} title={enVivo ? 'Datos sincronizados del servidor' : 'Consulta histórica o sin sincronización'}/>Control Temperatura en Línea de Proceso</h1><span className="rt-sr-only">Resumen térmico{planta?.plantaNombre ? ` · ${planta.plantaNombre}` : ''}</span></div>
          <div className="rt-topbar-actions">
            <div className="rt-sync"><div className="rt-sync-status" aria-live="polite"><b>{cargando ? 'Actualizando…' : error ? 'Actualización pendiente' : 'Datos sincronizados'}</b>{sincronizacion ? `Última consulta: ${syncHora} hrs` : 'Consultando registros guardados'}</div><button type="button" className="rt-icon-button" disabled={cargando} onClick={() => cargarDatos(true)} aria-label="Actualizar temperaturas"><RefreshCw size={17} className={cargando ? 'rt-spin' : ''} /></button></div>
            <label className="rt-date-pill"><CalendarDays size={14}/><span aria-hidden="true">{fechaVisible(fecha)}</span><input type="date" aria-label="Fecha activa del resumen térmico" value={fecha} max={fechaActualChile(ahora)} onChange={e=>cambiarFecha(e.target.value)}/></label>
          </div>
        </header>
        {error && <div className="rt-notice" role="alert"><AlertCircle size={17} /><span>{error}{modelo ? ' Se mantienen visibles los últimos datos recibidos.' : ''}</span></div>}
        {!modelo && cargando && <div className="rt-notice rt-loading" role="status"><RefreshCw size={16} className="rt-spin" /><span>Cargando las mediciones de Control Temperatura…</span></div>}
        {(avisosDatos.length > 0 || conflictosDatos > 0) && <div className="rt-notice rt-data-notice" role="status"><AlertCircle size={17} /><span>{avisosDatos.length > 0 ? `No se incluyeron ${avisosDatos.join(' y ')} en los cálculos. ` : ''}{conflictosDatos > 0 ? `Hay ${conflictosDatos} diferencias en registros repetidos; revisa las mediciones originales en Control Temperatura.` : 'Revisa las mediciones originales en Control Temperatura.'}</span></div>}
        <section className="rt-current" aria-labelledby="rt-current-title">
          <div className="rt-section-heading"><h2 id="rt-current-title">Temperatura Actual</h2><div className="rt-last-time"><i className={`rt-live-dot rt-live-dot-blue ${enVivo && ultimaRonda ? 'is-live' : ''}`} aria-hidden="true"/><Clock3 size={13} />Última medición: <b>{ultimaRonda ? `${horaCivil(ultimaRonda.timestamp)} hrs` : 'Sin registros'}</b></div></div>
          <div className="rt-current-grid">
            <div className="rt-thermo-panel"><h3><i style={{ background: '#b91c1c' }} />Temperaturas de pulpa</h3><div className="rt-thermo-grid">{PULPA.map((c,i) => <ThermometerCard key={c} punto={porCodigo[c]} datos={actual.porPunto[c]} indice={i} />)}</div></div>
            <div className="rt-thermo-panel"><h3><i style={{ background: '#0284c7' }} />T° Agua Estanques y Ambiente</h3><div className="rt-thermo-grid">{AGUA_AMBIENTE.map((c,i) => <ThermometerCard key={c} punto={porCodigo[c]} datos={actual.porPunto[c]} indice={i+PULPA.length} />)}</div></div>
          </div>
          <p className="rt-sr-only">{fechaVisible(fecha)} · Última lectura válida de cada punto. Mínimos y máximos permitidos según el rango térmico de cada punto.</p>
        </section>
        <div className="rt-history-header rt-history-banner">
          <div className="rt-history-heading">
            <span className="rt-history-icon" aria-hidden="true"><History size={19} strokeWidth={2.4} /></span>
            <div className="rt-history-copy"><h2>Histórico de Operación</h2><p>Evolución horaria y cumplimiento de límites de temperatura</p></div>
          </div>
          <div className="rt-periods" role="group" aria-label="Período del histórico térmico">{PERIODOS.map(p => <button key={p.id} type="button" className="rt-period" aria-pressed={periodo === p.id} onClick={() => { setPeriodo(p.id); setAhora(Date.now()); }}>{p.texto}</button>)}</div></div>
        {periodo === 'temporada' && <div className="rt-period-info"><label className="rt-season-date">Inicio de temporada<input type="date" aria-label="Inicio de temporada térmica" value={inicioTemporada && inicioTemporada <= fecha ? inicioTemporada : fecha} max={fecha} onChange={e => e.target.value && setInicioTemporada(e.target.value)} /></label></div>}
        <section className="rt-panel rt-seal-panel" aria-labelledby="rt-seal-title"><h2 className="rt-panel-title" id="rt-seal-title">Temperatura Promedio ambiente y pulpa sala de proceso</h2><div className="rt-analysis-grid rt-seal-grid"><div className="rt-metrics">{SELLADO.map(c => <MetricCard key={c} punto={porCodigo[c]} datos={resumen.porPunto[c]} compacta />)}</div><ThermalChart alturaEscritorio={260} titulo="Evolución de ambiente y pulpa sala de proceso" serie={serie} puntos={SELLADO.map(c => porCodigo[c])} compacta={compacta} diaria={diaria} variosDias={periodo !== '24h'} seleccionada={filaSeleccionada?.timestamp ?? null} onSeleccion={elegirHora} claveAnimacion={claveFiltro} /></div></section>
        <section className="rt-compliance-section" aria-labelledby="rt-compliance-pulpa-ambiente"><div className="rt-compliance-section-heading"><h2 id="rt-compliance-pulpa-ambiente"><ShieldCheck size={20} />Cumplimiento térmico - Pulpa y Ambiente</h2><ComplianceLegend punto={porCodigo[CUMPLIMIENTO[0]]} /></div><div className="rt-compliance-grid">{CUMPLIMIENTO.map(c => <ComplianceCard key={c} punto={porCodigo[c]} datos={resumen.porPunto[c]} />)}</div></section>
        <hr className="rt-section-divider" aria-hidden="true" />
        <section className="rt-panel rt-water-panel" aria-labelledby="rt-water-title"><h2 className="rt-panel-title" id="rt-water-title">Temperatura de agua en línea de proceso</h2><div className="rt-analysis-grid rt-water-grid"><ThermalChart alturaEscritorio={260} titulo="Evolución térmica de los tres estanques" serie={serie} puntos={AGUA.map(c => porCodigo[c])} compacta={compacta} diaria={diaria} variosDias={periodo !== '24h'} seleccionada={filaSeleccionada?.timestamp ?? null} onSeleccion={elegirHora} claveAnimacion={claveFiltro} /><div className="rt-metrics">{AGUA.map(c => <MetricCard key={c} punto={porCodigo[c]} datos={resumen.porPunto[c]} filaSeleccionada={filaSeleccionada} diaria={diaria} compacta />)}</div></div></section>
        <section className="rt-compliance-section" aria-labelledby="rt-compliance-water"><div className="rt-compliance-section-heading"><h2 id="rt-compliance-water"><ShieldCheck size={20} />Cumplimiento térmico · Estanques de agua</h2><ComplianceLegend punto={porCodigo[AGUA[0]]} /></div><div className="rt-water-compliance">{AGUA.map((c, i) => <ComplianceCard key={c} punto={porCodigo[c]} datos={resumen.porPunto[c]} titulo={`Estanque ${i + 1} · ${['Vaciado', 'Cort. Pedicelo', 'Fungicida'][i]}`} />)}</div></section>
        {extras.length > 0 && <section className="rt-panel"><h2 className="rt-panel-title"><Thermometer size={20} />Otros puntos registrados</h2><div className="rt-extra-grid">{extras.map(p => <MetricCard key={p.codigo} punto={p} datos={resumen.porPunto[p.codigo]} />)}</div></section>}
      </div></main>
    </div>
  );
}
