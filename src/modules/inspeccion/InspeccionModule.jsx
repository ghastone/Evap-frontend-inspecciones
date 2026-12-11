// EVAP v73 - Peso entero por caja y distribucion compacta; conserva sesiones v71 y horarios v70.
import React, { useState, useEffect, useRef } from 'react';
import {
  Check, AlertTriangle, Menu, Users, LogOut,
  Trash2, X, ArrowLeft
} from 'lucide-react';
import FotografiasProceso from './FotografiasProceso';
import { API_URL } from '../../config/api.js';
import { formatearHoraChile, fechaInstanteChile } from '../../config/horarioProceso.js';
const SUM_CALIDAD = 'Sumatoria de calidad';
const SUM_CONDICION = 'Sumatoria de condición';
// Validacion del catalogo maestro de Ajustes. El snapshot del proceso solo sirve
// como respaldo temporal si el servidor de parametros no responde.
const catalogoCalificacionValido = parametros =>
  Array.isArray(parametros?.calidad) &&
  Array.isArray(parametros?.condicion) &&
  parametros.calidad.some(p => p.nombre === 'Sumatoria de calidad') &&
  parametros.condicion.some(p => p.nombre === 'Sumatoria de condición');

// El valor 0 °C es válido. Acepta coma/punto y hasta dos decimales.
const leerTempPulpa = valor => {
  if (valor == null || String(valor).trim() === '') return null;
  const texto = String(valor).trim().replace(',', '.');
  if (!/^-?\d{1,4}(?:\.\d{1,2})?$/.test(texto)) return null;
  const numero = Number(texto);
  return Number.isFinite(numero) ? numero : null;
};
// Peso entero por caja. El rango es una advertencia, no una restriccion de guardado.
const pesoEnteroValido = valor => valor == null || valor === '' ||
  (/^\d+$/.test(String(valor)) && Number(valor) <= 2147483647);
const pesoFueraRango = valor => valor != null && valor !== '' &&
  (Number(valor) < 2000 || Number(valor) > 5500);
const clasePeso = valor => pesoFueraRango(valor)
  ? 'bg-[#fef3c7] border-[#facc15] text-[#854d0e]'
  : 'bg-white border-[#e2e8f0] text-[#0f172a]';
const tituloPeso = valor => pesoFueraRango(valor)
  ? 'Peso fuera del rango recomendado (2000–5500). Se permite guardar.'
  : 'Peso entero. Rango recomendado: 2000–5500.';
const crearMapaDefectos = nombres => Object.fromEntries(nombres.map(nombre => [nombre, 0]));
const sincronizarMapa = (actual, nombres) => Object.fromEntries(nombres.map(nombre => [nombre, actual?.[nombre] ?? 0]));
const sumarDefectos = (mapa, nombres) => nombres.reduce((total, nombre) => total + (parseInt(mapa?.[nombre]) || 0), 0);
const numeroParametro = valor => {
  const n = Number(String(valor ?? '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const nivelPorLimite = (pct, lim1, lim2) => {
  if (lim1 === null || lim2 === null) return 1;
  return pct > lim2 ? 3 : pct > lim1 ? 2 : 1;
};
// Misma consolidación que DashboardLiveView: cajas guardadas + cajaActual de
// cada sesión /api/live, filtrando los defectos por el catálogo del proceso.
// Función pura: el acumulado nunca modifica las cajas usadas para inspeccionar.
const calcularResumenAcumuladoEquipo = (cajasEntrada, parametrosEntrada) => {
  const cajas = Array.isArray(cajasEntrada) ? cajasEntrada : [];
  const calidadConfig = Array.isArray(parametrosEntrada?.calidad) ? parametrosEntrada.calidad : [];
  const condicionConfig = Array.isArray(parametrosEntrada?.condicion) ? parametrosEntrada.condicion : [];
  const defectosCalidad = calidadConfig.filter(p => p.nombre !== SUM_CALIDAD);
  const defectosCondicion = condicionConfig.filter(p => p.nombre !== SUM_CONDICION);
  const nombresCalidad = new Set(defectosCalidad.map(p => p.nombre));
  const nombresCondicion = new Set(defectosCondicion.map(p => p.nombre));
  const mapaCalidad = new Map(calidadConfig.map(p => [p.nombre, p]));
  const mapaCondicion = new Map(condicionConfig.map(p => [p.nombre, p]));
  const obtenerLimitesCalidad = nombre => {
    const p = mapaCalidad.get(nombre);
    if (!p) return null;
    const lim1 = numeroParametro(p.limAB), lim2 = numeroParametro(p.limBC);
    return lim1 === null || lim2 === null ? null : { lim1, lim2 };
  };
  const obtenerLimitesCondicion = nombre => {
    const p = mapaCondicion.get(nombre);
    if (!p) return null;
    const lim1 = numeroParametro(p.lim12), lim2 = numeroParametro(p.lim23);
    return lim1 === null || lim2 === null ? null : { lim1, lim2 };
  };

  let totalFrutos = 0, totalCal = 0, totalCond = 0;
  const lightBrix = [], darkBrix = [];
  const agregadoCal = {}, agregadoCond = {};
  cajas.forEach(c => {
    totalFrutos += parseInt(c.frutos, 10) || 0;
    const brix = parseFloat(c.brix);
    if (Number.isFinite(brix) && brix > 0) {
      if (c.color === 'Light') lightBrix.push(brix);
      if (c.color === 'Dark') darkBrix.push(brix);
    }
    Object.entries(c.defCalidad || {}).forEach(([def, val]) => {
      if (!nombresCalidad.has(def)) return;
      const v = parseInt(val, 10) || 0;
      totalCal += v;
      if (v > 0) agregadoCal[def] = (agregadoCal[def] || 0) + v;
    });
    Object.entries(c.defCondicion || {}).forEach(([def, val]) => {
      if (!nombresCondicion.has(def)) return;
      const v = parseInt(val, 10) || 0;
      totalCond += v;
      if (v > 0) agregadoCond[def] = (agregadoCond[def] || 0) + v;
    });
  });
  const pCal = totalFrutos ? (totalCal / totalFrutos) * 100 : 0;
  const pCond = totalFrutos ? (totalCond / totalFrutos) * 100 : 0;
  const pExp = totalFrutos ? Math.max(0, 100 - pCal - pCond) : 100;
  const sumCal = obtenerLimitesCalidad(SUM_CALIDAD);
  const sumCond = obtenerLimitesCondicion(SUM_CONDICION);
  const parametrosValidos = Boolean(sumCal && sumCond);
  let peorNotaCalidad = 1, peorNotaCondicion = 1;
  const evaluar = (pct, limites) => {
    if (!limites) return 1;
    if (pct > limites.lim2) return 3;
    if (pct > limites.lim1) return 2;
    return 1;
  };
  if (parametrosValidos && totalFrutos > 0) {
    peorNotaCalidad = Math.max(peorNotaCalidad, evaluar(pCal, sumCal));
    peorNotaCondicion = Math.max(peorNotaCondicion, evaluar(pCond, sumCond));
    defectosCalidad.forEach(p => {
      const pct = ((agregadoCal[p.nombre] || 0) / totalFrutos) * 100;
      peorNotaCalidad = Math.max(peorNotaCalidad, evaluar(pct, obtenerLimitesCalidad(p.nombre)));
    });
    defectosCondicion.forEach(p => {
      const pct = ((agregadoCond[p.nombre] || 0) / totalFrutos) * 100;
      peorNotaCondicion = Math.max(peorNotaCondicion, evaluar(pct, obtenerLimitesCondicion(p.nombre)));
    });
  }
  const letra = peorNotaCalidad === 3 ? 'C' : peorNotaCalidad === 2 ? 'B' : 'A';
  const numeroNota = String(peorNotaCondicion);
  const calificacion = parametrosValidos && totalFrutos > 0 ? `${letra}${numeroNota}` : '-';
  const estado = parametrosValidos && totalFrutos > 0
    ? (letra === 'C' || numeroNota === '3' ? 'Objetado' : 'Aprobado')
    : 'Evaluando';
  const promedioBrix = arr => arr.length
    ? (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1).replace('.', ',')
    : '0,0';
  return {
    totalFrutos, totalCal, totalCond, pCal, pCond, pExp, calificacion, estado,
    cajasEvaluadas: cajas.length, agregadoCal, agregadoCond,
    promLight: promedioBrix(lightBrix), promDark: promedioBrix(darkBrix),
  };
};

// Ficha compacta para el resumen móvil; no altera los cálculos existentes.
const MetricaAcumuladaMovil = ({ etiqueta, children, claseValor = '' }) => (
  <div className="flex min-h-[60px] min-w-0 flex-col items-center justify-center rounded-xl border border-[#F1F5F9] bg-[#F8FAFC] px-1.5 py-2 text-center">
    <span className="w-full truncate text-[10px] font-semibold leading-tight text-[#64748B]">{etiqueta}</span>
    <div className={`mt-1 w-full min-w-0 text-[14px] font-bold leading-tight tabular-nums text-[#0F172A] ${claseValor}`}>
      {children}
    </div>
  </div>
);

export default function InspeccionModule({
  datosProceso,
  usuarioActual,
  onRenovarSesion,
  onFinishedInspection,
  onAbrirMenu,
  onVolver
}) {
  // 🔥 Extraemos todas las nuevas variables colaborativas inyectadas por NuevoProceso
  const {
    numProceso, exportadoraSel, csgSel, variedadSel, productorNombre, huertoNombre,
    procesoIdBD, isColaborativo, nextCajaColaborativa, cajasPreviasColaborativas, horaInicioAsignada, clientIdColaborativo
  } = datosProceso || {};
  const DRAFT_KEY = isColaborativo && procesoIdBD ? `draft_inspeccion_colab_${procesoIdBD}` : `draft_inspeccion_${numProceso}`;
  const liveClientIdRef = useRef(clientIdColaborativo || `live-${procesoIdBD || numProceso || 'proceso'}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`);
  const CLIENT_STORAGE_KEY = numProceso ? `evap_collab_client_${numProceso}` : null;
  const livePayloadRef = useRef(null);
  const finalizandoLocalRef = useRef(false);
  useEffect(() => { if (CLIENT_STORAGE_KEY && liveClientIdRef.current) localStorage.setItem(CLIENT_STORAGE_KEY, liveClientIdRef.current); }, [CLIENT_STORAGE_KEY]);
  // ==========================================
  // INICIALIZACIÓN PEREZOSA (LAZY INIT)
  // ==========================================
  const getDraft = () => {
    if (!numProceso) return null;
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch (e) {
      return null;
    }
  };
  const draftInit = getDraft();
  // 🔥 MODO COLABORATIVO: Inicializamos con las cajas que vengan de la BD si nos unimos
  const [cajas, setCajas] = useState(() => {
    if (isColaborativo) return Array.isArray(cajasPreviasColaborativas) ? cajasPreviasColaborativas : [];
    if (draftInit?.cajas && draftInit.cajas.length > 0) return draftInit.cajas;
    return [];
  });
  // En colaborativo el número visible viene reservado por el servidor para este inspector.
  const numCajaInicial = isColaborativo ? (nextCajaColaborativa || 1) : (draftInit?.cajaActual?.numCaja || 1);
  const [cajaActual, setCajaActual] = useState(() => {
    const base = draftInit?.cajaActual || { frutos: '100', calibre: '', tempPulpa: '', brix: '', peso: '', color: '', observacion: '', defCalidad: {}, defCondicion: {} };
    return { ...base, tempPulpa: base.tempPulpa ?? '', peso: base.peso ?? '', observacion: base.observacion || '', numCaja: numCajaInicial };
  });
  const [horaInicio, setHoraInicio] = useState(isColaborativo ? (horaInicioAsignada || null) : (draftInit?.horaInicio || horaInicioAsignada || null));
  const [tabDefectos, setTabDefectos] = useState('calidad');
  const [showModalFinalizar, setShowModalFinalizar] = useState(false);
  const [showModalCancelar, setShowModalCancelar] = useState(false);
  const [confirmandoCancelacionTotal, setConfirmandoCancelacionTotal] = useState(false);
  const [anulandoCaja, setAnulandoCaja] = useState(false);
  const [cancelandoProceso, setCancelandoProceso] = useState(false);
  const [showModalExitoGuardado, setShowModalExitoGuardado] = useState(false);
  const [mensajeExito, setMensajeExito] = useState('');
  const [haVistoCondicion, setHaVistoCondicion] = useState(false);
  const [procesoCerradoRemotamente, setProcesoCerradoRemotamente] = useState(null);
  const [otrosInspectoresFinalizacion, setOtrosInspectoresFinalizacion] = useState(0);
  const [usuariosEnInspeccion, setUsuariosEnInspeccion] = useState(1);
  const [usuariosProceso, setUsuariosProceso] = useState(() => [{ username: usuarioActual?.username || datosProceso?.username || 'Usuario' }]);
  const [mostrarUsuariosProceso, setMostrarUsuariosProceso] = useState(false);
  const operacionCajasRef = useRef(false);
  const revisionCajasRef = useRef(0);
  const firmaCajasServidorRef = useRef('');
  const cajaOriginalEdicionRef = useRef(null);
  const [guardandoEdicionCaja, setGuardandoEdicionCaja] = useState(false);
  const iniciarOperacionCajas = () => { operacionCajasRef.current = true; revisionCajasRef.current++; };
  const terminarOperacionCajas = () => {
    revisionCajasRef.current++; operacionCajasRef.current = false;
    firmaCajasServidorRef.current = ''; firmaAcumuladoEquipoRef.current = '';
  };
  const [snapshotAcumuladoEquipo, setSnapshotAcumuladoEquipo] = useState(null);
  // Catalogo vivo exclusivo de la tarjeta Acumulado: no modifica una caja a medio llenar.
  const [parametrosAcumuladoVivo, setParametrosAcumuladoVivo] = useState(null);
  const firmaAcumuladoEquipoRef = useRef('');
  const [fotosProceso, setFotosProceso] = useState({ light: false, dark: false });
  const [fotoLightLocal, setFotoLightLocal] = useState(null);
  const [fotoDarkLocal, setFotoDarkLocal] = useState(null);
  const [abandonando, setAbandonando] = useState(false);
  // Bloqueo de UI mientras guarda en servidor
  const [guardandoCaja, setGuardandoCaja] = useState(false);
  const [paramsCalidad, setParamsCalidad] = useState([]);
  const [paramsCondicion, setParamsCondicion] = useState([]);
  const [parametrosListos, setParametrosListos] = useState(false);
  const [errorParametros, setErrorParametros] = useState(false);
  const defectosCalidad = paramsCalidad.filter(p => p.nombre !== SUM_CALIDAD);
  const defectosCondicion = paramsCondicion.filter(p => p.nombre !== SUM_CONDICION);
  const nombresCalidad = defectosCalidad.map(p => p.nombre);
  const nombresCondicion = defectosCondicion.map(p => p.nombre);
  const crearCajaVacia = numCaja => ({
    numCaja,
    frutos: '100',
    calibre: '',
    tempPulpa: '',
    brix: '',
    peso: '',
    color: '',
    observacion: '',
    defCalidad: crearMapaDefectos(nombresCalidad),
    defCondicion: crearMapaDefectos(nombresCondicion)
  });
  const [cajaEnEdicion, setCajaEnEdicion] = useState(null);
  const [cajaIndexEdicion, setCajaIndexEdicion] = useState(null);
  const [tabDefectosEdicion, setTabDefectosEdicion] = useState('calidad');
  const hideSpinners = "[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none";
  const headerCompleto = cajaActual.frutos !== '' && cajaActual.calibre !== '' && leerTempPulpa(cajaActual.tempPulpa) !== null && cajaActual.color !== '' && cajaActual.brix !== '' && pesoEnteroValido(cajaActual.peso);
  const tieneDefectosCajaActual = [...Object.values(cajaActual.defCalidad || {}), ...Object.values(cajaActual.defCondicion || {})].some(v => (parseInt(v, 10) || 0) > 0);
  const cajaActualTieneDatos = cajaActual.frutos !== '100' || cajaActual.calibre !== '' || String(cajaActual.tempPulpa ?? '') !== '' || cajaActual.brix !== '' || String(cajaActual.peso ?? '') !== '' || cajaActual.color !== '' || String(cajaActual.observacion || '').trim() !== '' || tieneDefectosCajaActual;
  const requiereRevisionCondicion = cajaActualTieneDatos && !haVistoCondicion;
  const obtenerSiguienteCajaServidor = async (preferredCaja = null) => {
    if (!isColaborativo || !procesoIdBD) return null;
    const extra = Number.isInteger(Number(preferredCaja)) && Number(preferredCaja) > 0 ? `&preferredCaja=${Number(preferredCaja)}` : '';
    const res = await fetch(`${API_URL}/api/procesos/colaborativo/${procesoIdBD}/siguiente-caja?clientId=${encodeURIComponent(liveClientIdRef.current)}${extra}`, { cache: 'no-store' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.error || 'No se pudo consultar la siguiente caja.');
    setUsuariosEnInspeccion(Number(data.usuariosEnProceso || data.inspectoresActivos) || 1);
    if (Array.isArray(data.usuariosProceso)) setUsuariosProceso(data.usuariosProceso.length ? data.usuariosProceso : [{ username: usuarioActual?.username || datosProceso?.username || 'Usuario' }]);
    return Number(data.nextCajaVisual || data.nextCaja) || 1;
  };
  const prepararSiguienteCaja = async fallback => {
    let siguiente = Number(fallback) || 1;
    try { siguiente = await obtenerSiguienteCajaServidor(); }
    catch (err) { console.warn('No se pudo refrescar la numeración de cajas:', err); }
    setCajaActual(crearCajaVacia(siguiente));
    setHaVistoCondicion(false); setTabDefectos('calidad');
  };
  // Aviso de borrador o unión restaurada
  useEffect(() => {
    if (draftInit && draftInit.cajas && draftInit.cajas.length > 0) {
      setMensajeExito('Borrador local restaurado (F5)');
      setTimeout(() => setMensajeExito(''), 3000);
    } else if (isColaborativo && cajasPreviasColaborativas?.length > 0) {
      setMensajeExito(`Unido al proceso. ${cajasPreviasColaborativas.length} cajas ya evaluadas por el equipo.`);
      setTimeout(() => setMensajeExito(''), 4000);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Al abrir/unirse se vuelve a comprobar el número contra las cajas realmente guardadas.
  useEffect(() => {
    if (!isColaborativo || !procesoIdBD) return;
    let activo = true;
    obtenerSiguienteCajaServidor(Number(cajaActual.numCaja) || null).then(next => {
      if (activo) setCajaActual(prev => ({ ...prev, numCaja: next }));
    }).catch(err => console.warn('No se pudo sincronizar el número inicial de caja:', err));
    return () => { activo = false; };
  }, [isColaborativo, procesoIdBD]); // eslint-disable-line react-hooks/exhaustive-deps
  // Autoguardado ininterrumpido en cada cambio
  useEffect(() => {
    if (!numProceso) return;
    const draft = { cajas, cajaActual, horaInicio };
    localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  }, [cajas, cajaActual, horaInicio, numProceso, DRAFT_KEY]);
  const limpiarBorrador = () => {
    localStorage.removeItem(DRAFT_KEY);
  };
  const limpiarClientePersistente = () => { if (CLIENT_STORAGE_KEY) localStorage.removeItem(CLIENT_STORAGE_KEY); };
  const marcarProcesoCerradoRemotamente = estado => {
    if (finalizandoLocalRef.current) return;
    setProcesoCerradoRemotamente(estado || 'Finalizado');
    setShowModalFinalizar(false);
    setGuardandoCaja(false);
    limpiarBorrador();
    limpiarClientePersistente();
    fetch(`${API_URL}/api/live`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clearClientId: liveClientIdRef.current }), keepalive: true
    }).catch(() => {});
  };
  useEffect(() => {
    if (!isColaborativo || !procesoIdBD) return;
    let activo = true;
    const revisarEstado = async () => {
      if (finalizandoLocalRef.current) return;
      try {
        const res = await fetch(`${API_URL}/api/procesos/colaborativo/${procesoIdBD}/estado?clientId=${encodeURIComponent(liveClientIdRef.current)}`, { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (!activo) return;
        if (res.ok) {
          setUsuariosEnInspeccion(Number(data.usuariosEnProceso || data.inspectoresActivos) || 1);
          if (Array.isArray(data.usuariosProceso)) setUsuariosProceso(data.usuariosProceso.length ? data.usuariosProceso : [{ username: usuarioActual?.username || datosProceso?.username || 'Usuario' }]);
          // Las fotos solo se agregan/reemplazan: una respuesta de polling
          // desactualizada no debe apagar una foto ya confirmada por el POST.
          setFotosProceso(prev => {
            const light = prev.light || Boolean(data.fotoLight);
            const dark = prev.dark || Boolean(data.fotoDark);
            return prev.light === light && prev.dark === dark ? prev : { light, dark };
          });

        }
        if (res.status === 404 || (res.ok && data.estado && data.estado !== 'En curso')) marcarProcesoCerradoRemotamente(data.estado || 'Finalizado');
      } catch (_) {}
    };
    revisarEstado();
    const timer = setInterval(revisarEstado, 1200);
    const handleVisibility = () => { if (document.visibilityState === 'visible') revisarEstado(); };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => { activo = false; clearInterval(timer); document.removeEventListener('visibilitychange', handleVisibility); };
  }, [isColaborativo, procesoIdBD, API_URL]); // eslint-disable-line react-hooks/exhaustive-deps
  // Acumulado colaborativo: exactamente las mismas fuentes que DashboardLiveView.
  // Las cajas persistidas se sincronizan por contenido, sin tocar el borrador de edicion.
  useEffect(() => {
    if (!isColaborativo || !procesoIdBD) return;
    let vigente = true;
    let consultando = false;
    const consultarAcumuladoEquipo = async () => {
      if (consultando || document.visibilityState === 'hidden' || finalizandoLocalRef.current || operacionCajasRef.current) return;
      const revisionConsulta = revisionCajasRef.current;
      consultando = true;
      try {
        const [resProceso, resLive] = await Promise.all([
          fetch(`${API_URL}/api/procesos/colaborativo/activo-detalle`, { cache: 'no-store' }),
          fetch(`${API_URL}/api/live`, { cache: 'no-store' })
        ]);
        if (!resProceso.ok) throw new Error('No se pudo consultar el proceso activo');
        const [procesoActivo, live] = await Promise.all([
          resProceso.json(),
          resLive.ok ? resLive.json() : Promise.resolve({ status: 'waiting', sessions: [] })
        ]);
        if (!vigente || operacionCajasRef.current || revisionConsulta !== revisionCajasRef.current || finalizandoLocalRef.current || !procesoActivo?.numProceso || procesoActivo.status === 'waiting') return;
        // Evitar que una respuesta tardía muestre un proceso de otra inspección.
        if (Number(procesoActivo.id) !== Number(procesoIdBD) ||
            Number(procesoActivo.numProceso) !== Number(numProceso)) return;
        const cajasGuardadas = Array.isArray(procesoActivo.cajas) ? procesoActivo.cajas : [];
        const firmaGuardadas = JSON.stringify(cajasGuardadas);
        if (firmaGuardadas !== firmaCajasServidorRef.current) {
          firmaCajasServidorRef.current = firmaGuardadas;
          setCajas(cajasGuardadas);
        }
        const sesiones = Array.isArray(live?.sessions)
          ? live.sessions : (live?.numProceso ? [live] : []);
        const sesionesProceso = sesiones.filter(s =>
          Number(s.numProceso) === Number(procesoActivo.numProceso)
        );
        // Igual que el Dashboard: sumar TODAS las cajas en revisión publicadas.
        // No sumar `sesion.cajas`, porque esas cajas ya están en PostgreSQL.
        const cajasVivas = [...cajasGuardadas];
        sesionesProceso.forEach(sesion => {
          if (!sesion.cajaActual) return;
          cajasVivas.push({ ...sesion.cajaActual, _liveClientId: sesion.clientId, _enVivo: true });
        });
        const siguiente = {
          procesoId: Number(procesoActivo.id),
          cajasGuardadas,
          cajas: cajasVivas,
          parametrosSnapshot: procesoActivo.parametrosSnapshot,
        };
        const firma = JSON.stringify(siguiente);
        if (firma !== firmaAcumuladoEquipoRef.current && vigente) {
          firmaAcumuladoEquipoRef.current = firma;
          setSnapshotAcumuladoEquipo(siguiente);
        }
      } catch (error) {
        // Se conserva el último acumulado conocido ante una caída transitoria.
        console.warn('No se pudo actualizar el acumulado de inspección:', error);
      } finally {
        consultando = false;
      }
    };
    consultarAcumuladoEquipo();
    const temporizador = setInterval(consultarAcumuladoEquipo, 500);
    const alVolver = () => { if (document.visibilityState === 'visible') consultarAcumuladoEquipo(); };
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      vigente = false;
      clearInterval(temporizador);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, [isColaborativo, procesoIdBD, numProceso, API_URL]);

  useEffect(() => {
    const cargarParametros = async () => {
      setErrorParametros(false);
      try {
        const res = await fetch(`${API_URL}/api/parametros`);
        if (!res.ok) throw new Error('No fue posible cargar los parámetros.');
        const data = await res.json();
        const calidad = Array.isArray(data.calidad) ? data.calidad : [];
        const condicion = Array.isArray(data.condicion) ? data.condicion : [];
        if (!calidad.some(p => p.nombre === SUM_CALIDAD))
          throw new Error(`Falta "${SUM_CALIDAD}" en Parámetros.`);
        if (!condicion.some(p => p.nombre === SUM_CONDICION))
          throw new Error(`Falta "${SUM_CONDICION}" en Parámetros.`);
        const nombresCal = calidad.filter(p => p.nombre !== SUM_CALIDAD).map(p => p.nombre);
        const nombresCond = condicion.filter(p => p.nombre !== SUM_CONDICION).map(p => p.nombre);
        setParamsCalidad(calidad);
        setParamsCondicion(condicion);
        setCajaActual(prev => ({
          ...prev,
          defCalidad: sincronizarMapa(prev.defCalidad, nombresCal),
          defCondicion: sincronizarMapa(prev.defCondicion, nombresCond)
        }));
        setParametrosListos(true);
      } catch (err) {
        console.error('Error obteniendo parámetros:', err);
        setErrorParametros(true);
        setParametrosListos(false);
      }
    };
    cargarParametros();
  }, [API_URL]);
  // El formulario conserva sus campos durante la inspeccion; solo la tarjeta
  // Acumulado se actualiza con Ajustes cada 3 segundos, igual que el Dashboard.
  useEffect(() => {
    let vigente = true;
    let consultando = false;
    let ultimaFirma = '';
    const consultarCatalogoVivo = async () => {
      if (consultando) return;
      consultando = true;
      try {
        const res = await fetch(`${API_URL}/api/parametros`, { cache: 'no-store' });
        if (!res.ok) throw new Error('No se pudieron consultar parametros del acumulado');
        const data = await res.json();
        if (!catalogoCalificacionValido(data)) {
          throw new Error('Faltan las sumatorias del catalogo de calificacion');
        }
        if (!vigente) return;
        const nuevo = { calidad: data.calidad, condicion: data.condicion };
        const firma = JSON.stringify(nuevo);
        if (firma !== ultimaFirma) {
          ultimaFirma = firma;
          setParametrosAcumuladoVivo(nuevo);
        }
      } catch (error) {
        if (vigente) console.warn('No se pudo actualizar el acumulado con Ajustes:', error);
        // Conservar el ultimo catalogo valido o recurrir al snapshot.
      } finally {
        consultando = false;
      }
    };
    const alVolver = () => {
      if (document.visibilityState === 'visible') consultarCatalogoVivo();
    };
    consultarCatalogoVivo();
    const temporizador = setInterval(() => {
      if (document.visibilityState !== 'hidden') consultarCatalogoVivo();
    }, 3000);
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('focus', alVolver);
    return () => {
      vigente = false;
      clearInterval(temporizador);
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener('focus', alVolver);
    };
  }, [API_URL]);

  // Envío en vivo: cada tablet publica su caja actual mientras se edita, sin necesidad de guardarla.
  useEffect(() => {
    const payload = {
      clientId: liveClientIdRef.current, procesoId: procesoIdBD || null, usuarioId: usuarioActual?.id || datosProceso?.usuarioId || null, username: usuarioActual?.username || datosProceso?.username || 'Usuario', numProceso, exportadora: exportadoraSel, productor: productorNombre, huerto: huertoNombre, variedad: variedadSel, csg: csgSel,
      cajas, cajaActual: cajaActualTieneDatos ? cajaActual : null, horaInicio
    };
    livePayloadRef.current = payload;
    const timer = setTimeout(() => {
      fetch(`${API_URL}/api/live`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        .catch(err => console.log('Error enviando datos en vivo:', err));
    }, 80);
    return () => clearTimeout(timer);
  }, [cajas, cajaActual, procesoIdBD, numProceso, exportadoraSel, productorNombre, huertoNombre, variedadSel, csgSel, horaInicio, API_URL, usuarioActual?.id, usuarioActual?.username, datosProceso?.usuarioId, datosProceso?.username]);
  useEffect(() => {
    const publicarLive = (suspended = document.visibilityState === 'hidden') => {
      if (!livePayloadRef.current) return;
      const payload = { ...livePayloadRef.current, suspended };
      fetch(`${API_URL}/api/live`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), keepalive: suspended
      }).catch(() => {});
    };
    const heartbeat = setInterval(() => {
      if (document.visibilityState !== 'hidden') publicarLive(false);
    }, 2500);
    const handleVisibility = () => publicarLive(document.visibilityState === 'hidden');
    const handlePageShow = () => publicarLive(false);
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      clearInterval(heartbeat);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pageshow', handlePageShow);
      fetch(`${API_URL}/api/live`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ clearClientId: liveClientIdRef.current }), keepalive: true }).catch(() => {});
    };
  }, [API_URL]);
  const registrarInicioProceso = () => { if (!isColaborativo && !horaInicio) setHoraInicio(new Date().toISOString()); };
  const actualizarDefecto = (tipo, def, valor) => {
    registrarInicioProceso();
    const val = valor === '' ? '' : Math.max(0, parseInt(valor) || 0);
    setCajaActual(prev => ({
      ...prev, [tipo === 'calidad' ? 'defCalidad' : 'defCondicion']: { ...prev[tipo === 'calidad' ? 'defCalidad' : 'defCondicion'], [def]: val }
    }));
  };
  const calcularPctGlobalDefecto = (tipoStr, def) => {
    const total = tipoStr === 'defCalidad'
      ? (indicadoresAcumulado.agregadoCal[def] || 0)
      : (indicadoresAcumulado.agregadoCond[def] || 0);
    return indicadoresAcumulado.totalFrutos
      ? ((total / indicadoresAcumulado.totalFrutos) * 100).toFixed(1)
      : '0.0';
  };
  const totalesCaja = () => {
    const tCal = sumarDefectos(cajaActual.defCalidad, nombresCalidad);
    const tCond = sumarDefectos(cajaActual.defCondicion, nombresCondicion);
    const f = parseInt(cajaActual.frutos) || 0;
    const pCal = f ? (tCal / f) * 100 : 0;
    const pCond = f ? (tCond / f) * 100 : 0;
    return { cal: pCal.toFixed(1), cond: pCond.toFixed(1), exp: f ? Math.max(0, 100 - pCal - pCond).toFixed(1) : '100.0' };
  };
  const manejarCambioBrix = (e, esEdicion = false) => {
    if (!esEdicion) registrarInicioProceso();
    let val = e.target.value.replace(',', '.'); val = val.replace(/[^0-9.]/g, '');
    if ((val.match(/\./g) || []).length > 1) return;
    if (esEdicion) setCajaEnEdicion(prev => ({ ...prev, brix: val }));
    else setCajaActual(prev => ({ ...prev, brix: val }));
  };
  const manejarCambioTempPulpa = (e, esEdicion = false) => {
    const valor = e.target.value;
    if (!/^-?\d{0,4}(?:[.,]\d{0,2})?$/.test(valor)) return;
    if (!esEdicion) registrarInicioProceso();
    if (esEdicion) setCajaEnEdicion(prev => ({ ...prev, tempPulpa: valor }));
    else setCajaActual(prev => ({ ...prev, tempPulpa: valor }));
  };
  const manejarCambioPeso = (e, esEdicion = false) => {
    const valor = e.target.value;
    // Rechazar decimales, signos y letras, sin redondear ni concatenar digitos.
    if (!pesoEnteroValido(valor)) return;
    if (!esEdicion) registrarInicioProceso();
    if (esEdicion) setCajaEnEdicion(prev => ({ ...prev, peso: valor }));
    else setCajaActual(prev => ({ ...prev, peso: valor }));
  };
  // 🔥 NUEVA LÓGICA DE GUARDADO EN TIEMPO REAL CAJA POR CAJA
  const guardarCaja = async () => {
    if (procesoCerradoRemotamente || anulandoCaja || cancelandoProceso || guardandoCaja || operacionCajasRef.current || cajaEnEdicion) return;
    if (!parametrosListos) return alert("Los parámetros de calificación aún no están disponibles.");
    if (!headerCompleto) return alert("Completa Muestra, Calibre, Temp pulpa (°C), Color de embalaje y °Brix.");
    const brixVal = parseFloat(cajaActual.brix);
    if (!isNaN(brixVal) && brixVal > 30) { if (!window.confirm(`El valor de °Brix ingresado (${brixVal}) es superior a 30. ¿Estás seguro?`)) return; }
    registrarInicioProceso();
    const usuarioCajaId=usuarioActual?.id||datosProceso?.usuarioId||null;
    const usuarioCajaNombre=usuarioActual?.username||datosProceso?.username||'Usuario';
    const cajaConUsuario={...cajaActual,usuarioId:usuarioCajaId,usuario:usuarioCajaNombre};
    if (isColaborativo && procesoIdBD) {
      iniciarOperacionCajas(); setGuardandoCaja(true);
      try {
        const res = await fetch(`${API_URL}/api/procesos/colaborativo/caja`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({procesoId:procesoIdBD,caja:cajaConUsuario,clientId:liveClientIdRef.current,usuarioId:usuarioCajaId,username:usuarioCajaNombre})
        });
        const data = await res.json();
        if (res.ok && data.success) {
          // Solo después de guardar analizamos nuevamente las cajas de BD y creamos la siguiente caja visible.
          setCajas(prev => prev.some(c => String(c.id) === String(data.cajaGuardada.id)) ? prev : [...prev, data.cajaGuardada]);
          await prepararSiguienteCaja(data.nextCajaVisual || data.nextCaja);
          setMensajeExito('Caja guardada correctamente en el orden de registro.');
          setTimeout(() => { setMensajeExito(''); }, 2500);
        } else if (res.status === 409) {
          marcarProcesoCerradoRemotamente(data.estado || 'Finalizado');
        } else {
          alert("Error al sincronizar con el servidor: " + data.error);
        }
      } catch (e) {
        console.error(e);
        alert("Error de conexión. La caja NO fue marcada como guardada. Reintenta cuando vuelva la conexión para evitar pérdida de datos.");
      } finally {
        terminarOperacionCajas(); setGuardandoCaja(false);
      }
    } else {
      // Flujo Offline Tradicional (Si no hay red al inicio o proceso manual)
      setCajas([...cajas,{...cajaConUsuario,id:Date.now()}]);
      setCajaActual(crearCajaVacia(cajas.length + 2));
      setHaVistoCondicion(false); setTabDefectos('calidad');
      setMensajeExito('Caja guardada correctamente'); setTimeout(() => { setMensajeExito(''); }, 2500);
    }
  };
  const abrirModalEdicionCaja = (caja, index) => {
    if (!caja || operacionCajasRef.current || guardandoCaja || procesoCerradoRemotamente) return;
    const copia = JSON.parse(JSON.stringify(caja));
    // Mantener tambien defectos historicos que ya no figuran en Ajustes.
    copia.defCalidad = { ...crearMapaDefectos(nombresCalidad), ...copia.defCalidad };
    copia.defCondicion = { ...crearMapaDefectos(nombresCondicion), ...copia.defCondicion };
    cajaOriginalEdicionRef.current = JSON.parse(JSON.stringify(copia));
    setCajaEnEdicion(copia);
    setCajaIndexEdicion(index);
    setTabDefectosEdicion('calidad');
  };
  const cerrarModalEdicionCaja = () => {
    if (operacionCajasRef.current) return;
    cajaOriginalEdicionRef.current = null;
    setCajaEnEdicion(null); setCajaIndexEdicion(null);
  };
  const handleEdicionCampo = (campo, valor) => setCajaEnEdicion(prev => ({ ...prev, [campo]: valor }));
  const handleEdicionDefecto = (tipoDef, def, valor) => { const val = valor === '' ? '' : Math.max(0, parseInt(valor) || 0); setCajaEnEdicion(prev => ({ ...prev, [tipoDef]: { ...prev[tipoDef], [def]: val } })); };
  const datosEdicionCaja = caja => ({
    frutos: caja.frutos ?? '', calibre: caja.calibre ?? '', tempPulpa: caja.tempPulpa ?? null,
    brix: caja.brix ?? '', peso: caja.peso ?? '', color: caja.color ?? '', observacion: caja.observacion ?? '',
    defCalidad: caja.defCalidad || {}, defCondicion: caja.defCondicion || {}
  });
  const actualizarCajaConfirmada = (id, caja) => {
    const actualizar = lista => lista.map(c => !c._enVivo && String(c.id) === String(id) ? caja : c);
    setCajas(prev => actualizar(prev));
    setSnapshotAcumuladoEquipo(prev => prev && Number(prev.procesoId) === Number(procesoIdBD)
      ? { ...prev, cajasGuardadas: actualizar(prev.cajasGuardadas), cajas: actualizar(prev.cajas) } : prev);
  };
  const guardarCambiosCajaEditada = async () => {
    const original = cajaOriginalEdicionRef.current;
    if (!cajaEnEdicion || !original || operacionCajasRef.current || procesoCerradoRemotamente) return;
    if (!pesoEnteroValido(cajaEnEdicion.peso)) return alert('Peso debe ser un número entero no negativo.');
    const valorEdicion = cajaEnEdicion.tempPulpa;
    const tempPulpaEdicion = leerTempPulpa(valorEdicion);
    if (valorEdicion != null && String(valorEdicion).trim() !== '' && tempPulpaEdicion === null) {
      return alert('Temp pulpa debe ser un número válido en °C (hasta dos decimales).');
    }
    const tempAnterior = original.tempPulpa;
    if (tempAnterior != null && String(tempAnterior).trim() !== '' && tempPulpaEdicion === null) {
      return alert('La caja ya tiene Temp pulpa registrada. Ingresa un valor antes de aplicar cambios.');
    }
    const brixVal = parseFloat(cajaEnEdicion.brix);
    if (!isNaN(brixVal) && brixVal > 30 && !window.confirm(`El valor de °Brix (${brixVal}) es mayor a 30. ¿Es correcto?`)) return;
    let cajaActualizada = { ...cajaEnEdicion, tempPulpa: tempPulpaEdicion, observacion: String(cajaEnEdicion.observacion || '').slice(0, 60) };
    if (isColaborativo) {
      if (!procesoIdBD || !cajaActualizada.id) return alert('No se pudo identificar la caja guardada. Vuelve a abrir el proceso.');
      const plantaId = usuarioActual?.plantaId;
      const token = usuarioActual?.tokenTemperaturas;
      if (!['MAQ', 'ROS'].includes(plantaId) || !token) return onRenovarSesion();
      iniciarOperacionCajas(); setGuardandoEdicionCaja(true);
      try {
        const res = await fetch(`${API_URL}/api/procesos/colaborativo/caja/${cajaActualizada.id}`, {
          method: 'PATCH', cache: 'no-store', redirect: 'error',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ plantaId, procesoId: procesoIdBD, original: datosEdicionCaja(original), caja: datosEdicionCaja(cajaActualizada) })
        });
        if (res.status === 401) return onRenovarSesion();
        const data = await res.json().catch(() => ({}));
        if (!res.ok || data.success !== true || data.plantaId !== plantaId || Number(data.procesoId) !== Number(procesoIdBD) || Number(data.cajaGuardada?.id) !== Number(cajaActualizada.id)) {
          return alert(data.error || 'No se confirmó el guardado completo. Verifica que el backend este actualizado a v69.');
        }
        cajaActualizada = data.cajaGuardada;
        actualizarCajaConfirmada(cajaActualizada.id, cajaActualizada);
      } catch (error) {
        console.error(error);
        return alert('No se recibió confirmación del servidor. Los cambios siguen abiertos; reintenta o verifica la caja antes de cerrar.');
      } finally {
        terminarOperacionCajas(); setGuardandoEdicionCaja(false);
      }
    } else {
      setCajas(prev => prev.map(c => String(c.id) === String(cajaActualizada.id) ? cajaActualizada : c));
    }
    cerrarModalEdicionCaja();
    setMensajeExito('Caja actualizada correctamente'); setTimeout(() => { setMensajeExito(''); }, 2500);
  };
  const eliminarCajaGuardada = async () => {
    const caja = cajaEnEdicion;
    if (!caja || operacionCajasRef.current || procesoCerradoRemotamente || !window.confirm(`¿Seguro que deseas eliminar la Caja ${caja.numCaja || Number(cajaIndexEdicion) + 1}?`)) return;
    if (isColaborativo) {
      if (!caja.id || !procesoIdBD) return alert('No se pudo identificar la caja guardada.');
      iniciarOperacionCajas(); setGuardandoEdicionCaja(true);
      try {
        const res = await fetch(`${API_URL}/api/procesos/colaborativo/caja/${caja.id}`, { method: 'DELETE', redirect: 'error' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.success) return alert(data.error || 'No fue posible eliminar la caja.');
        const filtrar = lista => lista.filter(c => c._enVivo || String(c.id) !== String(caja.id));
        setCajas(prev => filtrar(prev));
        setSnapshotAcumuladoEquipo(prev => prev && Number(prev.procesoId) === Number(procesoIdBD)
          ? { ...prev, cajasGuardadas: filtrar(prev.cajasGuardadas), cajas: filtrar(prev.cajas) } : prev);
      } catch (error) {
        console.error(error);
        return alert('No fue posible confirmar la eliminación con el servidor.');
      } finally { terminarOperacionCajas(); setGuardandoEdicionCaja(false); }
    } else {
      const filtradas = cajas.filter(c => String(c.id) !== String(caja.id));
      setCajas(filtradas);
      setCajaActual(prev => ({ ...prev, numCaja: filtradas.length + 1 }));
    }
    cerrarModalEdicionCaja();
    setMensajeExito('Caja eliminada correctamente.'); setTimeout(() => setMensajeExito(''), 2200);
  };
  // Anula solo el formulario de caja sin guardar ni borrar registros de otras cajas.
  // En modo colaborativo se libera la reserva temporal del inspector, no la sesión.
  const anularCajaActual = async () => {
    if (anulandoCaja || guardandoCaja || cancelandoProceso || procesoCerradoRemotamente) return;
    setAnulandoCaja(true);
    try {
      let siguienteCaja = cajas.length + 1;
      if (isColaborativo && procesoIdBD) {
        const respuesta = await fetch(`${API_URL}/api/procesos/colaborativo/cancelar-caja`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ procesoId: procesoIdBD, clientId: liveClientIdRef.current })
        });
        const resultado = await respuesta.json().catch(() => ({}));
        if (!respuesta.ok || resultado.success !== true) {
          throw new Error(resultado.error || 'No se pudo liberar la caja en revisión.');
        }
        // Obtener una reserva nueva mantiene la inspección del usuario abierta.
        // El servidor puede asignar nuevamente el mismo número: no se guarda ninguna caja anulada.
        siguienteCaja = await obtenerSiguienteCajaServidor();
      }
      setCajaActual(crearCajaVacia(siguienteCaja));
      setHaVistoCondicion(false);
      setTabDefectos('calidad');
      setConfirmandoCancelacionTotal(false);
      setShowModalCancelar(false);
      setMensajeExito('Caja en revisión anulada. Puedes continuar con una nueva caja.');
      setTimeout(() => setMensajeExito(''), 3200);
    } catch (error) {
      console.error('Error anulando la caja actual:', error);
      alert(error.message || 'No se pudo anular la caja. Tus datos ingresados siguen disponibles para reintentar.');
    } finally {
      setAnulandoCaja(false);
    }
  };

  // Cancelar el proceso completo es una decisión distinta: cierra la inspección
  // para todos los participantes y conserva las cajas ya guardadas como Cancelado.
  const confirmarCancelarProceso = async () => {
    if (cancelandoProceso || guardandoCaja || anulandoCaja || procesoCerradoRemotamente) return;
    setCancelandoProceso(true);
    try {
      if (isColaborativo && procesoIdBD) {
        const respuesta = await fetch(`${API_URL}/api/procesos/colaborativo/descartar`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ procesoId: procesoIdBD, clientId: liveClientIdRef.current, forzar: true })
        });
        const resultado = await respuesta.json().catch(() => ({}));
        if (!respuesta.ok || resultado.success !== true) {
          throw new Error(resultado.error || 'No se pudo cancelar el proceso completo.');
        }
      }
      await fetch(`${API_URL}/api/live`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clearClientId: liveClientIdRef.current })
      }).catch(() => {});
      limpiarBorrador();
      limpiarClientePersistente();
      localStorage.removeItem('inspeccionActiva');
      setConfirmandoCancelacionTotal(false);
      setShowModalCancelar(false);
      if (onVolver) onVolver();
    } catch (error) {
      console.error('Error cancelando proceso completo:', error);
      alert(error.message || 'No fue posible cancelar el proceso. La inspección continúa abierta.');
    } finally {
      setCancelandoProceso(false);
    }
  };
  const abandonarInspeccion = async () => {
    if (!isColaborativo || !procesoIdBD || usuariosEnInspeccion <= 1 || abandonando) return;
    if (!window.confirm('¿Abandonar esta inspección? La caja actual no se guardará y el proceso continuará con los demás usuarios.')) return;
    setAbandonando(true);
    try {
      const res = await fetch(`${API_URL}/api/procesos/colaborativo/abandonar`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ procesoId: procesoIdBD, clientId: liveClientIdRef.current })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'No se pudo abandonar la inspección.');
      limpiarBorrador(); limpiarClientePersistente();
      localStorage.removeItem('inspeccionActiva');
      if (onVolver) onVolver();
    } catch (error) { alert(error.message || 'No se pudo abandonar la inspección.'); }
    finally { setAbandonando(false); }
  };
  const fotosCompletas = isColaborativo ? fotosProceso.light && fotosProceso.dark : Boolean(fotoLightLocal && fotoDarkLocal);
  // Conservar el formulario actual y la lista editable de cajas sin interferencias.
  // En colaborativo se muestra la misma consolidación remota del Dashboard.
  // En modo local se mantiene el acumulado local y se excluye una caja vacía.
  const acumuladoRemotoValido = isColaborativo &&
    Number(snapshotAcumuladoEquipo?.procesoId) === Number(procesoIdBD) &&
    Array.isArray(snapshotAcumuladoEquipo?.cajas);
  const cajasParaAcumulado = acumuladoRemotoValido
    ? snapshotAcumuladoEquipo.cajas
    : [...cajas, ...(cajaActualTieneDatos ? [cajaActual] : [])];
  // El acumulado usa las tolerancias vigentes, tal como DashboardLiveView.
  // Si falla /api/parametros, conservar el ultimo catalogo valido o el snapshot.
  const snapshotParametros = acumuladoRemotoValido ? snapshotAcumuladoEquipo.parametrosSnapshot : null;
  const parametrosFormulario = { calidad: paramsCalidad, condicion: paramsCondicion };
  const parametrosParaAcumulado = catalogoCalificacionValido(parametrosAcumuladoVivo)
    ? parametrosAcumuladoVivo
    : catalogoCalificacionValido(parametrosFormulario)
    ? parametrosFormulario
    : snapshotParametros;
  // Al finalizar, no reinterpretar silenciosamente el snapshot historico del
  // proceso: la nota persistida mantiene la version con la que se creo.
  const parametrosParaFinalizar = catalogoCalificacionValido(snapshotParametros)
    ? snapshotParametros
    : parametrosParaAcumulado;
  const indicadoresAcumulado = calcularResumenAcumuladoEquipo(cajasParaAcumulado, parametrosParaAcumulado);
  const acumuladoFrutos = indicadoresAcumulado.totalFrutos;
  const pCalGlobal = indicadoresAcumulado.pCal;
  const pCondGlobal = indicadoresAcumulado.pCond;
  const pExpGlobal = indicadoresAcumulado.pExp;
  const notaGlobal = indicadoresAcumulado.calificacion;
  const estadoGlobal = indicadoresAcumulado.estado;
  const esCritico = estadoGlobal === 'Objetado';
  const esAlerta = !esCritico && (notaGlobal.includes('B') || notaGlobal.includes('2'));
  const colorNota = esCritico
    ? 'bg-[#fef2f2] text-[#ef4444] border-[#fecaca]'
    : esAlerta
    ? 'bg-[#fffbeb] text-[#f59e0b] border-[#fde68a]'
    : 'bg-[#ecfdf5] text-[#059669] border-[#a7f3d0]';
  const promLight = indicadoresAcumulado.promLight;
  const promDark = indicadoresAcumulado.promDark;
  const totalCajasBanner = indicadoresAcumulado.cajasEvaluadas;
  // Finalizar solo puede persistir cajas guardadas y la propia caja terminada:
  // nunca guardar una nota basada en cajas pendientes de otros inspectores.
  // Al guardar una caja puede existir un ciclo de 500 ms antes de que aparezca
  // en `activo-detalle`: añadir las guardadas localmente que aún no figuren allí.
  const idsPersistidosRemotos = new Set((acumuladoRemotoValido
    ? snapshotAcumuladoEquipo.cajasGuardadas : []).map(c => String(c.id)));
  const cajasPersistidasParaFinalizar = acumuladoRemotoValido
    ? [...snapshotAcumuladoEquipo.cajasGuardadas,
       ...cajas.filter(c => c.id != null && !idsPersistidosRemotos.has(String(c.id)))]
    : cajas;
  const cajasParaFinalizar = [
    ...cajasPersistidasParaFinalizar,
    ...(headerCompleto ? [cajaActual] : []),
  ];
  const notaFinalizacion = calcularResumenAcumuladoEquipo(
    cajasParaFinalizar, parametrosParaFinalizar
  ).calificacion;
  const totalDefCalidadActual = sumarDefectos(cajaActual.defCalidad, nombresCalidad);
  const totalDefCondicionActual = sumarDefectos(cajaActual.defCondicion, nombresCondicion);
  const abrirModalFinalizar = async () => {
    if (cajaActualTieneDatos && !headerCompleto) {
      return alert('La caja actual está incompleta. Completa Muestra, Calibre, Temp pulpa (°C), Color y °Brix antes de finalizar.');
    }
    if (requiereRevisionCondicion) { setTabDefectos('condicion'); return; }
    if (isColaborativo && procesoIdBD) {
      try {
        const res = await fetch(`${API_URL}/api/procesos/colaborativo/${procesoIdBD}/estado?clientId=${encodeURIComponent(liveClientIdRef.current)}`, { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (res.status === 404 || (res.ok && data.estado !== 'En curso')) return marcarProcesoCerradoRemotamente(data.estado || 'Finalizado');
        const estadoFotos = { light: Boolean(data.fotoLight), dark: Boolean(data.fotoDark) };
        setFotosProceso(prev => {
          const light = prev.light || estadoFotos.light;
          const dark = prev.dark || estadoFotos.dark;
          return prev.light === light && prev.dark === dark ? prev : { light, dark };
        });
        setUsuariosEnInspeccion(Number(data.inspectoresActivos) || 1);
        setOtrosInspectoresFinalizacion(Number(data.otrosInspectoresActivos) || 0);
        if (!estadoFotos.light || !estadoFotos.dark) return alert('Debes ingresar las fotografías de embalaje Light y Dark antes de finalizar el proceso.');
      } catch (_) { return alert('No fue posible verificar las fotografías y usuarios activos. Intenta nuevamente.'); }
    } else {
      setOtrosInspectoresFinalizacion(0);
      if (!fotosCompletas) return alert('Debes ingresar las fotografías de embalaje Light y Dark antes de finalizar el proceso.');
    }
    setShowModalFinalizar(true);
  };
  // Finaliza el proceso respetando revisión de Condición y trabajo concurrente del equipo.
  const enviarInspeccionAlServidor = async (forzarConfirmado = false) => {
    if (procesoCerradoRemotamente) return;
    if (!parametrosListos) return alert("No se puede finalizar sin los parámetros de calificación.");
    if (cajaActualTieneDatos && !headerCompleto) return alert('Completa Temp pulpa (°C) y los otros datos de la caja actual antes de finalizar.');
    if (!fotosCompletas) return alert('Debes ingresar las fotografías de embalaje Light y Dark antes de finalizar el proceso.');
    if (requiereRevisionCondicion) {
      setTabDefectos('condicion');
      return alert('Antes de finalizar debes pasar por la sección Defectos de Condición de la caja actual.');
    }
    const usuarioCajaId=usuarioActual?.id||datosProceso?.usuarioId||null;
    const usuarioCajaNombre=usuarioActual?.username||datosProceso?.username||'Usuario';
    const cajaActualConUsuario={...cajaActual,usuarioId:usuarioCajaId,usuario:usuarioCajaNombre};
    let cajasFinales=headerCompleto?[...cajas,cajaActualConUsuario]:[...cajas];
    if (cajasFinales.length === 0 && (!isColaborativo || cajasParaFinalizar.length === 0)) return alert("No hay cajas evaluadas para finalizar el proceso.");
    try {
      if (isColaborativo && procesoIdBD) {
        let forzarFinalizacion = false;
        const estadoRes = await fetch(`${API_URL}/api/procesos/colaborativo/${procesoIdBD}/estado?clientId=${encodeURIComponent(liveClientIdRef.current)}`, { cache: 'no-store' });
        const estadoData = await estadoRes.json().catch(() => ({}));
        if (estadoRes.status === 404 || (estadoRes.ok && estadoData.estado !== 'En curso')) {
          marcarProcesoCerradoRemotamente(estadoData.estado || 'Finalizado');
          return;
        }
        const otros = Number(estadoData.otrosInspectoresActivos) || 0;
        if (otros > 0) {
          if (!forzarConfirmado) {
            const seguir = window.confirm(`Hay ${otros} usuario${otros === 1 ? '' : 's'} actualmente en otra inspección de este proceso. Si finalizas ahora, ${otros === 1 ? 'ese usuario será notificado y no podrá continuar' : 'esos usuarios serán notificados y no podrán continuar'}. ¿Deseas finalizar igualmente?`);
            if (!seguir) return;
          }
          forzarFinalizacion = true;
        }
        finalizandoLocalRef.current = true;
        if (headerCompleto) {
          const resCajaFinal = await fetch(`${API_URL}/api/procesos/colaborativo/caja`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({procesoId:procesoIdBD,caja:cajaActualConUsuario,clientId:liveClientIdRef.current,usuarioId:usuarioCajaId,username:usuarioCajaNombre})
          });
          const dataCajaFinal = await resCajaFinal.json().catch(() => ({}));
          if (!resCajaFinal.ok) {
            finalizandoLocalRef.current = false;
            if (resCajaFinal.status === 409) return marcarProcesoCerradoRemotamente(dataCajaFinal.estado || 'Finalizado');
            throw new Error(dataCajaFinal.error || 'No se pudo guardar la última caja.');
          }
        }
        const finalizar = async forzar => {
          const res = await fetch(`${API_URL}/api/procesos/colaborativo/finalizar`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ procesoId: procesoIdBD, estadoGlobal: notaFinalizacion, clientId: liveClientIdRef.current, forzar })
          });
          return { res, data: await res.json().catch(() => ({})) };
        };
        let cierre = await finalizar(forzarFinalizacion);
        if (!cierre.res.ok && cierre.data.code === 'OTROS_INSPECTORES_ACTIVOS') {
          finalizandoLocalRef.current = false;
          const otrosNuevos = Number(cierre.data.inspectoresActivos) || 1;
          const seguir = window.confirm(`Se detectó ${otrosNuevos === 1 ? 'otro usuario' : `${otrosNuevos} usuarios`} inspeccionando mientras intentabas finalizar. ¿Cerrar el proceso igualmente?`);
          if (!seguir) return;
          finalizandoLocalRef.current = true;
          cierre = await finalizar(true);
        }
        if (cierre.res.ok) {
          await fetch(`${API_URL}/api/live`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
          limpiarBorrador(); limpiarClientePersistente();
          setShowModalExitoGuardado(true);
        } else {
          finalizandoLocalRef.current = false;
          if (cierre.data.code === 'FOTOS_REQUERIDAS') return alert(cierre.data.error || 'Faltan fotografías de embalaje.');
          if (cierre.data.code === 'PROCESO_CERRADO' || (cierre.res.status === 409 && cierre.data.code !== 'OTROS_INSPECTORES_ACTIVOS')) return marcarProcesoCerradoRemotamente(cierre.data.estado || 'Finalizado');
          alert(`Error finalizando el proceso: ${cierre.data.error || 'Error desconocido.'}`);
        }
      } else {
        const { tokenTemperaturas, plantaId } = usuarioActual || {};
        if (!tokenTemperaturas || !plantaId) return onRenovarSesion();
        const payload = {
          numProceso, exportadora: exportadoraSel, csg: csgSel, variedad: variedadSel,
          estado: notaFinalizacion, cajas: cajasFinales, productor: productorNombre, huerto: huertoNombre,
          horaInicio, fecha: fechaInstanteChile(horaInicio) || fechaInstanteChile(new Date()),
          fotoLight: fotoLightLocal, fotoDark: fotoDarkLocal, plantaId
        };
        const response = await fetch(`${API_URL}/api/inspecciones`, {
          method: 'POST', redirect: 'error',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenTemperaturas}` },
          body: JSON.stringify(payload)
        });
        if (response.status === 401) return onRenovarSesion();
        if (response.ok) {
          await fetch(`${API_URL}/api/live`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
          limpiarBorrador(); setShowModalExitoGuardado(true);
        } else {
          const data = await response.json();
          alert("❌ ERROR DEL SERVIDOR: " + (data.error || "Error al guardar"));
        }
      }
    } catch (err) {
      finalizandoLocalRef.current = false;
      console.error(err);
      alert("❌ ERROR DE CONEXIÓN: No se pudo contactar al servidor Backend.");
    }
  };
  const rend = totalesCaja();
  return (
    <div className="w-full h-full bg-[#f1f5f9] overflow-y-auto custom-scrollbar relative" style={{ fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif", letterSpacing: '-0.01em' }}>
      {/* ================= ESTILOS INYECTADOS ================= */}
      <style>{`
        /* Entrada suave escalonada */
        @keyframes fadeInUp {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-in-up {
          animation: fadeInUp 0.45s cubic-bezier(0.16, 1, 0.3, 1) forwards;
          opacity: 0;
        }
        .delay-1 { animation-delay: 0.05s; }
        .delay-2 { animation-delay: 0.12s; }
        .delay-3 { animation-delay: 0.18s; }
        .delay-4 { animation-delay: 0.24s; }
        /* Pulso sutil para badges e indicadores */
        @keyframes softPulse {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.04); opacity: 0.88; }
        }
        .pulse-badge { animation: softPulse 2.8s ease-in-out infinite; }
        /* Efecto de foco en inputs de defectos */
        .defect-input { transition: border-color 0.2s ease, box-shadow 0.2s ease, transform 0.15s ease; }
        .defect-input:focus {
          outline: none;
          border-color: #ea580c;
          box-shadow: 0 0 0 3px rgba(234, 88, 12, 0.15);
          transform: scale(1.02);
        }
        /* Hover en fila de defecto */
        .defect-row { transition: background-color 0.15s ease, transform 0.15s ease; border-radius: 0.5rem; padding: 0.35rem 0.5rem; }
        .defect-row:hover { background-color: #f8fafc; }
        /* Seis campos en una fila cuando la tarjeta tiene espacio real. */
        .evap-campos-caja { grid-template-columns: minmax(0, 1fr); }
        @container (min-width: 430px) {
          .evap-campos-caja { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @container (min-width: 650px) {
          .evap-campos-caja { grid-template-columns: repeat(3, minmax(0, 1fr)); }
        }
        @container (min-width: 1060px) {
          .evap-campos-caja { grid-template-columns: minmax(0,1.1fr) minmax(0,1fr) minmax(0,1.3fr) minmax(0,.8fr) minmax(0,1.1fr) minmax(0,.8fr); }
        }
        /* Pestañas activas con línea indicadora */
        .tab-indicator { position: relative; font-weight: 700; color: #ea580c; padding-bottom: 0.35rem; }
        .tab-indicator::after {
          content: '';
          position: absolute;
          bottom: 0;
          left: 0;
          right: 0;
          height: 2.5px;
          background-color: #ea580c;
          border-radius: 9999px;
          transition: all 0.3s ease;
        }
        /* Estilos de Botones */
        .btn-cancel {
          display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem;
          padding: 0.65rem 1.75rem; border-radius: 0.75rem;
          background-color: #1e293b; color: #ffffff; font-weight: 600; font-size: 0.875rem;
          transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1); box-shadow: 0 1px 2px 0 rgba(0, 0, 0, 0.05);
        }
        .btn-cancel:hover { background-color: #0f172a; transform: translateY(-2px); box-shadow: 0 4px 12px rgba(15, 23, 42, 0.2); }
        .btn-cancel:active { transform: translateY(0) scale(0.97); }
        .btn-primary {
          display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem;
          padding: 0.65rem 2rem; border-radius: 0.75rem;
          background-color: #2563eb; color: #ffffff; font-weight: 600; font-size: 0.875rem;
          transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1); box-shadow: 0 4px 14px rgba(37, 99, 235, 0.35);
        }
        .btn-primary:hover { background-color: #1d4ed8; transform: translateY(-2px); box-shadow: 0 6px 20px rgba(37, 99, 235, 0.45); }
        .btn-primary:active { transform: translateY(0) scale(0.97); }
        .btn-success {
          display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem;
          padding: 0.65rem 1.75rem; border-radius: 0.75rem;
          background-color: #059669; color: #ffffff; font-weight: 600; font-size: 0.875rem;
          transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1); box-shadow: 0 4px 14px rgba(5, 150, 105, 0.3);
        }
        .btn-success:hover { background-color: #047857; transform: translateY(-2px); box-shadow: 0 6px 20px rgba(5, 150, 105, 0.4); }
        .btn-success:active { transform: translateY(0) scale(0.97); }
        .btn-disabled { opacity: 0.6; pointer-events: none; background-color: #94a3b8 !important; box-shadow: none !important; }
      `}</style>
      {mensajeExito && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 bg-[#059669] text-white px-6 py-3 rounded-full shadow-xl font-bold flex items-center gap-2 border border-[#047857] text-sm animate-fade-in-up">
          <Check className="w-5 h-5" /> {mensajeExito}
        </div>
      )}
      <div className="max-w-[1600px] mx-auto flex flex-col gap-3 py-3 px-3 sm:px-6 lg:px-8 w-full pb-10">
        {errorParametros && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 flex items-center gap-2 text-sm font-semibold">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            No fue posible cargar el catálogo de defectos. Revisa Parámetros de Calificación o la conexión con el servidor.
          </div>
        )}
        {/* CABECERA */}
        <div className="relative z-[90] flex justify-between items-center w-full mt-1 mb-2 animate-fade-in-up delay-1">
          <div className="flex items-center gap-3">
            {onAbrirMenu && (
              <button type="button" onClick={onAbrirMenu} className="p-2 bg-white border border-[#e2e8f0] hover:bg-[#f8fafc] text-[#1e293b] rounded-xl shadow-sm transition-colors">
                <Menu className="w-6 h-6 md:w-7 md:h-7" />
              </button>
            )}
            <div>
              <h1 className="text-[19px] md:text-2xl font-bold text-[#0f172a] leading-tight tracking-tight">Inspección Producto Terminado</h1>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <p className="text-sm md:text-sm text-[#64748b] font-medium uppercase tracking-wider">
                  {huertoNombre || productorNombre || 'Ingreso en vivo'} <span className="mx-1">•</span> {variedadSel}
                </p>
                {horaInicio ? (
                  <span className="text-[#ea580c] font-bold bg-[#ffedd5] px-2 py-0.5 rounded-md border border-[#fed7aa] whitespace-nowrap text-xs shadow-sm">
                    INICIO: {formatearHoraChile(horaInicio) || '-'}
                  </span>
                ) : (
                  <span className="text-[#64748b] font-bold bg-[#f1f5f9] px-2 py-0.5 rounded-md border border-[#e2e8f0] whitespace-nowrap text-[10px] pulse-badge">
                    ESPERANDO INICIO...
                  </span>
                )}
                {isColaborativo && (
                  <div className="relative">
                    <button type="button" onClick={() => setMostrarUsuariosProceso(v => !v)} className="text-[#475569] font-bold bg-white px-2 py-0.5 rounded-md border border-[#cbd5e1] whitespace-nowrap text-xs shadow-sm flex items-center gap-1 hover:bg-slate-50 transition-colors">
                      <Users className="w-3.5 h-3.5 text-[#2563eb]" /> {usuariosEnInspeccion}/3 {usuariosEnInspeccion === 1 ? 'usuario' : 'usuarios'}
                    </button>
                    {mostrarUsuariosProceso && (
                      <div className="fixed left-4 right-4 top-[82px] sm:absolute sm:left-0 sm:right-auto sm:top-full sm:mt-2 sm:w-[230px] z-[140] rounded-xl border border-slate-200 bg-white p-3 shadow-2xl">
                        <div className="flex items-center justify-between gap-3 mb-2"><p className="text-[10px] font-black uppercase tracking-[0.08em] text-slate-400">Usuarios en el proceso</p><button type="button" onClick={() => setMostrarUsuariosProceso(false)} className="w-6 h-6 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center"><X className="w-3.5 h-3.5" /></button></div>
                        <div className="space-y-1.5">{usuariosProceso.slice(0, 3).map((u, i) => <div key={`${u.usuarioId || u.clientId || i}-${i}`} className="text-[12px] font-semibold text-slate-700 flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" /><span className="truncate">{u.username || 'Usuario'}</span></div>)}</div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
          <img src="/Logo_goldanda.png" alt="Logo" className="h-7 md:h-10 object-contain hidden sm:block" />
        </div>
        {/* 1. TARJETA: ACUMULADO DE PROCESO. En móvil: diseño compacto 3 / 3 / 2. */}
        <div className="mx-auto mb-3 w-full max-w-sm shrink-0 rounded-[24px] border-[1.5px] border-[#F97316] bg-white p-3.5 shadow-sm transition-all animate-fade-in-up delay-2 md:max-w-none md:rounded-2xl md:border md:border-t-4 md:border-x-[#e2e8f0] md:border-b-[#e2e8f0] md:border-t-[#ea580c] md:px-6 md:py-3.5">
          <div className="mb-3 flex flex-col justify-between gap-2 md:mb-3 md:flex-row md:items-center">
            <h2 className="hidden text-[11px] font-bold uppercase tracking-wider text-[#94a3b8] md:block md:text-xs">Acumulado de Proceso</h2>
            <div className="w-full rounded-2xl border border-[#F1F5F9] bg-[#F8FAFC] px-2.5 py-2.5 md:w-auto md:rounded-none md:border-0 md:bg-transparent md:p-0">
              <FotografiasProceso
                apiUrl={API_URL}
                procesoId={isColaborativo ? procesoIdBD : null}
                lightOk={isColaborativo ? fotosProceso.light : Boolean(fotoLightLocal)}
                darkOk={isColaborativo ? fotosProceso.dark : Boolean(fotoDarkLocal)}
                disabled={Boolean(procesoCerradoRemotamente)}
                compacto
                onEstadoChange={setFotosProceso}
                onLocalPhoto={(tipo, imagen) => tipo === 'light' ? setFotoLightLocal(imagen) : setFotoDarkLocal(imagen)}
              />
            </div>
          </div>

          {/* Etiqueta centrada sobre divisor, solo visible en móvil. */}
          <div className="mb-3 flex items-center gap-2 md:hidden" aria-label="Acumulado de proceso móvil">
            <span className="h-px flex-1 bg-slate-200 md:hidden" />
            <h2 className="shrink-0 text-center text-[11px] font-bold uppercase tracking-[0.06em] text-[#475569] md:hidden">Acumulado de Proceso</h2>
            <span className="h-px flex-1 bg-slate-200 md:hidden" />
          </div>

          {/* Móvil: alturas fijas y alineación uniforme, sin alterar datos. */}
          <div className="space-y-2 md:hidden">
            <div className="grid grid-cols-3 gap-2">
              <MetricaAcumuladaMovil etiqueta="Proceso">{numProceso || '-'}</MetricaAcumuladaMovil>
              <MetricaAcumuladaMovil etiqueta="Cajas analizadas">{totalCajasBanner}</MetricaAcumuladaMovil>
              <MetricaAcumuladaMovil etiqueta="Sólidos (L/D)" claseValor="whitespace-nowrap text-[12px] sm:text-[14px]">
                {promLight} <span className="font-normal text-slate-400">/</span> {promDark}
              </MetricaAcumuladaMovil>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <MetricaAcumuladaMovil etiqueta="Exportable" claseValor="text-[#059669]">
                {acumuladoFrutos ? pExpGlobal.toFixed(1) : '100.0'}%
              </MetricaAcumuladaMovil>
              <MetricaAcumuladaMovil etiqueta="Def. calidad">{acumuladoFrutos ? pCalGlobal.toFixed(1) : '0.0'}%</MetricaAcumuladaMovil>
              <MetricaAcumuladaMovil etiqueta="Def. condición">{acumuladoFrutos ? pCondGlobal.toFixed(1) : '0.0'}%</MetricaAcumuladaMovil>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <MetricaAcumuladaMovil etiqueta="Calificación">{notaGlobal}</MetricaAcumuladaMovil>
              <MetricaAcumuladaMovil etiqueta="Estado">
                <span className={`inline-flex max-w-full items-center justify-center rounded-full border px-2 py-0.5 text-[11px] font-bold ${colorNota}`}>
                  {estadoGlobal}
                </span>
              </MetricaAcumuladaMovil>
            </div>
          </div>

          {/* Escritorio: conserva la disposición y dimensiones originales. */}
          <div className="hidden md:grid md:grid-cols-4 lg:grid-cols-8 gap-y-3 md:gap-y-4 gap-x-2 text-[#0f172a]">
            <div className="flex flex-col border-r border-[#e2e8f0] pr-1 md:pr-2">
              <span className="text-[11px] font-semibold text-[#64748b] mb-0.5">Proceso</span>
              <span className="text-base md:text-[22px] font-black">{numProceso || '-'}</span>
            </div>
            <div className="flex flex-col border-r border-[#e2e8f0] pr-1 md:pr-2">
              <span className="text-[11px] font-semibold text-[#64748b] mb-0.5">Cajas analizadas</span>
              <span className="text-base md:text-[22px] font-black">{totalCajasBanner}</span>
            </div>
            <div className="flex flex-col border-r border-[#e2e8f0] pr-1 md:pr-2">
              <span className="text-[11px] font-semibold text-[#64748b] mb-0.5">Exportable</span>
              <span className="text-base md:text-[22px] font-black text-[#0f172a]">{acumuladoFrutos ? pExpGlobal.toFixed(1) : '100.0'}%</span>
            </div>
            <div className="flex flex-col border-r border-[#e2e8f0] pr-1 md:pr-2">
              <span className="text-[11px] font-semibold text-[#64748b] mb-0.5">Sólidos (L/D)</span>
              <span className="text-base md:text-[22px] font-black">{promLight} <span className="text-[#94a3b8] font-normal mx-0.5">/</span> {promDark}</span>
            </div>
            <div className="flex flex-col border-r border-[#e2e8f0] pr-1 md:pr-2">
              <span className="text-[11px] font-semibold text-[#64748b] mb-0.5">Calificación</span>
              <span className="text-base md:text-[22px] font-black">{notaGlobal}</span>
            </div>
            <div className="flex flex-col border-r border-[#e2e8f0] pr-1 md:pr-2">
              <span className="text-[11px] font-semibold text-[#64748b] mb-0.5">Def. calidad</span>
              <span className="text-base md:text-[22px] font-black text-[#ea580c]">{acumuladoFrutos ? pCalGlobal.toFixed(1) : '0.0'}%</span>
            </div>
            <div className="flex flex-col border-r border-[#e2e8f0] pr-1 md:pr-2">
              <span className="text-[11px] font-semibold text-[#64748b] mb-0.5">Def. condición</span>
              <span className="text-base md:text-[22px] font-black text-[#e11d48]">{acumuladoFrutos ? pCondGlobal.toFixed(1) : '0.0'}%</span>
            </div>
            <div className="flex flex-col justify-center items-start pl-2">
              <span className="text-[11px] font-semibold text-[#64748b] mb-1">Estado</span>
              <span className={`inline-block px-3 py-1 rounded-lg text-[10px] md:text-xs font-bold border ${colorNota} ${estadoGlobal === 'Aprobado' ? 'pulse-badge' : ''}`}>
                {estadoGlobal}
              </span>
            </div>
          </div>
        </div>
        {/* MINI LISTA DESPLEGABLE DE CAJAS ANALIZADAS */}
        {cajas.length > 0 && (
          <div className="bg-white border border-[#e2e8f0] rounded-xl p-2.5 px-4 shadow-sm w-full flex items-center justify-between gap-3 animate-fade-in-up delay-2 mb-3">
            <div className="flex items-center gap-3">
              <span className="text-[11px] md:text-xs font-bold text-[#64748b] uppercase tracking-wider shrink-0">
                Editar caja guardada ({cajas.length}):
              </span>
              <select
                value=""
                onChange={(e) => {
                  const idx = parseInt(e.target.value, 10);
                  if (!isNaN(idx) && idx >= 0) {
                    abrirModalEdicionCaja(cajas[idx], idx);
                  }
                }}
                className="bg-[#f8fafc] border border-[#cbd5e1] text-[#0f172a] text-xs rounded-lg font-medium px-3 py-1.5 outline-none focus:border-[#ea580c] cursor-pointer"
              >
                <option value="" disabled>Seleccionar caja...</option>
                {cajas.map((c, idx) => (
                  <option key={c.id ?? idx} value={idx}>
                    Caja {c.numCaja || idx + 1} - {c.calibre || 'Sin Calibre'} ({c.frutos} fr. - {c.tempPulpa == null || c.tempPulpa === '' ? 'Sin Temp pulpa' : `${String(c.tempPulpa).replace('.', ',')}°C`} - {c.brix ? `${c.brix}°Bx` : 'Sin Bx'})
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
        {/* 2. TARJETA: EVALUANDO NUEVA CAJA */}
        <div className="bg-[#ffffff] border border-[#e2e8f0] rounded-2xl p-4 md:px-6 md:py-4 shadow-sm w-full relative mb-3 animate-fade-in-up delay-3">
          {cajaEnEdicion && <div className="absolute inset-0 bg-white/70 backdrop-blur-[2px] z-10 rounded-2xl"></div>}
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3 border-b border-[#f1f5f9] pb-3">
            <span className="text-[#1e293b] font-semibold text-sm md:text-lg tracking-tight">
              Evaluando nueva caja {isColaborativo ? <span className="text-[#64748b] text-xs md:text-sm font-bold ml-2">(el orden se asigna al guardar)</span> : <span className="text-[#ea580c] text-lg md:text-xl font-bold ml-1">#{cajaActual.numCaja}</span>}
            </span>
            <div className="flex flex-wrap items-center gap-1.5 md:gap-3 text-[11px] md:text-sm font-semibold">
              <button
                type="button"
                onClick={() => { setConfirmandoCancelacionTotal(false); setShowModalCancelar(true); }}
                disabled={cajaEnEdicion !== null || guardandoCaja || anulandoCaja || cancelandoProceso || Boolean(procesoCerradoRemotamente)}
                title="Anular la caja sin guardar sus datos"
                className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-700 transition-colors hover:bg-amber-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <X className="h-3.5 w-3.5" /> Anular caja
              </button>
              <span className="text-[#64748b] hidden sm:inline">Rendimiento:</span>
              <span className="bg-[#ffedd5] text-[#ea580c] px-2 py-1 md:px-3 rounded-lg border border-[#fed7aa]">Cal: {rend.cal}%</span>
              <span className="bg-[#ffe4e6] text-[#e11d48] px-2 py-1 md:px-3 rounded-lg border border-[#fecaca]">Cond: {rend.cond}%</span>
              <span className="bg-[#ecfdf5] text-[#059669] px-2 py-1 md:px-3 rounded-lg border border-[#a7f3d0]">Exp: {rend.exp}%</span>
            </div>
          </div>
          <div style={{ containerType: 'inline-size' }}>
          <div className="evap-campos-caja grid gap-x-3 gap-y-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="shrink-0 whitespace-nowrap text-[13px] font-medium text-[#475569]">Muestra (frutos):</span>
              <input
                type="number" inputMode="numeric" onWheel={(e) => e.target.blur()} value={cajaActual.frutos}
                onChange={(e) => { registrarInicioProceso(); setCajaActual({ ...cajaActual, frutos: e.target.value }); }}
                className={`flex-1 min-w-0 max-w-28 text-center font-semibold text-sm bg-white border border-[#e2e8f0] rounded-lg h-9 outline-none focus:border-[#ea580c] focus:ring-2 focus:ring-[#ffedd5] transition-all ${hideSpinners}`}
              />
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <span className="shrink-0 whitespace-nowrap text-[13px] font-medium text-[#475569]">Calibre:</span>
              <select
                value={cajaActual.calibre}
                onChange={(e) => { registrarInicioProceso(); setCajaActual({ ...cajaActual, calibre: e.target.value }); }}
                className="flex-1 min-w-0 max-w-28 text-center font-semibold text-sm bg-white border border-[#e2e8f0] rounded-lg h-9 outline-none focus:border-[#ea580c] focus:ring-2 focus:ring-[#ffedd5] transition-all"
              >
                <option value="">Seleccionar</option>
                <option value="L">L</option><option value="XL">XL</option><option value="J">J</option>
                <option value="2J">2J</option><option value="3J">3J</option><option value="4J">4J</option><option value="5J">5J</option>
              </select>
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <span className="shrink-0 whitespace-nowrap text-[13px] font-medium text-[#475569]">Color embalaje:</span>
              <select
                value={cajaActual.color}
                onChange={(e) => { registrarInicioProceso(); setCajaActual({ ...cajaActual, color: e.target.value }); }}
                className="flex-1 min-w-0 max-w-28 text-center font-semibold text-sm bg-white border border-[#e2e8f0] rounded-lg h-9 outline-none focus:border-[#ea580c] focus:ring-2 focus:ring-[#ffedd5] transition-all"
              >
                <option value="">Seleccionar</option>
                <option value="Light">Light</option><option value="Dark">Dark</option>
              </select>
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <label htmlFor="peso-caja" className="shrink-0 whitespace-nowrap text-[13px] font-medium text-[#475569]">Peso:</label>
              <input id="peso-caja" type="text" inputMode="numeric" pattern="[0-9]*" maxLength={10}
                value={cajaActual.peso ?? ''} onChange={manejarCambioPeso}
                title={tituloPeso(cajaActual.peso)} aria-label={tituloPeso(cajaActual.peso)}
                className={`flex-1 min-w-0 max-w-28 h-9 text-center font-semibold text-sm border rounded-lg outline-none focus:border-[#ea580c] focus:ring-2 focus:ring-[#ffedd5] transition-all ${clasePeso(cajaActual.peso)}`}
              />
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <label htmlFor="temp-pulpa-caja" className="shrink-0 whitespace-nowrap text-[13px] font-medium text-[#475569]">Temp pulpa:</label>
              <div className="relative flex-1 min-w-0 max-w-28">
                <input id="temp-pulpa-caja" type="text" inputMode="decimal" maxLength={8}
                  placeholder="0,0" value={cajaActual.tempPulpa ?? ''}
                  onChange={(e) => manejarCambioTempPulpa(e)}
                  aria-label="Temperatura de pulpa en grados Celsius por caja"
                  className="w-full h-9 rounded-lg border border-[#e2e8f0] bg-white px-2 pr-8 text-center text-sm font-semibold text-[#0f172a] outline-none transition-all focus:border-[#ea580c] focus:ring-2 focus:ring-[#ffedd5]"
                />
                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400 pointer-events-none">°C</span>
              </div>
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <span className="shrink-0 whitespace-nowrap text-[13px] font-medium text-[#475569]">° Brix:</span>
              <input
                type="text" inputMode="decimal" value={cajaActual.brix} onChange={(e) => manejarCambioBrix(e, false)}
                className={`flex-1 min-w-0 max-w-28 text-center font-semibold text-sm bg-white border border-[#e2e8f0] rounded-lg h-9 outline-none focus:border-[#ea580c] focus:ring-2 focus:ring-[#ffedd5] transition-all`}
              />
            </div>
          </div>
          </div>
        </div>
        {/* 3. TARJETA: DEFECTOS */}
        <div className={`bg-[#ffffff] border border-[#e2e8f0] rounded-2xl px-4 md:px-6 pt-2 pb-5 shadow-sm transition-all animate-fade-in-up delay-4 ${(!headerCompleto || !parametrosListos) ? 'opacity-50 pointer-events-none' : ''} ${cajaEnEdicion ? 'pointer-events-none opacity-50' : ''}`}>
          <div className="flex border-b border-[#f1f5f9] mb-4 pt-1">
            <button
              onClick={() => { registrarInicioProceso(); setTabDefectos('calidad'); }}
              className={`flex-1 pb-2 font-bold text-[13px] md:text-sm flex items-center justify-center gap-2 transition-all ${tabDefectos === 'calidad' ? 'tab-indicator text-[#ea580c]' : 'text-[#64748b] border-b-[2.5px] border-transparent hover:text-[#0f172a]'}`}
            >
              Defectos de Calidad
              {totalDefCalidadActual > 0 && <span className="bg-[#ea580c] text-white text-[10px] md:text-xs px-2 py-0.5 rounded-md font-bold">{totalDefCalidadActual}</span>}
            </button>
            <button
              onClick={() => { registrarInicioProceso(); setTabDefectos('condicion'); setHaVistoCondicion(true); }}
              className={`flex-1 pb-2 pt-1.5 rounded-t-lg font-bold text-[13px] md:text-sm flex items-center justify-center gap-2 transition-all ${tabDefectos === 'condicion' ? 'tab-indicator text-[#be123c] bg-[#fff1f2]' : haVistoCondicion ? 'text-[#9f1239] bg-[#fff7f8] border-b-[2.5px] border-transparent hover:bg-[#fff1f2]' : 'text-[#be123c] bg-[#fff1f2] border-b-[2.5px] border-transparent hover:bg-[#ffe4e6]'}`}
              style={tabDefectos === 'condicion' ? { color: '#be123c', '--tw-bg-opacity': 1 } : {}}
            >
              {!haVistoCondicion && tabDefectos !== 'condicion' && <span className="w-2 h-2 rounded-full bg-[#e11d48] shadow-[0_0_0_3px_rgba(225,29,72,0.10)]" />}
              Defectos de Condición
              {totalDefCondicionActual > 0 && <span className="bg-[#e11d48] text-white text-[10px] md:text-xs px-2 py-0.5 rounded-md font-bold">{totalDefCondicionActual}</span>}
              {tabDefectos === 'condicion' && <style>{`.tab-indicator::after { background-color: #e11d48 !important; }`}</style>}
            </button>
          </div>
          {!parametrosListos && (
            <p className="text-center text-[12px] md:text-sm text-[#64748b] font-medium my-4 py-2 bg-[#f8fafc] rounded-lg">
              {errorParametros ? 'No fue posible cargar el catálogo de defectos.' : 'Cargando catálogo de defectos...'}
            </p>
          )}
          {parametrosListos && !headerCompleto && (
            <p className="text-center text-[12px] md:text-sm text-[#ea580c] font-medium my-4 py-2 bg-[#ffedd5] rounded-lg">
              Completa Muestra, Calibre, Temp pulpa (°C), Color y °Brix para ingresar los defectos.
            </p>
          )}
          {parametrosListos && tabDefectos === 'calidad' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-6 gap-y-2">
              {defectosCalidad.map(param => {
                const def = param.nombre;
                const count = cajaActual.defCalidad?.[def] ?? 0;
                return (
                  <div key={def} className="defect-row flex items-center justify-between gap-2 border-b border-[#f1f5f9] sm:border-0">
                    <span className="text-[13px] md:text-[13.5px] font-medium text-[#334155] flex-1 truncate leading-tight">{def}</span>
                    <div className="flex items-center gap-2">
                      <input type="number" inputMode="numeric" disabled={!headerCompleto} onWheel={(e) => e.target.blur()} value={count === 0 ? '' : count} onChange={(e) => actualizarDefecto('calidad', def, e.target.value)} className={`defect-input w-14 h-9 border border-[#cbd5e1] rounded-lg text-center font-semibold text-sm outline-none shadow-sm ${hideSpinners} ${!headerCompleto ? 'bg-[#f8fafc]' : 'bg-white'}`} />
                      <span className="text-[11px] md:text-xs w-10 md:w-11 text-right font-semibold text-[#94a3b8]">{calcularPctGlobalDefecto('defCalidad', def)}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {parametrosListos && tabDefectos === 'condicion' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-6 gap-y-2">
              {defectosCondicion.map(param => {
                const def = param.nombre;
                const count = cajaActual.defCondicion?.[def] ?? 0;
                return (
                  <div key={def} className="defect-row flex items-center justify-between gap-2 border-b border-[#f1f5f9] sm:border-0">
                    <span className="text-[13px] md:text-[13.5px] font-medium text-[#334155] flex-1 truncate leading-tight">{def}</span>
                    <div className="flex items-center gap-2">
                      <input type="number" inputMode="numeric" disabled={!headerCompleto} onWheel={(e) => e.target.blur()} value={count === 0 ? '' : count} onChange={(e) => actualizarDefecto('condicion', def, e.target.value)} className={`defect-input w-14 h-9 border border-[#cbd5e1] rounded-lg text-center font-semibold text-sm outline-none shadow-sm ${hideSpinners} ${!headerCompleto ? 'bg-[#f8fafc]' : 'bg-white'} focus:border-[#e11d48] focus:ring-2 focus:ring-[#ffe4e6]`} />
                      <span className="text-[11px] md:text-xs w-10 md:w-11 text-right font-semibold text-[#94a3b8]">{calcularPctGlobalDefecto('defCondicion', def)}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <div className="mt-4 pt-3 border-t border-[#f1f5f9] flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[12px] md:text-[13px] font-semibold text-[#475569]">Observación caja:</span>
              <span className="text-[10px] text-[#94a3b8] font-medium">Opcional</span>
            </div>
            <div className="relative flex-1">
              <input
                type="text"
                maxLength={60}
                value={cajaActual.observacion || ''}
                onChange={(e) => { registrarInicioProceso(); setCajaActual(prev => ({ ...prev, observacion: e.target.value.slice(0, 60) })); }}
                placeholder="Ej.: fruta deshidratada, caja húmeda, embalaje irregular..."
                className="w-full h-9 bg-white border border-[#e2e8f0] rounded-lg pl-3 pr-14 text-[12px] md:text-[13px] font-medium text-[#334155] outline-none focus:border-[#ea580c] focus:ring-2 focus:ring-[#ffedd5] transition-all placeholder:text-[#cbd5e1]"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-[#94a3b8]">{String(cajaActual.observacion || '').length}/60</span>
            </div>
          </div>
        </div>
        {/* 4. BOTONES DE ACCIÓN */}
        <div className="pt-2 pb-6 md:pb-12 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 w-full animate-fade-in-up delay-4">
          <button onClick={() => { setConfirmandoCancelacionTotal(false); setShowModalCancelar(true); }} disabled={cajaEnEdicion !== null || guardandoCaja || anulandoCaja || cancelandoProceso || Boolean(procesoCerradoRemotamente)} className={`btn-cancel group ${cajaEnEdicion !== null || guardandoCaja || anulandoCaja || cancelandoProceso || procesoCerradoRemotamente ? 'btn-disabled' : ''}`}>
            <ArrowLeft className="w-4 h-4 transition-transform duration-200 group-hover:-translate-x-1" />
            <span>Cancelar / Anular</span>
          </button>
          {isColaborativo && usuariosEnInspeccion > 1 && (
            <button onClick={abandonarInspeccion} disabled={cajaEnEdicion !== null || guardandoCaja || abandonando} className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-[#cbd5e1] bg-white text-[#475569] font-semibold text-sm hover:bg-[#f8fafc] hover:text-[#0f172a] transition-all ${cajaEnEdicion !== null || guardandoCaja || abandonando ? 'opacity-50 pointer-events-none' : ''}`}>
              <LogOut className="w-4 h-4" /> {abandonando ? 'Abandonando...' : 'Abandonar inspección'}
            </button>
          )}
          <button onClick={guardarCaja} disabled={!headerCompleto || !parametrosListos || cajaEnEdicion !== null || !haVistoCondicion || guardandoCaja || anulandoCaja || cancelandoProceso} className={`btn-primary group ${(!headerCompleto || !parametrosListos || cajaEnEdicion !== null || !haVistoCondicion || guardandoCaja || anulandoCaja || cancelandoProceso) ? 'btn-disabled' : ''}`}>
            {guardandoCaja ? (
              <span className="flex items-center gap-2">
                <svg className="animate-spin h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                Sincronizando...
              </span>
            ) : (
              <span>{(!haVistoCondicion && headerCompleto && cajaEnEdicion === null) ? 'Revisa Condición para Guardar' : 'Guardar y Siguiente'}</span>
            )}
          </button>
          <button onClick={abrirModalFinalizar} disabled={cajaEnEdicion !== null || guardandoCaja || anulandoCaja || cancelandoProceso || !parametrosListos || requiereRevisionCondicion || !fotosCompletas || procesoCerradoRemotamente} className={`btn-success group shrink-0 ${cajaEnEdicion !== null || guardandoCaja || anulandoCaja || cancelandoProceso || !parametrosListos || requiereRevisionCondicion || !fotosCompletas || procesoCerradoRemotamente ? 'btn-disabled' : ''}`}>
            <Check className="w-4 h-4 transition-transform duration-200 group-hover:scale-110" />
            <span>{!fotosCompletas ? 'Faltan fotografías' : requiereRevisionCondicion ? 'Revisa Condición para Finalizar' : 'Finalizar Proceso'}</span>
          </button>
        </div>
      </div>
      {/* MODAL DE EDICIÓN DE CAJA */}
      {cajaEnEdicion && (
        <div className="fixed inset-0 z-50 bg-[#0f172a]/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in-up">
          <div className="bg-[#ffffff] rounded-2xl shadow-[0_20px_25px_-5px_rgba(0,0,0,0.1)] w-full max-w-4xl max-h-[90vh] overflow-y-auto p-5 md:p-8 flex flex-col gap-4 border border-[#e2e8f0] relative custom-scrollbar">
            <div className="flex justify-between items-center border-b border-[#f1f5f9] pb-3">
              <h3 className="font-black text-[#0f172a] text-base md:text-xl tracking-tight">Corrigiendo Caja {cajaEnEdicion.numCaja || Number(cajaIndexEdicion) + 1}</h3>
              <button onClick={cerrarModalEdicionCaja} disabled={guardandoEdicionCaja} className="p-1.5 rounded-lg bg-[#f1f5f9] hover:bg-[#e2e8f0] text-[#64748b] hover:text-[#0f172a] transition-colors"><X className="w-5 h-5" /></button>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4 p-4 border-b border-[#f1f5f9]">
              <div><label className="text-xs font-semibold text-[#475569] block mb-1">Muestra (frutos)</label><input disabled={guardandoEdicionCaja} type="number" value={cajaEnEdicion.frutos ?? ''} onChange={(e) => handleEdicionCampo('frutos', e.target.value)} className="w-full h-9 text-center font-semibold text-sm bg-white border border-[#cbd5e1] rounded-lg outline-none focus:border-[#ea580c] transition-colors" /></div>
              <div>
                <label className="text-xs font-semibold text-[#475569] block mb-1">Calibre</label>
                <select disabled={guardandoEdicionCaja} value={cajaEnEdicion.calibre ?? ''} onChange={(e) => handleEdicionCampo('calibre', e.target.value)} className="w-full h-9 text-center font-semibold text-sm bg-white border border-[#cbd5e1] rounded-lg outline-none focus:border-[#ea580c] transition-colors"><option value="">Seleccionar</option><option value="L">L</option><option value="XL">XL</option><option value="J">J</option><option value="2J">2J</option><option value="3J">3J</option><option value="4J">4J</option><option value="5J">5J</option></select>
              </div>
              <div>
                <label className="text-xs font-semibold text-[#475569] block mb-1">Color</label>
                <select disabled={guardandoEdicionCaja} value={cajaEnEdicion.color ?? ''} onChange={(e) => handleEdicionCampo('color', e.target.value)} className="w-full h-9 text-center font-semibold text-sm bg-white border border-[#cbd5e1] rounded-lg outline-none focus:border-[#ea580c] transition-colors"><option value="">Seleccionar</option><option value="Light">Light</option><option value="Dark">Dark</option></select>
              </div>
              <div>
                <label htmlFor="peso-caja-edicion" className="text-xs font-semibold text-[#475569] block mb-1">Peso</label>
                <input id="peso-caja-edicion" disabled={guardandoEdicionCaja} type="text" inputMode="numeric" pattern="[0-9]*" maxLength={10}
                  value={cajaEnEdicion.peso ?? ''} onChange={(e) => manejarCambioPeso(e, true)}
                  title={tituloPeso(cajaEnEdicion.peso)} aria-label={tituloPeso(cajaEnEdicion.peso)}
                  className={`w-full h-9 text-center font-semibold text-sm border rounded-lg outline-none focus:border-[#ea580c] transition-colors ${clasePeso(cajaEnEdicion.peso)}`} />
              </div>
              <div>
                <label className="text-xs font-semibold text-[#475569] block mb-1">Temp pulpa (°C)</label>
                <input disabled={guardandoEdicionCaja} type="text" inputMode="decimal" maxLength={8} placeholder="Ej. 2,5"
                  value={cajaEnEdicion.tempPulpa ?? ''} onChange={(e) => manejarCambioTempPulpa(e, true)}
                  className="w-full h-9 rounded-lg border border-[#cbd5e1] bg-white px-2 text-center text-sm font-semibold outline-none focus:border-[#ea580c]" />
              </div>
              <div><label className="text-xs font-semibold text-[#475569] block mb-1">° Brix</label><input disabled={guardandoEdicionCaja} type="text" inputMode="decimal" value={cajaEnEdicion.brix ?? ''} onChange={(e) => manejarCambioBrix(e, true)} className="w-full h-9 text-center font-semibold text-sm bg-white border border-[#cbd5e1] rounded-lg outline-none focus:border-[#ea580c] transition-colors" /></div>
            </div>
            <div className="flex border-b border-[#f1f5f9] mt-2">
              <button type="button" onClick={() => setTabDefectosEdicion('calidad')} className={`flex-1 pb-2 font-bold text-[13px] md:text-sm transition-all ${tabDefectosEdicion === 'calidad' ? 'tab-indicator text-[#ea580c]' : 'border-b-[2.5px] border-transparent text-[#64748b] hover:text-[#0f172a]'}`}>Defectos de Calidad</button>
              <button type="button" onClick={() => setTabDefectosEdicion('condicion')} className={`flex-1 pb-2 font-bold text-[13px] md:text-sm transition-all ${tabDefectosEdicion === 'condicion' ? 'tab-indicator text-[#e11d48]' : 'border-b-[2.5px] border-transparent text-[#64748b] hover:text-[#0f172a]'}`} style={tabDefectosEdicion === 'condicion' ? { color: '#e11d48' } : {}}>Defectos de Condición</button>
            </div>
            {tabDefectosEdicion === 'calidad' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 max-h-[250px] overflow-y-auto custom-scrollbar pt-2">
                {defectosCalidad.map(param => { const def = param.nombre; return <div key={def} className="flex justify-between items-center p-1 border-b border-[#f1f5f9]"><span className="text-[13px] md:text-sm font-medium text-[#334155]">{def}</span><input disabled={guardandoEdicionCaja} type="number" value={cajaEnEdicion.defCalidad?.[def] || ''} onChange={(e) => handleEdicionDefecto('defCalidad', def, e.target.value)} className="w-14 h-9 border border-[#cbd5e1] rounded-lg text-center font-semibold text-sm outline-none focus:border-[#ea580c]" /></div>; })}
              </div>
            )}
            {tabDefectosEdicion === 'condicion' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-2 max-h-[250px] overflow-y-auto custom-scrollbar pt-2">
                {defectosCondicion.map(param => { const def = param.nombre; return <div key={def} className="flex justify-between items-center p-1 border-b border-[#f1f5f9]"><span className="text-[13px] md:text-sm font-medium text-[#334155]">{def}</span><input disabled={guardandoEdicionCaja} type="number" value={cajaEnEdicion.defCondicion?.[def] || ''} onChange={(e) => handleEdicionDefecto('defCondicion', def, e.target.value)} className="w-14 h-9 border border-[#cbd5e1] rounded-lg text-center font-semibold text-sm outline-none focus:border-[#e11d48]" /></div>; })}
              </div>
            )}
            <div className="pt-3 mt-1 border-t border-[#f1f5f9]">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-[#475569]">Observación caja <span className="font-normal text-[#94a3b8]">(opcional)</span></label>
                <span className="text-[10px] font-semibold text-[#94a3b8]">{String(cajaEnEdicion.observacion || '').length}/60</span>
              </div>
              <input disabled={guardandoEdicionCaja} type="text" maxLength={60} value={cajaEnEdicion.observacion || ''} onChange={(e) => handleEdicionCampo('observacion', e.target.value.slice(0, 60))} placeholder="Observación breve de esta caja" className="w-full h-9 px-3 font-medium text-sm bg-white border border-[#cbd5e1] rounded-lg outline-none focus:border-[#ea580c] focus:ring-2 focus:ring-[#ffedd5] transition-colors" />
            </div>
            <div className="flex justify-between items-center pt-4 border-t border-[#f1f5f9] mt-2">
              <button onClick={eliminarCajaGuardada} disabled={guardandoEdicionCaja} className="flex items-center gap-1.5 px-4 py-2 bg-[#fef2f2] text-[#e11d48] hover:bg-[#ffe4e6] font-semibold rounded-lg text-sm transition-colors"><Trash2 className="w-4 h-4" /> Eliminar caja</button>
              <div className="flex gap-3">
                <button onClick={cerrarModalEdicionCaja} disabled={guardandoEdicionCaja} className="px-5 py-2 bg-[#f1f5f9] text-[#475569] hover:bg-[#e2e8f0] hover:text-[#0f172a] font-semibold rounded-lg text-sm transition-colors">Cancelar</button>
                <button onClick={guardarCambiosCajaEditada} disabled={guardandoEdicionCaja || Boolean(procesoCerradoRemotamente)} className="px-6 py-2 bg-[#2563eb] hover:bg-[#1d4ed8] text-white font-semibold rounded-lg text-sm transition-colors flex items-center gap-2 shadow-sm"><Check className="w-4 h-4" /> {guardandoEdicionCaja ? 'Guardando...' : 'Aplicar cambios'}</button>
              </div>
            </div>
          </div>
        </div>
      )}
      {showModalCancelar && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0f172a]/60 backdrop-blur-sm p-4 animate-fade-in-up">
          <div role="dialog" aria-modal="true" aria-labelledby="titulo-opciones-cancelacion" className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-7">
            {confirmandoCancelacionTotal ? (
              <>
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-red-600"><AlertTriangle className="h-6 w-6" /></div>
                <h3 id="titulo-opciones-cancelacion" className="text-lg font-extrabold text-slate-900">Confirmar cancelación del proceso</h3>
                <p className="mt-2 text-[13px] leading-5 text-slate-600">
                  Se cancelará por completo el proceso <strong>N° {numProceso}</strong>. {isColaborativo ? 'Las cajas ya guardadas se conservarán en el historial con estado Cancelado.' : 'Se descartarán los datos locales de esta inspección.'} La caja sin guardar se perderá.
                </p>
                {isColaborativo && usuariosEnInspeccion > 1 && (
                  <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-[12px] font-medium leading-5 text-red-700">
                    <strong>Atención:</strong> hay otros inspectores conectados. Esta acción cerrará el proceso también para ellos e impedirá guardar sus cajas pendientes.
                  </p>
                )}
                <div className="mt-5 grid grid-cols-2 gap-2">
                  <button type="button" disabled={cancelandoProceso} onClick={() => setConfirmandoCancelacionTotal(false)} className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50">Volver</button>
                  <button type="button" disabled={cancelandoProceso} onClick={confirmarCancelarProceso} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-red-600 px-3 text-xs font-bold text-white hover:bg-red-700 disabled:opacity-60">
                    <Trash2 className="h-4 w-4" /> {cancelandoProceso ? 'Cancelando...' : 'Sí, cancelar proceso'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-600"><AlertTriangle className="h-6 w-6" /></div>
                <h3 id="titulo-opciones-cancelacion" className="text-lg font-extrabold text-slate-900">¿Qué deseas cancelar?</h3>
                <p className="mt-1.5 text-[13px] leading-5 text-slate-500">Elige si deseas descartar solamente la caja que estás revisando o cerrar todo el proceso.</p>
                <div className="mt-5 space-y-2">
                  <button type="button" onClick={anularCajaActual} disabled={anulandoCaja || cancelandoProceso || guardandoCaja} className="flex w-full items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3.5 text-left transition-all hover:border-amber-300 hover:bg-amber-100 active:scale-[0.99] disabled:opacity-60">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-amber-600"><X className="h-5 w-5" /></span>
                    <span className="flex-1"><span className="block text-[13px] font-bold text-slate-900">{anulandoCaja ? 'Anulando caja...' : 'Anular solo esta caja'}</span><span className="mt-0.5 block text-[11px] leading-4 text-slate-600">Descarta sus datos sin salir de la inspección. No afecta las cajas guardadas.</span></span>
                  </button>
                  <button type="button" onClick={() => setConfirmandoCancelacionTotal(true)} disabled={anulandoCaja || cancelandoProceso || guardandoCaja} className="flex w-full items-center gap-3 rounded-xl border border-red-200 bg-white px-3.5 py-3.5 text-left transition-all hover:border-red-300 hover:bg-red-50 active:scale-[0.99] disabled:opacity-60">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600"><Trash2 className="h-5 w-5" /></span>
                    <span className="flex-1"><span className="block text-[13px] font-bold text-red-700">Cancelar todo el proceso</span><span className="mt-0.5 block text-[11px] leading-4 text-slate-600">Cierra la inspección para todos los usuarios. Requiere confirmación adicional.</span></span>
                  </button>
                </div>
                <button type="button" onClick={() => setShowModalCancelar(false)} disabled={anulandoCaja || cancelandoProceso} className="mt-4 h-10 w-full rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50">Seguir evaluando esta caja</button>
              </>
            )}
          </div>
        </div>
      )}
      {showModalFinalizar && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f172a]/60 backdrop-blur-sm p-4 animate-fade-in-up">
          <div className="bg-[#ffffff] rounded-2xl shadow-[0_20px_25px_-5px_rgba(0,0,0,0.1)] w-full max-w-md p-6 md:p-8 border border-[#e2e8f0]">
            <div className="flex flex-col items-center text-center">
              <div className="w-14 h-14 bg-[#fff7ed] text-[#ea580c] rounded-full flex items-center justify-center mb-5"><Check className="w-7 h-7" strokeWidth={3} /></div>
              <h3 className="text-xl font-bold text-[#0f172a] mb-2">Finalizar Inspección</h3>
              <p className="text-[#64748b] mb-4 text-sm leading-relaxed">¿Deseas concluir el registro de la inspección n° {numProceso} y sellar el proceso en el servidor?</p>
              {otrosInspectoresFinalizacion > 0 && <div className="w-full mb-6 px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-sm text-left"><span className="font-bold">Atención:</span> hay {otrosInspectoresFinalizacion} usuario{otrosInspectoresFinalizacion === 1 ? '' : 's'} inspeccionando otra caja. Si finalizas, {otrosInspectoresFinalizacion === 1 ? 'recibirá' : 'recibirán'} un aviso y no {otrosInspectoresFinalizacion === 1 ? 'podrá' : 'podrán'} continuar.</div>}
              <div className="flex gap-3 w-full">
                <button onClick={() => setShowModalFinalizar(false)} className="flex-1 py-2.5 rounded-lg border border-[#e2e8f0] text-[#334155] font-semibold hover:bg-[#f8fafc] text-sm transition-colors">Revisar más</button>
                <button onClick={() => { setShowModalFinalizar(false); enviarInspeccionAlServidor(otrosInspectoresFinalizacion > 0); }} className={`flex-1 py-2.5 rounded-lg text-white font-semibold shadow-sm text-sm transition-colors ${otrosInspectoresFinalizacion > 0 ? 'bg-[#d97706] hover:bg-[#b45309]' : 'bg-[#059669] hover:bg-[#047857]'}`}>{otrosInspectoresFinalizacion > 0 ? 'Finalizar igualmente' : 'Sí, sellar proceso'}</button>
              </div>
            </div>
          </div>
        </div>
      )}
      {procesoCerradoRemotamente && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0f172a]/70 backdrop-blur-sm p-4 animate-fade-in-up">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-7 md:p-8 border border-red-200 text-center">
            <div className="w-16 h-16 bg-red-50 text-red-600 rounded-full flex items-center justify-center mx-auto mb-5"><AlertTriangle className="w-8 h-8" /></div>
            <h3 className="text-xl font-bold text-[#0f172a] mb-2">{procesoCerradoRemotamente === 'Cancelado' ? 'Proceso cancelado por otro usuario' : 'Proceso finalizado por otro usuario'}</h3>
            <p className="text-[#64748b] text-sm leading-relaxed mb-7">El proceso n° <span className="font-bold text-[#0f172a]">{numProceso}</span> {procesoCerradoRemotamente === 'Cancelado' ? 'fue cancelado' : `ya fue cerrado (${procesoCerradoRemotamente})`}. La caja que estabas inspeccionando no puede continuar ni guardarse.</p>
            <button onClick={() => { limpiarBorrador(); if (onVolver) onVolver(); }} className="w-full py-3 rounded-xl bg-[#e11d48] hover:bg-[#be123c] text-white font-semibold shadow-sm text-sm transition-colors">Aceptar y volver</button>
          </div>
        </div>
      )}
      {/* === MODAL DE ÉXITO === */}
      {showModalExitoGuardado && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0f172a]/60 backdrop-blur-sm p-4 animate-fade-in-up">
          <div className="bg-[#ffffff] rounded-2xl shadow-[0_20px_25px_-5px_rgba(0,0,0,0.1)] w-full max-w-sm p-6 md:p-8 text-center border border-[#e2e8f0]">
            <div className="w-20 h-20 bg-[#ecfdf5] text-[#059669] rounded-full flex items-center justify-center mx-auto mb-6">
              <Check className="w-10 h-10" strokeWidth={3} />
            </div>
            <h3 className="text-2xl font-black text-[#0f172a] mb-2 tracking-tight">¡Éxito!</h3>
            <p className="text-[#475569] mb-8 text-[15px] leading-relaxed">
              La inspección del proceso n° <span className="font-bold text-[#0f172a]">{numProceso}</span> ha sido finalizada y guardada correctamente.
            </p>
            <button
              onClick={() => {
                setShowModalExitoGuardado(false);
                if (onFinishedInspection) onFinishedInspection(parseInt(numProceso, 10));
              }}
              className="w-full py-3 rounded-xl bg-[#059669] hover:bg-[#047857] text-white font-semibold shadow-md text-sm md:text-base transition-all active:scale-[0.98]"
            >
              Aceptar y Salir
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
