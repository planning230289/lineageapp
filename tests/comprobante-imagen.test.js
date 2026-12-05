import { describe, it, expect, vi } from 'vitest';
import {
    prepararDatosImagenComprobante,
    generarComprobantePngBlob
} from '../js/comprobante-imagen.js';

const EMISION = new Date(2026, 9, 2, 8, 32);

const COMPROBANTE_EJEMPLO = {
    total: 465000.5,
    pagado: 400000,
    pendientes: 65000.5,
    salado: false,
    items: [
        { concepto: 'Notebook (Cuota 1/6)', categoria: 'Cuotas', monto: 50000, abonado: false },
        { concepto: 'Alquiler', categoria: 'Fijos', monto: 400000, abonado: true },
        { concepto: 'Comida rápida', categoria: 'Unicos', monto: 15000.5, abonado: false }
    ]
};

function crearCanvasMock({ contextoNulo = false, blobNulo = false } = {}) {
    const textosDibujados = [];
    const ctx = contextoNulo ? null : {
        fillStyle: '',
        strokeStyle: '',
        lineWidth: 1,
        font: '',
        textAlign: 'left',
        textBaseline: 'alphabetic',
        scale: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        clip: vi.fn(),
        beginPath: vi.fn(),
        closePath: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        quadraticCurveTo: vi.fn(),
        fillRect: vi.fn(),
        fill: vi.fn(),
        stroke: vi.fn(),
        createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
        measureText: vi.fn(texto => ({ width: String(texto).length * 7 })),
        fillText: vi.fn((texto) => {
            textosDibujados.push(String(texto));
        })
    };

    const canvas = {
        width: 0,
        height: 0,
        getContext: vi.fn(() => ctx),
        toBlob: vi.fn((cb, tipo) => {
            if (blobNulo) {
                cb(null);
            } else {
                cb(new Blob(['png-fake'], { type: tipo || 'image/png' }));
            }
        })
    };

    return { canvas, ctx, textosDibujados };
}

describe('prepararDatosImagenComprobante', () => {
    it('debe ordenar Pagados primero y Pendientes después manteniendo totales y subtítulo', () => {
        const datos = prepararDatosImagenComprobante(COMPROBANTE_EJEMPLO, {
            periodo: '2026-10',
            filtro: '  Alquiler ',
            fechaEmision: EMISION
        });

        expect(datos.titulo).toBe('Comprobante de Pagos');
        expect(datos.subtitulo).toBe('Periodo: 10/2026  •  Filtro: Alquiler');
        expect(datos.emitido).toBe('Emitido: 02/10/2026 08:32');
        expect(datos.filas).toHaveLength(3);
        expect(datos.filas[0]).toMatchObject({
            concepto: 'Alquiler',
            abonado: true,
            estadoTexto: 'Pagado',
            montoFormateado: '$ 400.000,00'
        });
        expect(datos.filas[1].abonado).toBe(false);
        expect(datos.filas[1].estadoTexto).toBe('Pendiente');
        expect(datos.filas[2].abonado).toBe(false);
        expect(datos.total).toBe(465000.5);
        expect(datos.pagado).toBe(400000);
        expect(datos.pendientes).toBe(65000.5);
        expect(datos.salado).toBe(false);
    });

    it('debe omitir Filtro del subtítulo cuando no hay filtro activo', () => {
        const datos = prepararDatosImagenComprobante(COMPROBANTE_EJEMPLO, {
            periodo: '2026-10',
            fechaEmision: EMISION
        });
        expect(datos.subtitulo).toBe('Periodo: 10/2026');
    });
});

describe('generarComprobantePngBlob', () => {
    it('debe generar un Blob PNG y renderizar encabezado, filas ordenadas y resumen', async () => {
        const { canvas, ctx, textosDibujados } = crearCanvasMock();

        const blob = await generarComprobantePngBlob(COMPROBANTE_EJEMPLO, {
            periodo: '2026-10',
            filtro: 'cuota',
            fechaEmision: EMISION,
            canvas
        });

        expect(blob).toBeInstanceOf(Blob);
        expect(blob.type).toBe('image/png');
        expect(canvas.getContext).toHaveBeenCalledWith('2d');
        expect(ctx.scale).toHaveBeenCalledWith(2, 2);
        expect(textosDibujados).toContain('Comprobante de Pagos');
        expect(textosDibujados).toContain('Periodo: 10/2026  •  Filtro: cuota');
        expect(textosDibujados).toContain('Total pagado');
        expect(textosDibujados).toContain('Total pendiente');
        expect(textosDibujados).toContain('Total general');
        expect(textosDibujados).toContain('Estado de cuenta: PENDIENTE');

        const idxAlquiler = textosDibujados.indexOf('Alquiler');
        const idxNotebook = textosDibujados.indexOf('Notebook (Cuota 1/6)');
        expect(idxAlquiler).toBeGreaterThan(-1);
        expect(idxNotebook).toBeGreaterThan(idxAlquiler);
    });

    it('debe rechazar con Error claro si getContext("2d") retorna null', async () => {
        const { canvas } = crearCanvasMock({ contextoNulo: true });
        await expect(
            generarComprobantePngBlob(COMPROBANTE_EJEMPLO, { periodo: '2026-10', canvas })
        ).rejects.toThrow(/contexto 2D/i);
    });

    it('debe rechazar con Error claro si toBlob retorna null', async () => {
        const { canvas } = crearCanvasMock({ blobNulo: true });
        await expect(
            generarComprobantePngBlob(COMPROBANTE_EJEMPLO, { periodo: '2026-10', canvas })
        ).rejects.toThrow(/imagen PNG/i);
    });
});
