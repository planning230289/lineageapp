import { describe, it, expect, vi, afterEach } from 'vitest';
import { generarXlsxGastos, descargarExcelGastos } from '../js/utils/gastos-excel.js';

/**
 * Extrae todas las entradas (nombre -> contenido UTF-8) de un ZIP STORE.
 * @param {Uint8Array} bytes
 * @returns {Record<string, string>}
 */
function leerEntradasZipStore(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const decoder = new TextDecoder('utf-8');
    const entradas = {};
    let offset = 0;

    while (offset + 30 <= bytes.length) {
        const sig = view.getUint32(offset, true);
        if (sig !== 0x04034B50) break;

        const metodo = view.getUint16(offset + 8, true);
        expect(metodo).toBe(0);

        const compSize = view.getUint32(offset + 18, true);
        const nameLen = view.getUint16(offset + 26, true);
        const extraLen = view.getUint16(offset + 28, true);

        const nameStart = offset + 30;
        const dataStart = nameStart + nameLen + extraLen;
        const nombre = decoder.decode(bytes.subarray(nameStart, nameStart + nameLen));
        const contenido = decoder.decode(bytes.subarray(dataStart, dataStart + compSize));

        entradas[nombre] = contenido;
        offset = dataStart + compSize;
    }

    return entradas;
}

describe('generarXlsxGastos', () => {
    it('retorna Uint8Array con firma ZIP PK\\x03\\x04, EOCD PK\\x05\\x06 y las 6 entradas OOXML', () => {
        const bytes = generarXlsxGastos({ mes: '2026-12', gastos: [] });

        expect(bytes).toBeInstanceOf(Uint8Array);
        expect(bytes[0]).toBe(0x50);
        expect(bytes[1]).toBe(0x4B);
        expect(bytes[2]).toBe(0x03);
        expect(bytes[3]).toBe(0x04);

        const eocdOffset = bytes.length - 22;
        expect(bytes[eocdOffset]).toBe(0x50);
        expect(bytes[eocdOffset + 1]).toBe(0x4B);
        expect(bytes[eocdOffset + 2]).toBe(0x05);
        expect(bytes[eocdOffset + 3]).toBe(0x06);

        const entradas = leerEntradasZipStore(bytes);
        expect(Object.keys(entradas)).toEqual([
            '[Content_Types].xml',
            '_rels/.rels',
            'xl/workbook.xml',
            'xl/_rels/workbook.xml.rels',
            'xl/styles.xml',
            'xl/worksheets/sheet1.xml'
        ]);
        expect(entradas['xl/styles.xml']).toContain('&quot;$ &quot;#,##0.00');
    });

    it('incluye fila explícita y resumen de totales cuando la lista está vacía', () => {
        const bytes = generarXlsxGastos({ mes: '2026-12', gastos: [] });
        const { 'xl/worksheets/sheet1.xml': sheet } = leerEntradasZipStore(bytes);

        expect(sheet).toContain('Gastos del Mes 2026-12');
        expect(sheet).toContain('No hay gastos para exportar.');
        expect(sheet).toContain('Total Pagado (2026-12)');
        expect(sheet).toContain('Total Pendiente (2026-12)');
        expect(sheet).toContain('Total General (2026-12)');
        expect(sheet).toContain('<v>0</v>');
    });

    it('mapea categorías, estados, montos numéricos y calcula totales correctamente al pie', () => {
        const gastos = [
            { id: 1, concepto: 'Alquiler', categoria: 'fijos', monto: 100000, pagado: true, fechaCreacion: '2026-12-01' },
            { id: 2, concepto: 'Supermercado', categoria: 'unicos', monto: 25000, pagado: false },
            { id: 3, concepto: 'Notebook', categoria: 'cuotas', monto: 50000, pagado: false, desestimado: true },
            { id: 4, concepto: 'Seguro', categoria: 'fijos', monto: 15000, pagado: false, pasado: true, pasadoAMes: '2027-01' },
            { id: 5, concepto: 'Otro pasado', categoria: 'unicos', monto: 5000, pagado: false, pasado: true }
        ];

        const bytes = generarXlsxGastos({ mes: '2026-12', gastos });
        const { 'xl/worksheets/sheet1.xml': sheet } = leerEntradasZipStore(bytes);

        expect(sheet).toContain('<t xml:space="preserve">Fijos</t>');
        expect(sheet).toContain('<t xml:space="preserve">Únicos</t>');
        expect(sheet).toContain('<t xml:space="preserve">Cuotas</t>');
        expect(sheet).toContain('<t xml:space="preserve">Pagado</t>');
        expect(sheet).toContain('<t xml:space="preserve">Pendiente</t>');
        expect(sheet).toContain('<t xml:space="preserve">Desestimado</t>');
        expect(sheet).toContain('<t xml:space="preserve">Pasado -&gt; 2027-01</t>');
        expect(sheet).toContain('<t xml:space="preserve">Pasado</t>');
        expect(sheet).toContain('<t xml:space="preserve">01/12/2026</t>');

        expect(sheet).toContain('t="n"><v>100000</v>');
        expect(sheet).toContain('t="n"><v>25000</v>');
        expect(sheet).toContain('t="n"><v>50000</v>');
        expect(sheet).toContain('t="n"><v>15000</v>');
        expect(sheet).toContain('t="n"><v>5000</v>');

        // Totales según calcularGastosDesde:
        // pagado = 100000, pendientes = 25000, total = 145000 (desestimado no suma)
        expect(sheet).toContain('Total Pagado (2026-12)');
        expect(sheet).toContain('Total Pendiente (2026-12)');
        expect(sheet).toContain('Total General (2026-12)');
        expect(sheet).toContain('<v>145000</v>');
    });

    it('agrupa y ordena los gastos en bloques (1. Fijos -> 2. Únicos -> 3. Cuotas) con subtotales excluyendo desestimados', () => {
        const gastos = [
            { id: 1, concepto: 'Cuota Notebook', categoria: 'cuotas', monto: 40000, pagado: true },
            { id: 2, concepto: 'Cuota Desestimada', categoria: 'cuotas', monto: 99999, pagado: false, desestimado: true },
            { id: 3, concepto: 'Regalo', categoria: 'unicos', monto: 12000, pagado: false },
            { id: 4, concepto: 'Alquiler', categoria: 'fijos', monto: 100000, pagado: true },
            { id: 5, concepto: 'Expensas', categoria: 'fijos', monto: 25000, pagado: false },
            { id: 6, concepto: 'Cuota Celular', categoria: 'cuotas', monto: 15000, pagado: false }
        ];

        const bytes = generarXlsxGastos({ mes: '2026-12', gastos });
        const { 'xl/worksheets/sheet1.xml': sheet } = leerEntradasZipStore(bytes);

        const posFijos = sheet.indexOf('1. Gastos Fijos');
        const posUnicos = sheet.indexOf('2. Gastos Únicos');
        const posCuotas = sheet.indexOf('3. Cuotas y Tarjetas');

        expect(posFijos).toBeGreaterThan(-1);
        expect(posUnicos).toBeGreaterThan(posFijos);
        expect(posCuotas).toBeGreaterThan(posUnicos);

        // Orden relativo preservado dentro de cada bloque
        expect(sheet.indexOf('Alquiler')).toBeLessThan(sheet.indexOf('Expensas'));
        expect(sheet.indexOf('Cuota Notebook')).toBeLessThan(sheet.indexOf('Cuota Celular'));

        // Subtotales por bloque (excluyendo desestimados)
        expect(sheet).toContain('Subtotal 1. Gastos Fijos');
        expect(sheet).toContain('Subtotal 2. Gastos Únicos');
        expect(sheet).toContain('Subtotal 3. Cuotas y Tarjetas');

        expect(sheet).toMatch(/Subtotal 1\. Gastos Fijos<\/t><\/is><\/c><c r="F\d+" s="3" t="n"><v>125000<\/v>/);
        expect(sheet).toMatch(/Subtotal 2\. Gastos Únicos<\/t><\/is><\/c><c r="F\d+" s="3" t="n"><v>12000<\/v>/);
        expect(sheet).toMatch(/Subtotal 3\. Cuotas y Tarjetas<\/t><\/is><\/c><c r="F\d+" s="3" t="n"><v>55000<\/v>/);

        // Total general: 125000 + 12000 + 55000 = 192000
        expect(sheet).toMatch(/Total General \(2026-12\)<\/t><\/is><\/c><c r="F\d+" s="3" t="n"><v>192000<\/v>/);
    });

    it('no renderiza bloques sin gastos', () => {
        const gastos = [
            { id: 1, concepto: 'Supermercado', categoria: 'unicos', monto: 18000, pagado: true }
        ];

        const bytes = generarXlsxGastos({ mes: '2026-12', gastos });
        const { 'xl/worksheets/sheet1.xml': sheet } = leerEntradasZipStore(bytes);

        expect(sheet).not.toContain('1. Gastos Fijos');
        expect(sheet).not.toContain('Subtotal 1. Gastos Fijos');
        expect(sheet).toContain('2. Gastos Únicos');
        expect(sheet).toContain('Subtotal 2. Gastos Únicos');
        expect(sheet).not.toContain('3. Cuotas y Tarjetas');
        expect(sheet).not.toContain('Subtotal 3. Cuotas y Tarjetas');
    });

    it('incluye el filtro aplicado en el título y en el resumen', () => {
        const gastos = [
            { id: 1, concepto: 'Internet Fibra', categoria: 'fijos', monto: 30000, pagado: true }
        ];
        const bytes = generarXlsxGastos({ mes: '2026-12', gastos, filtro: 'Internet' });
        const { 'xl/worksheets/sheet1.xml': sheet } = leerEntradasZipStore(bytes);

        expect(sheet).toContain('Gastos del Mes 2026-12 (Filtro: Internet)');
        expect(sheet).toContain('Total General (2026-12 | Filtro: Internet)');
    });

    it('sanitiza XML, remueve caracteres de control y previene Formula Injection', () => {
        const gastos = [
            { id: 1, concepto: '<script>alert(1)</script>', categoria: 'fijos', monto: 100, pagado: false },
            { id: 2, concepto: '=CMD("calc")', categoria: 'unicos', monto: 200, pagado: false },
            { id: 3, concepto: '+1+1', categoria: 'cuotas', monto: 300, pagado: false },
            { id: 4, concepto: '@SUM(A1:A2)', categoria: 'fijos', monto: 400, pagado: false },
            { id: 5, concepto: '-100', categoria: 'unicos', monto: 500, pagado: false },
            { id: 6, concepto: 'Texto\u0000con\u0007control\u001F', categoria: 'cuotas', monto: 600, pagado: false }
        ];

        const bytes = generarXlsxGastos({
            mes: '2026-12<img src=x>',
            gastos,
            filtro: '=MALICIOSO'
        });
        const { 'xl/worksheets/sheet1.xml': sheet } = leerEntradasZipStore(bytes);

        expect(sheet).not.toContain('<script>');
        expect(sheet).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
        expect(sheet).toContain('&lt;img src=x&gt;');
        expect(sheet).toContain('&apos;=CMD(&quot;calc&quot;)');
        expect(sheet).toContain('&apos;+1+1');
        expect(sheet).toContain('&apos;@SUM(A1:A2)');
        expect(sheet).toContain('&apos;-100');
        expect(sheet).toContain('&apos;=MALICIOSO');
        expect(sheet).toContain('Textoconcontrol');
        expect(sheet).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/);
    });

    it('maneja casos borde: gastos null, elementos nulos, monto inválido/negativo y nombre de hoja seguro', () => {
        const bytesNull = generarXlsxGastos({ mes: '2026/12:[*?]', gastos: null, filtro: '   ' });
        const entradasNull = leerEntradasZipStore(bytesNull);
        expect(entradasNull['xl/worksheets/sheet1.xml']).toContain('No hay gastos para exportar.');
        expect(entradasNull['xl/workbook.xml']).toContain('name="Gastos 202612"');

        const bytesBorde = generarXlsxGastos({
            mes: '2026-12',
            gastos: [
                null,
                undefined,
                { id: 1, concepto: '', categoria: 'desconocida', monto: 'no-num', pagado: false },
                { id: 2, concepto: 'Nota crédito', categoria: 'unicos', monto: -500, pagado: true }
            ],
            filtro: '  café & té <2026>  '
        });
        const { 'xl/worksheets/sheet1.xml': sheet } = leerEntradasZipStore(bytesBorde);

        expect(sheet).toContain('Gastos del Mes 2026-12 (Filtro: café &amp; té &lt;2026&gt;)');
        expect(sheet).toContain('<t xml:space="preserve">desconocida</t>');
        expect(sheet).toContain('<v>0</v>');
        expect(sheet).toContain('<v>-500</v>');
    });
});

describe('descargarExcelGastos', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('devuelve false si no hay entorno DOM disponible', () => {
        expect(descargarExcelGastos({ mes: '2026-12', gastos: [] })).toBe(false);
    });

    it('genera un Blob .xlsx con MIME correcto y usa gastos-mes.xlsx por defecto', () => {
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

        const ok = descargarExcelGastos({
            mes: '2026-12',
            gastos: [{ id: 1, concepto: 'Luz', categoria: 'fijos', monto: 5000, pagado: true }]
        });

        expect(ok).toBe(true);
        expect(createObjectURLMock).toHaveBeenCalledTimes(1);
        const blobArg = createObjectURLMock.mock.calls[0][0];
        expect(blobArg.parts[0]).toBeInstanceOf(Uint8Array);
        expect(blobArg.parts[0].subarray(0, 4)).toEqual(new Uint8Array([0x50, 0x4B, 0x03, 0x04]));
        expect(blobArg.options).toEqual({
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        });
        expect(enlaceMock.download).toBe('gastos-mes.xlsx');
        expect(clickMock).toHaveBeenCalledTimes(1);
        expect(revokeObjectURLMock).toHaveBeenCalledWith('blob:mock-url');
    });
});
