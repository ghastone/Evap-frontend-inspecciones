// EVAP v70 - Horarios de inspeccion: instantes UTC, visualizacion Chile 24 h.
const ZONA_CHILE = 'America/Santiago';
const formatoHora = new Intl.DateTimeFormat('es-CL', {
  timeZone: ZONA_CHILE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
const formatoFecha = new Intl.DateTimeFormat('en-GB', {
  timeZone: ZONA_CHILE, year: 'numeric', month: '2-digit', day: '2-digit'
});
export function instanteProceso(valor) {
  if (valor == null || valor === '') return null;
  if (valor instanceof Date) return Number.isFinite(valor.getTime()) ? valor : null;
  if (typeof valor !== 'string') return null;
  const texto = valor.trim().replace(' ', 'T');
  // No inventar horas cuando solo existe una fecha. El contrato v70 incluye Z.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:?\d{2})?$/i.test(texto)) return null;
  const iso = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(texto) ? texto : texto + 'Z';
  const fecha = new Date(iso);
  return Number.isFinite(fecha.getTime()) ? fecha : null;
}
export function formatearHoraChile(valor) {
  const fecha = instanteProceso(valor);
  return fecha ? formatoHora.format(fecha) : '';
}
export function fechaInstanteChile(valor) {
  const fecha = instanteProceso(valor);
  if (!fecha) return '';
  const partes = Object.fromEntries(formatoFecha.formatToParts(fecha).map(p => [p.type, p.value]));
  return `${partes.year}-${partes.month}-${partes.day}`;
}
export function fechaCivilTexto(valor) {
  // La fecha de proceso es DATE, no un instante. No aplicarle zona horaria.
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:$|T| )/.exec(String(valor ?? ''));
  return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
}
export function rangoHorarioChile(inicio, fin) {
  const a = formatearHoraChile(inicio), b = formatearHoraChile(fin);
  const fa = fechaInstanteChile(inicio), fb = fechaInstanteChile(fin);
  const i = instanteProceso(inicio), f = instanteProceso(fin);
  const dias = fa && fb ? Math.round((Date.parse(fb + 'T00:00:00Z') - Date.parse(fa + 'T00:00:00Z')) / 86400000) : 0;
  return {
    texto: a || b ? `${a || '\u2014'} - ${b || '\u2014'}` : '-',
    dias,
    inconsistente: Boolean(i && f && f.getTime() < i.getTime()),
    fechaInicio: fechaCivilTexto(fa), fechaFin: fechaCivilTexto(fb)
  };
}
