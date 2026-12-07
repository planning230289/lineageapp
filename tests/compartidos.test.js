import { describe, it, expect } from 'vitest';
import {
    ID_YO,
    calcularReparto,
    calcularSaldosGrupo,
    simplificarDeudas,
    calcularResumenPersonalCompartidos,
    construirGastoPersonalDesdeCompartido,
    generarTextoLiquidacionWhatsApp
} from '../js/compartidos/nucleo.js';
import { calcularFlujoCompartidosDesde } from '../js/calculos/nucleo.js';

describe('calcularReparto', () => {
    it('reparte de forma equitativa distribuyendo centavos residuales deterministamente', () => {
        const res = calcularReparto({
            montoTotal: 100,
            modo: 'equitativa',
            participantes: [ID_YO, 'c1', 'c2'],
            pagadorId: ID_YO
        });

        expect(res.valido).toBe(true);
        expect(res.porParticipante[ID_YO]).toBe(33.34);
        expect(res.porParticipante.c1).toBe(33.33);
        expect(res.porParticipante.c2).toBe(33.33);
        const suma = Object.values(res.porParticipante).reduce((a, b) => a + b, 0);
        expect(Math.round(suma * 100)).toBe(10000);
    });

    it('reparte en modo parcial sólo entre los participantes incluidos', () => {
        const res = calcularReparto({
            montoTotal: 300,
            modo: 'parcial',
            participantes: [
                { id: ID_YO, incluido: true },
                { id: 'c1', incluido: false },
                { id: 'c2', incluido: true }
            ]
        });

        expect(res.valido).toBe(true);
        expect(res.porParticipante[ID_YO]).toBe(150);
        expect(res.porParticipante.c1).toBe(0);
        expect(res.porParticipante.c2).toBe(150);
    });

    it('valida montos exactos contra el montoTotal', () => {
        const ok = calcularReparto({
            montoTotal: 1000,
            modo: 'exactos',
            participantes: [
                { id: ID_YO, monto: 400 },
                { id: 'c1', monto: 600 }
            ]
        });
        expect(ok.valido).toBe(true);

        const mal = calcularReparto({
            montoTotal: 1000,
            modo: 'exactos',
            participantes: [
                { id: ID_YO, monto: 400 },
                { id: 'c1', monto: 500 }
            ]
        });
        expect(mal.valido).toBe(false);
        expect(mal.error).toBeTruthy();
    });

    it('reparte por porcentajes usando mayores restos y valida que sumen 100%', () => {
        const res = calcularReparto({
            montoTotal: 100,
            modo: 'porcentajes',
            participantes: [
                { id: ID_YO, porcentaje: 50 },
                { id: 'c1', porcentaje: 25 },
                { id: 'c2', porcentaje: 25 }
            ]
        });
        expect(res.valido).toBe(true);
        expect(res.porParticipante).toEqual({ [ID_YO]: 50, c1: 25, c2: 25 });

        const invalido = calcularReparto({
            montoTotal: 100,
            modo: 'porcentajes',
            participantes: [
                { id: ID_YO, porcentaje: 50 },
                { id: 'c1', porcentaje: 30 }
            ]
        });
        expect(invalido.valido).toBe(false);
    });
});

describe('calcularSaldosGrupo y simplificarDeudas', () => {
    it('calcula saldos netos, aplica liquidaciones y minimiza transferencias', () => {
        const movimientos = [
            {
                id: 'm1',
                tipo: 'gasto',
                pagadorId: ID_YO,
                montoTotal: 3000,
                partes: { [ID_YO]: 1000, c1: 1000, c2: 1000 }
            },
            {
                id: 'm2',
                tipo: 'liquidacion',
                deId: 'c1',
                paraId: ID_YO,
                monto: 400
            }
        ];

        const saldos = calcularSaldosGrupo(movimientos, [ID_YO, 'c1', 'c2']);
        expect(saldos[ID_YO]).toBe(1600);
        expect(saldos.c1).toBe(-600);
        expect(saldos.c2).toBe(-1000);

        const transferencias = simplificarDeudas(saldos);
        expect(transferencias).toEqual([
            { deId: 'c2', paraId: ID_YO, monto: 1000 },
            { deId: 'c1', paraId: ID_YO, monto: 600 }
        ]);
    });
});

describe('calcularResumenPersonalCompartidos y construirGastoPersonalDesdeCompartido', () => {
    it('calcula resumen consolidado global y del mes', () => {
        const compartidos = {
            grupos: [{ id: 'g1', nombre: 'Viaje', participanteIds: [ID_YO, 'c1'] }],
            movimientos: [
                {
                    id: 'm1',
                    tipo: 'gasto',
                    grupoId: 'g1',
                    pagadorId: ID_YO,
                    montoTotal: 2000,
                    partes: { [ID_YO]: 1000, c1: 1000 },
                    fecha: '2026-12-05',
                    mes: '2026-12'
                }
            ]
        };

        const resumen = calcularResumenPersonalCompartidos(compartidos, '2026-12');
        expect(resumen.saldoNetoGlobal).toBe(1000);
        expect(resumen.teDebenTotal).toBe(1000);
        expect(resumen.debesTotal).toBe(0);
        expect(resumen.totalPagadoPorMiMes).toBe(2000);
        expect(resumen.miParteGastosMes).toBe(1000);
    });

    it('construye gasto personal vinculado con origenCompartidoId', () => {
        const gastoYo = construirGastoPersonalDesdeCompartido({
            id: 'm1',
            tipo: 'gasto',
            descripcion: 'Asado',
            pagadorId: ID_YO,
            partes: { [ID_YO]: 5000, c1: 5000 },
            fecha: '2026-12-05'
        }, 'Amigos');

        expect(gastoYo).toEqual({
            concepto: 'Asado (Amigos)',
            categoria: 'Unicos',
            monto: 5000,
            pagado: true,
            origenCompartidoId: 'm1',
            fecha: '2026-12-05'
        });

        const sinParte = construirGastoPersonalDesdeCompartido({
            id: 'm2',
            tipo: 'gasto',
            descripcion: 'Otro',
            pagadorId: 'c1',
            partes: { c1: 1000 }
        }, 'Amigos');
        expect(sinParte).toBeNull();
    });
});

describe('generarTextoLiquidacionWhatsApp', () => {
    it('formatea las transferencias pendientes y el caso saldado', () => {
        const texto = generarTextoLiquidacionWhatsApp({
            grupo: { nombre: 'Depto' },
            transferencias: [{ deId: 'c1', paraId: ID_YO, monto: 1500 }],
            contactosPorId: { c1: { nombre: 'Juan' } },
            formatARS: (v) => `$ ${v.toFixed(2)}`
        });
        expect(texto).toContain('Depto');
        expect(texto).toContain('Juan → Yo: $ 1500.00');

        const saldado = generarTextoLiquidacionWhatsApp({
            grupo: { nombre: 'Depto' },
            transferencias: []
        });
        expect(saldado).toContain('saldadas');
    });
});

describe('calcularFlujoCompartidosDesde', () => {
    it('calcula adelantos, cobros y pagos de liquidación del mes', () => {
        const compartidos = {
            movimientos: [
                {
                    id: 'm1',
                    tipo: 'gasto',
                    pagadorId: ID_YO,
                    montoTotal: 10000,
                    partes: { [ID_YO]: 4000, c1: 6000 },
                    mes: '2026-12'
                },
                {
                    id: 'm2',
                    tipo: 'liquidacion',
                    deId: 'c1',
                    paraId: ID_YO,
                    monto: 2500,
                    mes: '2026-12'
                },
                {
                    id: 'm3',
                    tipo: 'liquidacion',
                    deId: ID_YO,
                    paraId: 'c2',
                    monto: 1000,
                    mes: '2026-12'
                },
                {
                    id: 'm4',
                    tipo: 'gasto',
                    pagadorId: ID_YO,
                    montoTotal: 5000,
                    partes: { [ID_YO]: 2500, c1: 2500 },
                    mes: '2026-11'
                }
            ]
        };

        const flujo = calcularFlujoCompartidosDesde(compartidos, '2026-12');
        expect(flujo.adelantosMes).toBe(6000);
        expect(flujo.cobrosMes).toBe(2500);
        expect(flujo.pagosLiquidacionMes).toBe(1000);
        expect(flujo.miParteMes).toBe(4000);
        expect(flujo.impactoCajaMes).toBe(2500 - 1000 - 6000); // -4500
    });
});
