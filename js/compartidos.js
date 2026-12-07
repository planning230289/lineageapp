/* =========================================================
   MÓDULO DE GASTOS COMPARTIDOS (js/compartidos.js)
   =========================================================
   CRUD de contactos, grupos, gastos compartidos, liquidaciones,
   sincronización en cascada con db.gastos[mes] y compartir
   resumen por WhatsApp.
   ========================================================= */

import { db, guardarTodo } from './db.js';
import { formatARS, obtenerMesActual, aNumero } from './calculos.js';
import { generarId, coincideId } from './utils/id.js';
import { mostrarNotificacion, notificarExito, notificarError } from './notificaciones.js';
import {
    ID_YO,
    calcularReparto,
    calcularSaldosGrupo,
    simplificarDeudas,
    calcularResumenPersonalCompartidos,
    construirGastoPersonalDesdeCompartido,
    generarTextoLiquidacionWhatsApp,
    obtenerMesMovimiento
} from './compartidos/nucleo.js';

let grupoActivoId = null;

function escapeHTML(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function logError(proceso, paso, err, contexto = {}) {
    console.error(`[${new Date().toISOString()}] [compartidos] [${proceso}] [${paso}]`, err, contexto);
}

function asegurarCompartidos() {
    if (!db.compartidos || typeof db.compartidos !== 'object' || Array.isArray(db.compartidos)) {
        db.compartidos = { contactos: [], grupos: [], movimientos: [] };
    }
    if (!Array.isArray(db.compartidos.contactos)) db.compartidos.contactos = [];
    if (!Array.isArray(db.compartidos.grupos)) db.compartidos.grupos = [];
    if (!Array.isArray(db.compartidos.movimientos)) db.compartidos.movimientos = [];
    return db.compartidos;
}

function obtenerMapaContactos() {
    const { contactos } = asegurarCompartidos();
    const mapa = { [ID_YO]: { id: ID_YO, nombre: 'Yo' } };
    for (const c of contactos) {
        if (c && c.id) mapa[c.id] = c;
    }
    return mapa;
}

function nombreParticipante(id, contactosPorId) {
    if (id === ID_YO) return 'Yo';
    return contactosPorId[id]?.nombre || 'Contacto';
}

function fechaHoyISO() {
    return new Date().toISOString().slice(0, 10);
}

/* =========================================================
   SINCRONIZACIÓN EN CASCADA CON db.gastos[mes]
   ========================================================= */

function sincronizarGastoPersonal(movimiento, nombreGrupo) {
    if (!movimiento || !movimiento.id) return;
    if (!db.gastos || typeof db.gastos !== 'object') db.gastos = {};

    const mesObjetivo = obtenerMesMovimiento(movimiento) || obtenerMesActual();
    const gastoNuevo = construirGastoPersonalDesdeCompartido(movimiento, nombreGrupo);

    let idExistente = null;
    for (const mesKey of Object.keys(db.gastos)) {
        if (!Array.isArray(db.gastos[mesKey])) continue;
        const idx = db.gastos[mesKey].findIndex(
            (g) => g && String(g.origenCompartidoId || '') === String(movimiento.id)
        );
        if (idx !== -1) {
            idExistente = db.gastos[mesKey][idx].id;
            if (mesKey === mesObjetivo && gastoNuevo) {
                db.gastos[mesKey][idx] = {
                    ...db.gastos[mesKey][idx],
                    ...gastoNuevo,
                    id: idExistente
                };
                return;
            }
            db.gastos[mesKey].splice(idx, 1);
        }
    }

    if (gastoNuevo) {
        if (!Array.isArray(db.gastos[mesObjetivo])) db.gastos[mesObjetivo] = [];
        db.gastos[mesObjetivo].push({
            ...gastoNuevo,
            id: idExistente || generarId()
        });
    }
}

function eliminarGastoPersonalAsociado(movimientoId) {
    if (!movimientoId || !db.gastos || typeof db.gastos !== 'object') return;
    for (const mesKey of Object.keys(db.gastos)) {
        if (!Array.isArray(db.gastos[mesKey])) continue;
        db.gastos[mesKey] = db.gastos[mesKey].filter(
            (g) => !(g && String(g.origenCompartidoId || '') === String(movimientoId))
        );
    }
}

/* =========================================================
   GUARDAR Y REFRESCAR
   ========================================================= */

async function persistirYRefrescar() {
    await guardarTodo();
    renderizarCompartidos();
    if (typeof window.renderizarTodo === 'function') {
        window.renderizarTodo();
    }
}

/* =========================================================
   CRUD CONTACTOS
   ========================================================= */

export function abrirModalContactoCompartido(contactoId = null) {
    const modal = document.getElementById('compartidos-modal-contacto');
    const idInput = document.getElementById('compartidos-contacto-id');
    const nombreInput = document.getElementById('compartidos-contacto-nombre');
    const titulo = document.getElementById('compartidos-modal-contacto-titulo');
    if (!modal || !nombreInput) return;

    const { contactos } = asegurarCompartidos();
    const existente = contactoId ? contactos.find((c) => coincideId(c.id, contactoId)) : null;

    if (idInput) idInput.value = existente ? existente.id : '';
    nombreInput.value = existente ? existente.nombre : '';
    if (titulo) titulo.textContent = existente ? 'Editar contacto' : 'Nuevo contacto';

    modal.classList.remove('hidden');
    nombreInput.focus();
}

export function cerrarModalContactoCompartido() {
    document.getElementById('compartidos-modal-contacto')?.classList.add('hidden');
}

export async function guardarContactoCompartido() {
    try {
        const idInput = document.getElementById('compartidos-contacto-id');
        const nombreInput = document.getElementById('compartidos-contacto-nombre');
        const nombre = (nombreInput?.value || '').trim();
        if (!nombre) {
            mostrarNotificacion('Ingresá un nombre para el contacto.', 'warning');
            return;
        }

        const comp = asegurarCompartidos();
        const idEditar = idInput?.value?.trim();

        if (idEditar) {
            const c = comp.contactos.find((x) => coincideId(x.id, idEditar));
            if (c) c.nombre = nombre;
        } else {
            comp.contactos.push({ id: generarId(), nombre });
        }

        cerrarModalContactoCompartido();
        await persistirYRefrescar();
        notificarExito(idEditar ? 'Contacto actualizado.' : 'Contacto agregado.');
    } catch (err) {
        logError('guardarContactoCompartido', 'guardar', err);
        notificarError('No se pudo guardar el contacto.');
    }
}

export async function eliminarContactoCompartido(contactoId) {
    try {
        const comp = asegurarCompartidos();
        const enUso = comp.movimientos.some(
            (m) => m && (m.pagadorId === contactoId || m.deId === contactoId || m.paraId === contactoId || (m.partes && Object.prototype.hasOwnProperty.call(m.partes, contactoId)))
        );
        if (enUso) {
            mostrarNotificacion('No podés eliminar un contacto con movimientos registrados.', 'warning');
            return;
        }
        if (!confirm('¿Eliminar este contacto?')) return;

        comp.contactos = comp.contactos.filter((c) => !coincideId(c.id, contactoId));
        for (const g of comp.grupos) {
            if (Array.isArray(g.participanteIds)) {
                g.participanteIds = g.participanteIds.filter((pid) => !coincideId(pid, contactoId));
            }
        }
        await persistirYRefrescar();
        notificarExito('Contacto eliminado.');
    } catch (err) {
        logError('eliminarContactoCompartido', 'eliminar', err, { contactoId });
        notificarError('No se pudo eliminar el contacto.');
    }
}

/* =========================================================
   CRUD GRUPOS
   ========================================================= */

export function abrirModalGrupoCompartido(grupoId = null) {
    const modal = document.getElementById('compartidos-modal-grupo');
    const idInput = document.getElementById('compartidos-grupo-id');
    const nombreInput = document.getElementById('compartidos-grupo-nombre');
    const contParticipantes = document.getElementById('compartidos-grupo-participantes');
    const titulo = document.getElementById('compartidos-modal-grupo-titulo');
    if (!modal || !nombreInput || !contParticipantes) return;

    const { contactos, grupos } = asegurarCompartidos();
    const existente = grupoId ? grupos.find((g) => coincideId(g.id, grupoId)) : null;

    if (idInput) idInput.value = existente ? existente.id : '';
    nombreInput.value = existente ? existente.nombre : '';
    if (titulo) titulo.textContent = existente ? 'Editar grupo' : 'Nuevo grupo';

    const seleccionados = new Set(existente?.participanteIds || [ID_YO]);
    if (contactos.length === 0) {
        contParticipantes.innerHTML = '<p class="text-xs text-gray-500">Agregá contactos primero para sumarlos al grupo.</p>';
    } else {
        contParticipantes.innerHTML = contactos.map((c) => {
            const checked = seleccionados.has(c.id) ? 'checked' : '';
            return `
                <label class="flex items-center gap-2 p-2 rounded-xl bg-gray-50 border border-gray-200 text-xs cursor-pointer">
                    <input type="checkbox" class="compartido-grupo-check rounded text-indigo-600" value="${escapeHTML(c.id)}" ${checked}>
                    <span class="font-medium text-gray-700 truncate">${escapeHTML(c.nombre)}</span>
                </label>
            `;
        }).join('');
    }

    modal.classList.remove('hidden');
    nombreInput.focus();
}

export function cerrarModalGrupoCompartido() {
    document.getElementById('compartidos-modal-grupo')?.classList.add('hidden');
}

export async function guardarGrupoCompartido() {
    try {
        const idInput = document.getElementById('compartidos-grupo-id');
        const nombreInput = document.getElementById('compartidos-grupo-nombre');
        const nombre = (nombreInput?.value || '').trim();
        if (!nombre) {
            mostrarNotificacion('Ingresá un nombre para el grupo.', 'warning');
            return;
        }

        const checks = document.querySelectorAll('.compartido-grupo-check:checked');
        const participanteIds = [ID_YO];
        checks.forEach((chk) => {
            if (chk.value && !participanteIds.includes(chk.value)) {
                participanteIds.push(chk.value);
            }
        });

        if (participanteIds.length < 2) {
            mostrarNotificacion('Seleccioná al menos un contacto para compartir el grupo.', 'warning');
            return;
        }

        const comp = asegurarCompartidos();
        const idEditar = idInput?.value?.trim();

        if (idEditar) {
            const g = comp.grupos.find((x) => coincideId(x.id, idEditar));
            if (g) {
                g.nombre = nombre;
                g.participanteIds = participanteIds;
            }
        } else {
            const nuevoId = generarId();
            comp.grupos.push({
                id: nuevoId,
                nombre,
                participanteIds,
                esRapido: false
            });
            grupoActivoId = nuevoId;
        }

        cerrarModalGrupoCompartido();
        await persistirYRefrescar();
        notificarExito(idEditar ? 'Grupo actualizado.' : 'Grupo creado.');
    } catch (err) {
        logError('guardarGrupoCompartido', 'guardar', err);
        notificarError('No se pudo guardar el grupo.');
    }
}

export async function eliminarGrupoCompartido(grupoId) {
    try {
        const comp = asegurarCompartidos();
        const grupo = comp.grupos.find((g) => coincideId(g.id, grupoId));
        if (!grupo) return;
        if (!confirm(`¿Eliminar el grupo "${grupo.nombre}" y todos sus movimientos?`)) return;

        const movsAEliminar = comp.movimientos.filter((m) => coincideId(m.grupoId, grupoId));
        for (const mov of movsAEliminar) {
            eliminarGastoPersonalAsociado(mov.id);
        }

        comp.movimientos = comp.movimientos.filter((m) => !coincideId(m.grupoId, grupoId));
        comp.grupos = comp.grupos.filter((g) => !coincideId(g.id, grupoId));
        if (coincideId(grupoActivoId, grupoId)) {
            grupoActivoId = comp.grupos[0]?.id || null;
        }

        await persistirYRefrescar();
        notificarExito('Grupo eliminado.');
    } catch (err) {
        logError('eliminarGrupoCompartido', 'eliminar', err, { grupoId });
        notificarError('No se pudo eliminar el grupo.');
    }
}

export function seleccionarGrupoCompartido(grupoId) {
    grupoActivoId = grupoId || null;
    renderizarCompartidos();
}

/* =========================================================
   FORMULARIO DE GASTO COMPARTIDO (GRUPAL O INDIVIDUAL RÁPIDO)
   ========================================================= */

function obtenerOCrearGrupoIndividual(contactoId) {
    const comp = asegurarCompartidos();
    const existente = comp.grupos.find(
        (g) => g.esRapido && Array.isArray(g.participanteIds) && g.participanteIds.length === 2 && g.participanteIds.includes(ID_YO) && g.participanteIds.includes(contactoId)
    );
    if (existente) return existente;

    const contactos = obtenerMapaContactos();
    const nombre = `Con ${nombreParticipante(contactoId, contactos)}`;
    const nuevo = {
        id: generarId(),
        nombre,
        participanteIds: [ID_YO, contactoId],
        esRapido: true
    };
    comp.grupos.push(nuevo);
    return nuevo;
}

function obtenerParticipantesFormulario() {
    const selectGrupo = document.getElementById('compartidos-gasto-grupo');
    const selectContactoRapido = document.getElementById('compartidos-gasto-contacto-rapido');
    const { grupos } = asegurarCompartidos();

    const valorGrupo = selectGrupo?.value || '';
    if (valorGrupo === '__individual__') {
        const cId = selectContactoRapido?.value || '';
        return cId ? [ID_YO, cId] : [ID_YO];
    }
    const grupo = grupos.find((g) => coincideId(g.id, valorGrupo));
    return Array.isArray(grupo?.participanteIds) ? grupo.participanteIds : [ID_YO];
}

export function actualizarParticipantesFormGasto(valoresPrevios = null) {
    const selectGrupo = document.getElementById('compartidos-gasto-grupo');
    const wrapContactoRapido = document.getElementById('compartidos-gasto-contacto-rapido-wrap');
    const selectPagador = document.getElementById('compartidos-gasto-pagador');
    const selectModo = document.getElementById('compartidos-gasto-modo');
    const contPart = document.getElementById('compartidos-gasto-participantes');
    if (!contPart || !selectModo || !selectPagador) return;

    const esIndividual = selectGrupo?.value === '__individual__';
    if (wrapContactoRapido) {
        wrapContactoRapido.classList.toggle('hidden', !esIndividual);
    }

    const participantes = obtenerParticipantesFormulario();
    const contactos = obtenerMapaContactos();
    const pagadorActual = valoresPrevios?.pagadorId || selectPagador.value || ID_YO;

    selectPagador.innerHTML = participantes.map((id) => {
        const sel = id === pagadorActual ? 'selected' : '';
        return `<option value="${escapeHTML(id)}" ${sel}>${escapeHTML(nombreParticipante(id, contactos))}</option>`;
    }).join('');

    const modo = selectModo.value || 'equitativa';
    const montoTotal = aNumero(document.getElementById('compartidos-gasto-monto')?.value);
    const pctDefault = participantes.length > 0 ? (100 / participantes.length).toFixed(2) : '0';

    contPart.innerHTML = participantes.map((id) => {
        const nombre = escapeHTML(nombreParticipante(id, contactos));
        if (modo === 'equitativa') {
            return `
                <div class="flex items-center justify-between px-2.5 py-1.5 bg-gray-50 rounded-lg border border-gray-200 text-xs">
                    <span class="font-medium text-gray-700 truncate">${nombre}</span>
                    <span class="font-mono text-gray-600 compartidos-preview-parte" data-pid="${escapeHTML(id)}">$ 0,00</span>
                </div>
            `;
        }
        if (modo === 'parcial') {
            const incluido = valoresPrevios?.partes ? (aNumero(valoresPrevios.partes[id]) > 0) : true;
            return `
                <label class="flex items-center justify-between px-2.5 py-1.5 bg-gray-50 rounded-lg border border-gray-200 text-xs cursor-pointer">
                    <span class="flex items-center gap-2 font-medium text-gray-700 truncate">
                        <input type="checkbox" class="compartidos-part-check rounded text-indigo-600" data-pid="${escapeHTML(id)}" ${incluido ? 'checked' : ''} onchange="window.actualizarPreviewRepartoCompartido()">
                        ${nombre}
                    </span>
                    <span class="font-mono text-gray-600 compartidos-preview-parte" data-pid="${escapeHTML(id)}">$ 0,00</span>
                </label>
            `;
        }
        if (modo === 'exactos') {
            const valExacto = valoresPrevios?.partes && valoresPrevios.partes[id] !== undefined
                ? valoresPrevios.partes[id]
                : (montoTotal > 0 ? (montoTotal / participantes.length).toFixed(2) : '');
            return `
                <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-gray-50 rounded-lg border border-gray-200 text-xs">
                    <span class="font-medium text-gray-700 truncate flex-1">${nombre}</span>
                    <input type="number" step="0.01" min="0" inputmode="decimal"
                           class="compartidos-part-exacto w-24 px-2 py-1 text-right font-mono text-xs border rounded-lg bg-white"
                           data-pid="${escapeHTML(id)}" value="${escapeHTML(valExacto)}"
                           oninput="window.actualizarPreviewRepartoCompartido()">
                </div>
            `;
        }
        // porcentajes
        const valPct = valoresPrevios?.porcentajes && valoresPrevios.porcentajes[id] !== undefined
            ? valoresPrevios.porcentajes[id]
            : pctDefault;
        return `
            <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-gray-50 rounded-lg border border-gray-200 text-xs">
                <span class="font-medium text-gray-700 truncate flex-1">${nombre}</span>
                <div class="flex items-center gap-1">
                    <input type="number" step="0.01" min="0" max="100" inputmode="decimal"
                           class="compartidos-part-pct w-20 px-2 py-1 text-right font-mono text-xs border rounded-lg bg-white"
                           data-pid="${escapeHTML(id)}" value="${escapeHTML(valPct)}"
                           oninput="window.actualizarPreviewRepartoCompartido()">
                    <span class="text-gray-500">%</span>
                </div>
            </div>
        `;
    }).join('');

    actualizarPreviewRepartoCompartido();
}

function leerParticipantesYCalcularReparto() {
    const montoTotal = aNumero(document.getElementById('compartidos-gasto-monto')?.value);
    const modo = document.getElementById('compartidos-gasto-modo')?.value || 'equitativa';
    const pagadorId = document.getElementById('compartidos-gasto-pagador')?.value || ID_YO;
    const participantesIds = obtenerParticipantesFormulario();

    const participantes = participantesIds.map((id) => {
        if (modo === 'parcial') {
            const chk = document.querySelector(`.compartidos-part-check[data-pid="${CSS.escape(id)}"]`);
            return { id, incluido: chk ? chk.checked : true };
        }
        if (modo === 'exactos') {
            const inp = document.querySelector(`.compartidos-part-exacto[data-pid="${CSS.escape(id)}"]`);
            return { id, monto: aNumero(inp?.value) };
        }
        if (modo === 'porcentajes') {
            const inp = document.querySelector(`.compartidos-part-pct[data-pid="${CSS.escape(id)}"]`);
            return { id, porcentaje: aNumero(inp?.value) };
        }
        return { id, incluido: true };
    });

    return calcularReparto({ montoTotal, modo, participantes, pagadorId });
}

export function actualizarPreviewRepartoCompartido() {
    const previewEl = document.getElementById('compartidos-gasto-preview');
    const reparto = leerParticipantesYCalcularReparto();

    document.querySelectorAll('.compartidos-preview-parte').forEach((el) => {
        const pid = el.getAttribute('data-pid');
        if (pid && reparto.porParticipante[pid] !== undefined) {
            el.textContent = formatARS(reparto.porParticipante[pid]);
        }
    });

    if (!previewEl) return;
    if (!reparto.valido && reparto.error) {
        previewEl.className = 'text-[11px] font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5';
        previewEl.textContent = reparto.error;
    } else {
        const miParte = reparto.porParticipante[ID_YO] || 0;
        previewEl.className = 'text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5';
        previewEl.textContent = `Tu parte: ${formatARS(miParte)} · Total: ${formatARS(reparto.montoTotal)}`;
    }
}

export function abrirFormGastoCompartido(movimientoId = null) {
    const wrap = document.getElementById('compartidos-form-gasto-wrap');
    const idInput = document.getElementById('compartidos-gasto-id');
    const selectGrupo = document.getElementById('compartidos-gasto-grupo');
    const selectContactoRapido = document.getElementById('compartidos-gasto-contacto-rapido');
    const descInput = document.getElementById('compartidos-gasto-descripcion');
    const montoInput = document.getElementById('compartidos-gasto-monto');
    const fechaInput = document.getElementById('compartidos-gasto-fecha');
    const modoSelect = document.getElementById('compartidos-gasto-modo');
    const titulo = document.getElementById('compartidos-form-gasto-titulo');
    if (!wrap || !selectGrupo || !descInput || !montoInput || !fechaInput || !modoSelect) return;

    const { contactos, grupos, movimientos } = asegurarCompartidos();
    if (contactos.length === 0) {
        mostrarNotificacion('Agregá al menos un contacto antes de cargar un gasto compartido.', 'info');
        abrirModalContactoCompartido();
        return;
    }

    selectGrupo.innerHTML = [
        ...grupos.map((g) => `<option value="${escapeHTML(g.id)}">${escapeHTML(g.nombre)}</option>`),
        '<option value="__individual__">Gasto individual rápido (1 a 1)</option>'
    ].join('');

    if (selectContactoRapido) {
        selectContactoRapido.innerHTML = contactos.map(
            (c) => `<option value="${escapeHTML(c.id)}">${escapeHTML(c.nombre)}</option>`
        ).join('');
    }

    const existente = movimientoId ? movimientos.find((m) => coincideId(m.id, movimientoId)) : null;

    if (existente) {
        if (idInput) idInput.value = existente.id;
        selectGrupo.value = existente.grupoId || (grupos[0]?.id || '__individual__');
        descInput.value = existente.descripcion || '';
        montoInput.value = existente.montoTotal || '';
        fechaInput.value = existente.fecha || fechaHoyISO();
        modoSelect.value = existente.modo || 'equitativa';
        if (titulo) titulo.textContent = 'Editar gasto compartido';
        let porcentajesPrevios = existente.porcentajes && typeof existente.porcentajes === 'object'
            ? { ...existente.porcentajes }
            : null;
        if (!porcentajesPrevios && Array.isArray(existente.participantes)) {
            porcentajesPrevios = {};
            for (const p of existente.participantes) {
                if (p && p.id && p.porcentaje !== undefined) {
                    porcentajesPrevios[p.id] = p.porcentaje;
                }
            }
        }
        actualizarParticipantesFormGasto({
            pagadorId: existente.pagadorId,
            partes: existente.partes,
            porcentajes: porcentajesPrevios
        });
    } else {
        if (idInput) idInput.value = '';
        selectGrupo.value = grupoActivoId || (grupos[0]?.id || '__individual__');
        descInput.value = '';
        montoInput.value = '';
        fechaInput.value = fechaHoyISO();
        modoSelect.value = 'equitativa';
        if (titulo) titulo.textContent = 'Nuevo gasto compartido';
        actualizarParticipantesFormGasto();
    }

    wrap.classList.remove('hidden');
    descInput.focus();
}

export function cerrarFormGastoCompartido() {
    document.getElementById('compartidos-form-gasto-wrap')?.classList.add('hidden');
}

export async function guardarGastoCompartido() {
    try {
        const idInput = document.getElementById('compartidos-gasto-id');
        const selectGrupo = document.getElementById('compartidos-gasto-grupo');
        const selectContactoRapido = document.getElementById('compartidos-gasto-contacto-rapido');
        const descInput = document.getElementById('compartidos-gasto-descripcion');
        const montoInput = document.getElementById('compartidos-gasto-monto');
        const fechaInput = document.getElementById('compartidos-gasto-fecha');
        const modoSelect = document.getElementById('compartidos-gasto-modo');

        const descripcion = (descInput?.value || '').trim();
        const montoTotal = aNumero(montoInput?.value);
        const fecha = (fechaInput?.value || fechaHoyISO()).trim();
        const modo = modoSelect?.value || 'equitativa';

        if (!descripcion) {
            mostrarNotificacion('Ingresá una descripción para el gasto.', 'warning');
            return;
        }
        if (montoTotal <= 0) {
            mostrarNotificacion('El monto debe ser mayor a cero.', 'warning');
            return;
        }

        const reparto = leerParticipantesYCalcularReparto();
        if (!reparto.valido) {
            mostrarNotificacion(reparto.error || 'Revisá el reparto del gasto.', 'warning');
            return;
        }

        const comp = asegurarCompartidos();
        let grupoObj = null;
        if (selectGrupo?.value === '__individual__') {
            const cId = selectContactoRapido?.value;
            if (!cId) {
                mostrarNotificacion('Seleccioná un contacto.', 'warning');
                return;
            }
            grupoObj = obtenerOCrearGrupoIndividual(cId);
        } else {
            grupoObj = comp.grupos.find((g) => coincideId(g.id, selectGrupo?.value));
        }

        if (!grupoObj) {
            mostrarNotificacion('Seleccioná un grupo válido.', 'warning');
            return;
        }

        const idEditar = idInput?.value?.trim();
        const mes = /^\d{4}-\d{2}/.test(fecha) ? fecha.slice(0, 7) : obtenerMesActual();
        let porcentajesGuardados = null;
        if (modo === 'porcentajes') {
            porcentajesGuardados = {};
            document.querySelectorAll('.compartidos-part-pct').forEach((inp) => {
                const pid = inp.getAttribute('data-pid');
                if (pid) porcentajesGuardados[pid] = aNumero(inp.value);
            });
        }
        let movimientoFinal = null;

        if (idEditar) {
            const mov = comp.movimientos.find((m) => coincideId(m.id, idEditar));
            if (mov) {
                mov.grupoId = grupoObj.id;
                mov.descripcion = descripcion;
                mov.montoTotal = reparto.montoTotal;
                mov.pagadorId = reparto.pagadorId;
                mov.modo = modo;
                mov.partes = reparto.porParticipante;
                if (porcentajesGuardados) mov.porcentajes = porcentajesGuardados;
                else delete mov.porcentajes;
                mov.fecha = fecha;
                mov.mes = mes;
                movimientoFinal = mov;
            }
        } else {
            movimientoFinal = {
                id: generarId(),
                tipo: 'gasto',
                grupoId: grupoObj.id,
                descripcion,
                montoTotal: reparto.montoTotal,
                pagadorId: reparto.pagadorId,
                modo,
                partes: reparto.porParticipante,
                ...(porcentajesGuardados ? { porcentajes: porcentajesGuardados } : {}),
                fecha,
                mes
            };
            comp.movimientos.push(movimientoFinal);
        }

        grupoActivoId = grupoObj.id;
        sincronizarGastoPersonal(movimientoFinal, grupoObj.nombre);
        cerrarFormGastoCompartido();
        await persistirYRefrescar();
        notificarExito(idEditar ? 'Gasto compartido actualizado.' : 'Gasto compartido registrado.');
    } catch (err) {
        logError('guardarGastoCompartido', 'guardar', err);
        notificarError('No se pudo guardar el gasto compartido.');
    }
}

export async function eliminarMovimientoCompartido(movimientoId) {
    try {
        const comp = asegurarCompartidos();
        const mov = comp.movimientos.find((m) => coincideId(m.id, movimientoId));
        if (!mov) return;
        const etiqueta = mov.tipo === 'liquidacion' ? 'esta liquidación' : `el gasto "${mov.descripcion || ''}"`;
        if (!confirm(`¿Eliminar ${etiqueta}?`)) return;

        comp.movimientos = comp.movimientos.filter((m) => !coincideId(m.id, movimientoId));
        if (mov.tipo !== 'liquidacion') {
            eliminarGastoPersonalAsociado(mov.id);
        }

        await persistirYRefrescar();
        notificarExito('Movimiento eliminado.');
    } catch (err) {
        logError('eliminarMovimientoCompartido', 'eliminar', err, { movimientoId });
        notificarError('No se pudo eliminar el movimiento.');
    }
}

/* =========================================================
   SALDAR DEUDA (LIQUIDACIÓN PARCIAL O TOTAL)
   ========================================================= */

export function abrirModalSaldarDeuda(grupoId, deId, paraId, montoSugerido) {
    const modal = document.getElementById('compartidos-modal-saldar');
    const grupoIn = document.getElementById('compartidos-saldar-grupo');
    const deIn = document.getElementById('compartidos-saldar-de');
    const paraIn = document.getElementById('compartidos-saldar-para');
    const detalleEl = document.getElementById('compartidos-saldar-detalle');
    const montoIn = document.getElementById('compartidos-saldar-monto');
    const fechaIn = document.getElementById('compartidos-saldar-fecha');
    if (!modal || !montoIn) return;

    const contactos = obtenerMapaContactos();
    if (grupoIn) grupoIn.value = grupoId || '';
    if (deIn) deIn.value = deId || '';
    if (paraIn) paraIn.value = paraId || '';
    if (detalleEl) {
        detalleEl.textContent = `${nombreParticipante(deId, contactos)} → ${nombreParticipante(paraId, contactos)} (Pendiente: ${formatARS(montoSugerido)})`;
    }
    montoIn.value = aNumero(montoSugerido) > 0 ? aNumero(montoSugerido).toFixed(2) : '';
    if (fechaIn) fechaIn.value = fechaHoyISO();

    modal.classList.remove('hidden');
    montoIn.focus();
}

export function cerrarModalSaldarDeuda() {
    document.getElementById('compartidos-modal-saldar')?.classList.add('hidden');
}

export async function confirmarSaldarDeuda() {
    try {
        const grupoId = document.getElementById('compartidos-saldar-grupo')?.value || '';
        const deId = document.getElementById('compartidos-saldar-de')?.value || '';
        const paraId = document.getElementById('compartidos-saldar-para')?.value || '';
        const monto = aNumero(document.getElementById('compartidos-saldar-monto')?.value);
        const fecha = (document.getElementById('compartidos-saldar-fecha')?.value || fechaHoyISO()).trim();

        if (!grupoId || !deId || !paraId) {
            mostrarNotificacion('Datos de liquidación incompletos.', 'warning');
            return;
        }
        if (monto <= 0) {
            mostrarNotificacion('Ingresá un monto mayor a cero.', 'warning');
            return;
        }

        const comp = asegurarCompartidos();
        const mes = /^\d{4}-\d{2}/.test(fecha) ? fecha.slice(0, 7) : obtenerMesActual();
        comp.movimientos.push({
            id: generarId(),
            tipo: 'liquidacion',
            grupoId,
            deId,
            paraId,
            monto,
            fecha,
            mes
        });

        cerrarModalSaldarDeuda();
        await persistirYRefrescar();
        notificarExito('Pago registrado correctamente.');
    } catch (err) {
        logError('confirmarSaldarDeuda', 'guardar', err);
        notificarError('No se pudo registrar la liquidación.');
    }
}

/* =========================================================
   COMPARTIR POR WHATSAPP
   ========================================================= */

export async function compartirLiquidacionWhatsApp() {
    try {
        const { grupos, movimientos } = asegurarCompartidos();
        const grupo = grupos.find((g) => coincideId(g.id, grupoActivoId)) || grupos[0];
        if (!grupo) {
            mostrarNotificacion('Creá un grupo primero para compartir la liquidación.', 'info');
            return;
        }

        const movsGrupo = movimientos.filter((m) => coincideId(m.grupoId, grupo.id));
        const saldos = calcularSaldosGrupo(movsGrupo, grupo.participanteIds);
        const transferencias = simplificarDeudas(saldos);
        const contactosPorId = obtenerMapaContactos();

        const texto = generarTextoLiquidacionWhatsApp({
            grupo,
            transferencias,
            contactosPorId,
            formatARS
        });

        if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
            try {
                await navigator.clipboard.writeText(texto);
                notificarExito('Resumen copiado al portapapeles.');
            } catch (errClip) {
                logError('compartirLiquidacionWhatsApp', 'clipboard', errClip);
            }
        }

        const url = `https://wa.me/?text=${encodeURIComponent(texto)}`;
        if (typeof window !== 'undefined' && window.open) {
            window.open(url, '_blank', 'noopener,noreferrer');
        }
    } catch (err) {
        logError('compartirLiquidacionWhatsApp', 'compartir', err);
        notificarError('No se pudo generar el enlace de WhatsApp.');
    }
}

/* =========================================================
   DELEGACIÓN DE EVENTOS (SIN ONCLICK INLINE CON IDS)
   ========================================================= */

function inicializarDelegacionCompartidos() {
    const contContactos = document.getElementById('compartidos-lista-contactos');
    if (contContactos && contContactos.dataset.compartidosDelegado !== '1') {
        contContactos.dataset.compartidosDelegado = '1';
        contContactos.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-accion]');
            if (!btn || !contContactos.contains(btn)) return;
            const accion = btn.dataset.accion;
            const id = btn.dataset.id || '';
            if (accion === 'editar-contacto') abrirModalContactoCompartido(id);
            else if (accion === 'eliminar-contacto') eliminarContactoCompartido(id);
        });
    }

    const contGrupos = document.getElementById('compartidos-lista-grupos');
    if (contGrupos && contGrupos.dataset.compartidosDelegado !== '1') {
        contGrupos.dataset.compartidosDelegado = '1';
        contGrupos.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-accion]');
            if (!btn || !contGrupos.contains(btn)) return;
            const accion = btn.dataset.accion;
            const id = btn.dataset.id || '';
            if (accion === 'editar-grupo') abrirModalGrupoCompartido(id);
            else if (accion === 'eliminar-grupo') eliminarGrupoCompartido(id);
            else if (accion === 'seleccionar-grupo') seleccionarGrupoCompartido(id);
        });
    }

    const contCobros = document.getElementById('compartidos-tabla-cobros');
    if (contCobros && contCobros.dataset.compartidosDelegado !== '1') {
        contCobros.dataset.compartidosDelegado = '1';
        contCobros.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-accion="saldar-deuda"]');
            if (!btn || !contCobros.contains(btn)) return;
            abrirModalSaldarDeuda(
                btn.dataset.grupoId || '',
                btn.dataset.deId || '',
                btn.dataset.paraId || '',
                Number(btn.dataset.monto) || 0
            );
        });
    }

    const contMovs = document.getElementById('compartidos-lista-movimientos');
    if (contMovs && contMovs.dataset.compartidosDelegado !== '1') {
        contMovs.dataset.compartidosDelegado = '1';
        contMovs.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-accion]');
            if (!btn || !contMovs.contains(btn)) return;
            const accion = btn.dataset.accion;
            const id = btn.dataset.id || '';
            if (accion === 'editar-movimiento') abrirFormGastoCompartido(id);
            else if (accion === 'eliminar-movimiento') eliminarMovimientoCompartido(id);
        });
    }
}

/* =========================================================
   RENDERIZADO PRINCIPAL
   ========================================================= */

export function renderizarCompartidos() {
    try {
        inicializarDelegacionCompartidos();
        const comp = asegurarCompartidos();
        const contactosPorId = obtenerMapaContactos();
        const mesActual = obtenerMesActual();
        const resumen = calcularResumenPersonalCompartidos(comp, mesActual);

        // 1. Tarjeta superior de saldo neto consolidado
        const cardRes = document.getElementById('compartidos-card-resumen');
        const tituloRes = document.getElementById('compartidos-resumen-titulo');
        const montoRes = document.getElementById('compartidos-resumen-monto');
        const detalleRes = document.getElementById('compartidos-resumen-detalle');

        const neto = resumen.saldoNetoGlobal;
        if (tituloRes) {
            tituloRes.textContent = neto > 0
                ? 'En general, te deben'
                : (neto < 0 ? 'En general, debés' : 'Cuentas al día');
        }
        if (montoRes) {
            montoRes.textContent = formatARS(Math.abs(neto));
            montoRes.className = `font-mono text-xl md:text-2xl font-black whitespace-nowrap ${neto > 0 ? 'text-emerald-700' : (neto < 0 ? 'text-rose-700' : 'text-gray-700')}`;
        }
        if (cardRes) {
            cardRes.classList.remove('bg-emerald-50', 'border-emerald-200', 'bg-rose-50', 'border-rose-200', 'bg-white', 'border-gray-200');
            if (neto > 0) cardRes.classList.add('bg-emerald-50', 'border-emerald-200');
            else if (neto < 0) cardRes.classList.add('bg-rose-50', 'border-rose-200');
            else cardRes.classList.add('bg-white', 'border-gray-200');
        }
        if (detalleRes) {
            detalleRes.textContent = `A cobrar: ${formatARS(resumen.teDebenTotal)} · A pagar: ${formatARS(resumen.debesTotal)}`;
        }

        // 2. Contactos
        const contContactos = document.getElementById('compartidos-lista-contactos');
        if (contContactos) {
            if (comp.contactos.length === 0) {
                contContactos.innerHTML = '<p class="text-xs text-gray-400 italic">Sin contactos aún. Agregá uno para empezar.</p>';
            } else {
                contContactos.innerHTML = comp.contactos.map((c) => {
                    const idEsc = escapeHTML(c.id);
                    return `
                        <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gray-100 border border-gray-200 text-xs">
                            <span class="font-medium text-gray-700">${escapeHTML(c.nombre)}</span>
                            <button type="button" data-accion="editar-contacto" data-id="${idEsc}" class="text-gray-400 hover:text-indigo-600" aria-label="Editar contacto">
                                <i class="fa-solid fa-pen text-[10px]"></i>
                            </button>
                            <button type="button" data-accion="eliminar-contacto" data-id="${idEsc}" class="text-gray-400 hover:text-rose-600" aria-label="Eliminar contacto">
                                <i class="fa-solid fa-xmark text-[10px]"></i>
                            </button>
                        </div>
                    `;
                }).join('');
            }
        }

        // 3. Grupos
        if (!grupoActivoId || !comp.grupos.some((g) => coincideId(g.id, grupoActivoId))) {
            grupoActivoId = comp.grupos[0]?.id || null;
        }

        const contGrupos = document.getElementById('compartidos-lista-grupos');
        if (contGrupos) {
            if (comp.grupos.length === 0) {
                contGrupos.innerHTML = '<p class="text-xs text-gray-400 italic">Sin grupos aún. Creá un grupo o cargá un gasto rápido.</p>';
            } else {
                contGrupos.innerHTML = comp.grupos.map((g) => {
                    const activo = coincideId(g.id, grupoActivoId);
                    const miSaldo = resumen.saldosPorGrupo[g.id]?.[ID_YO] || 0;
                    const badgeSaldo = miSaldo > 0
                        ? `<span class="text-emerald-700 font-mono font-bold">+${formatARS(miSaldo)}</span>`
                        : (miSaldo < 0
                            ? `<span class="text-rose-600 font-mono font-bold">-${formatARS(Math.abs(miSaldo))}</span>`
                            : '<span class="text-gray-400">Saldado</span>');
                    const idEsc = escapeHTML(g.id);
                    return `
                        <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl border transition cursor-pointer ${activo ? 'bg-indigo-50 border-indigo-300' : 'bg-gray-50 border-gray-200 hover:bg-gray-100'}"
                             data-accion="seleccionar-grupo" data-id="${idEsc}">
                            <div class="min-w-0 flex-1">
                                <p class="text-xs font-bold text-gray-800 truncate">${escapeHTML(g.nombre)}</p>
                                <p class="text-[10px] text-gray-500">${(g.participanteIds || []).length} participantes · ${badgeSaldo}</p>
                            </div>
                            <div class="flex items-center gap-1 shrink-0">
                                <button type="button" data-accion="editar-grupo" data-id="${idEsc}" class="p-1.5 text-gray-400 hover:text-indigo-600 rounded-lg" aria-label="Editar grupo">
                                    <i class="fa-solid fa-pen text-[11px]"></i>
                                </button>
                                <button type="button" data-accion="eliminar-grupo" data-id="${idEsc}" class="p-1.5 text-gray-400 hover:text-rose-600 rounded-lg" aria-label="Eliminar grupo">
                                    <i class="fa-solid fa-trash-can text-[11px]"></i>
                                </button>
                            </div>
                        </div>
                    `;
                }).join('');
            }
        }

        // 4. Detalle del grupo activo: tabla de cobros y movimientos
        const grupoActivo = comp.grupos.find((g) => coincideId(g.id, grupoActivoId));
        const tituloGrupo = document.getElementById('compartidos-grupo-titulo');
        const contCobros = document.getElementById('compartidos-tabla-cobros');
        const contMovs = document.getElementById('compartidos-lista-movimientos');
        const btnWhatsapp = document.getElementById('btn-compartidos-whatsapp');

        if (!grupoActivo) {
            if (tituloGrupo) tituloGrupo.textContent = 'Detalle de liquidación';
            if (contCobros) contCobros.innerHTML = '<p class="text-xs text-gray-400 italic">Seleccioná o creá un grupo para ver quién debe a quién.</p>';
            if (contMovs) contMovs.innerHTML = '<p class="text-xs text-gray-400 italic">Sin movimientos registrados.</p>';
            if (btnWhatsapp) btnWhatsapp.disabled = true;
            return;
        }

        if (tituloGrupo) tituloGrupo.textContent = grupoActivo.nombre;
        if (btnWhatsapp) btnWhatsapp.disabled = false;

        const movsGrupo = comp.movimientos
            .filter((m) => coincideId(m.grupoId, grupoActivo.id))
            .slice()
            .sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')));

        const saldos = calcularSaldosGrupo(movsGrupo, grupoActivo.participanteIds);
        const transferencias = simplificarDeudas(saldos);

        if (contCobros) {
            if (transferencias.length === 0) {
                contCobros.innerHTML = '<p class="text-xs text-emerald-700 font-medium bg-emerald-50 border border-emerald-200 rounded-xl p-2.5">Todas las cuentas de este grupo están saldadas.</p>';
            } else {
                contCobros.innerHTML = transferencias.map((t) => {
                    const deNombre = escapeHTML(nombreParticipante(t.deId, contactosPorId));
                    const paraNombre = escapeHTML(nombreParticipante(t.paraId, contactosPorId));
                    const gEsc = escapeHTML(grupoActivo.id);
                    const deEsc = escapeHTML(t.deId);
                    const paraEsc = escapeHTML(t.paraId);
                    return `
                        <div class="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs">
                            <div class="min-w-0 flex-1">
                                <p class="font-bold text-gray-800 truncate">${deNombre} <span class="text-gray-400 font-normal">debe a</span> ${paraNombre}</p>
                                <p class="font-mono font-extrabold text-amber-800">${formatARS(t.monto)}</p>
                            </div>
                            <button type="button"
                                    data-accion="saldar-deuda"
                                    data-grupo-id="${gEsc}"
                                    data-de-id="${deEsc}"
                                    data-para-id="${paraEsc}"
                                    data-monto="${Number(t.monto) || 0}"
                                    class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-[11px] transition shrink-0">
                                Saldar deuda
                            </button>
                        </div>
                    `;
                }).join('');
            }
        }

        if (contMovs) {
            if (movsGrupo.length === 0) {
                contMovs.innerHTML = '<p class="text-xs text-gray-400 italic">No hay movimientos en este grupo.</p>';
            } else {
                contMovs.innerHTML = movsGrupo.map((m) => {
                    const idEsc = escapeHTML(m.id);
                    if (m.tipo === 'liquidacion') {
                        const deNom = escapeHTML(nombreParticipante(m.deId, contactosPorId));
                        const paraNom = escapeHTML(nombreParticipante(m.paraId, contactosPorId));
                        return `
                            <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs">
                                <div class="min-w-0 flex-1">
                                    <p class="font-bold text-emerald-800 truncate">Liquidación: ${deNom} → ${paraNom}</p>
                                    <p class="text-[10px] text-emerald-700">${escapeHTML(m.fecha || '')}</p>
                                </div>
                                <div class="flex items-center gap-2 shrink-0">
                                    <span class="font-mono font-bold text-emerald-800">${formatARS(m.monto)}</span>
                                    <button type="button" data-accion="eliminar-movimiento" data-id="${idEsc}" class="p-1.5 text-gray-400 hover:text-rose-600" aria-label="Eliminar liquidación">
                                        <i class="fa-solid fa-trash-can text-[11px]"></i>
                                    </button>
                                </div>
                            </div>
                        `;
                    }

                    const pagadorNom = escapeHTML(nombreParticipante(m.pagadorId, contactosPorId));
                    const miParte = m.partes && m.partes[ID_YO] !== undefined ? aNumero(m.partes[ID_YO]) : 0;
                    return `
                        <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-gray-50 border border-gray-200 text-xs">
                            <div class="min-w-0 flex-1">
                                <p class="font-bold text-gray-800 truncate">${escapeHTML(m.descripcion || 'Gasto')}</p>
                                <p class="text-[10px] text-gray-500">Pagó ${pagadorNom} · Tu parte: <span class="font-mono font-bold">${formatARS(miParte)}</span> · ${escapeHTML(m.fecha || '')}</p>
                            </div>
                            <div class="flex items-center gap-1.5 shrink-0">
                                <span class="font-mono font-bold text-gray-900">${formatARS(m.montoTotal)}</span>
                                <button type="button" data-accion="editar-movimiento" data-id="${idEsc}" class="p-1.5 text-gray-400 hover:text-indigo-600" aria-label="Editar gasto compartido">
                                    <i class="fa-solid fa-pen text-[11px]"></i>
                                </button>
                                <button type="button" data-accion="eliminar-movimiento" data-id="${idEsc}" class="p-1.5 text-gray-400 hover:text-rose-600" aria-label="Eliminar gasto compartido">
                                    <i class="fa-solid fa-trash-can text-[11px]"></i>
                                </button>
                            </div>
                        </div>
                    `;
                }).join('');
            }
        }
    } catch (err) {
        logError('renderizarCompartidos', 'render', err);
    }
}
