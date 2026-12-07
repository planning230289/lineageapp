/* =========================================================
   NÚCLEO DE GASTOS COMPARTIDOS (js/compartidos/nucleo.js)
   =========================================================
   Funciones PURAS: no importan db.js, no tocan el DOM y no
   mutan la información recibida. Toda aritmética monetaria
   se realiza en centavos enteros (Math.round(v * 100)) para
   evitar errores de punto flotante.
   ========================================================= */

import { aNumero } from '../calculos/nucleo.js';

export const ID_YO = 'yo';

/**
 * Convierte un importe en pesos a centavos enteros.
 * @param {*} valor
 * @returns {number}
 */
export function aCentavos(valor) {
    return Math.round(aNumero(valor) * 100);
}

/**
 * Convierte centavos enteros a pesos con 2 decimales.
 * Evita -0 devolviendo 0.
 * @param {number} centavos
 * @returns {number}
 */
export function deCentavos(centavos) {
    const entero = Math.round(Number(centavos) || 0);
    if (entero === 0) return 0;
    return entero / 100;
}

/**
 * Obtiene el mes "YYYY-MM" de un movimiento compartido.
 * @param {Object} mov
 * @returns {string}
 */
export function obtenerMesMovimiento(mov) {
    if (!mov || typeof mov !== 'object') return '';
    if (typeof mov.mes === 'string' && /^\d{4}-\d{2}$/.test(mov.mes.trim())) {
        return mov.mes.trim();
    }
    if (typeof mov.fecha === 'string' && /^\d{4}-\d{2}/.test(mov.fecha.trim())) {
        return mov.fecha.trim().slice(0, 7);
    }
    return '';
}

/**
 * Normaliza la lista de participantes para cálculo de reparto.
 * @param {Array} participantes
 * @returns {Array<Object>}
 */
function normalizarParticipantes(participantes) {
    if (!Array.isArray(participantes)) return [];
    const vistos = new Set();
    const resultado = [];
    for (const p of participantes) {
        if (typeof p === 'string' && p.trim() !== '') {
            const id = p.trim();
            if (!vistos.has(id)) {
                vistos.add(id);
                resultado.push({ id, incluido: true, monto: 0, porcentaje: 0 });
            }
        } else if (p && typeof p === 'object') {
            const id = String(p.id || p.participanteId || '').trim();
            if (!id || vistos.has(id)) continue;
            vistos.add(id);
            resultado.push({
                id,
                incluido: p.incluido !== false,
                monto: p.monto ?? p.valor ?? 0,
                porcentaje: p.porcentaje ?? 0
            });
        }
    }
    return resultado;
}

/**
 * Reparte centavos residuales de forma determinista por mayores restos.
 * @param {number} montoTotalC
 * @param {Array<{id:string, peso:number}>} items
 * @returns {Map<string, number>}
 */
function repartirMayoresRestos(montoTotalC, items) {
    const mapa = new Map();
    if (items.length === 0) return mapa;

    const sumaPesos = items.reduce((acc, it) => acc + it.peso, 0);
    if (sumaPesos <= 0) {
        for (const it of items) mapa.set(it.id, 0);
        return mapa;
    }

    const calculos = items.map((it, idx) => {
        const exacto = (montoTotalC * it.peso) / sumaPesos;
        const piso = Math.floor(exacto);
        return {
            id: it.id,
            idx,
            piso,
            residuo: exacto - piso
        };
    });

    const sumaPisos = calculos.reduce((acc, c) => acc + c.piso, 0);
    let faltante = montoTotalC - sumaPisos;

    const ordenados = [...calculos].sort((a, b) => {
        if (Math.abs(b.residuo - a.residuo) > 1e-9) return b.residuo - a.residuo;
        return a.idx - b.idx;
    });

    for (const c of ordenados) {
        const extra = faltante > 0 ? 1 : 0;
        if (faltante > 0) faltante--;
        mapa.set(c.id, c.piso + extra);
    }

    return mapa;
}

/**
 * Calcula el reparto de un gasto compartido entre participantes.
 * Soporta modos: 'equitativa' | 'parcial' | 'exactos' | 'porcentajes'.
 *
 * @param {{
 *   montoTotal: number|string,
 *   modo: 'equitativa'|'parcial'|'exactos'|'porcentajes',
 *   participantes: Array,
 *   pagadorId?: string
 * }} params
 * @returns {{
 *   valido: boolean,
 *   error: string|null,
 *   montoTotal: number,
 *   modo: string,
 *   pagadorId: string,
 *   partes: Array<{participanteId:string, monto:number, centavos:number}>,
 *   porParticipante: Object<string, number>
 * }}
 */
export function calcularReparto({ montoTotal, modo = 'equitativa', participantes = [], pagadorId = ID_YO } = {}) {
    const montoTotalC = Math.max(0, aCentavos(montoTotal));
    const lista = normalizarParticipantes(participantes);
    const pagador = typeof pagadorId === 'string' && pagadorId.trim() !== '' ? pagadorId.trim() : ID_YO;

    const construirSalida = (mapaCentavos, valido = true, error = null) => {
        const partes = [];
        const porParticipante = {};
        for (const p of lista) {
            const c = mapaCentavos.get(p.id) ?? 0;
            const m = deCentavos(c);
            partes.push({ participanteId: p.id, monto: m, centavos: c });
            porParticipante[p.id] = m;
        }
        return {
            valido,
            error,
            montoTotal: deCentavos(montoTotalC),
            modo,
            pagadorId: pagador,
            partes,
            porParticipante
        };
    };

    if (lista.length === 0) {
        return construirSalida(new Map(), false, 'Debe haber al menos un participante.');
    }

    if (modo === 'equitativa') {
        const items = lista.map((p) => ({ id: p.id, peso: 1 }));
        const mapa = repartirMayoresRestos(montoTotalC, items);
        return construirSalida(mapa, true, null);
    }

    if (modo === 'parcial') {
        const incluidos = lista.filter((p) => p.incluido);
        if (incluidos.length === 0) {
            return construirSalida(new Map(), false, 'Debe incluir al menos un participante.');
        }
        const items = incluidos.map((p) => ({ id: p.id, peso: 1 }));
        const mapaIncluidos = repartirMayoresRestos(montoTotalC, items);
        const mapa = new Map();
        for (const p of lista) {
            mapa.set(p.id, mapaIncluidos.get(p.id) ?? 0);
        }
        return construirSalida(mapa, true, null);
    }

    if (modo === 'exactos') {
        const mapa = new Map();
        let sumaC = 0;
        for (const p of lista) {
            const c = Math.max(0, aCentavos(p.monto));
            mapa.set(p.id, c);
            sumaC += c;
        }
        const coincide = sumaC === montoTotalC;
        const diff = deCentavos(montoTotalC - sumaC);
        return construirSalida(
            mapa,
            coincide,
            coincide ? null : `La suma de montos exactos difiere del total por ${diff}.`
        );
    }

    if (modo === 'porcentajes') {
        const pesos = lista.map((p) => ({
            id: p.id,
            peso: Math.max(0, Math.round(aNumero(p.porcentaje) * 100))
        }));
        const sumaPctCent = pesos.reduce((acc, it) => acc + it.peso, 0);
        const valido = Math.abs(sumaPctCent - 10000) <= 1;
        const mapa = repartirMayoresRestos(montoTotalC, pesos);
        return construirSalida(
            mapa,
            valido,
            valido ? null : 'Los porcentajes deben sumar 100%.'
        );
    }

    return construirSalida(new Map(), false, `Modo de reparto no reconocido: ${modo}`);
}

/**
 * Extrae la parte (en centavos) de cada participante desde un movimiento.
 * Soporta `mov.partes` como objeto { [id]: monto } o como array [{ participanteId, monto }].
 * @param {Object} mov
 * @returns {Array<[string, number]>}
 */
function extraerPartesCentavos(mov) {
    if (!mov || !mov.partes) return [];
    if (Array.isArray(mov.partes)) {
        return mov.partes
            .filter((p) => p && (p.participanteId || p.id))
            .map((p) => [String(p.participanteId || p.id), Math.max(0, aCentavos(p.monto))]);
    }
    if (typeof mov.partes === 'object') {
        return Object.entries(mov.partes).map(([id, monto]) => [String(id), Math.max(0, aCentavos(monto))]);
    }
    return [];
}

/**
 * Calcula el saldo neto de cada participante dentro de un grupo.
 * Saldo > 0: le deben (acreedor).
 * Saldo < 0: debe (deudor).
 *
 * @param {Array<Object>} movimientosGrupo
 * @param {Array<string>} [participanteIds=[]]
 * @returns {Object<string, number>}
 */
export function calcularSaldosGrupo(movimientosGrupo = [], participanteIds = []) {
    const saldosC = new Map();
    if (Array.isArray(participanteIds)) {
        for (const id of participanteIds) {
            if (typeof id === 'string' && id.trim() !== '') {
                saldosC.set(id.trim(), 0);
            }
        }
    }

    const sumar = (id, deltaC) => {
        if (!id) return;
        saldosC.set(id, (saldosC.get(id) || 0) + deltaC);
    };

    const lista = Array.isArray(movimientosGrupo) ? movimientosGrupo : [];
    for (const mov of lista) {
        if (!mov || typeof mov !== 'object') continue;

        if (mov.tipo === 'liquidacion') {
            const deId = String(mov.deId || '').trim();
            const paraId = String(mov.paraId || '').trim();
            const montoC = Math.max(0, aCentavos(mov.monto ?? mov.montoTotal));
            if (deId && paraId && montoC > 0) {
                sumar(deId, montoC);
                sumar(paraId, -montoC);
            }
            continue;
        }

        // Tipo 'gasto'
        const pagadorId = String(mov.pagadorId || ID_YO).trim();
        const partes = extraerPartesCentavos(mov);
        const sumaPartesC = partes.reduce((acc, [, c]) => acc + c, 0);
        const montoTotalC = Math.max(0, aCentavos(mov.montoTotal ?? mov.monto)) || sumaPartesC;

        if (montoTotalC > 0 && partes.length > 0) {
            sumar(pagadorId, montoTotalC);
            for (const [pId, parteC] of partes) {
                sumar(pId, -parteC);
            }
        }
    }

    const resultado = {};
    for (const [id, c] of saldosC.entries()) {
        resultado[id] = deCentavos(c);
    }
    return resultado;
}

/**
 * Simplifica las deudas de un conjunto de saldos netos usando un algoritmo greedy
 * para minimizar la cantidad de transferencias necesarias.
 *
 * @param {Object<string, number>} saldosPorParticipante
 * @returns {Array<{deId:string, paraId:string, monto:number}>}
 */
export function simplificarDeudas(saldosPorParticipante = {}) {
    if (!saldosPorParticipante || typeof saldosPorParticipante !== 'object') return [];

    const deudores = [];
    const acreedores = [];

    for (const [id, saldo] of Object.entries(saldosPorParticipante)) {
        const c = aCentavos(saldo);
        if (c < 0) deudores.push({ id, monto: -c });
        else if (c > 0) acreedores.push({ id, monto: c });
    }

    deudores.sort((a, b) => (b.monto - a.monto) || a.id.localeCompare(b.id));
    acreedores.sort((a, b) => (b.monto - a.monto) || a.id.localeCompare(b.id));

    const transferencias = [];
    let i = 0;
    let j = 0;

    while (i < deudores.length && j < acreedores.length) {
        const deudor = deudores[i];
        const acreedor = acreedores[j];
        const pagoC = Math.min(deudor.monto, acreedor.monto);

        if (pagoC > 0) {
            transferencias.push({
                deId: deudor.id,
                paraId: acreedor.id,
                monto: deCentavos(pagoC)
            });
        }

        deudor.monto -= pagoC;
        acreedor.monto -= pagoC;

        if (deudor.monto === 0) i++;
        if (acreedor.monto === 0) j++;
    }

    return transferencias;
}

/**
 * Calcula el resumen personal de gastos compartidos (consolidado global y del mes).
 *
 * @param {Object} compartidos { contactos, grupos, movimientos }
 * @param {string} [mes] "YYYY-MM"
 * @returns {{
 *   saldoNetoGlobal: number,
 *   teDebenTotal: number,
 *   debesTotal: number,
 *   saldosPorGrupo: Object<string, Object<string, number>>,
 *   totalPagadoPorMiMes: number,
 *   miParteGastosMes: number,
 *   liquidacionesPagadasPorMiMes: number,
 *   liquidacionesCobradasPorMiMes: number
 * }}
 */
export function calcularResumenPersonalCompartidos(compartidos = {}, mes = '') {
    const grupos = Array.isArray(compartidos?.grupos) ? compartidos.grupos : [];
    const movimientos = Array.isArray(compartidos?.movimientos) ? compartidos.movimientos : [];
    const mesObjetivo = typeof mes === 'string' ? mes.trim() : '';

    const movsPorGrupo = new Map();
    for (const g of grupos) {
        if (g && g.id) movsPorGrupo.set(g.id, []);
    }
    for (const m of movimientos) {
        if (!m || !m.grupoId) continue;
        if (!movsPorGrupo.has(m.grupoId)) movsPorGrupo.set(m.grupoId, []);
        movsPorGrupo.get(m.grupoId).push(m);
    }

    const saldosPorGrupo = {};
    let saldoNetoGlobalC = 0;
    let teDebenC = 0;
    let debesC = 0;

    for (const [grupoId, movs] of movsPorGrupo.entries()) {
        const grupo = grupos.find((g) => g && g.id === grupoId);
        const participantes = Array.isArray(grupo?.participanteIds) ? grupo.participanteIds : [ID_YO];
        const saldos = calcularSaldosGrupo(movs, participantes);
        saldosPorGrupo[grupoId] = saldos;
        const miSaldoC = aCentavos(saldos[ID_YO] || 0);
        saldoNetoGlobalC += miSaldoC;
        if (miSaldoC > 0) teDebenC += miSaldoC;
        else if (miSaldoC < 0) debesC += -miSaldoC;
    }

    let totalPagadoPorMiMesC = 0;
    let miParteGastosMesC = 0;
    let liquidacionesPagadasPorMiMesC = 0;
    let liquidacionesCobradasPorMiMesC = 0;

    for (const mov of movimientos) {
        if (!mov || typeof mov !== 'object') continue;
        if (mesObjetivo && obtenerMesMovimiento(mov) !== mesObjetivo) continue;

        if (mov.tipo === 'liquidacion') {
            const montoC = Math.max(0, aCentavos(mov.monto ?? mov.montoTotal));
            if (mov.deId === ID_YO) liquidacionesPagadasPorMiMesC += montoC;
            if (mov.paraId === ID_YO) liquidacionesCobradasPorMiMesC += montoC;
            continue;
        }

        const montoTotalC = Math.max(0, aCentavos(mov.montoTotal ?? mov.monto));
        if (mov.pagadorId === ID_YO) totalPagadoPorMiMesC += montoTotalC;

        const partes = extraerPartesCentavos(mov);
        const miParte = partes.find(([id]) => id === ID_YO);
        if (miParte) miParteGastosMesC += miParte[1];
    }

    return {
        saldoNetoGlobal: deCentavos(saldoNetoGlobalC),
        teDebenTotal: deCentavos(teDebenC),
        debesTotal: deCentavos(debesC),
        saldosPorGrupo,
        totalPagadoPorMiMes: deCentavos(totalPagadoPorMiMesC),
        miParteGastosMes: deCentavos(miParteGastosMesC),
        liquidacionesPagadasPorMiMes: deCentavos(liquidacionesPagadasPorMiMesC),
        liquidacionesCobradasPorMiMes: deCentavos(liquidacionesCobradasPorMiMesC)
    };
}

/**
 * Construye el objeto de gasto personal para `db.gastos[mes]` a partir de un
 * movimiento compartido. Devuelve null si la parte de `yo` es 0 o no existe.
 *
 * @param {Object} movimiento
 * @param {string} [nombreGrupo='Compartido']
 * @returns {Object|null}
 */
export function construirGastoPersonalDesdeCompartido(movimiento, nombreGrupo = 'Compartido') {
    if (!movimiento || typeof movimiento !== 'object' || movimiento.tipo === 'liquidacion') {
        return null;
    }

    const partes = extraerPartesCentavos(movimiento);
    const miParte = partes.find(([id]) => id === ID_YO);
    const miParteC = miParte ? miParte[1] : 0;
    if (miParteC <= 0) return null;

    const desc = typeof movimiento.descripcion === 'string' && movimiento.descripcion.trim() !== ''
        ? movimiento.descripcion.trim()
        : 'Gasto compartido';
    const grupoTxt = typeof nombreGrupo === 'string' && nombreGrupo.trim() !== ''
        ? nombreGrupo.trim()
        : 'Compartido';

    return {
        concepto: `${desc} (${grupoTxt})`,
        categoria: 'Unicos',
        monto: deCentavos(miParteC),
        pagado: movimiento.pagadorId === ID_YO,
        origenCompartidoId: String(movimiento.id || ''),
        fecha: movimiento.fecha || new Date().toISOString().slice(0, 10)
    };
}

/**
 * Genera el texto plano de liquidación para compartir por WhatsApp.
 *
 * @param {{
 *   grupo: { nombre?: string },
 *   transferencias: Array<{ deId: string, paraId: string, monto: number }>,
 *   deudasTabla?: Array<{ deNombre?: string, paraNombre?: string, deId?: string, paraId?: string, monto: number }>,
 *   contactosPorId?: Object<string, { nombre?: string }>,
 *   formatARS: (v: number) => string
 * }} params
 * @returns {string}
 */
export function generarTextoLiquidacionWhatsApp({
    grupo = {},
    transferencias = [],
    deudasTabla = [],
    contactosPorId = {},
    formatARS
} = {}) {
    const formatear = typeof formatARS === 'function'
        ? formatARS
        : (v) => `$ ${aNumero(v).toFixed(2)}`;

    const resolverNombre = (id, fallbackNombre) => {
        if (fallbackNombre) return fallbackNombre;
        if (id === ID_YO) return 'Yo';
        const contacto = contactosPorId && contactosPorId[id];
        return (contacto && contacto.nombre) ? contacto.nombre : String(id || 'Participante');
    };

    const nombreGrupo = (grupo && grupo.nombre) ? grupo.nombre : 'Gastos Compartidos';
    const lineas = [`*Liquidación - ${nombreGrupo}*`];

    const filas = Array.isArray(deudasTabla) && deudasTabla.length > 0
        ? deudasTabla
        : (Array.isArray(transferencias) ? transferencias : []);

    if (filas.length === 0) {
        lineas.push('Todas las cuentas están saldadas.');
        return lineas.join('\n');
    }

    lineas.push('Transferencias para saldar cuentas:');
    for (const fila of filas) {
        const de = resolverNombre(fila.deId, fila.deNombre);
        const para = resolverNombre(fila.paraId, fila.paraNombre);
        lineas.push(`• ${de} → ${para}: ${formatear(fila.monto)}`);
    }

    return lineas.join('\n');
}
