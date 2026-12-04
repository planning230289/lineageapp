import { describe, it, expect, vi, afterEach } from 'vitest';
import { generarHtmlExcelGastos, descargarExcelGastos } from '../js/utils/gastos-excel.js';
import { formatARS } from '../js/utils/formato.js';

describe('generarHtmlExcelGastos', () => {
    it('incluye fila explícita cuando la lista de gastos está vacía', () => {
        const html = generarHtmlExcelGastos({ mes: '2026-12', gastos: [] });
        expect(html).toContain('No hay gastos para exportar.');
        expect(html).toContain('Gastos del Mes 2026-12');
    });

    it('mapea categorías, estados y calcula totales correctamente al pie', () => {
        const gastos = [
            { id: 1, concepto: 'Alquiler', categoria: 'fijos', monto: 100000, pagado: true, fechaCreacion: '2026-12-01' },
            { id: 2, concepto: 'Supermercado', categoria: 'unicos', monto: 25000, pagado: false },
            { id: 3, concepto: 'Notebook', categoria: 'cuotas', monto: 50000, pagado: false, desestimado: true },
            { id: 4, concepto: 'Seguro', categoria: 'fijos', monto: 15000, pagado: false, pasado: true, pasadoAMes: '2027-01' },
            { id: 5, concepto: 'Otro pasado', categoria: 'unicos', monto: 5000, pagado: false, pasado: true }
        ];

        const html = generarHtmlExcelGastos({ mes: '2026-12', gastos });

        expect(html).toContain('<td>Fijos</td>');
        expect(html).toContain('<td>Únicos</td>');
        expect(html).toContain('<td>Cuotas</td>');
        expect(html).toContain('<td>Pagado</td>');
        expect(html).toContain('<td>Pendiente</td>');
        expect(html).toContain('<td>Desestimado</td>');
        expect(html).toContain('<td>Pasado -&gt; 2027-01</td>');
        expect(html).toContain('<td>Pasado</td>');
        expect(html).toContain('<td>01/12/2026</td>');

        // Totales según calcularGastosDesde:
        // pagado = 100000, pendientes = 25000, total = 100000 + 25000 + 15000 + 5000 = 145000 (desestimado no suma)
        expect(html).toContain(`Total Pagado (2026-12)</td><td class="num">${formatARS(100000)}</td>`);
        expect(html).toContain(`Total Pendiente (2026-12)</td><td class="num">${formatARS(25000)}</td>`);
        expect(html).toContain(`Total General (2026-12)</td><td class="num">${formatARS(145000)}</td>`);
    });

    it('incluye el filtro aplicado en el título y en el resumen', () => {
        const gastos = [
            { id: 1, concepto: 'Internet Fibra', categoria: 'fijos', monto: 30000, pagado: true }
        ];
        const html = generarHtmlExcelGastos({ mes: '2026-12', gastos, filtro: 'Internet' });

        expect(html).toContain('Gastos del Mes 2026-12 (Filtro: Internet)');
        expect(html).toContain('Total General (2026-12 | Filtro: Internet)');
    });

    it('sanitiza XSS y formula injection en mes, filtro y celdas', () => {
        const gastos = [
            { id: 1, concepto: '<script>alert(1)</script>', categoria: 'fijos', monto: 100, pagado: false },
            { id: 2, concepto: '=CMD("calc")', categoria: 'unicos', monto: 200, pagado: false },
            { id: 3, concepto: '+1+1', categoria: 'cuotas', monto: 300, pagado: false },
            { id: 4, concepto: '@SUM(A1:A2)', categoria: 'fijos', monto: 400, pagado: false },
            { id: 5, concepto: '-100', categoria: 'unicos', monto: 500, pagado: false },
            { id: 6, concepto: '\tTAB', categoria: 'cuotas', monto: 600, pagado: false }
        ];

        const html = generarHtmlExcelGastos({
            mes: '2026-12<img src=x>',
            gastos,
            filtro: '=MALICIOSO'
        });

        expect(html).not.toContain('<script>');
        expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
        expect(html).toContain('&lt;img src=x&gt;');
        expect(html).toContain('&#39;=CMD(&quot;calc&quot;)');
        expect(html).toContain('&#39;+1+1');
        expect(html).toContain('&#39;@SUM(A1:A2)');
        expect(html).toContain('&#39;-100');
        expect(html).toContain('&#39;\tTAB');
        expect(html).toContain('&#39;=MALICIOSO');
    });

    it('maneja casos borde: gastos null, elementos nulos, monto inválido/negativo, concepto vacío y filtro con espacios/caracteres especiales', () => {
        const htmlNull = generarHtmlExcelGastos({ mes: '2026-12', gastos: null, filtro: '   ' });
        expect(htmlNull).toContain('No hay gastos para exportar.');
        expect(htmlNull).toContain('Gastos del Mes 2026-12</h2>');

        const htmlBorde = generarHtmlExcelGastos({
            mes: '2026-12',
            gastos: [
                null,
                undefined,
                { id: 1, concepto: '', categoria: 'desconocida', monto: 'no-num', pagado: false },
                { id: 2, concepto: 'Nota crédito', categoria: 'unicos', monto: -500, pagado: true }
            ],
            filtro: '  café & té <2026>  '
        });

        expect(htmlBorde).toContain('Gastos del Mes 2026-12 (Filtro: café &amp; té &lt;2026&gt;)');
        expect(htmlBorde).toContain('<td>desconocida</td><td></td>');
        expect(htmlBorde).toContain(formatARS(0));
        expect(htmlBorde).toContain(formatARS(-500));
    });
});

describe('descargarExcelGastos', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('devuelve false si no hay entorno DOM disponible', () => {
        expect(descargarExcelGastos({ mes: '2026-12', gastos: [] })).toBe(false);
    });

    it('genera un Blob UTF-8 con BOM y dispara la descarga cuando hay DOM', () => {
        const clickMock = vi.fn();
        const appendChildMock = vi.fn();
        const removeChildMock = vi.fn();
        const createObjectURLMock = vi.fn(() => 'blob:mock-url');
        const revokeObjectURLMock = vi.fn();
        const enlaceMock = { href: '', download: '', click: clickMock };

        class BlobMock {
            constructor(parts, options) {
                this.parts = parts;
                this.options = options;
            }
        }

        vi.stubGlobal('Blob', BlobMock);
        vi.stubGlobal('URL', {
            createObjectURL: createObjectURLMock,
            revokeObjectURL: revokeObjectURLMock
        });
        vi.stubGlobal('document', {
            createElement: vi.fn(() => enlaceMock),
            body: {
                appendChild: appendChildMock,
                removeChild: removeChildMock
            }
        });

        const ok = descargarExcelGastos(
            { mes: '2026-12', gastos: [{ id: 1, concepto: 'Luz', categoria: 'fijos', monto: 5000, pagado: true }] },
            'gastos-2026-12.xls'
        );

        expect(ok).toBe(true);
        expect(createObjectURLMock).toHaveBeenCalledTimes(1);
        const blobArg = createObjectURLMock.mock.calls[0][0];
        expect(blobArg.parts[0].startsWith('\uFEFF')).toBe(true);
        expect(blobArg.options).toEqual({ type: 'application/vnd.ms-excel;charset=utf-8' });
        expect(enlaceMock.download).toBe('gastos-2026-12.xls');
        expect(clickMock).toHaveBeenCalledTimes(1);
        expect(revokeObjectURLMock).toHaveBeenCalledWith('blob:mock-url');
    });
});
