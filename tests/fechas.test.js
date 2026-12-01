import { describe, it, expect } from 'vitest';
import {
    generarMesesFuturos,
    generarMesesEntre,
    obtenerNombreMes,
    obtenerMesSiguiente,
    obtenerMesAnterior,
    formatearFechaCorta,
    obtenerFechaCreacionGasto
} from '../js/utils/fechas.js';

describe('generarMesesFuturos', () => {
    it('debe generar meses futuros correctamente', () => {
        const meses = generarMesesFuturos('2026-01', 3);
        expect(meses).toEqual(['2026-02', '2026-03', '2026-04']);
    });

    it('debe manejar cambio de año', () => {
        const meses = generarMesesFuturos('2026-11', 3);
        expect(meses).toEqual(['2026-12', '2027-01', '2027-02']);
    });

    it('debe generar 24 meses correctamente', () => {
        const meses = generarMesesFuturos('2026-01', 24);
        expect(meses.length).toBe(24);
        expect(meses[0]).toBe('2026-02');
        expect(meses[23]).toBe('2028-01');
    });
});

describe('generarMesesEntre', () => {
    it('debe generar meses entre dos fechas', () => {
        const meses = generarMesesEntre('2026-01', '2026-03');
        expect(meses).toEqual(['2026-01', '2026-02', '2026-03']);
    });

    it('debe manejar cambio de año', () => {
        const meses = generarMesesEntre('2026-11', '2027-02');
        expect(meses).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
    });
});

describe('obtenerNombreMes', () => {
    it('debe retornar nombre largo por defecto', () => {
        expect(obtenerNombreMes(1)).toBe('Enero');
        expect(obtenerNombreMes(12)).toBe('Diciembre');
    });

    it('debe retornar nombre corto cuando se solicita', () => {
        expect(obtenerNombreMes(1, true)).toBe('Ene');
        expect(obtenerNombreMes(12, true)).toBe('Dic');
    });
});

describe('obtenerMesSiguiente', () => {
    it('debe retornar el mes siguiente', () => {
        expect(obtenerMesSiguiente('2026-01')).toBe('2026-02');
        expect(obtenerMesSiguiente('2026-12')).toBe('2027-01');
    });
});

describe('obtenerMesAnterior', () => {
    it('debe retornar el mes anterior', () => {
        expect(obtenerMesAnterior('2026-02')).toBe('2026-01');
        expect(obtenerMesAnterior('2026-01')).toBe('2025-12');
    });
});

describe('formatearFechaCorta', () => {
    it('formatea fechas válidas como DD/MM/YYYY', () => {
        expect(formatearFechaCorta('2026-12-01T15:30:00.000Z')).toBe('01/12/2026');
        expect(formatearFechaCorta('2026-03-05')).toBe('05/03/2026');
        expect(formatearFechaCorta(new Date(2026, 0, 9))).toBe('09/01/2026');
    });

    it('devuelve cadena vacía ante valores nulos, vacíos o inválidos', () => {
        expect(formatearFechaCorta(null)).toBe('');
        expect(formatearFechaCorta(undefined)).toBe('');
        expect(formatearFechaCorta('')).toBe('');
        expect(formatearFechaCorta('   ')).toBe('');
        expect(formatearFechaCorta('no-es-fecha')).toBe('');
        expect(formatearFechaCorta(NaN)).toBe('');
    });
});

describe('obtenerFechaCreacionGasto', () => {
    it('prioriza fechaCreacion cuando es válida', () => {
        const ts = Date.parse('2026-12-01T12:00:00.000Z');
        expect(obtenerFechaCreacionGasto({
            id: '1700000000000-abc',
            fechaCreacion: '2026-12-01T12:00:00.000Z'
        })).toBe(ts);
    });

    it('extrae timestamp desde id string nuevo ("timestamp-random") cuando no hay fechaCreacion', () => {
        expect(obtenerFechaCreacionGasto({ id: '1761000000000-a1b2c3d4' })).toBe(1761000000000);
    });

    it('extrae timestamp desde id number legacy (Date.now() + Math.random())', () => {
        expect(obtenerFechaCreacionGasto({ id: 1761000000000.1234 })).toBe(1761000000000);
    });

    it('devuelve null ante IDs que no son timestamp válido o entradas nulas', () => {
        expect(obtenerFechaCreacionGasto(null)).toBeNull();
        expect(obtenerFechaCreacionGasto({ id: 'gasto-1700000000000-abc123' })).toBeNull();
        expect(obtenerFechaCreacionGasto({ id: 'g-1' })).toBeNull();
        expect(obtenerFechaCreacionGasto({ id: 12345 })).toBeNull();
    });
});
