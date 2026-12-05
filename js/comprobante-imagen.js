/* =========================================================
   COMPROBANTE EN IMAGEN PNG (js/comprobante-imagen.js)
   =========================================================
   Genera una tarjeta PNG limpia del comprobante de pagos usando
   <canvas> 2D nativo (100% offline, sin dependencias externas).
   ========================================================= */

import { normalizarTexto } from './calculos/nucleo.js';
import { formatearPeriodo, formatearFechaHora } from './comprobante.js';
import { formatARS } from './utils/formato.js';

/**
 * Prepara y ordena los datos del comprobante para renderizar en imagen.
 * Coloca siempre los conceptos Pagados primero y los Pendientes después.
 *
 * @param {Object} comprobante Resultado de construirComprobante()
 * @param {Object} [opciones]
 * @param {string} [opciones.periodo]
 * @param {string} [opciones.filtro]
 * @param {Date}   [opciones.fechaEmision]
 * @returns {{titulo:string, subtitulo:string, emitido:string, filas:Array, total:number, pagado:number, pendientes:number, salado:boolean}}
 */
export function prepararDatosImagenComprobante(comprobante, { periodo = '', filtro = '', fechaEmision = new Date() } = {}) {
    const items = Array.isArray(comprobante?.items) ? comprobante.items : [];

    const pagados = items.filter(item => Boolean(item && item.abonado));
    const pendientesItems = items.filter(item => !(item && item.abonado));

    const filas = [...pagados, ...pendientesItems].map(item => {
        const monto = Number(item && item.monto) || 0;
        const abonado = Boolean(item && item.abonado);
        return {
            concepto: (item && item.concepto) || 'Sin concepto',
            categoria: (item && item.categoria) || 'Sin categoría',
            abonado,
            estadoTexto: abonado ? 'Pagado' : 'Pendiente',
            monto,
            montoFormateado: formatARS(monto)
        };
    });

    const periodoTexto = `Periodo: ${formatearPeriodo(periodo) || 'sin periodo'}`;
    const filtroLimpio = normalizarTexto(filtro) ? `Filtro: ${filtro.trim()}` : '';
    const subtitulo = filtroLimpio ? `${periodoTexto}  •  ${filtroLimpio}` : periodoTexto;

    return {
        titulo: 'Comprobante de Pagos',
        subtitulo,
        emitido: `Emitido: ${formatearFechaHora(fechaEmision)}`,
        filas,
        total: Number(comprobante?.total) || 0,
        pagado: Number(comprobante?.pagado) || 0,
        pendientes: Number(comprobante?.pendientes) || 0,
        salado: Boolean(comprobante?.salado)
    };
}

function trazarRectanguloRedondeado(ctx, x, y, w, h, r) {
    const radio = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radio, y);
    ctx.lineTo(x + w - radio, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radio);
    ctx.lineTo(x + w, y + h - radio);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radio, y + h);
    ctx.lineTo(x + radio, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radio);
    ctx.lineTo(x, y + radio);
    ctx.quadraticCurveTo(x, y, x + radio, y);
    ctx.closePath();
}

function truncarTexto(ctx, texto, anchoMaximo) {
    const str = String(texto ?? '');
    if (typeof ctx.measureText !== 'function') return str;
    if (ctx.measureText(str).width <= anchoMaximo) return str;

    const elipsis = '…';
    let fin = str.length;
    while (fin > 0 && ctx.measureText(str.slice(0, fin) + elipsis).width > anchoMaximo) {
        fin -= 1;
    }
    return fin > 0 ? str.slice(0, fin) + elipsis : elipsis;
}

/**
 * Renderiza el comprobante en un <canvas> 2D y devuelve un Blob PNG.
 *
 * @param {Object} comprobante Resultado de construirComprobante()
 * @param {Object} [opciones]
 * @param {string} [opciones.periodo]
 * @param {string} [opciones.filtro]
 * @param {Date}   [opciones.fechaEmision]
 * @param {HTMLCanvasElement} [opciones.canvas] Canvas opcional (útil para tests)
 * @returns {Promise<Blob>}
 */
export async function generarComprobantePngBlob(comprobante, opciones = {}) {
    const datos = prepararDatosImagenComprobante(comprobante, opciones);

    const canvas = opciones.canvas || (typeof document !== 'undefined' ? document.createElement('canvas') : null);
    if (!canvas || typeof canvas.getContext !== 'function') {
        throw new Error('No hay un elemento canvas disponible para generar el comprobante.');
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
        throw new Error('No se pudo obtener el contexto 2D del canvas para generar el comprobante.');
    }

    const width = 920;
    const margin = 24;
    const cardX = margin;
    const cardY = margin;
    const cardW = width - margin * 2;
    const headerH = 112;
    const tableHeaderH = 40;
    const rowH = 44;
    const rowsCount = Math.max(datos.filas.length, 1);
    const summaryH = 132;
    const height = margin * 2 + headerH + 24 + tableHeaderH + rowsCount * rowH + 24 + summaryH + 24;

    const scale = typeof ctx.scale === 'function' ? 2 : 1;
    canvas.width = width * scale;
    canvas.height = height * scale;
    if (scale !== 1) {
        ctx.scale(scale, scale);
    }

    const fontBase = 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

    // 1. Fondo general
    ctx.fillStyle = '#f4f6f9';
    ctx.fillRect(0, 0, width, height);

    // 2. Tarjeta blanca con borde
    trazarRectanguloRedondeado(ctx, cardX, cardY, cardW, height - margin * 2, 14);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 3. Encabezado con degradado (#0f766e -> #1e3a8a)
    ctx.save();
    trazarRectanguloRedondeado(ctx, cardX, cardY, cardW, headerH, 14);
    ctx.clip();
    const grad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + headerH);
    grad.addColorStop(0, '#0f766e');
    grad.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = grad;
    ctx.fillRect(cardX, cardY, cardW, headerH);
    ctx.restore();

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 24px ${fontBase}`;
    ctx.fillText(datos.titulo, cardX + 28, cardY + 38);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = `500 14px ${fontBase}`;
    ctx.fillText(datos.subtitulo, cardX + 28, cardY + 70);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#cbd5e1';
    ctx.font = `500 13px ${fontBase}`;
    ctx.fillText(datos.emitido, cardX + cardW - 28, cardY + 70);

    // 4. Tabla de conceptos (Concepto | Categoría | Estado | Monto)
    const tableX = cardX + 24;
    const tableW = cardW - 48;
    const colConceptoX = tableX + 14;
    const colCategoriaX = tableX + 410;
    const colEstadoX = tableX + 575;
    const colMontoX = tableX + tableW - 14;

    const tableY = cardY + headerH + 24;
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(tableX, tableY, tableW, tableHeaderH);

    ctx.fillStyle = '#475569';
    ctx.font = `700 12px ${fontBase}`;
    ctx.textAlign = 'left';
    ctx.fillText('CONCEPTO', colConceptoX, tableY + tableHeaderH / 2);
    ctx.fillText('CATEGORÍA', colCategoriaX, tableY + tableHeaderH / 2);
    ctx.fillText('ESTADO', colEstadoX, tableY + tableHeaderH / 2);
    ctx.textAlign = 'right';
    ctx.fillText('MONTO', colMontoX, tableY + tableHeaderH / 2);

    const rowsStartY = tableY + tableHeaderH;
    if (datos.filas.length === 0) {
        ctx.fillStyle = '#64748b';
        ctx.font = `italic 14px ${fontBase}`;
        ctx.textAlign = 'center';
        ctx.fillText('(sin conceptos)', tableX + tableW / 2, rowsStartY + rowH / 2);
    } else {
        datos.filas.forEach((fila, idx) => {
            const ry = rowsStartY + idx * rowH;
            if (idx % 2 === 1) {
                ctx.fillStyle = '#f8fafc';
                ctx.fillRect(tableX, ry, tableW, rowH);
            }

            // Línea divisoria inferior
            ctx.strokeStyle = '#e2e8f0';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(tableX, ry + rowH);
            ctx.lineTo(tableX + tableW, ry + rowH);
            ctx.stroke();

            // Concepto (truncado con … si excede ancho)
            ctx.fillStyle = '#0f172a';
            ctx.font = `500 14px ${fontBase}`;
            ctx.textAlign = 'left';
            const maxConceptoW = colCategoriaX - colConceptoX - 18;
            ctx.fillText(truncarTexto(ctx, fila.concepto, maxConceptoW), colConceptoX, ry + rowH / 2);

            // Categoría
            ctx.fillStyle = '#475569';
            ctx.font = `400 13px ${fontBase}`;
            const maxCategoriaW = colEstadoX - colCategoriaX - 14;
            ctx.fillText(truncarTexto(ctx, fila.categoria, maxCategoriaW), colCategoriaX, ry + rowH / 2);

            // Badge de estado (verde Pagado / ámbar Pendiente)
            const badgeW = 92;
            const badgeH = 24;
            const badgeX = colEstadoX;
            const badgeY = ry + (rowH - badgeH) / 2;
            trazarRectanguloRedondeado(ctx, badgeX, badgeY, badgeW, badgeH, 12);
            ctx.fillStyle = fila.abonado ? '#dcfce7' : '#fef3c7';
            ctx.fill();

            ctx.fillStyle = fila.abonado ? '#166534' : '#92400e';
            ctx.font = `700 12px ${fontBase}`;
            ctx.textAlign = 'center';
            ctx.fillText(fila.estadoTexto, badgeX + badgeW / 2, ry + rowH / 2);

            // Monto
            ctx.fillStyle = '#0f172a';
            ctx.font = `600 14px ${fontBase}`;
            ctx.textAlign = 'right';
            ctx.fillText(fila.montoFormateado, colMontoX, ry + rowH / 2);
        });
    }

    // 5. Caja de resumen al pie
    const summaryY = rowsStartY + rowsCount * rowH + 24;
    trazarRectanguloRedondeado(ctx, tableX, summaryY, tableW, summaryH, 10);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.stroke();

    const leftX = tableX + 20;
    const rightX = tableX + tableW - 20;

    ctx.textAlign = 'left';
    ctx.fillStyle = '#475569';
    ctx.font = `500 14px ${fontBase}`;
    ctx.fillText('Total pagado', leftX, summaryY + 26);
    ctx.fillText('Total pendiente', leftX, summaryY + 54);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#166534';
    ctx.font = `700 14px ${fontBase}`;
    ctx.fillText(formatARS(datos.pagado), rightX, summaryY + 26);

    ctx.fillStyle = '#92400e';
    ctx.fillText(formatARS(datos.pendientes), rightX, summaryY + 54);

    // Separador resumen
    ctx.strokeStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(leftX, summaryY + 74);
    ctx.lineTo(rightX, summaryY + 74);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#0f172a';
    ctx.font = `700 16px ${fontBase}`;
    ctx.fillText('Total general', leftX, summaryY + 96);

    ctx.textAlign = 'right';
    ctx.fillText(formatARS(datos.total), rightX, summaryY + 96);

    const estadoCuenta = datos.salado ? 'SALDADO' : 'PENDIENTE';
    ctx.textAlign = 'left';
    ctx.fillStyle = datos.salado ? '#166534' : '#92400e';
    ctx.font = `700 13px ${fontBase}`;
    ctx.fillText(`Estado de cuenta: ${estadoCuenta}`, leftX, summaryY + 118);

    // 6. Exportar como Blob PNG
    return new Promise((resolve, reject) => {
        if (typeof canvas.toBlob !== 'function') {
            reject(new Error('El navegador no soporta canvas.toBlob para generar el comprobante PNG.'));
            return;
        }
        canvas.toBlob((blob) => {
            if (!blob) {
                reject(new Error('No se pudo generar la imagen PNG del comprobante.'));
                return;
            }
            resolve(blob);
        }, 'image/png');
    });
}
