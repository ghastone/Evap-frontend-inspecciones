import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Search, Plus, Edit, Trash2 } from 'lucide-react';
import { API_URL } from '../../config/api.js';
import ModalHuerto from './ModalHuerto';

const texto = (valor) => String(valor ?? '').trim();
const claveCsg = (valor) => texto(valor).toUpperCase();
const formularioVacio = { productor: '', huerto: '', csg: '', exportadora: '' };

async function leerRespuesta(res) {
  const datos = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(datos.error || datos.message || `Error HTTP ${res.status}`);
  return datos;
}

export default function TablaHuertos({ exportadoras = [], setProductores }) {
  const [huertosDb, setHuertosDb] = useState([]);
  const [busqueda, setBusqueda] = useState('');
  const [huertoSeleccionado, setHuertoSeleccionado] = useState(null);
  const [modalAbierto, setModalAbierto] = useState(false);
  const [modoEdicion, setModoEdicion] = useState(false);
  const [formHuerto, setFormHuerto] = useState(formularioVacio);
  const [errorModal, setErrorModal] = useState('');
  const [errorListado, setErrorListado] = useState('');
  const [guardando, setGuardando] = useState(false);
  const guardandoRef = useRef(false);

  const consultarHuertos = useCallback(async () => {
    const respuesta = await fetch(`${API_URL}/api/huertos`, { cache: 'no-store' });
    const datos = await leerRespuesta(respuesta);
    if (!Array.isArray(datos)) throw new Error('El servidor devolvio un listado de huertos no valido.');
    return datos;
  }, []);

  const cargarHuertos = useCallback(async () => {
    try {
      const datos = await consultarHuertos();
      setHuertosDb(datos);
      if (typeof setProductores === 'function') setProductores(datos);
      setErrorListado('');
    } catch (error) {
      setErrorListado(error.message || 'No fue posible cargar los huertos.');
      console.error('Error cargando huertos:', error);
    }
  }, [consultarHuertos, setProductores]);

  useEffect(() => { cargarHuertos(); }, [cargarHuertos]);

  const huertosFiltrados = useMemo(() => {
    const q = texto(busqueda).toLowerCase();
    return huertosDb.filter((h) =>
      [h.productor, h.huerto, h.csg, h.exportadora]
        .some((valor) => String(valor ?? '').toLowerCase().includes(q))
    );
  }, [huertosDb, busqueda]);

  const cerrarModal = () => {
    if (guardandoRef.current) return;
    setModalAbierto(false);
    setErrorModal('');
  };

  const abrirModalNuevo = () => {
    const primera = exportadoras[0];
    const nombre = typeof primera === 'string' ? primera : primera?.nombre;
    setHuertoSeleccionado(null);
    setModoEdicion(false);
    setFormHuerto({ ...formularioVacio, exportadora: nombre || '' });
    setErrorModal('');
    setModalAbierto(true);
  };

  const abrirModalEditar = () => {
    const h = huertosDb.find((item) => String(item.id) === String(huertoSeleccionado));
    if (!h) {
      window.alert('Selecciona un huerto de la tabla antes de editar.');
      return;
    }
    setModoEdicion(true);
    setFormHuerto({ id: h.id, productor: h.productor || '', huerto: h.huerto || '', csg: h.csg || '', exportadora: h.exportadora || '' });
    setErrorModal('');
    setModalAbierto(true);
  };

  const guardarHuerto = async (evento) => {
    evento.preventDefault();
    if (guardandoRef.current) return;

    const datos = {
      productor: texto(formHuerto.productor),
      huerto: texto(formHuerto.huerto),
      csg: claveCsg(formHuerto.csg),
      exportadora: texto(formHuerto.exportadora)
    };
    if (Object.values(datos).some((valor) => !valor)) {
      setErrorModal('Completa todos los campos antes de guardar.');
      return;
    }
    guardandoRef.current = true;
    setGuardando(true);
    setErrorModal('');

    try {
      // Consultar nuevamente para detectar un CSG creado por otro usuario
      // desde que se abrio el formulario. No impedir productores repetidos.
      const actuales = await consultarHuertos();
      setHuertosDb(actuales);
      if (typeof setProductores === 'function') setProductores(actuales);
      const duplicado = actuales.find((h) =>
        claveCsg(h.csg) === datos.csg &&
        (!modoEdicion || String(h.id) !== String(formHuerto.id))
      );
      if (duplicado) {
        setErrorModal(`El CSG ${datos.csg} ya pertenece al huerto "${duplicado.huerto}" del productor "${duplicado.productor}". Puedes usar el mismo productor, pero no repetir ese CSG.`);
        return;
      }

      const metodo = modoEdicion ? 'PUT' : 'POST';
      const url = modoEdicion
        ? `${API_URL}/api/huertos/${encodeURIComponent(formHuerto.id)}`
        : `${API_URL}/api/huertos`;
      const res = await fetch(url, {
        method: metodo,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(datos)
      });
      await leerRespuesta(res);
      setModalAbierto(false);
      await cargarHuertos();
    } catch (error) {
      console.error('No se pudo guardar el huerto:', error);
      setErrorModal(error.message || 'Error de conexion con el servidor.');
    } finally {
      guardandoRef.current = false;
      setGuardando(false);
    }
  };

  const eliminarHuerto = async () => {
    const h = huertosDb.find((item) => String(item.id) === String(huertoSeleccionado));
    if (!h) return window.alert('Selecciona un huerto para eliminar.');
    if (!window.confirm(`\u00bfEstas seguro de eliminar el huerto "${h.huerto}"?`)) return;
    try {
      const res = await fetch(`${API_URL}/api/huertos/${encodeURIComponent(h.id)}`, { method: 'DELETE' });
      await leerRespuesta(res);
      setHuertoSeleccionado(null);
      await cargarHuertos();
    } catch (error) {
      window.alert(error.message || 'Error al eliminar el huerto.');
    }
  };

  return (
    <div className="bg-white rounded-[32px] p-6 md:p-8 shadow-sm border border-slate-100 max-w-6xl mx-auto space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-1.5 h-7 bg-[#FF5500] rounded-full" />
        <h2 className="text-2xl font-bold text-slate-900">Huertos registrados</h2>
      </div>

      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
        <div className="relative w-full sm:w-96">
          <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Buscar por productor, huerto, CSG o exportadora..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            className="w-full bg-[#F8FAFC] border border-slate-200/80 rounded-full pl-11 pr-4 py-2.5 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#FF5500]/40"
          />
        </div>
        <div className="flex items-center gap-3 flex-wrap justify-center">
          <button type="button" onClick={abrirModalNuevo} className="flex items-center gap-2 px-5 py-2.5 border border-slate-200/80 rounded-full text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-all">
            <Plus className="w-4 h-4 text-slate-500" />Nuevo huerto
          </button>
          <button type="button" onClick={abrirModalEditar} className="flex items-center gap-2 px-5 py-2.5 border border-slate-200/80 rounded-full text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-all">
            <Edit className="w-4 h-4 text-slate-500" />Editar
          </button>
          <button type="button" onClick={eliminarHuerto} className="flex items-center gap-2 px-5 py-2.5 border border-red-200 rounded-full text-xs font-semibold text-red-600 hover:bg-red-50 transition-all">
            <Trash2 className="w-4 h-4 text-red-500" />Eliminar
          </button>
        </div>
      </div>

      {errorListado && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {errorListado}
          <button type="button" onClick={cargarHuertos} className="ml-2 underline font-bold">Reintentar</button>
        </div>
      )}

      <div className="border border-slate-200/70 rounded-2xl overflow-x-auto">
        <table className="w-full min-w-[650px] text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200/70 bg-slate-50/50 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
              <th className="py-3.5 px-6">Productor</th>
              <th className="py-3.5 px-6">Nombre del huerto</th>
              <th className="py-3.5 px-6">CSG</th>
              <th className="py-3.5 px-6">Exportadora</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
            {huertosFiltrados.length === 0 ? (
              <tr><td colSpan={4} className="py-8 text-center text-slate-400 font-medium">No se encontraron huertos.</td></tr>
            ) : huertosFiltrados.map((item) => (
              <tr
                key={item.id}
                onClick={() => setHuertoSeleccionado(item.id)}
                className={`cursor-pointer transition-colors ${String(item.id) === String(huertoSeleccionado) ? 'bg-orange-50/50 font-medium border-l-2 border-l-[#FF5500]' : 'hover:bg-slate-50 border-l-2 border-l-transparent'}`}
              >
                <td className="py-4 px-6">{item.productor}</td>
                <td className="py-4 px-6">{item.huerto}</td>
                <td className="py-4 px-6 font-semibold">{item.csg}</td>
                <td className="py-4 px-6">{item.exportadora}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalAbierto && (
        <ModalHuerto
          modoEdicion={modoEdicion}
          formHuerto={formHuerto}
          setFormHuerto={setFormHuerto}
          guardarHuerto={guardarHuerto}
          cerrarModal={cerrarModal}
          exportadoras={exportadoras}
          huertosExistentes={huertosDb}
          error={errorModal}
          limpiarError={() => setErrorModal('')}
          guardando={guardando}
        />
      )}
    </div>
  );
}
