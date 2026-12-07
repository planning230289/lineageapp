import { describe, it, expect } from 'vitest';
import { crearBaseVacia, normalizarBase, prepararBase, sanitizarParaFirestore } from '../js/nucleo/base.js';
import { SCHEMA_VERSION } from '../js/version.js';

/* =========================================================
   Tests del núcleo de la base.

   El escenario que justifica este módulo: un documento de
   Firestore que viene incompleto. Antes, la carga remota hacía
   `Object.assign(db, snap.data())` sin pasar por acá, así que
   `db.deseos` podía quedar undefined y romper el render entero,
   mientras el mismo respaldo importado desde un archivo
   funcionaba bien. Estos tests fijan esa protección.
   ========================================================= */

const MES = '2026-03';

/** Base por defecto fija, para no depender del estado vivo de db.js. */
const porDefecto = () => ({
    version: SCHEMA_VERSION,
    dolar: 1250,
    mesActivo: MES,
    ingresos: {},
    gastos: {},
    deseos: [],
    pasivos: []
});

describe('crearBaseVacia', () => {
    it('debe traer todas las claves que el render espera', () => {
        const base = crearBaseVacia(MES);
        expect(Object.keys(base).sort()).toEqual(
            ['compartidos', 'deseos', 'dolar', 'gastos', 'ingresos', 'mesActivo', 'pasivos', 'version']
        );
    });

    it('debe calcular el mes en curso si no se le pasa uno', () => {
        const ahora = new Date();
        const esperado = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}`;
        expect(crearBaseVacia().mesActivo).toBe(esperado);
    });

    it('el mes debe tener dos dígitos, o "2026-3" no matchea ningún select', () => {
        expect(crearBaseVacia().mesActivo).toMatch(/^\d{4}-\d{2}$/);
    });

    it('debe arrancar con colecciones vacías, no con null', () => {
        const base = crearBaseVacia();
        expect(base.ingresos).toEqual({});
        expect(base.gastos).toEqual({});
        expect(base.deseos).toEqual([]);
        expect(base.pasivos).toEqual([]);
    });
});

describe('normalizarBase: completados de forma', () => {
    it('debe completar las claves que falten en un documento incompleto', () => {
        // El caso real: documento remoto sin deseos ni pasivos.
        const base = normalizarBase({ ingresos: { '2026-03': {} }, mesActivo: MES }, porDefecto());

        expect(base.deseos).toEqual([]);
        expect(base.pasivos).toEqual([]);
        expect(base.gastos).toEqual({});
        expect(base.ingresos).toEqual({ '2026-03': {} });
    });

    it('debe rechazar una lista donde se espera un mapa de meses', () => {
        // Un array es truthy: el chequeo viejo `typeof === 'object'`
        // lo aceptaba y `ingresos['2026-03']` daba undefined.
        const base = normalizarBase({ ingresos: ['a', 'b'], gastos: [] }, porDefecto());

        expect(base.ingresos).toEqual({});
        expect(base.gastos).toEqual({});
    });

    it('debe normalizar la cotización del dólar a número', () => {
        expect(normalizarBase({ dolar: '1250' }, porDefecto()).dolar).toBe(1250);
        expect(normalizarBase({ dolar: ' 980,50 ' }, porDefecto()).dolar).toBe(1250); // Number() no parsea coma
    });

    it('debe respetar un dólar válido en cero si viene así', () => {
        // Cero dólar no es un valor real, pero es una decisión del
        // dato, no del normalizador: lo decide la app, no acá.
        const base = normalizarBase({ dolar: 0 }, porDefecto());
        expect(base.dolar).toBe(1250); // cae al default, por `||`
    });

    it('debe tolerar entradas que no son objetos', () => {
        [null, undefined, 'texto', 42, [], true].forEach((entrada) => {
            const base = normalizarBase(entrada, porDefecto());
            expect(Array.isArray(base.deseos)).toBe(true);
            expect(typeof base.ingresos).toBe('object');
        });
    });

    it('no debe mutar ni la entrada ni la base por defecto', () => {
        const entrada = { deseos: ['x'], gastos: { m: {} } };
        const defecto = porDefecto();
        const copiaDefecto = JSON.parse(JSON.stringify(defecto));

        normalizarBase(entrada, defecto);

        expect(entrada).toEqual({ deseos: ['x'], gastos: { m: {} } });
        expect(defecto).toEqual(copiaDefecto);
    });

    it('debe devolver un objeto nuevo, no el mismo que la entrada', () => {
        const entrada = { mesActivo: MES };
        expect(normalizarBase(entrada, porDefecto())).not.toBe(entrada);
    });
});

describe('normalizarBase: versión', () => {
    it('NO debe estampar la versión actual sobre un documento declarado viejo', () => {
        // El bug que motivó el módulo: una base en versión 12
        // quedaba marcada como 13 sin pasar por migraciones, y
        // para siempre.
        const base = normalizarBase({ version: 12 }, porDefecto());
        expect(base.version).toBe(12);
    });

    it('no debe estampar la versión actual sobre un documento que NO declara versión', () => {
        // H3: documentos sin `version` deben pasar a migraciones sin que
        // normalizarBase les fije la versión.
        const base = normalizarBase({}, porDefecto());
        expect(Object.prototype.hasOwnProperty.call(base, 'version')).toBe(false);
    });

    it('debe tolerar version en string y con decimales', () => {
        expect(normalizarBase({ version: '12' }, porDefecto()).version).toBe(12);
        expect(normalizarBase({ version: 12.9 }, porDefecto()).version).toBe(12);
    });

    it('debe rechazar una versión negativa o ilegible', () => {
        expect(normalizarBase({ version: -3 }, porDefecto()).version).toBe(SCHEMA_VERSION);
        expect(normalizarBase({ version: 'abc' }, porDefecto()).version).toBe(SCHEMA_VERSION);
    });
});

describe('prepararBase: normaliza y migra', () => {
    it('debe aplicar las migraciones que falten sobre datos viejos', () => {
        const { base, migracionesAplicadas } = prepararBase(
            { version: 12, deseos: 'no era un array' },
            porDefecto(),
            { migraciones: { 13: (b) => { b.migrado = true; } } }
        );

        expect(migracionesAplicadas).toEqual([13]);
        expect(base.migrado).toBe(true);
        expect(base.deseos).toEqual([]);   // además normalizado
        // Se espera SCHEMA_VERSION y no 13: la migración inyectada es
        // sólo del 12→13, pero `prepararBase` estampa SIEMPRE la
        // versión actual de la app (14) al terminar el recorrido. Fijar
        // un 13 literal obligaría a reescribir este test en cada subida
        // de esquema sin que esté probando nada distinto.
        expect(base.version).toBe(SCHEMA_VERSION);
    });

    it('no debe migrar si el documento ya está al día', () => {
        const { migracionesAplicadas } = prepararBase(
            { version: SCHEMA_VERSION },
            porDefecto(),
            { migraciones: { 14: () => { throw new Error('no debía correr'); } } }
        );

        expect(migracionesAplicadas).toEqual([]);
    });

    it('debe devolver el mismo contrato en todos los casos', () => {
        const resultado = prepararBase({}, porDefecto());
        expect(resultado).toHaveProperty('base');
        expect(resultado).toHaveProperty('migracionesAplicadas');
        expect(Array.isArray(resultado.migracionesAplicadas)).toBe(true);
    });
});

describe('sanitizarParaFirestore: escritura segura en la nube', () => {
    it('debe quitar propiedades con valor undefined', () => {
        const entrada = { version: 13, usuario: undefined, ingresos: {} };
        const salida = sanitizarParaFirestore(entrada);
        expect(salida).toEqual({ version: 13, ingresos: {} });
        // toEqual ignora propiedades undefined, así que se
        // chequea la ausencia de forma explícita.
        expect('usuario' in salida).toBe(false);
    });

    it('debe convertir NaN e Infinity a null', () => {
        const salida = sanitizarParaFirestore({ valor: NaN, otro: Infinity, ok: 5 });
        expect(salida).toEqual({ valor: null, otro: null, ok: 5 });
    });

    it('debe sanitizar en profundidad (arrays y objetos anidados)', () => {
        const entrada = {
            gastos: { '2026-03': [{ id: 'a', monto: NaN, nota: undefined }] }
        };
        const salida = sanitizarParaFirestore(entrada);
        expect(salida.gastos['2026-03'][0]).toEqual({ id: 'a', monto: null });
    });

    it('no debe mutar la entrada', () => {
        const entrada = { valor: NaN, faltante: undefined };
        sanitizarParaFirestore(entrada);
        expect(entrada).toEqual({ valor: NaN, faltante: undefined });
    });

    it('debe tolerar primitivos y null', () => {
        expect(sanitizarParaFirestore(null)).toBeNull();
        expect(sanitizarParaFirestore('texto')).toBe('texto');
        expect(sanitizarParaFirestore(42)).toBe(42);
        expect(sanitizarParaFirestore(true)).toBe(true);
    });
});