/* =========================================================
   UTILIDADES DE FECHAS (js/utils/fechas.js)
   Funciones reutilizables para cálculos de meses
   ========================================================= */

/**
 * Genera una lista de meses futuros a partir de un mes dado
 * @param {string} mesActual - Mes en formato "YYYY-MM"
 * @param {number} cantidad - Cantidad de meses a generar
 * @returns {string[]} Lista de meses en formato "YYYY-MM"
 */
export function generarMesesFuturos(mesActual, cantidad) {
    const meses = [];
    let [y, m] = mesActual.split('-').map(Number);
    for (let i = 0; i < cantidad; i++) {
        m++;
        if (m > 12) { m = 1; y++; }
        meses.push(`${y}-${String(m).padStart(2, '0')}`);
    }
    return meses;
}

/**
 * Genera una lista de meses entre dos fechas
 * @param {string} mesInicio - Mes inicial en formato "YYYY-MM"
 * @param {string} mesFin - Mes final en formato "YYYY-MM"
 * @returns {string[]} Lista de meses en formato "YYYY-MM"
 */
export function generarMesesEntre(mesInicio, mesFin) {
    const meses = [];
    let [y, m] = mesInicio.split('-').map(Number);
    const [fy, fm] = mesFin.split('-').map(Number);
    while (y < fy || (y === fy && m <= fm)) {
        meses.push(`${y}-${String(m).padStart(2, '0')}`);
        m++;
        if (m > 12) { m = 1; y++; }
    }
    return meses;
}

/**
 * Obtiene el nombre del mes
 * @param {number} numero - Número del mes (1-12)
 * @param {boolean} corto - Si devuelve nombre corto (Ene) o largo (Enero)
 * @returns {string} Nombre del mes
 */
export function obtenerNombreMes(numero, corto = false) {
    const largos = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    const cortos = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    return corto ? cortos[numero - 1] : largos[numero - 1];
}

/**
 * Obtiene el mes siguiente
 * @param {string} mes - Mes en formato "YYYY-MM"
 * @returns {string} Mes siguiente en formato "YYYY-MM"
 */
export function obtenerMesSiguiente(mes) {
    let [y, m] = mes.split('-').map(Number);
    m++;
    if (m > 12) { m = 1; y++; }
    return `${y}-${String(m).padStart(2, '0')}`;
}

/**
 * Obtiene el mes anterior
 * @param {string} mes - Mes en formato "YYYY-MM"
 * @returns {string} Mes anterior en formato "YYYY-MM"
 */
export function obtenerMesAnterior(mes) {
    let [y, m] = mes.split('-').map(Number);
    m--;
    if (m < 1) { m = 12; y--; }
    return `${y}-${String(m).padStart(2, '0')}`;
}

const MIN_TIMESTAMP_CIERTO = 1577836800000; // 2020-01-01T00:00:00.000Z
const MAX_TIMESTAMP_CIERTO = 4102444800000; // 2100-01-01T00:00:00.000Z

/**
 * Formatea una fecha (ISO string, Date o timestamp en ms) como "DD/MM/YYYY".
 * Devuelve '' si la fecha es nula, vacía o inválida.
 *
 * @param {string|number|Date|null|undefined} isoOFecha
 * @returns {string}
 */
export function formatearFechaCorta(isoOFecha) {
    if (isoOFecha === null || isoOFecha === undefined || isoOFecha === '' || typeof isoOFecha === 'boolean') {
        return '';
    }

    if (typeof isoOFecha === 'string') {
        const texto = isoOFecha.trim();
        if (!texto) return '';
        const soloFecha = texto.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (soloFecha) {
            const anio = Number(soloFecha[1]);
            const mes = Number(soloFecha[2]);
            const dia = Number(soloFecha[3]);
            const prueba = new Date(anio, mes - 1, dia);
            if (
                prueba.getFullYear() !== anio ||
                prueba.getMonth() !== mes - 1 ||
                prueba.getDate() !== dia
            ) {
                return '';
            }
            return `${soloFecha[3]}/${soloFecha[2]}/${soloFecha[1]}`;
        }
    }

    if (typeof isoOFecha === 'number' && !Number.isFinite(isoOFecha)) {
        return '';
    }

    const fecha = isoOFecha instanceof Date ? isoOFecha : new Date(isoOFecha);
    if (Number.isNaN(fecha.getTime())) {
        return '';
    }

    const dia = String(fecha.getDate()).padStart(2, '0');
    const mes = String(fecha.getMonth() + 1).padStart(2, '0');
    const anio = fecha.getFullYear();
    return `${dia}/${mes}/${anio}`;
}

/**
 * Obtiene el timestamp en ms de creación cierta de un gasto.
 * 1. Si `gasto?.fechaCreacion` es una fecha válida, devuelve su timestamp en ms.
 * 2. Si no tiene `fechaCreacion` válida, inspecciona `gasto?.id`:
 *    - Number finito: usa `Math.trunc(id)`.
 *    - String con prefijo numérico (ej. "1761000000000-a1b2c3d4" o "1761000000000"): parsea el entero inicial.
 *    Valida que el timestamp esté dentro de un rango cierto (2020-01-01 a 2100-01-01).
 * 3. Si no hay fecha cierta, devuelve `null`.
 *
 * @param {Object|null|undefined} gasto
 * @returns {number|null}
 */
export function obtenerFechaCreacionGasto(gasto) {
    if (!gasto || typeof gasto !== 'object') return null;

    const fc = gasto.fechaCreacion;
    if (fc !== null && fc !== undefined && fc !== '' && typeof fc !== 'boolean') {
        if (typeof fc === 'number') {
            if (Number.isFinite(fc) && !Number.isNaN(new Date(fc).getTime())) {
                return fc;
            }
        } else if (fc instanceof Date) {
            const ts = fc.getTime();
            if (Number.isFinite(ts)) return ts;
        } else if (typeof fc === 'string' && fc.trim() !== '') {
            const ts = Date.parse(fc);
            if (Number.isFinite(ts)) return ts;
        }
    }

    const id = gasto.id;
    let tsId = NaN;
    if (typeof id === 'number' && Number.isFinite(id)) {
        tsId = Math.trunc(id);
    } else if (typeof id === 'string') {
        const match = id.trim().match(/^(\d{13,})(?:[-.]|$)/);
        if (match) {
            tsId = Number(match[1]);
        }
    }

    if (Number.isFinite(tsId) && tsId >= MIN_TIMESTAMP_CIERTO && tsId <= MAX_TIMESTAMP_CIERTO) {
        return tsId;
    }

    return null;
}
