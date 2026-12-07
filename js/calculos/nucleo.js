/* =========================================================
   NÚCLEO DE CÁLCULOS FINANCIEROS (js/calculos/nucleo.js)
   =========================================================
   Funciones PURAS: no importan db.js, no tocan el DOM y no
   mutan la información recibida. Todo entra por parámetro.

   Motivo de la separación: calculos.jsneeds leer el estado
   global (db.js), y db.js importa Firebase desde URLs https://
   que Node no puede resolver. Eso hacía imposible testear la
   lógica de cálculo y dejaba tests/calculos.test.js sin poder
   cargarse. acá vive el cálculo real y testeable; calculos.js
   queda como adaptador delgado que conserva las firmas
   públicas existentes.
   ========================================================= */

/* ---------- Conversiones defensivas ---------- */

/**
 * Convierte cualquier valor a número finito, sin romper con
 * basura guardada en respaldos JSON importados.
 *
 * Es crítico que NUNCA devuelva NaN: un NaN en un importe se
 * propaga a los totales y termina renderizado como "$ NaN" en
 * pantalla, que es peor que mostrar $ 0,00 porque oculta que
 * el dato está corrupto.
 *
 * @param {*} valor
 * @returns {number} Número finito, o 0 si no se pudo interpretar
 */
export function aNumero(valor) {
    if (typeof valor === 'number') return Number.isFinite(valor) ? valor : 0;
    if (typeof valor !== 'string') return 0;

    const limpio = valor.trim();
    if (limpio === '') return 0;

    // Formato argentino con coma decimal: "1.500,50", "150,75", "0,5", "1.500,"
    if (limpio.includes(',')) {
        const normalizado = limpio.replace(/\./g, '').replace(',', '.');
        const n = Number(normalizado);
        return Number.isFinite(n) ? n : 0;
    }

    // Formato con punto de miles sin decimales: "1.500", "1.000.000"
    if (/^-?\d{1,3}(\.\d{3})+$/.test(limpio)) {
        const normalizado = limpio.replace(/\./g, '');
        const n = Number(normalizado);
        return Number.isFinite(n) ? n : 0;
    }

    const n = Number(limpio);
    return Number.isFinite(n) ? n : 0;
}

/**
 * Normaliza texto para comparaciones: recorta, pasa a minúsculas
 * y quita tildes. Así "Únicos" y "unicos" se reconocen como la
 * misma categoría aunque uno venga de un select y otro de un
 * respaldo JSON importado a mano.
 *
 * @param {*} valor
 * @returns {string} Texto normalizado
 */
export function normalizarTexto(valor) {
    if (typeof valor !== 'string') return '';
    return valor
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Normaliza la categoría de un gasto a su clave interna
 * ('fijos' | 'unicos' | 'cuotas'), o '' si no es reconocible.
 *
 * @param {*} categoria
 * @returns {string}
 */
export function normalizarCategoria(categoria) {
    return normalizarTexto(categoria);
}

/* ---------- Estado de pago ---------- */

/**
 * Interpreta el atributo `pagado` de forma defensiva.
 *
 * El atributo está unificado en `pagado` en toda la app, pero
 * los datos pueden venir de respaldos JSON editados a mano, de
 * importaciones antiguas o de checkbox HTML, donde el valor
 * puede ser true, 1, '1' o 'true'. Cualquier otro valor
 * (incluido undefined) significa pendiente.
 *
 * @param {*} gasto
 * @returns {boolean}
 */
export function esPagado(gasto) {
    const valor = gasto ? gasto.pagado : undefined;
    if (valor === true || valor === 1) return true;
    if (typeof valor === 'string') {
        const t = normalizarTexto(valor);
        return t === 'true' || t === '1' || t === 'si';
    }
    return false;
}

/* ---------- Fechas ---------- */

/**
 * Devuelve la clave "YYYY-MM" desplazada `offset` meses desde
 * `mesInicio`.
 *
 * Se calcula con aritmética de meses (año*12 + mes) y no sumando
 * al campo del mes, porque sumar directamente produce "2026-13" al
 * pasar de diciembre. Es tolerante a offsets negativos.
 *
 * Vive acá y no en js/utils/fechas.js porque: (a) es una función
 * pura que entra por parámetro, como el resto del núcleo, y (b) la
 * generación de cuotas la usa para ubicar cada cuota en su mes, así
 * que comparte la regla "todo cálculo nuevo va al núcleo".
 *
 * @param {string} mesInicio "YYYY-MM"
 * @param {number} offset Meses a desplazar (puede ser negativo)
 * @returns {string} "YYYY-MM"
 */
export function mesDesplazado(mesInicio, offset) {
    const [year, month] = String(mesInicio).split('-').map(Number);
    const totalMeses = year * 12 + (month - 1) + offset;
    const y = Math.floor(totalMeses / 12);
    // Módulo positivo: con offsets negativos el % de JS da negativo.
    const m = ((totalMeses % 12) + 12) % 12 + 1;
    return `${y}-${String(m).padStart(2, '0')}`;
}

/* ---------- Ingresos ---------- */

/**
 * Calcula el neto de ingresos de una lista ya extraída del mes.
 *
 * El básico es POR TRABAJO, no global. Con dos o más trabajos
 * cargados en el mismo mes, tomar "el básico" global haría que un
 * porcentaje del trabajo B se calculara sobre el sueldo del
 * trabajo A. Cada ingreso en modo 'porcentaje' usa el básico del
 * trabajo al que pertenece (campo `trabajo`); si su trabajo no
 * tiene básico cargado, el porcentaje vale 0, nunca NaN.
 *
 * Si un mismo trabajo tuviera más de un ingreso 'Basico', TODOS
 * suman a `rem` —es la semántica histórica y evita perder plata
 * cargada— y el ÚLTIMO es el que se usa como base de los
 * porcentajes. En la práctica no hay más de uno por trabajo,
 * porque guardarIngreso borra el básico previo del mismo trabajo
 * antes de agregar.
 *
 * 'Bolsillo' es dinero que entra al bolsillo y suma al neto, así
 * que se acumula junto a 'Basico' y 'Remunerativo' en vez de abrir
 * un cuarto cubo que el recibo no muestra.
 *
 * @param {Array} ingresos Lista de ingresos del período
 * @returns {{rem:number, norem:number, ded:number, neto:number}}
 */
export function calcularNetoDesde(ingresos) {
    const lista = Array.isArray(ingresos) ? ingresos : [];

    // Un básico por trabajo. La clave es el trabajo normalizado:
    // los ingresos sin campo `trabajo` caen todos bajo la clave ''
    // (un solo trabajo implícito), que es el caso histórico.
    const basicosPorTrabajo = new Map();
    for (const ing of lista) {
        if (ing && ing.tipo === 'Basico') {
            basicosPorTrabajo.set(normalizarTexto(ing.trabajo), aNumero(ing.valor));
        }
    }

    let rem = 0;
    let norem = 0;
    let ded = 0;
    for (const ing of lista) {
        if (!ing) continue;
        // Un ingreso en porcentaje se calcula sobre el básico de SU
        // trabajo; si no hay básico para ese trabajo, el porcentaje
        // vale 0 en lugar de NaN.
        const basico = basicosPorTrabajo.get(normalizarTexto(ing.trabajo)) || 0;
        const valorCalculado = ing.modo === 'porcentaje'
            ? (basico * aNumero(ing.valor)) / 100
            : aNumero(ing.valor);

        if (ing.tipo === 'Basico' || ing.tipo === 'Remunerativo' || ing.tipo === 'Bolsillo') rem += valorCalculado;
        else if (ing.tipo === 'NoRemunerativo') norem += valorCalculado;
        else if (ing.tipo === 'Deduccion') ded += valorCalculado;
    }

    return { rem, norem, ded, neto: rem + norem - ded };
}

/**
 * Calcula el valor CALCULADO de un ingreso individual (para mostrarlo).
 * Replica exactamente la regla de calcularNetoDesde.
 * @param {Object} ingreso Ingreso del mes
 * @param {Map<string,number>} basicosPorTrabajo Mapa de básicos por trabajo
 * @returns {number}
 */
export function valorCalculadoIngreso(ingreso, basicosPorTrabajo) {
    if (!ingreso) return 0;
    const mapa = basicosPorTrabajo instanceof Map ? basicosPorTrabajo : new Map();
    const basico = mapa.get(normalizarTexto(ingreso.trabajo)) || 0;
    const valor = ingreso.modo === 'porcentaje'
        ? (basico * aNumero(ingreso.valor)) / 100
        : aNumero(ingreso.valor);
    return valor;
}

/**
 * Devuelve un mapa con valores calculados para todos los ingresos.
 * Para calcular porcentaje usa el último básico encontrado por trabajo (misma regla).
 * @param {Array} ingresos Lista de ingresos
 * @returns {Map<string,number>} Mapa por id
 */
export function mapaValoresIngreso(ingresos) {
    const lista = Array.isArray(ingresos) ? ingresos : [];
    const basicosPorTrabajo = new Map();
    for (const ing of lista) {
        if (ing && ing.id !== undefined && ing.tipo === 'Basico') {
            basicosPorTrabajo.set(normalizarTexto(ing.trabajo), aNumero(ing.valor));
        }
    }
    const mapa = new Map();
    for (const ing of lista) {
        if (ing && ing.id !== undefined) {
            mapa.set(ing.id, valorCalculadoIngreso(ing, basicosPorTrabajo));
        }
    }
    return mapa;
}

/* ---------- Gastos ---------- */

/**
 * Calcula el desglose de gastos de una lista ya extraída del mes.
 *
 * `total` suma TODOS los gastos, tengan o no categoría
 * reconocida. Antes se armaba como fijos+unicos+cuotas, lo que
 * dejaba afuera del total los gastos sin categoría o con una
 * categoría desconocida: el total mostraba menos que el detalle
 * que selista abajo, y que la suma del filtro y del
 * comprobante. Un gasto sin categoría sigue siendo un gasto que
 * hay que pagar.
 *
 * Los gastos desestimados (`desestimado === true`) NO se cuentan
 * en ningún total. Quedan visibles en la lista pero no afectan
 * los cálculos: ni fijos, ni únicos, ni cuotas, ni total, ni
 * pagado, ni pendientes. Esto permite marcar gastos que no se
 * quieren considerar temporalmente sin borrarlos.
 *
 * @param {Array} gastos Lista de gastos del período
 * @returns {{fijos:number, unicos:number, cuotas:number, total:number, pagado:number, pendientes:number}}
 */
export function calcularGastosDesde(gastos) {
    const lista = Array.isArray(gastos) ? gastos : [];

    let fijos = 0;
    let unicos = 0;
    let cuotas = 0;
    let total = 0;
    let pagado = 0;
    let pendientes = 0;

    for (const gasto of lista) {
        if (!gasto) continue;
        // Los gastos desestimados no cuentan en absoluto:
        // quedan visibles pero no afectan ningún total.
        if (gasto && gasto.desestimado) continue;
        const monto = aNumero(gasto.monto);
        const categoria = normalizarCategoria(gasto.categoria);

        if (categoria === 'fijos') fijos += monto;
        else if (categoria === 'unicos') unicos += monto;
        else if (categoria === 'cuotas') cuotas += monto;

        total += monto;
        if (gasto && gasto.pasado) {
            // Gasto pasado al mes siguiente: no se cuenta como pendiente ni como pagado en este mes
        } else if (esPagado(gasto)) {
            pagado += monto;
        } else {
            pendientes += monto;
        }
    }

    return { fijos, unicos, cuotas, total, pagado, pendientes };
}

/* ---------- Pasivos ---------- */

/**
 * Suma la deuda de cuotas impagas que coincidan con una palabra
 * clave, sobre todos los meses cargados, incluyendo el desglose
 * ordenado cronológicamente por mes.
 *
 * Permite excluir puntualmente IDs de gastos sin modificar los
 * registros originales en `gastosPorMes`.
 *
 * @param {Object} gastosPorMes Mapa { 'YYYY-MM': Array<Gasto> }
 * @param {string} keyword Palabra clave de la regla de pasivo
 * @param {Array<string|number>} [excluidos=[]] IDs de gastos a omitir del consolidado
 * @returns {{
 *   totalDeuda: number,
 *   cuotasRestantes: number,
 *   detallePorMes: Array<{
 *     mes: string,
 *     subtotal: number,
 *     cantidad: number,
 *     items: Array<{ id: *, concepto: string, monto: number }>
 *   }>
 * }}
 */
export function calcularPasivoDesde(gastosPorMes, keyword, excluidos = []) {
    const clave = normalizarTexto(keyword);
    const meses = gastosPorMes && typeof gastosPorMes === 'object' ? gastosPorMes : {};
    const excluidosSet = new Set(
        Array.isArray(excluidos)
            ? excluidos
                .filter(id => (typeof id === 'string' || typeof id === 'number') && String(id) !== '')
                .map(id => String(id))
            : []
    );

    let totalDeuda = 0;
    let cuotasRestantes = 0;
    const detallePorMes = [];

    const mesesOrdenados = Object.keys(meses).sort((a, b) => a.localeCompare(b));

    for (const mesKey of mesesOrdenados) {
        const lista = Array.isArray(meses[mesKey]) ? meses[mesKey] : [];
        const items = [];
        let subtotal = 0;

        for (const gasto of lista) {
            if (!gasto) continue;
            if (normalizarCategoria(gasto.categoria) !== 'cuotas') continue;
            const concepto = normalizarTexto(gasto.concepto);
            if (clave && !concepto.includes(clave)) continue;
            if (esPagado(gasto)) continue;
            if ((typeof gasto.id === 'string' || typeof gasto.id === 'number') && String(gasto.id) !== '' && excluidosSet.has(String(gasto.id))) continue;

            const monto = aNumero(gasto.monto);
            subtotal += monto;
            totalDeuda += monto;
            cuotasRestantes++;
            items.push({
                id: gasto.id,
                concepto: gasto.concepto || '',
                monto
            });
        }

        if (items.length > 0) {
            detallePorMes.push({
                mes: mesKey,
                subtotal,
                cantidad: items.length,
                items
            });
        }
    }

    return { totalDeuda, cuotasRestantes, detallePorMes };
}

const PATRONES_SUFIJO_CUOTA = [
    /\s*\(\s*cuota\s+\d+\s*(?:\/|de)\s*\d+\s*\)\s*$/i,
    /\s*\(\s*\d+\s*\/\s*\d+\s*\)\s*$/i,
    /\s+cuota\s+\d+\s*(?:\/|de)\s*\d+\s*$/i,
    /(?:\s+-\s*|\s+)\d{1,2}\s*\/\s*\d{1,2}\s*$/i
];

/**
 * Extrae el nombre base de un concepto de cuota eliminando sufijos
 * numéricos habituales como "(Cuota 2/6)", "(2/6)", "cuota 2 de 6" o "- 2/6".
 *
 * @param {*} concepto
 * @returns {string}
 */
export function extraerNombreBaseCuota(concepto) {
    if (typeof concepto !== 'string') return '';
    const original = concepto.trim();
    if (!original) return '';

    let limpio = original;
    for (const patron of PATRONES_SUFIJO_CUOTA) {
        limpio = limpio.replace(patron, '').trim();
    }

    const colapsado = limpio.replace(/\s+/g, ' ').trim();
    return colapsado || original.replace(/\s+/g, ' ').trim();
}

const STOPWORDS_ENTIDAD = new Set([
    'cuota', 'cuotas', 'compra', 'compras', 'pago', 'pagos', 'plan',
    'deuda', 'deudas', 'el', 'la', 'los', 'las', 'de', 'del', 'un', 'una'
]);

/**
 * Extrae el primer token significativo de entidad/persona de un concepto,
 * ignorando separadores, tokens cortos (< 2) y palabras vacías.
 *
 * @param {string} nombre
 * @returns {string} Token normalizado o '' si no hay ninguno válido
 */
export function extraerTokenEntidad(nombre) {
    if (typeof nombre !== 'string') return '';
    const partes = nombre.trim().split(/[\s\-:/]+/);
    for (const parte of partes) {
        const norm = normalizarTexto(parte);
        if (norm.length < 2) continue;
        if (STOPWORDS_ENTIDAD.has(norm)) continue;
        return norm;
    }
    return '';
}

/**
 * Detecta automáticamente deudas de cuotas pendientes agrupadas por `grupoId`
 * (con respaldo por nombre base normalizado) y, en una segunda pasada, fusiona
 * múltiples planes que comparten la misma entidad/persona salvo que figuren en
 * `prefs.separados`. Excluye cuotas pagadas y cuotas ya cubiertas por reglas
 * manuales de `db.pasivos`.
 *
 * @param {Object<string, Array>} gastosPorMes
 * @param {Array<{keyword?:string, excluidos?:Array}>} [reglasManuales=[]]
 * @param {{confirmados?: Array<string>, ocultos?: Array<string>, separados?: Array<string>}} [prefs={}]
 * @returns {Array<{
 *   clave: string,
 *   origen: 'auto',
 *   nombre: string,
 *   tipoAgrupacion?: 'entidad',
 *   estado: 'nueva'|'confirmada'|'oculta',
 *   calculo: { totalDeuda: number, cuotasRestantes: number, detallePorMes: Array }
 * }>}
 */
export function detectarDeudasAutomaticas(gastosPorMes, reglasManuales = [], prefs = {}) {
    const meses = gastosPorMes && typeof gastosPorMes === 'object' ? gastosPorMes : {};
    const reglas = Array.isArray(reglasManuales) ? reglasManuales : [];

    const reglasPreparadas = reglas
        .map((regla) => {
            if (!regla || typeof regla !== 'object') return null;
            const claveKw = normalizarTexto(regla.keyword);
            if (!claveKw) return null;
            const excluidosSet = new Set(
                Array.isArray(regla.excluidos)
                    ? regla.excluidos
                        .filter(id => (typeof id === 'string' || typeof id === 'number') && String(id) !== '')
                        .map(id => String(id))
                    : []
            );
            return { claveKw, excluidosSet };
        })
        .filter(Boolean);

    const confirmadosSet = new Set(
        Array.isArray(prefs?.confirmados)
            ? prefs.confirmados.filter(c => typeof c === 'string' && c.trim() !== '').map(c => c.trim())
            : []
    );
    const ocultosSet = new Set(
        Array.isArray(prefs?.ocultos)
            ? prefs.ocultos.filter(c => typeof c === 'string' && c.trim() !== '').map(c => c.trim())
            : []
    );
    const separadosSet = new Set(
        Array.isArray(prefs?.separados)
            ? prefs.separados.filter(c => typeof c === 'string' && c.trim() !== '').map(c => c.trim())
            : []
    );

    const grupos = new Map();
    const mesesOrdenados = Object.keys(meses).sort((a, b) => a.localeCompare(b));

    for (const mesKey of mesesOrdenados) {
        const lista = Array.isArray(meses[mesKey]) ? meses[mesKey] : [];

        for (const g of lista) {
            if (!g) continue;
            if (normalizarCategoria(g.categoria) !== 'cuotas') continue;
            if (esPagado(g)) continue;

            const conceptoNorm = normalizarTexto(g.concepto);
            const gastoIdStr = (typeof g.id === 'string' || typeof g.id === 'number') && String(g.id) !== ''
                ? String(g.id)
                : null;

            const cubiertoPorManual = reglasPreparadas.some((r) => {
                if (!conceptoNorm.includes(r.claveKw)) return false;
                if (gastoIdStr !== null && r.excluidosSet.has(gastoIdStr)) return false;
                return true;
            });
            if (cubiertoPorManual) continue;

            const base = extraerNombreBaseCuota(g.concepto);
            const tieneGrupoId = (typeof g.grupoId === 'string' || typeof g.grupoId === 'number')
                && String(g.grupoId).trim() !== '';
            const clave = tieneGrupoId
                ? `grupo:${String(g.grupoId).trim()}`
                : `concepto:${normalizarTexto(base) || 'sin-concepto'}`;

            let grupo = grupos.get(clave);
            if (!grupo) {
                const nombreInicial = base || (typeof g.concepto === 'string' && g.concepto.trim()) || 'Deuda sin nombre';
                grupo = {
                    clave,
                    nombre: nombreInicial,
                    totalDeuda: 0,
                    cuotasRestantes: 0,
                    mesesMap: new Map()
                };
                grupos.set(clave, grupo);
            } else if (!grupo.nombre || grupo.nombre === 'Deuda sin nombre') {
                const candidato = base || (typeof g.concepto === 'string' ? g.concepto.trim() : '');
                if (candidato) grupo.nombre = candidato;
            }

            const monto = aNumero(g.monto);
            grupo.totalDeuda += monto;
            grupo.cuotasRestantes += 1;

            let mesDetalle = grupo.mesesMap.get(mesKey);
            if (!mesDetalle) {
                mesDetalle = {
                    mes: mesKey,
                    subtotal: 0,
                    cantidad: 0,
                    items: []
                };
                grupo.mesesMap.set(mesKey, mesDetalle);
            }
            mesDetalle.subtotal += monto;
            mesDetalle.cantidad += 1;
            mesDetalle.items.push({
                id: g.id,
                concepto: g.concepto || '',
                monto
            });
        }
    }

    // Pasada 2: agrupar múltiples planes que comparten entidad/persona
    const porEntidad = new Map();
    for (const grupo of grupos.values()) {
        const tokenNorm = extraerTokenEntidad(grupo.nombre);
        if (!tokenNorm) continue;
        let lista = porEntidad.get(tokenNorm);
        if (!lista) {
            lista = [];
            porEntidad.set(tokenNorm, lista);
        }
        lista.push(grupo);
    }

    for (const [tokenNorm, lista] of porEntidad.entries()) {
        const claveEntidad = `entidad:${tokenNorm}`;
        if (lista.length < 2 || separadosSet.has(claveEntidad)) continue;

        const nombreCapitalizado = tokenNorm.charAt(0).toUpperCase() + tokenNorm.slice(1);
        const mesesFusion = new Map();
        let totalDeuda = 0;
        let cuotasRestantes = 0;

        for (const g of lista) {
            grupos.delete(g.clave);
            totalDeuda += g.totalDeuda;
            cuotasRestantes += g.cuotasRestantes;

            for (const [mesKey, mesDet] of g.mesesMap.entries()) {
                let destino = mesesFusion.get(mesKey);
                if (!destino) {
                    destino = {
                        mes: mesKey,
                        subtotal: 0,
                        cantidad: 0,
                        items: []
                    };
                    mesesFusion.set(mesKey, destino);
                }
                destino.subtotal += mesDet.subtotal;
                destino.cantidad += mesDet.cantidad;
                destino.items.push(...mesDet.items);
            }
        }

        const mesesOrdenadosFusion = new Map(
            Array.from(mesesFusion.entries()).sort((a, b) => a[0].localeCompare(b[0]))
        );

        grupos.set(claveEntidad, {
            clave: claveEntidad,
            tipoAgrupacion: 'entidad',
            nombre: nombreCapitalizado,
            totalDeuda,
            cuotasRestantes,
            mesesMap: mesesOrdenadosFusion
        });
    }

    const resultado = [];
    for (const grupo of grupos.values()) {
        const estado = ocultosSet.has(grupo.clave)
            ? 'oculta'
            : (confirmadosSet.has(grupo.clave) ? 'confirmada' : 'nueva');
        resultado.push({
            clave: grupo.clave,
            origen: 'auto',
            nombre: grupo.nombre,
            ...(grupo.tipoAgrupacion ? { tipoAgrupacion: grupo.tipoAgrupacion } : {}),
            estado,
            calculo: {
                totalDeuda: grupo.totalDeuda,
                cuotasRestantes: grupo.cuotasRestantes,
                detallePorMes: Array.from(grupo.mesesMap.values())
            }
        });
    }

    resultado.sort((a, b) => {
        if (b.calculo.totalDeuda !== a.calculo.totalDeuda) {
            return b.calculo.totalDeuda - a.calculo.totalDeuda;
        }
        return a.nombre.localeCompare(b.nombre);
    });

    return resultado;
}

/* ---------- Gastos Compartidos (flujo de caja) ---------- */

/**
 * Calcula el impacto neto en caja del mes debido a gastos compartidos:
 * - Si yo pagué un gasto compartido, adelanté (montoTotal - miParte) => sale de mi caja (-).
 * - Si recibí una liquidación (paraId === 'yo') => entra a mi caja (+).
 * - Si pagué una liquidación (deId === 'yo') => sale de mi caja (-).
 *
 * `impactoCajaMes = cobrosMes - pagosLiquidacionMes - adelantosMes`
 *
 * @param {Object} compartidos { contactos, grupos, movimientos }
 * @param {string} mes "YYYY-MM"
 * @returns {{
 *   adelantosMes: number,
 *   cobrosMes: number,
 *   pagosLiquidacionMes: number,
 *   miParteMes: number,
 *   impactoCajaMes: number
 * }}
 */
export function calcularFlujoCompartidosDesde(compartidos, mes) {
    const movimientos = Array.isArray(compartidos?.movimientos) ? compartidos.movimientos : [];
    const mesObjetivo = typeof mes === 'string' ? mes.trim() : '';
    const ID_YO = 'yo';

    let adelantosC = 0;
    let cobrosC = 0;
    let pagosLiqC = 0;
    let miParteC = 0;

    for (const mov of movimientos) {
        if (!mov || typeof mov !== 'object') continue;
        const mesMov = typeof mov.mes === 'string' && /^\d{4}-\d{2}$/.test(mov.mes.trim())
            ? mov.mes.trim()
            : (typeof mov.fecha === 'string' && /^\d{4}-\d{2}/.test(mov.fecha.trim()) ? mov.fecha.trim().slice(0, 7) : '');
        if (mesObjetivo && mesMov !== mesObjetivo) continue;

        if (mov.tipo === 'liquidacion') {
            const montoC = Math.max(0, Math.round(aNumero(mov.monto ?? mov.montoTotal) * 100));
            if (mov.paraId === ID_YO) cobrosC += montoC;
            if (mov.deId === ID_YO) pagosLiqC += montoC;
            continue;
        }

        const montoTotalC = Math.max(0, Math.round(aNumero(mov.montoTotal ?? mov.monto) * 100));
        let miParteMovC = 0;
        if (Array.isArray(mov.partes)) {
            const pYo = mov.partes.find((p) => p && (p.participanteId === ID_YO || p.id === ID_YO));
            if (pYo) miParteMovC = Math.max(0, Math.round(aNumero(pYo.monto) * 100));
        } else if (mov.partes && typeof mov.partes === 'object') {
            miParteMovC = Math.max(0, Math.round(aNumero(mov.partes[ID_YO]) * 100));
        }

        miParteC += miParteMovC;
        if ((mov.pagadorId || ID_YO) === ID_YO) {
            const adelantoC = Math.max(0, montoTotalC - miParteMovC);
            adelantosC += adelantoC;
        }
    }

    const impactoC = cobrosC - pagosLiqC - adelantosC;
    const aPesos = (c) => (c === 0 ? 0 : Math.round(c) / 100);

    return {
        adelantosMes: aPesos(adelantosC),
        cobrosMes: aPesos(cobrosC),
        pagosLiquidacionMes: aPesos(pagosLiqC),
        miParteMes: aPesos(miParteC),
        impactoCajaMes: aPesos(impactoC)
    };
}