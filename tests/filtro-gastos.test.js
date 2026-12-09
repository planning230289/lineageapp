import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as acorn from 'acorn';
import { esPagado, normalizarCategoria } from '../js/calculos/nucleo.js';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FUENTE_APP = path.join(RAIZ, 'js', 'app.js');
const FUENTE = readFileSync(FUENTE_APP, 'utf8');
const AST = acorn.parse(FUENTE, { ecmaVersion: 'latest', sourceType: 'module' });

function extraerFuncion(nombre, tipo = 'declarada') {
    let encontrada = null;
    const visitar = (nodo) => {
        if (!nodo || typeof nodo !== 'object') return;
        const esDeclarada = nodo.type === 'FunctionDeclaration' && nodo.id?.name === nombre;
        const esExportada = nodo.type === 'ExportNamedDeclaration'
            && nodo.declaration?.type === 'FunctionDeclaration'
            && nodo.declaration.id?.name === nombre;

        if (esDeclarada && tipo === 'declarada' && !encontrada) encontrada = nodo;
        if (esExportada && tipo === 'exportada' && !encontrada) encontrada = nodo.declaration;

        for (const clave of Object.keys(nodo)) {
            const valor = nodo[clave];
            if (Array.isArray(valor)) valor.forEach(visitar);
            else if (valor && typeof valor === 'object' && valor.type) visitar(valor);
        }
    };

    visitar(AST);
    if (!encontrada) throw new Error(`No se encontró la función "${nombre}" (${tipo}) en js/app.js`);
    return FUENTE.slice(encontrada.start, encontrada.end);
}

function crearEntornoFiltro(gastosMes = [], textoInput = '') {
    const gastosExpandidos = { fijos: false, unicos: false, cuotas: false };
    const db = { gastos: { '2026-12': gastosMes } };
    const input = { value: textoInput, focus: vi.fn() };
    const documentMock = {
        getElementById: (id) => (id === 'filtro-gastos' ? input : null)
    };
    const renderizarTodo = vi.fn();

    const codigo = `
        'use strict';
        let gastosExpandidos = _gastosExpandidos;
        let filtroEstadoGastos = 'todos';
        ${extraerFuncion('textoFiltroGastos', 'declarada')}
        ${extraerFuncion('gastosQueCoincidenFiltro', 'declarada')}
        ${extraerFuncion('ordenarGastosParaVista', 'declarada')}
        ${extraerFuncion('toggleFiltroEstadoGastos', 'exportada').replace(/^export\s+/, '')}
        ${extraerFuncion('limpiarFiltroGastos', 'exportada').replace(/^export\s+/, '')}
        return {
            gastosQueCoincidenFiltro,
            ordenarGastosParaVista,
            toggleFiltroEstadoGastos,
            limpiarFiltroGastos,
            getEstado: () => filtroEstadoGastos,
            getExpandidos: () => ({ ...gastosExpandidos })
        };
    `;

    const factory = new Function(
        'esPagado',
        'normalizarCategoria',
        '_gastosExpandidos',
        'db',
        'obtenerMesActual',
        'document',
        'renderizarTodo',
        codigo
    );

    const api = factory(
        esPagado,
        normalizarCategoria,
        gastosExpandidos,
        db,
        () => '2026-12',
        documentMock,
        renderizarTodo
    );

    return { ...api, input, renderizarTodo };
}

const MUESTRA_GASTOS = [
    { id: '1', concepto: 'Alquiler', categoria: 'Fijos', monto: 500000, pagado: false },
    { id: '2', concepto: 'Internet', categoria: 'Fijos', monto: 30000, pagado: true },
    { id: '3', concepto: 'Supermercado', categoria: 'Únicos', monto: 80000, pagado: false },
    { id: '4', concepto: 'Seguro Pasado', categoria: 'Fijos', monto: 20000, pagado: false, pasado: true },
    { id: '5', concepto: 'Suscripción Desestimada', categoria: 'Únicos', monto: 10000, pagado: false, desestimado: true },
    { id: '6', concepto: 'Cuota TV', categoria: 'Cuotas', monto: 45000, pagado: true }
];

describe('filtro por estado y texto en gastos', () => {
    it('devuelve todos los gastos cuando filtroEstado es "todos"', () => {
        const { gastosQueCoincidenFiltro } = crearEntornoFiltro();
        const res = gastosQueCoincidenFiltro(MUESTRA_GASTOS, '', 'todos');
        expect(res.map(g => g.id)).toEqual(['1', '2', '3', '4', '5', '6']);
    });

    it('filtra solo pendientes activos excluyendo pagados, pasados y desestimados', () => {
        const { gastosQueCoincidenFiltro } = crearEntornoFiltro();
        const res = gastosQueCoincidenFiltro(MUESTRA_GASTOS, '', 'pendientes');
        expect(res.map(g => g.id)).toEqual(['1', '3']);
    });

    it('filtra solo pagados activos excluyendo pendientes, pasados y desestimados', () => {
        const { gastosQueCoincidenFiltro } = crearEntornoFiltro();
        const res = gastosQueCoincidenFiltro(MUESTRA_GASTOS, '', 'pagados');
        expect(res.map(g => g.id)).toEqual(['2', '6']);
    });

    it('combina filtroEstado con filtroTexto', () => {
        const { gastosQueCoincidenFiltro, ordenarGastosParaVista } = crearEntornoFiltro();
        expect(gastosQueCoincidenFiltro(MUESTRA_GASTOS, 'super', 'pendientes').map(g => g.id)).toEqual(['3']);
        expect(gastosQueCoincidenFiltro(MUESTRA_GASTOS, 'internet', 'pendientes')).toEqual([]);
        expect(ordenarGastosParaVista(MUESTRA_GASTOS, 'cuota', 'pagados').map(g => g.id)).toEqual(['6']);
    });

    it('toggleFiltroEstadoGastos alterna estado, auto-expande categorías coincidentes y limpia con limpiarFiltroGastos', () => {
        const env = crearEntornoFiltro(MUESTRA_GASTOS, '');

        env.toggleFiltroEstadoGastos('pendientes');
        expect(env.getEstado()).toBe('pendientes');
        expect(env.getExpandidos()).toEqual({ fijos: true, unicos: true, cuotas: false });
        expect(env.renderizarTodo).toHaveBeenCalledTimes(1);

        env.toggleFiltroEstadoGastos('pendientes');
        expect(env.getEstado()).toBe('todos');
        expect(env.renderizarTodo).toHaveBeenCalledTimes(2);

        env.toggleFiltroEstadoGastos('pagados');
        expect(env.getEstado()).toBe('pagados');
        expect(env.getExpandidos()).toEqual({ fijos: true, unicos: true, cuotas: true });

        env.input.value = 'internet';
        env.limpiarFiltroGastos();
        expect(env.getEstado()).toBe('todos');
        expect(env.input.value).toBe('');
        expect(env.input.focus).toHaveBeenCalledTimes(1);
    });
});
