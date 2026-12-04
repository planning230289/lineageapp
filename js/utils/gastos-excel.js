/* =========================================================
   EXPORTACIÓN EXCEL (.XLSX) DE GASTOS DEL MES
   =========================================================
   Genera un archivo Office Open XML (.xlsx) nativo en UTF-8
   sin dependencias externas (ZIP STORE método 0 + CRC-32),
   con sanitización XML y prevención de Formula Injection.
   ========================================================= */

import { sanitizarCeldaExcel } from './pasivos-excel.js';
import { formatearFechaCorta, obtenerFechaCreacionGasto } from './fechas.js';
import { normalizarCategoria, esPagado, calcularGastosDesde, aNumero } from '../calculos/nucleo.js';

const ETIQUETAS_CATEGORIA = {
    fijos: 'Fijos',
    unicos: 'Únicos',
    cuotas: 'Cuotas'
};

const BLOQUES_CATEGORIA = [
    { clave: 'fijos', titulo: '1. Gastos Fijos' },
    { clave: 'unicos', titulo: '2. Gastos Únicos' },
    { clave: 'cuotas', titulo: '3. Cuotas y Tarjetas' }
];

const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const REGEX_CONTROL_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g;

const TABLA_CRC32 = (() => {
    const tabla = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        }
        tabla[i] = c >>> 0;
    }
    return tabla;
})();

/**
 * Calcula CRC-32 (IEEE 802.3) sobre un arreglo de bytes.
 * @param {Uint8Array} bytes
 * @returns {number}
 */
function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) {
        crc = (crc >>> 8) ^ TABLA_CRC32[(crc ^ bytes[i]) & 0xFF];
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
}

/**
 * Construye un archivo ZIP válido (método STORE = 0) en memoria.
 * @param {Array<{ nombre: string, contenido: string | Uint8Array }>} entradas
 * @returns {Uint8Array}
 */
function construirZipStore(entradas) {
    const encoder = new TextEncoder();
    const registros = [];
    let offsetLocal = 0;

    for (const entrada of entradas) {
        const nombreBytes = encoder.encode(entrada.nombre);
        const datosBytes = entrada.contenido instanceof Uint8Array
            ? entrada.contenido
            : encoder.encode(entrada.contenido);
        const crc = crc32(datosBytes);

        const localHeader = new Uint8Array(30 + nombreBytes.length);
        const lv = new DataView(localHeader.buffer);
        lv.setUint32(0, 0x04034B50, true);
        lv.setUint16(4, 20, true);
        lv.setUint16(6, 0x0800, true);
        lv.setUint16(8, 0, true);
        lv.setUint16(10, 0, true);
        lv.setUint16(12, 0x0021, true);
        lv.setUint32(14, crc, true);
        lv.setUint32(18, datosBytes.length, true);
        lv.setUint32(22, datosBytes.length, true);
        lv.setUint16(26, nombreBytes.length, true);
        lv.setUint16(28, 0, true);
        localHeader.set(nombreBytes, 30);

        registros.push({
            nombreBytes,
            datosBytes,
            crc,
            localHeader,
            offsetLocal
        });

        offsetLocal += localHeader.length + datosBytes.length;
    }

    const cdHeaders = [];
    let cdSize = 0;

    for (const reg of registros) {
        const cdHeader = new Uint8Array(46 + reg.nombreBytes.length);
        const cv = new DataView(cdHeader.buffer);
        cv.setUint32(0, 0x02014B50, true);
        cv.setUint16(4, 20, true);
        cv.setUint16(6, 20, true);
        cv.setUint16(8, 0x0800, true);
        cv.setUint16(10, 0, true);
        cv.setUint16(12, 0, true);
        cv.setUint16(14, 0x0021, true);
        cv.setUint32(16, reg.crc, true);
        cv.setUint32(20, reg.datosBytes.length, true);
        cv.setUint32(24, reg.datosBytes.length, true);
        cv.setUint16(28, reg.nombreBytes.length, true);
        cv.setUint16(30, 0, true);
        cv.setUint16(32, 0, true);
        cv.setUint16(34, 0, true);
        cv.setUint16(36, 0, true);
        cv.setUint32(38, 0, true);
        cv.setUint32(42, reg.offsetLocal, true);
        cdHeader.set(reg.nombreBytes, 46);

        cdHeaders.push(cdHeader);
        cdSize += cdHeader.length;
    }

    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054B50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, registros.length, true);
    ev.setUint16(10, registros.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offsetLocal, true);
    ev.setUint16(20, 0, true);

    const resultado = new Uint8Array(offsetLocal + cdSize + eocd.length);
    let cursor = 0;

    for (const reg of registros) {
        resultado.set(reg.localHeader, cursor);
        cursor += reg.localHeader.length;
        resultado.set(reg.datosBytes, cursor);
        cursor += reg.datosBytes.length;
    }

    for (const cdHeader of cdHeaders) {
        resultado.set(cdHeader, cursor);
        cursor += cdHeader.length;
    }

    resultado.set(eocd, cursor);
    return resultado;
}

/**
 * Escapa caracteres especiales de XML 1.0 y remueve caracteres de control inválidos.
 * @param {*} valor
 * @returns {string}
 */
function escapeXml(valor) {
    if (valor == null) return '';
    return String(valor)
        .replace(REGEX_CONTROL_XML, '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

/**
 * Formatea una celda de texto aplicando sanitización de fórmula y escape XML.
 * @param {*} valor
 * @returns {string}
 */
function celdaTextoSegura(valor) {
    return escapeXml(sanitizarCeldaExcel(valor));
}

/**
 * Genera un nombre de hoja válido para Excel (<= 31 caracteres, sin : \ / ? * [ ]).
 * @param {string} nombre
 * @returns {string}
 */
function sanitizarNombreHoja(nombre) {
    const limpio = String(nombre || '')
        .replace(REGEX_CONTROL_XML, '')
        .replace(/[:\\/?*\[\]]/g, '')
        .trim()
        .slice(0, 31)
        .trim();
    return limpio || 'Gastos';
}

/**
 * Convierte un índice de columna base 0 en letra de columna Excel (0 -> A, 5 -> F).
 * @param {number} indice
 * @returns {string}
 */
function columnaALetra(indice) {
    let n = indice;
    let letra = '';
    while (n >= 0) {
        letra = String.fromCharCode((n % 26) + 65) + letra;
        n = Math.floor(n / 26) - 1;
    }
    return letra;
}

/**
 * Construye una celda XML de texto inlineStr.
 * @param {string} ref
 * @param {*} valor
 * @param {number} [estilo=0]
 * @returns {string}
 */
function celdaInlineStr(ref, valor, estilo = 0) {
    return `<c r="${ref}" s="${estilo}" t="inlineStr"><is><t xml:space="preserve">${celdaTextoSegura(valor)}</t></is></c>`;
}

/**
 * Construye una celda XML numérica.
 * @param {string} ref
 * @param {*} valor
 * @param {number} [estilo=2]
 * @returns {string}
 */
function celdaNumerica(ref, valor, estilo = 2) {
    const num = aNumero(valor);
    const seguro = Number.isFinite(num) ? num : 0;
    return `<c r="${ref}" s="${estilo}" t="n"><v>${seguro}</v></c>`;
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

function construirContentTypesXml() {
    return [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
        '<Default Extension="xml" ContentType="application/xml"/>',
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>',
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
        '</Types>'
    ].join('');
}

function construirRelsXml() {
    return [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>',
        '</Relationships>'
    ].join('');
}

function construirWorkbookXml(nombreHoja) {
    return [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
        '<sheets>',
        `<sheet name="${escapeXml(sanitizarNombreHoja(nombreHoja))}" sheetId="1" r:id="rId1"/>`,
        '</sheets>',
        '</workbook>'
    ].join('');
}

function construirWorkbookRelsXml() {
    return [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>',
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
        '</Relationships>'
    ].join('');
}

function construirStylesXml() {
    return [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
        '<numFmts count="1">',
        '<numFmt numFmtId="164" formatCode="&quot;$ &quot;#,##0.00"/>',
        '</numFmts>',
        '<fonts count="3">',
        '<font><sz val="11"/><name val="Calibri"/></font>',
        '<font><b/><sz val="11"/><name val="Calibri"/></font>',
        '<font><b/><sz val="11"/><color rgb="FF065F46"/><name val="Calibri"/></font>',
        '</fonts>',
        '<fills count="4">',
        '<fill><patternFill patternType="none"/></fill>',
        '<fill><patternFill patternType="gray125"/></fill>',
        '<fill><patternFill patternType="solid"><fgColor rgb="FFECFDF5"/></patternFill></fill>',
        '<fill><patternFill patternType="solid"><fgColor rgb="FFF3F4F6"/></patternFill></fill>',
        '</fills>',
        '<borders count="2">',
        '<border><left/><right/><top/><bottom/><diagonal/></border>',
        '<border><left style="thin"><color rgb="FFD1D5DB"/></left><right style="thin"><color rgb="FFD1D5DB"/></right><top style="thin"><color rgb="FFD1D5DB"/></top><bottom style="thin"><color rgb="FFD1D5DB"/></bottom><diagonal/></border>',
        '</borders>',
        '<cellStyleXfs count="1">',
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>',
        '</cellStyleXfs>',
        '<cellXfs count="5">',
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
        '<xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>',
        '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>',
        '<xf numFmtId="164" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>',
        '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>',
        '</cellXfs>',
        '</styleSheet>'
    ].join('');
}

function construirSheet1Xml({ mes, gastos, filtro }) {
    const lista = Array.isArray(gastos) ? gastos.filter(Boolean) : [];
    const mesTexto = mes ? String(mes) : '-';
    const filtroTexto = filtro ? String(filtro).trim() : '';
    const mesSeguro = sanitizarCeldaExcel(mesTexto);
    const filtroSeguro = sanitizarCeldaExcel(filtroTexto);

    const tituloPeriodo = filtroTexto
        ? `Gastos del Mes ${mesSeguro} (Filtro: ${filtroSeguro})`
        : `Gastos del Mes ${mesSeguro}`;
    const detallePeriodo = filtroTexto
        ? `${mesSeguro} | Filtro: ${filtroSeguro}`
        : mesSeguro;

    const filasXml = [];
    let numFila = 1;

    // Fila 1: Título del período
    filasXml.push(
        `<row r="${numFila}">${celdaInlineStr(`A${numFila}`, tituloPeriodo, 4)}</row>`
    );
    numFila++;

    // Fila 2: Cabeceras
    const cabeceras = ['Mes', 'Categoría', 'Concepto', 'Estado', 'Fecha', 'Monto'];
    const celdasCabecera = cabeceras
        .map((titulo, idx) => celdaInlineStr(`${columnaALetra(idx)}${numFila}`, titulo, 1))
        .join('');
    filasXml.push(`<row r="${numFila}">${celdasCabecera}</row>`);
    numFila++;

    // Filas de datos agrupadas por categoría en bloques ordenados
    if (lista.length === 0) {
        filasXml.push(
            `<row r="${numFila}">${celdaInlineStr(`A${numFila}`, 'No hay gastos para exportar.', 0)}</row>`
        );
        numFila++;
    } else {
        const grupos = {
            fijos: [],
            unicos: [],
            cuotas: [],
            otros: []
        };

        for (const gasto of lista) {
            const clave = normalizarCategoria(gasto.categoria);
            if (clave && grupos[clave]) {
                grupos[clave].push(gasto);
            } else {
                grupos.otros.push(gasto);
            }
        }

        const bloques = [
            ...BLOQUES_CATEGORIA,
            ...(grupos.otros.length > 0 ? [{ clave: 'otros', titulo: '4. Otros Gastos' }] : [])
        ];

        for (const bloque of bloques) {
            const items = grupos[bloque.clave];
            if (!items || items.length === 0) continue;

            // Encabezado del bloque
            filasXml.push(
                `<row r="${numFila}">${celdaInlineStr(`A${numFila}`, bloque.titulo, 4)}</row>`
            );
            numFila++;

            // Filas de gastos del bloque en el orden relativo original
            for (const gasto of items) {
                const categoria = obtenerEtiquetaCategoria(gasto.categoria);
                const concepto = gasto.concepto || '';
                const estado = obtenerEstadoGasto(gasto);
                const fecha = obtenerFechaGasto(gasto);

                const celdas = [
                    celdaInlineStr(`A${numFila}`, mesTexto, 0),
                    celdaInlineStr(`B${numFila}`, categoria, 0),
                    celdaInlineStr(`C${numFila}`, concepto, 0),
                    celdaInlineStr(`D${numFila}`, estado, 0),
                    celdaInlineStr(`E${numFila}`, fecha, 0),
                    celdaNumerica(`F${numFila}`, gasto.monto, 2)
                ].join('');
                filasXml.push(`<row r="${numFila}">${celdas}</row>`);
                numFila++;
            }

            // Subtotal del bloque (excluye desestimados mediante calcularGastosDesde)
            const subtotalBloque = calcularGastosDesde(items).total;
            filasXml.push(
                `<row r="${numFila}">` +
                celdaInlineStr(`A${numFila}`, `Subtotal ${bloque.titulo}`, 4) +
                celdaNumerica(`F${numFila}`, subtotalBloque, 3) +
                `</row>`
            );
            numFila++;

            // Fila vacía separadora antes del siguiente bloque o resumen final
            filasXml.push(`<row r="${numFila}"/>`);
            numFila++;
        }
    }

    // Resumen de totales (siempre al pie)
    const totales = calcularGastosDesde(lista);
    const filasTotales = [
        [`Total Pagado (${detallePeriodo})`, totales.pagado],
        [`Total Pendiente (${detallePeriodo})`, totales.pendientes],
        [`Total General (${detallePeriodo})`, totales.total]
    ];

    for (const [etiqueta, monto] of filasTotales) {
        filasXml.push(
            `<row r="${numFila}">` +
            celdaInlineStr(`A${numFila}`, etiqueta, 4) +
            celdaNumerica(`F${numFila}`, monto, 3) +
            `</row>`
        );
        numFila++;
    }

    return [
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
        '<cols>',
        '<col min="1" max="1" width="12" customWidth="1"/>',
        '<col min="2" max="2" width="14" customWidth="1"/>',
        '<col min="3" max="3" width="36" customWidth="1"/>',
        '<col min="4" max="4" width="18" customWidth="1"/>',
        '<col min="5" max="5" width="14" customWidth="1"/>',
        '<col min="6" max="6" width="18" customWidth="1"/>',
        '</cols>',
        '<sheetData>',
        ...filasXml,
        '</sheetData>',
        '</worksheet>'
    ].join('');
}

/**
 * Genera el binario .xlsx (OOXML) completo para exportar los gastos del mes.
 *
 * @param {{ mes?: string, gastos?: Array, filtro?: string }} [opciones]
 * @returns {Uint8Array} Bytes del archivo .xlsx válido
 */
export function generarXlsxGastos({ mes = '', gastos = [], filtro = '' } = {}) {
    const mesTexto = mes ? String(mes) : '';
    const nombreHoja = mesTexto ? `Gastos ${mesTexto}` : 'Gastos';

    const entradas = [
        { nombre: '[Content_Types].xml', contenido: construirContentTypesXml() },
        { nombre: '_rels/.rels', contenido: construirRelsXml() },
        { nombre: 'xl/workbook.xml', contenido: construirWorkbookXml(nombreHoja) },
        { nombre: 'xl/_rels/workbook.xml.rels', contenido: construirWorkbookRelsXml() },
        { nombre: 'xl/styles.xml', contenido: construirStylesXml() },
        { nombre: 'xl/worksheets/sheet1.xml', contenido: construirSheet1Xml({ mes, gastos, filtro }) }
    ];

    return construirZipStore(entradas);
}

/**
 * Descarga un archivo .xlsx en el navegador.
 *
 * @param {{ mes?: string, gastos?: Array, filtro?: string }} [opciones]
 * @param {string} [nombreArchivo='gastos-mes.xlsx']
 * @returns {boolean} true si se disparó la descarga
 */
export function descargarExcelGastos(opciones = {}, nombreArchivo = 'gastos-mes.xlsx') {
    const bytes = generarXlsxGastos(opciones);
    if (
        typeof document === 'undefined' ||
        typeof Blob === 'undefined' ||
        typeof URL === 'undefined' ||
        typeof URL.createObjectURL !== 'function'
    ) {
        return false;
    }

    const blob = new Blob([bytes], { type: MIME_XLSX });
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
