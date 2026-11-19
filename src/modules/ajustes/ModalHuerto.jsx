import React from 'react';
import { X, AlertCircle } from 'lucide-react';

const claveCsg = (valor) => String(valor ?? '').trim().toUpperCase();

export default function ModalHuerto({
  modoEdicion,
  formHuerto,
  setFormHuerto,
  guardarHuerto,
  cerrarModal,
  exportadoras = [],
  huertosExistentes = [],
  error = '',
  limpiarError,
  guardando = false
}) {
  const coincidente = huertosExistentes.find((h) =>
    claveCsg(formHuerto.csg) &&
    claveCsg(h.csg) === claveCsg(formHuerto.csg) &&
    (!modoEdicion || String(h.id) !== String(formHuerto.id))
  );

  const actualizar = (campo, valor) => {
    setFormHuerto((anterior) => ({ ...anterior, [campo]: valor }));
    limpiarError?.();
  };

  return (
    <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-xl border border-slate-100 relative space-y-5 max-h-[90dvh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="font-bold text-slate-800 text-lg">{modoEdicion ? 'Editar Huerto' : 'Agregar Nuevo Huerto'}</h3>
          <button type="button" disabled={guardando} onClick={cerrarModal} aria-label="Cerrar" className="p-1 text-slate-400 hover:text-slate-600 rounded-full disabled:opacity-40">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={guardarHuerto} className="space-y-4">
          <div>
            <label htmlFor="huerto-exportadora" className="block text-xs font-bold text-slate-700 mb-1">Exportadora Asignada</label>
            <select id="huerto-exportadora" required disabled={guardando} value={formHuerto.exportadora || ''} onChange={(e) => actualizar('exportadora', e.target.value)} className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-4 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#FF5500]">
              <option value="">-- Seleccionar Exportadora --</option>
              {exportadoras.map((exp, i) => {
                const nombre = typeof exp === 'string' ? exp : exp?.nombre;
                return nombre ? <option key={`${nombre}-${i}`} value={nombre}>{nombre}</option> : null;
              })}
            </select>
          </div>

          <div>
            <label htmlFor="huerto-csg" className="block text-xs font-bold text-slate-700 mb-1">C&oacute;digo CSG</label>
            <input
              id="huerto-csg"
              type="text"
              required
              disabled={guardando}
              placeholder="Ej: 98901"
              value={formHuerto.csg || ''}
              onChange={(e) => actualizar('csg', e.target.value)}
              aria-invalid={Boolean(coincidente)}
              className={`w-full bg-[#F8FAFC] border rounded-xl px-4 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#FF5500] ${coincidente ? 'border-red-300' : 'border-slate-200'}`}
            />
            {coincidente && (
              <p role="alert" className="mt-1.5 text-[11px] font-medium text-red-700">
                CSG ya registrado: {coincidente.huerto} ({coincidente.productor}).
              </p>
            )}
          </div>

          <div>
            <label htmlFor="huerto-productor" className="block text-xs font-bold text-slate-700 mb-1">Productor</label>
            <input
              id="huerto-productor"
              type="text"
              required
              disabled={guardando}
              value={formHuerto.productor || ''}
              onChange={(e) => actualizar('productor', e.target.value)}
              className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-4 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#FF5500]"
            />
            <p className="text-[10px] text-slate-400 mt-1">Un productor puede tener varios huertos con distintos CSG.</p>
          </div>

          <div>
            <label htmlFor="huerto-nombre" className="block text-xs font-bold text-slate-700 mb-1">Nombre del Huerto</label>
            <input
              id="huerto-nombre"
              type="text"
              required
              disabled={guardando}
              value={formHuerto.huerto || ''}
              onChange={(e) => actualizar('huerto', e.target.value)}
              className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl px-4 py-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#FF5500]"
            />
          </div>

          {error && (
            <div role="alert" aria-live="polite" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-3">
            <button type="button" disabled={guardando} onClick={cerrarModal} className="px-5 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded-full text-xs font-medium disabled:opacity-50">Cancelar</button>
            <button type="submit" disabled={guardando || Boolean(coincidente)} className="px-5 py-2.5 bg-[#FF5500] hover:bg-[#e04b00] text-white rounded-full text-xs font-medium shadow-sm disabled:opacity-50 disabled:cursor-not-allowed">
              {guardando ? 'Guardando...' : 'Guardar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
