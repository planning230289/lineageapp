import { describe, it, expect } from 'vitest';
import {
    extraerNombreBaseCuota,
    extraerTokenEntidad,
    detectarDeudasAutomaticas
} from '../js/calculos/nucleo.js';

describe('extraerNombreBaseCuota', () => {
    it('limpia sufijos habituales de cuotas manteniendo el nombre base', () => {
        expect(extraerNombreBaseCuota('Zapatillas Nike (Cuota 2/6)')).toBe('Zapatillas Nike');
        expect(extraerNombreBaseCuota('TV Smart (3 / 12)')).toBe('TV Smart');
        expect(extraerNombreBaseCuota('Préstamo Banco cuota 4 de 10')).toBe('Préstamo Banco');
        expect(extraerNombreBaseCuota('Seguro Auto - 1/3')).toBe('Seguro Auto');
        expect(extraerNombreBaseCuota('Heladera 5/6')).toBe('Heladera');
    });

    it('colapsa espacios múltiples internos y maneja casos borde', () => {
        expect(extraerNombreBaseCuota('  Notebook   Lenovo   (Cuota 1 de 6)  ')).toBe('Notebook Lenovo');
        expect(extraerNombreBaseCuota(null)).toBe('');
        expect(extraerNombreBaseCuota(undefined)).toBe('');
        expect(extraerNombreBaseCuota(123)).toBe('');
        expect(extraerNombreBaseCuota('   ')).toBe('');
        expect(extraerNombreBaseCuota('Cuota sin numero')).toBe('Cuota sin numero');
    });
});

describe('detectarDeudasAutomaticas', () => {
    it('agrupa por grupoId con prioridad y por concepto base como respaldo', () => {
        const gastosPorMes = {
            '2026-05': [
                { id: 'g2', categoria: 'cuotas', concepto: 'TV Smart (2/6)', monto: 50000, pagado: false, grupoId: 'plan-tv' },
                { id: 'z2', categoria: 'cuotas', concepto: 'Zapatillas (Cuota 2/3)', monto: 20000, pagado: false },
                { id: 'p1', categoria: 'cuotas', concepto: 'Ya Pagada (1/3)', monto: 99999, pagado: true },
                { id: 'f1', categoria: 'fijos', concepto: 'Alquiler', monto: 300000, pagado: false }
            ],
            '2026-04': [
                { id: 'g1', categoria: 'cuotas', concepto: 'TV Smart (1/6)', monto: 50000, pagado: false, grupoId: 'plan-tv' },
                { id: 'z1', categoria: 'cuotas', concepto: 'Zapatillas (Cuota 1/3)', monto: 20000, pagado: false }
            ]
        };

        const res = detectarDeudasAutomaticas(gastosPorMes, [], {});
        expect(res).toHaveLength(2);

        // Ordenado por totalDeuda descendente: TV Smart (100000) luego Zapatillas (40000)
        expect(res[0].clave).toBe('grupo:plan-tv');
        expect(res[0].origen).toBe('auto');
        expect(res[0].nombre).toBe('TV Smart');
        expect(res[0].estado).toBe('nueva');
        expect(res[0].calculo.totalDeuda).toBe(100000);
        expect(res[0].calculo.cuotasRestantes).toBe(2);
        expect(res[0].calculo.detallePorMes.map(d => d.mes)).toEqual(['2026-04', '2026-05']);

        expect(res[1].clave).toBe('concepto:zapatillas');
        expect(res[1].nombre).toBe('Zapatillas');
        expect(res[1].calculo.totalDeuda).toBe(40000);
        expect(res[1].calculo.cuotasRestantes).toBe(2);
    });

    it('evita duplicados cuando una regla manual cubre la cuota salvo que esté excluida', () => {
        const gastosPorMes = {
            '2026-04': [
                { id: 'c1', categoria: 'cuotas', concepto: 'Zapatillas Running (1/3)', monto: 15000, pagado: false },
                { id: 'c2', categoria: 'cuotas', concepto: 'Zapatillas Urbanas (1/3)', monto: 12000, pagado: false },
                { id: 'c3', categoria: 'cuotas', concepto: 'Auriculares (1/2)', monto: 10000, pagado: false }
            ]
        };
        const reglasManuales = [
            { id: 'r1', nombre: 'Zapas', keyword: 'zapatillas', excluidos: ['c2'] }
        ];

        const res = detectarDeudasAutomaticas(gastosPorMes, reglasManuales, {});
        const claves = res.map(d => d.clave);
        expect(claves).not.toContain('concepto:zapatillas running');
        expect(claves).toContain('concepto:zapatillas urbanas');
        expect(claves).toContain('concepto:auriculares');
    });

    it('asigna estados nueva, confirmada y oculta según prefs', () => {
        const gastosPorMes = {
            '2026-04': [
                { id: 'a1', categoria: 'cuotas', concepto: 'Deuda A (1/2)', monto: 30000, pagado: false },
                { id: 'b1', categoria: 'cuotas', concepto: 'Deuda B (1/2)', monto: 20000, pagado: false },
                { id: 'c1', categoria: 'cuotas', concepto: 'Deuda C (1/2)', monto: 10000, pagado: false }
            ]
        };
        const prefs = {
            confirmados: ['concepto:deuda b'],
            ocultos: ['concepto:deuda c']
        };

        const res = detectarDeudasAutomaticas(gastosPorMes, [], prefs);
        const porClave = new Map(res.map(d => [d.clave, d.estado]));
        expect(porClave.get('concepto:deuda a')).toBe('nueva');
        expect(porClave.get('concepto:deuda b')).toBe('confirmada');
        expect(porClave.get('concepto:deuda c')).toBe('oculta');
    });

    it('maneja casos borde: gastosPorMes nulo/vacío, grupoId numérico vs string, prefs corruptas y caracteres especiales', () => {
        expect(detectarDeudasAutomaticas(null)).toEqual([]);
        expect(detectarDeudasAutomaticas(undefined)).toEqual([]);
        expect(detectarDeudasAutomaticas({})).toEqual([]);
        expect(detectarDeudasAutomaticas([])).toEqual([]);

        const gastosPorMes = {
            '2026-04': [
                { id: 1, categoria: 'cuotas', concepto: 'Plan Num (1/2)', monto: 10000, pagado: false, grupoId: 42 },
                { id: 2, categoria: 'cuotas', concepto: 'Plan Num (2/2)', monto: 10000, pagado: false, grupoId: '42' },
                { id: 3, categoria: 'cuotas', concepto: "Zapatillas 'Nike' & <Pro> (1/3)", monto: 15000, pagado: false },
                { id: 4, categoria: 'cuotas', concepto: '   ', monto: 5000, pagado: false },
                { id: 5, categoria: 'cuotas', concepto: 'Pagada (1/1)', monto: 9000, pagado: true }
            ]
        };

        const prefsCorruptas = {
            confirmados: [123, null, '  ', "concepto:zapatillas 'nike' & <pro>", 'grupo:42'],
            ocultos: 'invalido'
        };

        const res = detectarDeudasAutomaticas(gastosPorMes, null, prefsCorruptas);
        expect(res).toHaveLength(3);

        const porClave = new Map(res.map(d => [d.clave, d]));
        expect(porClave.get('grupo:42')?.calculo.cuotasRestantes).toBe(2);
        expect(porClave.get('grupo:42')?.calculo.totalDeuda).toBe(20000);
        expect(porClave.get('grupo:42')?.estado).toBe('confirmada');

        const especial = porClave.get("concepto:zapatillas 'nike' & <pro>");
        expect(especial?.nombre).toBe("Zapatillas 'Nike' & <Pro>");
        expect(especial?.estado).toBe('confirmada');

        const sinNombre = porClave.get('concepto:sin-concepto');
        expect(sinNombre?.nombre).toBe('Deuda sin nombre');
        expect(sinNombre?.estado).toBe('nueva');
    });

    it('prioriza estado oculta si una clave figura en confirmados y ocultos simultáneamente', () => {
        const gastosPorMes = {
            '2026-04': [
                { id: 'x1', categoria: 'cuotas', concepto: 'Seguro (1/2)', monto: 12000, pagado: false }
            ]
        };
        const res = detectarDeudasAutomaticas(gastosPorMes, [], {
            confirmados: ['concepto:seguro'],
            ocultos: ['concepto:seguro']
        });
        expect(res).toHaveLength(1);
        expect(res[0].estado).toBe('oculta');
    });

    it('agrupa automáticamente por entidad/persona ("Piccus", "Yon") en múltiples compras con grupoId distintos', () => {
        const gastosPorMes = {
            '2026-05': [
                { id: 'p2', categoria: 'cuotas', concepto: 'Piccus - Zapatillas (2/3)', monto: 20000, pagado: false, grupoId: 'plan-piccus-1' },
                { id: 'p3', categoria: 'cuotas', concepto: 'Piccus Camperas (1/2)', monto: 30000, pagado: false, grupoId: 'plan-piccus-2' },
                { id: 'y2', categoria: 'cuotas', concepto: 'Yon Prestamo (2/2)', monto: 15000, pagado: false, grupoId: 'plan-yon-1' }
            ],
            '2026-04': [
                { id: 'p1', categoria: 'cuotas', concepto: 'Piccus - Zapatillas (1/3)', monto: 20000, pagado: false, grupoId: 'plan-piccus-1' },
                { id: 'y1', categoria: 'cuotas', concepto: 'Yon: Celular (1/3)', monto: 25000, pagado: false, grupoId: 'plan-yon-2' }
            ]
        };

        const res = detectarDeudasAutomaticas(gastosPorMes, [], {});
        expect(res).toHaveLength(2);

        const porClave = new Map(res.map(d => [d.clave, d]));
        const piccus = porClave.get('entidad:piccus');
        expect(piccus).toBeDefined();
        expect(piccus.tipoAgrupacion).toBe('entidad');
        expect(piccus.nombre).toBe('Piccus');
        expect(piccus.calculo.totalDeuda).toBe(70000);
        expect(piccus.calculo.cuotasRestantes).toBe(3);
        expect(piccus.calculo.detallePorMes.map(m => m.mes)).toEqual(['2026-04', '2026-05']);

        const yon = porClave.get('entidad:yon');
        expect(yon).toBeDefined();
        expect(yon.tipoAgrupacion).toBe('entidad');
        expect(yon.nombre).toBe('Yon');
        expect(yon.calculo.totalDeuda).toBe(40000);
        expect(yon.calculo.cuotasRestantes).toBe(2);
        expect(yon.calculo.detallePorMes.map(m => m.mes)).toEqual(['2026-04', '2026-05']);
    });

    it('respeta STOPWORDS_ENTIDAD y no fusiona por palabras genéricas como "Compra" o "Deuda"', () => {
        expect(extraerTokenEntidad('Compra Supermercado')).toBe('supermercado');
        expect(extraerTokenEntidad('Deuda de la tarjeta')).toBe('tarjeta');
        expect(extraerTokenEntidad('Cuota del plan')).toBe('');

        const gastosPorMes = {
            '2026-04': [
                { id: 'c1', categoria: 'cuotas', concepto: 'Compra Heladera (1/3)', monto: 40000, pagado: false, grupoId: 'g-1' },
                { id: 'c2', categoria: 'cuotas', concepto: 'Compra Lavarropas (1/3)', monto: 30000, pagado: false, grupoId: 'g-2' },
                { id: 'd1', categoria: 'cuotas', concepto: 'Deuda Banco (1/2)', monto: 20000, pagado: false, grupoId: 'g-3' },
                { id: 'd2', categoria: 'cuotas', concepto: 'Deuda Seguro (1/2)', monto: 10000, pagado: false, grupoId: 'g-4' }
            ]
        };

        const res = detectarDeudasAutomaticas(gastosPorMes, [], {});
        expect(res).toHaveLength(4);
        expect(res.every(d => d.tipoAgrupacion === undefined)).toBe(true);
        expect(res.map(d => d.clave)).not.toContain('entidad:compra');
        expect(res.map(d => d.clave)).not.toContain('entidad:deuda');
    });

    it('respeta prefs.separados manteniendo las compras separadas cuando la entidad fue separada', () => {
        const gastosPorMes = {
            '2026-04': [
                { id: 'p1', categoria: 'cuotas', concepto: 'Piccus Zapatillas (1/3)', monto: 20000, pagado: false, grupoId: 'plan-piccus-1' },
                { id: 'p2', categoria: 'cuotas', concepto: 'Piccus Camperas (1/2)', monto: 30000, pagado: false, grupoId: 'plan-piccus-2' }
            ]
        };

        const res = detectarDeudasAutomaticas(gastosPorMes, [], {
            separados: ['entidad:piccus']
        });
        expect(res).toHaveLength(2);
        expect(res.map(d => d.clave).sort()).toEqual(['grupo:plan-piccus-1', 'grupo:plan-piccus-2']);
        expect(res.every(d => d.tipoAgrupacion === undefined)).toBe(true);
    });
});
