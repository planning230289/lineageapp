/* =========================================================
   MÓDULO DE CÁLCULOS FINANCIEROS (js/calculos.js)
   =========================================================
   Adaptador delgado: conserva las firmas públicas que ya
   consume la app y delega el cálculo real a js/calculos/nucleo.js,
   que es puro y testeable sin Firebase ni DOM.

   Regla de la casa: la lógica de negocio NO debe importar db.js.
   Este archivo sí lo hace, y es deliberado, porque es el único
   punto donde se resuelve el estado global. Toda función nueva
   de cálculo va en nucleo.js recibiendo los datos por parámetro.
   ========================================================= */

import { db } from './db.js';
import {
    calcularNetoDesde,
    calcularGastosDesde,
    calcularPasivoDesde,
    calcularFlujoCompartidosDesde,
    detectarDeudasAutomaticas
} from './calculos/nucleo.js';

export { formatARS } from './utils/formato.js';
export {
    aNumero,
    normalizarTexto,
    normalizarCategoria,
    esPagado,
    mesDesplazado,
    valorCalculadoIngreso,
    mapaValoresIngreso,
    extraerNombreBaseCuota,
    detectarDeudasAutomaticas
} from './calculos/nucleo.js';
// Helpers de cuota/slug para los planes de cuotas. Se definen en
// version.js (la migración 14 los necesita y version.js no puede
// importar nada) y se re-exportan acá para que calculos.js siga
// siendo el punto único por el que la app toma los cálculos.
export { slug, parsearCuota, formatearCuota } from './version.js';

/**
 * Neto de ingresos del mes indicado.
 * @param {string} mes "YYYY-MM"
 * @returns {{rem:number, norem:number, ded:number, neto:number}}
 */
export function calcularNetoMes(mes) {
    return calcularNetoDesde((db.ingresos && db.ingresos[mes]) || []);
}

/**
 * Desglose de gastos del mes indicado.
 * @param {string} mes "YYYY-MM"
 * @returns {{fijos:number, unicos:number, cuotas:number, total:number, pagado:number, pendientes:number}}
 */
export function calcularGastosMes(mes) {
    return calcularGastosDesde((db.gastos && db.gastos[mes]) || []);
}

/**
 * Deuda pendiente de las cuotas que matcheen una palabra clave,
 * considerando todos los meses cargados y su desglose mensual.
 * @param {string} keyword
 * @param {Array<string|number>} [excluidos=[]]
 * @returns {{totalDeuda:number, cuotasRestantes:number, detallePorMes:Array}}
 */
export function calcularPasivoPorKeyword(keyword, excluidos = []) {
    return calcularPasivoDesde(db.gastos || {}, keyword, excluidos);
}

/**
 * Deudas en cuotas detectadas automáticamente que no están cubiertas por reglas manuales.
 * @returns {Array}
 */
export function obtenerDeudasAutomaticas() {
    return detectarDeudasAutomaticas(db.gastos || {}, db.pasivos || [], db.pasivosAutoPrefs || {});
}

/**
 * Impacto neto en caja del mes por movimientos de gastos compartidos.
 * @param {string} mes "YYYY-MM"
 * @returns {{adelantosMes:number, cobrosMes:number, pagosLiquidacionMes:number, miParteMes:number, impactoCajaMes:number}}
 */
export function calcularFlujoCompartidosMes(mes) {
    return calcularFlujoCompartidosDesde(db.compartidos || {}, mes);
}

/**
 * Mes actualmente seleccionado en la app.
 * @returns {string} "YYYY-MM"
 */
export function obtenerMesActual() {
    return db.mesActivo;
}