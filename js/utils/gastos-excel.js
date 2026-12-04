/* =========================================================
   EXPORTACIÓN EXCEL DE GASTOS DEL MES
   =========================================================
   Genera una tabla HTML UTF-8 compatible con Excel (.xls) sin
   dependencias externas, con sanitización contra XSS y contra
   inyección de fórmulas (CSV/Excel Formula Injection).
   ========================================================= */

import { escapeHtmlExcel, sanitizarCeldaExcel } from './pasivos-excel.js';
import { formatARS } from './formato.js';
import { formatearFechaCorta, obtenerFechaCreacionGasto } from './fechas.js';
import { normalizarCategoria, esPagado, calcularGastosDesde } from '../calculos/nucleo.js';

const ETIQUETAS_CATEGORIA = {
    fijos: 'Fijos',
    unicos: 'Únicos',
    cuotas: 'Cuotas'
};

/**
 * Formatea una celda de texto aplicando sanitización de fórmula y escape HTML.
 * @param {*} valor
 * @returns {string}
 */
function celdaTextoSegura(valor) {
    return escapeHtmlExcel(sanitizarCeldaExcel(valor));
}

/**
 * Mapea una categoría cruda a su etiqueta legible.
 * @param {*} categoria
 * @returns {string}
 */
function obtenerEtiquetaCategoria(categoria) {
    const norm = normalizarCategoria(categoria);
    if (ETIQUETAS_CATEGORIA[norm]) {
        return ETIQUETAS_CATEGORIA[norm];
    }
    return categoria ? String(categoria) : '-';
}

/**
 * Determina el estado legible de un gasto.
 * @param {Object} gasto
 * @returns {string}
 */
function obtenerEstadoGasto(gasto) {
    if (!gasto || typeof gasto !== 'object') return 'Pendiente';
    if (gasto.desestimado) return 'Desestimado';
    if (gasto.pasado) {
        return gasto.pasadoAMes ? `Pasado -> ${gasto.pasadoAMes}` : 'Pasado';
    }
    return esPagado(gasto) ? 'Pagado' : 'Pendiente';
}

/**
 * Obtiene la fecha legible de un gasto si está disponible.
 * @param {Object} gasto
 * @returns {string}
 */
function obtenerFechaGasto(gasto) {
    if (!gasto || typeof gasto !== 'object') return '';
    if (gasto.fechaCreacion) {
        const directa = formatearFechaCorta(gasto.fechaCreacion);
        if (directa) return directa;
    }
    const ts = obtenerFechaCreacionGasto(gasto);
    if (ts !== null) {
        return formatearFechaCorta(ts) || '';
    }
    return '';
}

/**
 * Genera el contenido HTML completo para exportar los gastos del mes a .xls.
 *
 * @param {{ mes?: string, gastos?: Array, filtro?: string }} [opciones]
 * @returns {string} Documento HTML UTF-8 listo para Blob .xls
 */
export function generarHtmlExcelGastos({ mes = '', gastos = [], filtro = '' } = {}) {
    const lista = Array.isArray(gastos) ? gastos.filter(Boolean) : [];
    const mesTexto = mes ? String(mes) : '-';
    const filtroTexto = filtro ? String(filtro).trim() : '';
    const filas = [];

    for (const gasto of lista) {
        const categoria = obtenerEtiquetaCategoria(gasto.categoria);
        const concepto = gasto.concepto || '';
        const estado = obtenerEstadoGasto(gasto);
        const fecha = obtenerFechaGasto(gasto);
        const montoFormateado = formatARS(gasto.monto);

        filas.push(
            `<tr>` +
            `<td>${celdaTextoSegura(mesTexto)}</td>` +
            `<td>${celdaTextoSegura(categoria)}</td>` +
            `<td>${celdaTextoSegura(concepto)}</td>` +
            `<td>${celdaTextoSegura(estado)}</td>` +
            `<td>${celdaTextoSegura(fecha)}</td>` +
            `<td class="num">${escapeHtmlExcel(montoFormateado)}</td>` +
            `</tr>`
        );
    }

    if (lista.length === 0) {
        filas.push('<tr><td colspan="6">No hay gastos para exportar.</td></tr>');
    } else {
        const totales = calcularGastosDesde(lista);
        const detallePeriodo = filtroTexto
            ? `${mesTexto} | Filtro: ${filtroTexto}`
            : mesTexto;

        filas.push(
            `<tr class="resumen-pagado">` +
            `<td colspan="5">Total Pagado (${celdaTextoSegura(detallePeriodo)})</td>` +
            `<td class="num">${escapeHtmlExcel(formatARS(totales.pagado))}</td>` +
            `</tr>`
        );
        filas.push(
            `<tr class="resumen-pendiente">` +
            `<td colspan="5">Total Pendiente (${celdaTextoSegura(detallePeriodo)})</td>` +
            `<td class="num">${escapeHtmlExcel(formatARS(totales.pendientes))}</td>` +
            `</tr>`
        );
        filas.push(
            `<tr class="total-general">` +
            `<td colspan="5">Total General (${celdaTextoSegura(detallePeriodo)})</td>` +
            `<td class="num">${escapeHtmlExcel(formatARS(totales.total))}</td>` +
            `</tr>`
        );
    }

    const tituloPeriodo = filtroTexto
        ? `Gastos del Mes ${celdaTextoSegura(mesTexto)} (Filtro: ${celdaTextoSegura(filtroTexto)})`
        : `Gastos del Mes ${celdaTextoSegura(mesTexto)}`;

    return [
        '<!DOCTYPE html>',
        '<html lang="es">',
        '<head>',
        '<meta charset="UTF-8">',
        '<style>',
        'body { font-family: Arial, sans-serif; font-size: 12px; }',
        'h2 { font-size: 14px; margin: 0 0 8px 0; color: #111827; }',
        'table { border-collapse: collapse; width: 100%; font-family: Arial, sans-serif; font-size: 12px; }',
        'th, td { border: 1px solid #d1d5db; padding: 6px 8px; text-align: left; }',
        'th { background-color: #ecfdf5; font-weight: bold; color: #065f46; }',
        '.num { text-align: right; }',
        '.resumen-pagado { background-color: #ecfdf5; font-weight: bold; }',
        '.resumen-pendiente { background-color: #fffbeb; font-weight: bold; }',
        '.total-general { background-color: #e0e7ff; font-weight: bold; }',
        '</style>',
        '</head>',
        '<body>',
        `<h2>${tituloPeriodo}</h2>`,
        '<table>',
        '<thead>',
        '<tr><th>Mes</th><th>Categoría</th><th>Concepto</th><th>Estado</th><th>Fecha</th><th>Monto</th></tr>',
        '</thead>',
        '<tbody>',
        ...filas,
        '</tbody>',
        '</table>',
        '</body>',
        '</html>'
    ].join('\n');
}

/**
 * Descarga un archivo .xls en el navegador con BOM UTF-8.
 *
 * @param {{ mes?: string, gastos?: Array, filtro?: string }} [opciones]
 * @param {string} [nombreArchivo='gastos-mes.xls']
 * @returns {boolean} true si se disparó la descarga
 */
export function descargarExcelGastos(opciones = {}, nombreArchivo = 'gastos-mes.xls') {
    const html = generarHtmlExcelGastos(opciones);
    if (
        typeof document === 'undefined' ||
        typeof Blob === 'undefined' ||
        typeof URL === 'undefined' ||
        typeof URL.createObjectURL !== 'function'
    ) {
        return false;
    }

    const blob = new Blob(['\uFEFF' + html], { type: 'application/vnd.ms-excel;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombreArchivo;
    document.body.appendChild(enlace);
    enlace.click();
    document.body.removeChild(enlace);
    URL.revokeObjectURL(url);
    return true;
}
