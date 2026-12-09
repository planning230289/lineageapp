/* =========================================================
   1. IMPORTACIONES Y ESTADO GLOBAL
   ========================================================= */
// 1.A. Importación de módulos externos e internos
import {
    db,
    guardarTodo,
    prepararBase,
    cargarBaseDatosRemota,
    iniciarSesionGoogle as authIniciarSesionGoogle,
    cerrarSesion as authCerrarSesion,
    auth,
    descargarJson,
    estaNubeListaPara,
    puedeGuardarLocalPara,
    marcarCifradoConfirmado,
    tieneCifradoActivoLocal,
    verificarConexionFirebase
} from './db.js';
import { crearMonitorEntorno } from './nucleo/guardias-entorno.js';
import { calcularNetoMes, calcularGastosMes, calcularPasivoPorKeyword, obtenerDeudasAutomaticas, calcularFlujoCompartidosMes, formatARS, obtenerMesActual, esPagado, normalizarCategoria, normalizarTexto, aNumero, mesDesplazado, slug, parsearCuota, formatearCuota, valorCalculadoIngreso } from './calculos.js';
import {
    renderizarCompartidos,
    abrirModalContactoCompartido,
    cerrarModalContactoCompartido,
    guardarContactoCompartido,
    eliminarContactoCompartido,
    abrirModalGrupoCompartido,
    cerrarModalGrupoCompartido,
    guardarGrupoCompartido,
    eliminarGrupoCompartido,
    seleccionarGrupoCompartido,
    abrirFormGastoCompartido,
    cerrarFormGastoCompartido,
    actualizarParticipantesFormGasto,
    actualizarPreviewRepartoCompartido,
    guardarGastoCompartido,
    eliminarMovimientoCompartido,
    abrirModalSaldarDeuda,
    cerrarModalSaldarDeuda,
    confirmarSaldarDeuda,
    compartirLiquidacionWhatsApp
} from './compartidos.js';
import { renderizarDeseosYProyeccion } from './deseos.js';
import { mostrarNotificacion, notificarExito, notificarAdvertencia, notificarError, notificarInfo, manejarError } from './notificaciones.js';
import { busEventos } from './core/eventos.js';
import { SCHEMA_VERSION } from './version.js';
import { suscribirAvisosPersistencia } from './core/avisos.js';
import { generarMesesFuturos, obtenerNombreMes, obtenerMesSiguiente, obtenerMesAnterior, formatearFechaCorta, obtenerFechaCreacionGasto } from './utils/fechas.js';
import { generarId, coincideId } from './utils/id.js';
import {
    formatearTextoMoneda,
    aplicarMascaraMonedaEnInput,
    conectarMascarasEnDocumento
} from './utils/mascara-moneda.js';
import { delegar } from './dom/delegacion.js';
import { construirComprobante } from './comprobante.js';
import { generarComprobantePngBlob } from './comprobante-imagen.js';
import { planificarReplicacion, aplicarPlan } from './negocio/replicacion.js';
import { cuotasEnAlcance, planificarEdicionPlan } from './negocio/cuotas-plan.js';
import { replicarOrdenGastosHaciaAdelante, ordenarYReplicarHaciaAdelante } from './negocio/orden-gastos.js';
import { crearControlInactividad, MS_INACTIVIDAD } from './core/inactividad.js';
import { pasarGastoAlSiguiente, pasarGastoAlAnterior, deshacerRollover, tieneRollover } from './app.rollover.js';
import { descargarExcelPasivos } from './utils/pasivos-excel.js';
import { descargarExcelGastos } from './utils/gastos-excel.js';
import {
    renderizarCompras,
    guardarItemCompra,
    cancelarEdicionCompra,
    pasarCompraAGastos,
    limpiarComprasCompradas,
    vaciarListaCompras,
    setFiltroEstadoCompras,
    toggleItemCompra,
    iniciarEdicionCompra,
    eliminarItemCompraHandler as eliminarItemCompra,
    crearNuevaCategoriaCompra,
    manejarCambioCategoriaCompra,
    toggleAcordeonCompra,
    expandirTodasCompras,
    contraerTodasCompras,
    poblarSelectCategorias,
    limpiarStorageCompras
} from './compras.js';
import {
    renderizarInstructivos,
    filtrarInstructivos,
    limpiarBusquedaInstructivos,
    toggleAcordeonInstructivo,
    expandirTodosInstructivos,
    contraerTodosInstructivos,
    setFiltroCategoriaInstructivos
} from './instructivos.js';
import {
    bloquearSesionCripto,
    obtenerClaveActiva,
    estaSesionDesbloqueada
} from './crypto/biometria.js';
import {
    obtenerHistorialCopias,
    purgarCopiasAntiguas,
    restaurarCopiaDesdeHistorial,
    generarNombreCopiaRotativa,
    limpiarHistorialCopias
} from './core/respaldos.js';
import {
    abrirModalConfigurarCifrado,
    cerrarModalConfigurarCifrado,
    guardarConfiguracionCifrado,
    toggleMostrarPin,
    abrirModalDesbloquearCifrado,
    cerrarModalDesbloquearCifrado,
    desbloquearConPin,
    desbloquearConBiometria,
    desbloquearConBiometriaUI,
    mostrarFormularioPinYEnfocar,
    cancelarDesbloqueoOCerrar,
    tecladoPinPresionar,
    tecladoPinBorrar,
    tecladoPinLimpiar
} from './crypto/ui.js';
import { solicitarDesbloqueoCifrado } from './crypto/persistencia.js';

// 1.B. Variables de estado globales
let myChart = null;
// Rastrea qué gasto tiene el menú desplegable abierto (null = ninguno)
let gastoMenuAbiertoId = null;

/* =========================================================
   1.D. Avisos de persistencia (db.js -> toasts)
   =========================================================
   db.js emite hechos; acá se conecta el bus con los toasts. La
   regla de qué se avisa y qué no vive en js/core/avisos.js,
   aparte, para poder testearla: app.js importa db.js, que
   importa Firebase por URL y no se puede cargar en Node.

   Se engancha al importar el módulo y no dentro de initApp:
   el bus tiene que estar escuchando antes de que db.js pueda
   emitir, y db.js arranca a observar la autenticación en el
   momento en que se importa.
   ========================================================= */
suscribirAvisosPersistencia(busEventos, { notificarError, notificarExito });

// 1.C. Utilidad de sanitización para prevenir XSS
// Escapa también las comillas, no sólo < > &: el resultado se usa
// dentro de atributos como aria-label y data-id, donde una comilla
// sin escapar corta el atributo y corrompe el HTML. En nodos de
// texto el escapado de comillas no cambia lo que se ve.
function escapeHTML(str) {
    if (str == null) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

/* =========================================================
   2. GESTIÓN DE INTERFAZ Y SESIÓN (LOGIN / NAV)
   ========================================================= */
// 2.A. Control de visibilidad de pantallas
export function mostrarPantallaLogin() {
    const loginPanel = document.getElementById('login-panel');
    const mainApp = document.getElementById('app-content');

    if (loginPanel) loginPanel.classList.remove('hidden');
    if (mainApp) mainApp.classList.add('hidden');
}

export function ocultarPantallaLogin() {
    const loginPanel = document.getElementById('login-panel');
    const mainApp = document.getElementById('app-content');

    if (loginPanel) loginPanel.classList.add('hidden');
    if (mainApp) mainApp.classList.remove('hidden');
}

/* =========================================================
   CONTROLES GLOBALES DE VISTA Y COMPARTIR (FASE 4)
   ========================================================= */

/**
 * Comparte la aplicación mediante Web Share API o copia al portapapeles.
 */
export async function compartirApp() {
    const shareData = {
        title: 'Finanzas Lineage',
        text: 'Finanzas Lineage - Control financiero personal y listas de compras.',
        url: typeof window !== 'undefined' && window.location ? window.location.href : ''
    };

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
            await navigator.share(shareData);
            return true;
        } catch (error) {
            // Manejar AbortError silenciosamente si el usuario cancela
            if (error && error.name === 'AbortError') {
                return false;
            }
            console.warn('[compartirApp] Error en navigator.share:', error);
        }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        try {
            await navigator.clipboard.writeText(shareData.url);
            notificarExito('¡Enlace copiado al portapapeles!');
            return true;
        } catch (clipboardError) {
            console.warn('[compartirApp] Error en clipboard:', clipboardError);
            notificarAdvertencia('No se pudo copiar el enlace.');
            return false;
        }
    } else {
        notificarAdvertencia('Tu navegador no soporta compartir ni copiar enlaces.');
        return false;
    }
}

/**
 * Aplica el modo de vista ('celular' o 'escritorio') adaptando el contenedor #app-content
 * y el icono/texto del botón toggle.
 *
 * @param {string} modo 'celular' | 'escritorio'
 * @returns {string} Modo final aplicado
 */
export function aplicarModoVista(modo) {
    const modoFinal = modo === 'celular' ? 'celular' : 'escritorio';
    const appContent = document.getElementById('app-content');
    const icono = document.getElementById('icono-toggle-vista');
    const btn = document.getElementById('btn-toggle-vista');

    if (appContent) {
        if (modoFinal === 'celular') {
            appContent.classList.remove('max-w-7xl', 'md:max-w-6xl', 'lg:max-w-7xl');
            appContent.classList.add('max-w-md', 'mx-auto');
        } else {
            appContent.classList.remove('max-w-md');
            appContent.classList.add('max-w-7xl', 'mx-auto');
        }
    }

    if (icono) {
        if (modoFinal === 'celular') {
            icono.className = 'fa-solid fa-desktop';
        } else {
            icono.className = 'fa-solid fa-mobile-screen';
        }
    }

    if (btn) {
        if (modoFinal === 'celular') {
            btn.title = 'Cambiar a modo escritorio';
            btn.setAttribute('aria-label', 'Cambiar a modo escritorio');
        } else {
            btn.title = 'Cambiar a modo celular';
            btn.setAttribute('aria-label', 'Cambiar a modo celular');
        }
    }

    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem('lineage_vista_modo', modoFinal);
        }
    } catch (e) {
        console.warn('[app] No se pudo guardar preferencia de vista:', e);
    }

    programarActualizacionOffsetStickyMes();

    return modoFinal;
}

/**
 * Alterna entre modo celular y modo escritorio.
 */
export function toggleModoVista() {
    let modoActual = 'escritorio';
    try {
        if (typeof localStorage !== 'undefined') {
            modoActual = localStorage.getItem('lineage_vista_modo') || 'escritorio';
        }
    } catch (_) {}

    const nuevoModo = modoActual === 'celular' ? 'escritorio' : 'celular';
    return aplicarModoVista(nuevoModo);
}

// 2.B. Manejadores de autenticación (Google/Firebase)
export async function handleIniciarSesionGoogle() {
    try {
        const estado = document.getElementById('debug-app-status');
        if (estado) estado.textContent = 'Autenticando en Google...';
        
        const user = await authIniciarSesionGoogle();
        if (user) {
            await initApp();
        } else {
            if (estado) estado.textContent = 'Autenticación cancelada o fallida';
        }
    } catch (error) {
        console.error('Error durante el inicio de sesión:', error);
        manejarError('Inicio de sesión', error);
    }
}

/* =========================================================
   CIERRE POR INACTIVIDAD
   =========================================================
   A los 15 minutos sin actividad: guardar y cerrar sesión.

   El orden importa. Si se cerrara primero y se guardara después,
   el guardado correría sin usuario y caería alocalStorage, así
   que los últimos cambios sólo vivirían en la pestaña. Por eso
   se espera al resultado de guardarYRenderizar antes de cerrar.

   El motivo es 'cierre', que está en MOTIVOS_SILENCIOSOS: la
   persona no está mirando la pantalla, así que un toast se
   perdería. Lo que sí se le dice es el motivo en el panel de
   login, que es lo primero que va a ver.
   ========================================================= */
let controlInactividad = null;
let cierreSesionEnCurso = false;

export async function cerrarPorInactividad() {
    const estado = document.getElementById('debug-app-status');
    if (estado) estado.textContent = 'Sesión cerrada por inactividad. Se guardaron los cambios.';

    const uid = auth.currentUser?.uid;
    const nubeLista = typeof estaNubeListaPara === 'function' ? estaNubeListaPara(uid) : false;
    const seguroLocal = typeof puedeGuardarLocalPara === 'function' ? puedeGuardarLocalPara(uid, db) : nubeLista;
    const tieneCifrado = Boolean(
        uid && (
            (typeof tieneCifradoActivoLocal === 'function' && tieneCifradoActivoLocal(uid)) ||
            (typeof localStorage !== 'undefined' && (
                localStorage.getItem(`cero_conocimiento_activo_${uid}`) === 'true' ||
                localStorage.getItem(`cero_conocimiento_salt_${uid}`)
            ))
        )
    );

    // 1. Guardado local prioritario e inmediato aislado por uid (solo si la nube fue cargada, es seguro y no tiene cifrado activo)
    const ahora = Date.now();
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.removeItem('finanzas_db_fallback');
            if (tieneCifrado) {
                // Prevenir fuga de datos financieros sin cifrar en reposo
                if (uid) {
                    localStorage.removeItem(`finanzas_db_${uid}`);
                }
                if (typeof limpiarStorageCompras === 'function') limpiarStorageCompras(uid);
                if (typeof limpiarHistorialCopias === 'function') limpiarHistorialCopias(uid, localStorage);
            } else if (uid && seguroLocal) {
                db.timestamp = ahora;
                localStorage.setItem(`finanzas_db_${uid}`, JSON.stringify({ db, timestamp: ahora }));
            }
        }
    } catch (e) {
        console.warn('[Inactividad] Error en guardado local prioritario:', e);
    }

    // 2. Intentar guardar en la nube sin bloquear indefinidamente (solo si la nube estaba lista para este uid)
    if (nubeLista) {
        try {
            await Promise.race([
                guardarYRenderizar('cierre'),
                new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout persistencia nube')), 3000))
            ]);
        } catch (errNube) {
            console.warn('[Inactividad] Guardado remoto omitido o con demora, copia local preservada:', errNube);
        }
    }

    // 3. Confirmar persistencia local segura aislada por uid
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.removeItem('finanzas_db_fallback');
            if (tieneCifrado) {
                if (uid) {
                    localStorage.removeItem(`finanzas_db_${uid}`);
                }
                if (typeof limpiarStorageCompras === 'function') limpiarStorageCompras(uid);
                if (typeof limpiarHistorialCopias === 'function') limpiarHistorialCopias(uid, localStorage);
            } else if (uid && seguroLocal) {
                localStorage.setItem(`finanzas_db_${uid}`, JSON.stringify({ db, timestamp: Date.now() }));
            }
        }
    } catch (_) {}

    // 4. Bloqueo criptográfico y cierre seguro sin descarga automática forzada
    bloquearSesionCripto(uid);
    await authCerrarSesion();
    mostrarPantallaLogin();
}

/**
 * Arranca (o rearma) el control de inactividad.
 *
 * Idempotente por diseño: se puede llamar en cada arranque sin
 * duplicar temporizadores ni listeners. Si ya había un control
 * armado, se detiene antes de crear el nuevo.
 */
export function armarInactividad() {
    if (controlInactividad) controlInactividad.detener();

    controlInactividad = crearControlInactividad({
        alCerrar: cerrarPorInactividad,
        esperaMs: MS_INACTIVIDAD
    });
    controlInactividad.armar();
    return controlInactividad;
}

/** Corta el control de inactividad. Idempotente. */
export function detenerInactividad() {
    if (!controlInactividad) return;
    controlInactividad.detener();
    controlInactividad = null;
}

export async function handleCerrarSesion() {
    if (cierreSesionEnCurso) return;
    cierreSesionEnCurso = true;

    try {
        // Antes de cerrar: si el logout es manual, el control se
        // desarma. Si no, el primer clic en la pantalla de login lo
        // rearma con la sesión ya cerrada.
        try {
            detenerAutoguardado();
        } catch (_) {}
        detenerInactividad();

        const uid = auth.currentUser?.uid;
        const nubeLista = typeof estaNubeListaPara === 'function' ? estaNubeListaPara(uid) : false;
        const seguroLocal = typeof puedeGuardarLocalPara === 'function' ? puedeGuardarLocalPara(uid, db) : nubeLista;
        const tieneCifrado = Boolean(
            uid && (
                (typeof tieneCifradoActivoLocal === 'function' && tieneCifradoActivoLocal(uid)) ||
                (typeof localStorage !== 'undefined' && (
                    localStorage.getItem(`cero_conocimiento_activo_${uid}`) === 'true' ||
                    localStorage.getItem(`cero_conocimiento_salt_${uid}`)
                ))
            )
        );

        // 1. Guardado local prioritario e inmediato aislado por uid (solo si la nube fue cargada, es seguro y no tiene cifrado activo)
        const ahora = Date.now();
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.removeItem('finanzas_db_fallback');
                if (tieneCifrado) {
                    if (uid) {
                        localStorage.removeItem(`finanzas_db_${uid}`);
                    }
                    if (typeof limpiarStorageCompras === 'function') limpiarStorageCompras(uid);
                    if (typeof limpiarHistorialCopias === 'function') limpiarHistorialCopias(uid, localStorage);
                } else if (uid && seguroLocal) {
                    db.timestamp = ahora;
                    localStorage.setItem(`finanzas_db_${uid}`, JSON.stringify({ db, timestamp: ahora }));
                }
            }
        } catch (e) {
            console.warn('[CerrarSesion] Error en guardado local prioritario:', e);
        }

        // 2. Intentar guardar en nube sin bloquear (solo si la carga remota finalizó para este uid)
        if (nubeLista) {
            try {
                await Promise.race([
                    guardarTodo('cierre'),
                    new Promise((_, reject) => setTimeout(() => reject(new Error('Timeout nube')), 3000))
                ]);
            } catch (errNube) {
                console.warn('[CerrarSesion] Guardado remoto con demora u omitido:', errNube);
            }
        }

        // Asegurar limpieza de datos sensibles si tiene cifrado
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.removeItem('finanzas_db_fallback');
                if (tieneCifrado) {
                    if (uid) {
                        localStorage.removeItem(`finanzas_db_${uid}`);
                    }
                    if (typeof limpiarStorageCompras === 'function') limpiarStorageCompras(uid);
                    if (typeof limpiarHistorialCopias === 'function') limpiarHistorialCopias(uid, localStorage);
                }
            }
        } catch (_) {}

        // 3. Desconectar sesión y destruir claves en memoria volátil
        try {
            bloquearSesionCripto(uid);
            await authCerrarSesion();
            mostrarPantallaLogin();
            const estado = document.getElementById('debug-app-status');
            if (estado) estado.textContent = 'Sin sesión activa';
        } catch (error) {
            console.error('Error al cerrar sesión:', error);
        }
    } finally {
        cierreSesionEnCurso = false;
    }
}

// 2.C. Navegación temporal y selectores de mes/año
export function asegurarAnioEnSelect(anio) {
    const selectorAnio = document.getElementById('selector-anio');
    if (!selectorAnio) return;
    let existe = false;
    for (let i = 0; i < selectorAnio.options.length; i++) {
        if (selectorAnio.options[i].value === String(anio)) {
            existe = true;
            break;
        }
    }
    if (!existe) {
        const opt = document.createElement('option');
        opt.value = anio;
        opt.innerText = anio;
        selectorAnio.appendChild(opt);
    }
    selectorAnio.value = anio;
}

export function actualizarTarjetaMesSeleccionado() {
    const label = document.getElementById('label-mes-seleccionado');
    if (!label) return;
    const partes = db.mesActivo ? db.mesActivo.split('-') : [];
    if (partes.length < 2) return;
    const anio = partes[0];
    const numMes = parseInt(partes[1], 10);
    const mesesNombres = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    label.innerText = `${mesesNombres[numMes - 1]} ${anio}`;
}

export function renderizarCuadriculaMeses() {
    actualizarTarjetaMesSeleccionado();
    const container = document.getElementById('cuadricula-meses');
    const selectorAnio = document.getElementById('selector-anio');
    if (!container || !selectorAnio) return;
    container.innerHTML = '';
    const anioActual = selectorAnio.value;
    const mesSeleccionado = db.mesActivo;
    const mesesCortos = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

    mesesCortos.forEach((nombre, index) => {
        const numMes = String(index + 1).padStart(2, '0');
        const mesKey = `${anioActual}-${numMes}`;
        const isActive = (mesKey === mesSeleccionado);

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `py-2 text-xs font-bold rounded-xl transition border ${isActive ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm' : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'}`;
        btn.innerText = nombre;
        btn.onclick = () => seleccionarMesCuadricula(mesKey);
        container.appendChild(btn);
    });
}

export function seleccionarMesCuadricula(mesKey) {
    db.mesActivo = mesKey;
    guardarTodo();
    renderizarCuadriculaMeses();
    renderizarTodo();
    if (document.getElementById('tab-anual')?.classList.contains('active')) renderizarGraficoAnual();
    toggleAcordeon('sec-selector-mes', 'icon-sm');
}

export function cambiarAnioCuadricula() {
    const selectorAnio = document.getElementById('selector-anio');
    if (!selectorAnio) return;
    const nuevoAnio = selectorAnio.value;
    const mesActualNum = db.mesActivo ? db.mesActivo.split('-')[1] : '01';
    db.mesActivo = `${nuevoAnio}-${mesActualNum}`;
    guardarTodo();
    renderizarCuadriculaMeses();
    renderizarTodo();
    if (document.getElementById('tab-anual')?.classList.contains('active')) renderizarGraficoAnual();
}

export function cambiarMesNavegacion(delta) {
    if (!db.mesActivo) return;
    let [year, month] = db.mesActivo.split('-').map(Number);
    month += delta;
    if (month < 1) { month = 12; year -= 1; }
    else if (month > 12) { month = 1; year += 1; }
    const nuevoMesKey = `${year}-${String(month).padStart(2, '0')}`;
    asegurarAnioEnSelect(year);
    db.mesActivo = nuevoMesKey;
    guardarTodo();
    renderizarCuadriculaMeses();
    renderizarTodo();
    if (document.getElementById('tab-anual')?.classList.contains('active')) renderizarGraficoAnual();
}

export function mesAnterior() { cambiarMesNavegacion(-1); }
export function mesSiguiente() { cambiarMesNavegacion(1); }

/* =========================================================
   3. ACCIONES DE PERSISTENCIA Y TRANSFERENCIA (NUBE / JSON / PDF)
   ========================================================= */
// 3.A. Sincronización remota y respaldos
export async function forzarSincronizacion() {
    console.log('[Persistencia] Forzando sincronización con Firebase...');
    
    if (typeof cargarBaseDatosRemota !== 'function') {
        console.error('Error crítico: cargarBaseDatosRemota no está definida o no se importó correctamente.');
        alert('Error interno: El módulo de base de datos no está listo.');
        return;
    }

    const confirmacion = confirm('¿Deseás sobreescribir los datos locales cargando la última copia guardada en Firebase?');
    if (!confirmacion) {
        console.log('[Persistencia] Operación cancelada por el usuario.');
        return;
    }
    
    try {
        const estado = document.getElementById('debug-app-status');
        if (estado) estado.textContent = 'Sincronizando con Firebase…';
        
        const resultado = await cargarBaseDatosRemota(null, { forzarDesdeNube: true });
        console.log('[Persistencia] Resultado de sincronización:', resultado);

        if (resultado && (resultado.cancelado || resultado.obsoleta)) {
            if (estado) estado.textContent = resultado.cancelado ? 'Desbloqueo cancelado' : 'Sincronización descartada';
            return;
        }

        // cargarBaseDatosRemota devuelve { user, database, error }
        if (resultado && resultado.error) {
            if (estado) estado.textContent = 'Error al sincronizar';
            return;
        }

        if (resultado && resultado.user) {
            if (db && db.mesActivo) {
                asegurarAnioEnSelect(db.mesActivo.split('-')[0]);
            }
            renderizarCuadriculaMeses();
            renderizarTodo();
            if (document.getElementById('tab-anual')?.classList.contains('active')) {
                renderizarGraficoAnual();
            }
            if (estado) estado.textContent = 'Aplicación lista';
            notificarExito('Sincronización con Firebase completada');
        } else {
            if (estado) estado.textContent = 'Sin sesión activa o datos inexistentes';
            mostrarNotificacion('No se pudo recuperar información remota. Verifica haber iniciado sesión.', 'warning');
        }
    } catch (err) {
        console.error('Error al sincronizar con Firebase:', err);
        const estado = document.getElementById('debug-app-status');
        if (estado) estado.textContent = 'Error al sincronizar';
        manejarError('Sincronizar datos', err);
    }
}

export function guardarYDescargarRespaldo() {
    db.version = SCHEMA_VERSION;
    guardarTodo();
    try {
        const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(db, null, 2));
        const downloadAnchor = document.createElement('a');
        downloadAnchor.setAttribute("href", dataStr);
        const nombreArchivo = `finanzas_backup_${new Date().toISOString().slice(0,10)}_${Date.now()}.json`;
        downloadAnchor.setAttribute("download", nombreArchivo);
        document.body.appendChild(downloadAnchor);
        downloadAnchor.click();
        downloadAnchor.remove();
        // Antes el archivo se descargaba en silencio: si el navegador
        // la bloqueaba, la persona no se enteraba hasta mucho después,
        // cuando buscaba el respaldo y no estaba.
        notificarExito(`Respaldo descargado: ${nombreArchivo}`);
    } catch (err) {
        console.error('Error al generar respaldo:', err);
        manejarError('Generar respaldo', err);
    }
}

// 3.B. Importación y actualización de app
export function accionIniciarImportacionJSON() {
    const inputFile = document.getElementById('import-file-resumen');
    if (inputFile) {
        inputFile.click();
    }
}

export function importarRespaldoJSONAuto(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async function(e) {
        try {
            const content = e.target.result;
            const importedData = JSON.parse(content);
            // prepararBase = normalizar forma + aplicar migraciones.
            // Antes sólo normalizaba, así que un respaldo de una
            // versión anterior entraba con su `version` vieja y sin
            // transformar.
            const { base: dbNueva, migracionesAplicadas } = prepararBase(importedData);
            if (migracionesAplicadas.length > 0) {
                notificarInfo(`Respaldo actualizado al esquema actual (migraciones: ${migracionesAplicadas.join(', ')}).`);
            }
            // Eliminar cualquier campo de identidad ajeno del respaldo y limpiar claves viejas de db
            const camposAuth = ['usuario', 'uid', 'user'];
            const preservar = {};
            for (const campo of camposAuth) {
                if (db[campo] != null) {
                    preservar[campo] = db[campo];
                }
            }
            delete dbNueva.uid;
            delete dbNueva.usuario;
            delete dbNueva.user;

            Object.keys(db).forEach(k => delete db[k]);
            Object.assign(db, dbNueva, preservar);
            if (!Array.isArray(db.compras)) db.compras = [];
            if (!Array.isArray(db.comprasCategorias)) db.comprasCategorias = [];

            if (db.mesActivo) {
                asegurarAnioEnSelect(db.mesActivo.split('-')[0]);
            }

            const resGuardado = await guardarTodo('importacion');
            renderizarCuadriculaMeses();
            renderizarTodo();
            if (document.getElementById('tab-anual')?.classList.contains('active')) renderizarGraficoAnual();
            if (resGuardado?.ok && resGuardado?.destino === 'nube') {
                notificarExito('Respaldo JSON importado y guardado en la nube con éxito');
            } else {
                notificarAdvertencia('Respaldo JSON importado en memoria, pero no se pudo guardar en la nube. Verificá tu conexión o desbloqueo.');
            }
        } catch (err) {
            console.error('Error procesando JSON:', err);
            mostrarNotificacion('El archivo seleccionado no es un JSON de respaldo válido.', 'error');
        }
        event.target.value = '';
    };
    reader.readAsText(file);
}

export function accionGuardarJSON() {
    if (confirm("¿Deseás descargar la copia de respaldo JSON local en este dispositivo?")) {
        guardarYDescargarRespaldo();
    }
}

export function accionActualizarApp() {
    actualizarVersionApp();
}

export function accionExportarPDF() {
    window.print();
}

export async function actualizarVersionApp() {
    if (confirm('¿Confirmás limpiar la caché temporal y recargar la aplicación?')) {
        try {
            if ('serviceWorker' in navigator) {
                const regs = await navigator.serviceWorker.getRegistrations();
                for (let reg of regs) await reg.unregister();
            }
            if ('caches' in window) {
                const keys = await caches.keys();
                for (let k of keys) await caches.delete(k);
            }
            window.location.reload(true);
        } catch (e) {
            window.location.reload();
        }
    }
}

/* =========================================================
   4. LÓGICA DE NEGOCIO Y OPERACIONES DE FINANZAS
   ========================================================= */
// 4.A. Gestión de Ingresos
export function toggleTipoIngreso() {
    const tipo = document.getElementById('ing-tipo')?.value;
    const modoSelect = document.getElementById('ing-modo-monto');
    const optPorc = document.getElementById('opt-porcentaje');
    if (!modoSelect || !optPorc) return;
    if (tipo === 'Basico') { modoSelect.value = 'importe'; optPorc.disabled = true; }
    else { optPorc.disabled = false; }
    toggleModoMonto();
}

export function toggleModoMonto() {
    const modo = document.getElementById('ing-modo-monto')?.value;
    const lbl = document.getElementById('label-valor-monto');
    if (lbl) lbl.innerText = modo === 'porcentaje' ? 'Porcentaje (%) del Básico' : 'Monto ($)';
}

/**
 * Muestra u oculta el formulario de carga avanzada de ingresos.
 *
 * El formulario simple (concepto + monto) cubre el uso diario; el
 * avanzado agrega trabajo, tipo y modo de cálculo. Se mantienen
 * separados y no un único form con campos opcionales porque la
 * carga simple no debe pedir datos que no necesita.
 */
export function toggleIngresoAvanzado() {
    const panel = document.getElementById('form-ingreso-avanzado');
    const btn = document.getElementById('btn-toggle-ingreso-avanzado');
    if (!panel) return;

    const oculto = panel.classList.toggle('hidden');
    if (btn) {
        btn.setAttribute('aria-expanded', oculto ? 'false' : 'true');
        btn.innerText = oculto ? 'Carga avanzada (trabajo, tipo, %)' : 'Ocultar carga avanzada';
    }
    // Al abrir, el foco va al primer campo visible: es lo que
    // espera alguien que tocó "Carga avanzada".
    if (!oculto) {
        const primero = document.getElementById('ing-trabajo');
        if (primero && typeof primero.focus === 'function') primero.focus();
    }
}

export function guardarIngreso(e) {
    e.preventDefault();
    const mes = obtenerMesActual();
    if (!db.ingresos) db.ingresos = {};
    if (!db.ingresos[mes]) db.ingresos[mes] = [];

    // Dos formularios comparten este mismo handler. El id del form
    // que disparó el submit decide de dónde leer: tienen campos
    // distintos (simple vs avanzado) y un submit no puede confundir
    // uno con el otro.
    const esAvanzado = !!e.target && e.target.id === 'form-ingreso-avanzado';

    let trabajo = '';
    let concepto = '';
    let tipo = 'Bolsillo';
    let modo = 'importe';
    let valor = 0;

    if (esAvanzado) {
        trabajo = (document.getElementById('ing-trabajo').value || '').trim();
        concepto = document.getElementById('ing-concepto-av').value.trim();
        tipo = document.getElementById('ing-tipo').value;
        modo = document.getElementById('ing-modo-monto').value;
        valor = aNumero(document.getElementById('ing-valor').value);
    } else {
        // Carga simple: sólo concepto y monto. Entra como 'Bolsillo'
        // (dinero que suma al neto) para no obligar a elegir tipo en
        // el uso de todos los días.
        concepto = document.getElementById('ing-concepto').value.trim();
        valor = aNumero(document.getElementById('ing-monto').value);
    }

    // El concepto es la única identificación legible del ingreso en
    // la lista; sin él, dos ingresos quedan indistinguibles.
    if (!concepto) {
        mostrarNotificacion('El ingreso necesita un concepto.', 'warning');
        return;
    }

    // Sólo puede existir UN básico por trabajo. Al cargar un básico
    // nuevo se borra el anterior DEL MISMO trabajo: cargar el básico
    // del trabajo B no debe pisar el del trabajo A.
    if (tipo === 'Basico') {
        const trabajoNormalizado = normalizarTexto(trabajo);
        db.ingresos[mes] = db.ingresos[mes].filter(
            i => !(i.tipo === 'Basico' && normalizarTexto(i.trabajo) === trabajoNormalizado)
        );
    }

    db.ingresos[mes].push({ id: generarId(), trabajo, concepto, tipo, modo, valor });

    if (esAvanzado) {
        document.getElementById('form-ingreso-avanzado').reset();
    } else {
        document.getElementById('form-ingreso').reset();
    }
    toggleTipoIngreso();
    guardarYRenderizar();
}

export function eliminarIngreso(id) {
    const mes = obtenerMesActual();
    if (db.ingresos && db.ingresos[mes]) {
        db.ingresos[mes] = db.ingresos[mes].filter(i => !coincideId(i.id, id));
        guardarYRenderizar();
    }
}

export function editarIngreso(id) {
    const mes = obtenerMesActual();
    const lista = (db.ingresos && db.ingresos[mes]) || [];
    const ingreso = lista.find(i => coincideId(i.id, id));
    if (!ingreso) {
        mostrarNotificacion('No se encontró el ingreso a editar.', 'warning');
        return null;
    }

    const modal = document.getElementById('modal-editar-ingreso');
    const inputId = document.getElementById('edit-ing-id');
    const inputConcepto = document.getElementById('edit-ing-concepto');
    const inputMonto = document.getElementById('edit-ing-monto');
    const selectCat = document.getElementById('edit-ing-categoria');

    if (inputId) inputId.value = ingreso.id;
    if (inputConcepto) inputConcepto.value = ingreso.concepto || '';
    if (inputMonto) {
        const valRaw = ingreso.valor !== undefined ? ingreso.valor : (ingreso.monto || 0);
        inputMonto.value = typeof formatearTextoMoneda === 'function' ? formatearTextoMoneda(valRaw) : valRaw;
    }
    if (selectCat) {
        const catPrevia = ingreso.categoria || (['Basico', 'Remunerativo'].includes(ingreso.tipo) ? 'Sueldo' : 'Otros');
        selectCat.value = catPrevia;
        if (!selectCat.value) selectCat.value = 'Otros';
    }

    if (modal) modal.classList.remove('hidden');
    if (inputConcepto && typeof inputConcepto.focus === 'function') {
        setTimeout(() => inputConcepto.focus(), 50);
    }
    return ingreso;
}

export function cerrarModalEditarIngreso() {
    const modal = document.getElementById('modal-editar-ingreso');
    if (modal) modal.classList.add('hidden');
    const form = document.getElementById('form-editar-ingreso');
    if (form && typeof form.reset === 'function') form.reset();
}

export async function guardarEdicionIngreso(e) {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    const mes = obtenerMesActual();
    const inputId = document.getElementById('edit-ing-id');
    const inputConcepto = document.getElementById('edit-ing-concepto');
    const inputMonto = document.getElementById('edit-ing-monto');
    const selectCat = document.getElementById('edit-ing-categoria');

    const id = inputId ? inputId.value : '';
    const concepto = inputConcepto ? inputConcepto.value.trim() : '';
    const monto = inputMonto ? aNumero(inputMonto.value) : 0;
    const categoria = selectCat ? selectCat.value : 'Otros';

    if (!concepto) {
        mostrarNotificacion('El concepto no puede quedar vacío.', 'warning');
        return false;
    }

    if (monto <= 0) {
        mostrarNotificacion('El monto debe ser mayor a 0.', 'warning');
        return false;
    }

    if (!db.ingresos || !db.ingresos[mes]) {
        mostrarNotificacion('No se encontró la lista de ingresos para este mes.', 'warning');
        return false;
    }

    const ingreso = db.ingresos[mes].find(i => coincideId(i.id, id));
    if (!ingreso) {
        mostrarNotificacion('El ingreso ya no existe: puede haber sido eliminado o haber cambiado de mes.', 'warning');
        cerrarModalEditarIngreso();
        return false;
    }

    ingreso.concepto = concepto;
    ingreso.valor = monto;
    ingreso.monto = monto;
    ingreso.categoria = categoria;
    ingreso.modo = 'importe';
    if (!ingreso.tipo) {
        ingreso.tipo = 'Bolsillo';
    }

    cerrarModalEditarIngreso();
    await guardarYRenderizar('edicion-ingreso');
    notificarExito('Ingreso actualizado');
    return true;
}

export function replicarIngresosMes() {
    const mesActual = obtenerMesActual();
    const origen = (db.ingresos && db.ingresos[mesActual]) || [];

    if (origen.length === 0) {
        return mostrarNotificacion('No hay ingresos cargados en este mes para replicar.', 'warning');
    }

    // El destino es el período que la persona elija, no una ventana
    // fija de 24 meses que se iba de largo sin avisar.
    const selectCantidad = document.getElementById('ing-replicar-cantidad');
    const cantidadMeses = Math.max(1, parseInt(selectCantidad ? selectCantidad.value : '12', 10) || 12);
    const clavesDestino = generarMesesFuturos(mesActual, cantidadMeses);
    const destinos = clavesDestino.map(mes => ({
        mes,
        lista: (db.ingresos && db.ingresos[mes]) || []
    }));

    // Primera pasada: sólo agregar lo que falta, sin tocar nada.
    const planOmitir = planificarReplicacion({ origen, destinos, estrategia: 'omitir' });
    const { resumen } = planOmitir;

    if (planOmitir.vacio) {
        const detalle = resumen.mesesConDatos > 0
            ? `Los ${cantidadMeses} meses destino ya tienen estos ingresos cargados.`
            : 'No hay nada nuevo para replicar.';
        return mostrarNotificacion(`No se replicó nada. ${detalle}`, 'info');
    }

    let estrategia = 'omitir';

    // Si hay conflictos reales (misma clave, importe distinto) no se
    // decide por código: se le pregunta a la persona. Aceptar
    // sobreescribe con el valor del mes actual; cancelar conserva lo
    // que ya estaba y sólo agrega lo que faltaba.
    const sobrescribirForzado = !!document.getElementById('ing-replicar-sobrescribir')?.checked;

    if (sobrescribirForzado) {
        estrategia = 'sobrescribir';
    } else if (planOmitir.requiereConfirmacion) {
        const detalleConflictos = resumen.totalConflictos;
        const aceptaSobrescribir = confirm(
            `Hay ${detalleConflictos} ingreso(s) en los meses futuros con el mismo concepto/tipo/modo ` +
            `pero distinto importe.\n\n` +
            `Aceptar: sobrescribir con el importe de ${mesActual}.\n` +
            `Cancelar: conservarlos y sólo agregar los ingresos que falten.\n\n` +
            `Altas a crear: ${resumen.totalAltas}`
        );
        estrategia = aceptaSobrescribir ? 'sobrescribir' : 'fusionar';
    } else if (resumen.mesesConDatos > 0) {
        const aceptaFusionar = confirm(
            `${resumen.mesesConDatos} de los ${cantidadMeses} meses destino ya tienen ingresos.\n\n` +
            `Se van a agregar ${resumen.totalAltas} ingreso(s) que faltan, sin tocar los existentes.\n` +
            `¿Continuar?`
        );
        if (!aceptaFusionar) return;
        estrategia = 'fusionar';
    }

    const plan = estrategia === 'omitir'
        ? planOmitir
        : planificarReplicacion({ origen, destinos, estrategia });

    const aplicado = aplicarPlan(db, plan);

    // Puede no quedar nada por aplicar si sólo había conflictos y la
    // persona eligió conservarlos. Informar eso como "replicado con
    // éxito, 0 agregados" sería engañoso.
    if (aplicado.mesesModificados === 0) {
        return mostrarNotificacion('No se replicó nada: los meses destino ya estaban completos.', 'info');
    }

    guardarYRenderizar();

    const detalleSobrescritura = aplicado.ingresosSobrescritos > 0
        ? `, ${aplicado.ingresosSobrescritos} sobrescrito(s)`
        : '';
    notificarExito(
        `Ingresos replicados a ${aplicado.mesesModificados} mes(es): ` +
        `${aplicado.ingresosAgregados} agregado(s)${detalleSobrescritura}.`
    );
}

// 4.B. Gestión de Gastos y Tarjetas
export function guardarGasto(e) {
    e.preventDefault();
    const mesActual = obtenerMesActual();
    const editId = document.getElementById('gas-edit-id').value;
    const conceptoInput = document.getElementById('gas-concepto').value.trim();
    const categoria = document.getElementById('gas-categoria').value;
    // aNumero en lugar de parseFloat: nunca devuelve NaN, así un
    // campo vacío o con basura no contamina los totales del mes.
    const monto = aNumero(document.getElementById('gas-monto').value);

    if (!db.gastos) db.gastos = {};
    if (!db.gastos[mesActual]) db.gastos[mesActual] = [];

    if (editId) {
        const gastoOriginal = db.gastos[mesActual].find(g => coincideId(g.id, editId));
        const conceptoAnterior = gastoOriginal ? normalizarTexto(gastoOriginal.concepto) : '';
        const categoriaAnterior = gastoOriginal ? normalizarCategoria(gastoOriginal.categoria) : '';

        if (gastoOriginal) {
            // Editar no altera el estado de pago: se conservan
            // concepto, categoría, monto y pagado tal como estaban.
            gastoOriginal.concepto = conceptoInput;
            gastoOriginal.categoria = categoria;
            gastoOriginal.monto = monto;
        }
        cancelarEdicionGasto();

        if (normalizarCategoria(categoria) === 'fijos' || categoriaAnterior === 'fijos') {
            const mesesFuturos = generarMesesFuturos(mesActual, 24);
            mesesFuturos.forEach(mVal => {
                if (db.gastos[mVal]) {
                    const idx = db.gastos[mVal].findIndex(g => normalizarCategoria(g.categoria) === 'fijos' && normalizarTexto(g.concepto) === conceptoAnterior);
                    if (idx >= 0) {
                        db.gastos[mVal][idx].concepto = conceptoInput;
                        db.gastos[mVal][idx].monto = monto;
                        db.gastos[mVal][idx].categoria = categoria;
                    }
                }
            });
        }
    } else {
        const fechaCreacion = new Date().toISOString();
        db.gastos[mesActual].push({ id: generarId(), concepto: conceptoInput, categoria, monto, pagado: false, fechaCreacion });
        document.getElementById('form-gasto').reset();

        if (normalizarCategoria(categoria) === 'fijos') {
            const mesesFuturos = generarMesesFuturos(mesActual, 24);
            const conceptoNormalizado = normalizarTexto(conceptoInput);
            mesesFuturos.forEach(mVal => {
                if (!db.gastos[mVal]) db.gastos[mVal] = [];
                const idx = db.gastos[mVal].findIndex(g => normalizarCategoria(g.categoria) === 'fijos' && normalizarTexto(g.concepto) === conceptoNormalizado);
                if (idx >= 0) {
                    db.gastos[mVal][idx].monto = monto;
                } else {
                    db.gastos[mVal].push({ id: generarId(), concepto: conceptoInput, categoria: 'Fijos', monto, pagado: false, fechaCreacion });
                }
            });
        }
    }
    guardarYRenderizar();
}

export function editarGasto(id) {
    const mes = obtenerMesActual();
    const gasto = (db.gastos && db.gastos[mes]) ? db.gastos[mes].find(g => coincideId(g.id, id)) : null;
    if (!gasto || normalizarCategoria(gasto.categoria) === 'cuotas') return;
    document.getElementById('gas-edit-id').value = gasto.id;
    document.getElementById('gas-concepto').value = gasto.concepto;
    document.getElementById('gas-categoria').value = gasto.categoria;
    document.getElementById('gas-monto').value = formatearTextoMoneda(gasto.monto);
    document.getElementById('form-gasto-titulo').innerText = 'Editar Gasto';
    document.getElementById('btn-submit-gasto').innerText = 'Actualizar Gasto';
    document.getElementById('btn-cancel-edit').classList.remove('hidden');
    window.scrollTo({ top: 300, behavior: 'smooth' });
}

export function cancelarEdicionGasto() {
    document.getElementById('gas-edit-id').value = '';
    document.getElementById('form-gasto').reset();
    document.getElementById('form-gasto-titulo').innerText = 'Cargar Gasto / Único';
    document.getElementById('btn-submit-gasto').innerText = 'Agregar Gasto';
    document.getElementById('btn-cancel-edit').classList.add('hidden');
}

export function ejecutarRollOverDeudas() {
    const mesActual = obtenerMesActual();
    const pendientes = (db.gastos && db.gastos[mesActual] ? db.gastos[mesActual] : []).filter(g => !esPagado(g) && !g.pasado);
    if (pendientes.length === 0) return mostrarNotificacion('No hay gastos pendientes en este mes.', 'info');

    const mesSiguiente = obtenerMesSiguiente(mesActual);

    if (!db.gastos) db.gastos = {};
    if (!db.gastos[mesSiguiente]) db.gastos[mesSiguiente] = [];

    let migrados = 0;
    pendientes.forEach(p => {
        // Verificar que no exista ya en el mes siguiente (evitar duplicados)
        const yaExiste = db.gastos[mesSiguiente].some(g => g.concepto === p.concepto && g.origenMes === mesActual);
        if (yaExiste) return;

        // Construir cadena de origen (misma lógica que pasarGastoAlSiguiente)
        const cadenaPrevia = (typeof p.cadenaOrigen === 'string' && p.cadenaOrigen.trim() !== '')
            ? p.cadenaOrigen.trim()
            : '';
        const cadena = cadenaPrevia ? `${cadenaPrevia} → ${mesActual}` : mesActual;

        // MUEVE: quitar del mes original y poner en el mes siguiente
        db.gastos[mesActual] = db.gastos[mesActual].filter(g => !coincideId(g.id, p.id));
        const gastoMovido = {
            id: p.id, // Conserva el mismo ID para trazabilidad
            concepto: p.concepto,
            categoria: p.categoria,
            monto: p.monto,
            pagado: false,
            origenMes: mesActual,
            cadenaOrigen: cadena,
            desestimado: p.desestimado || false
        };
        if (p.fechaCreacion !== undefined) {
            gastoMovido.fechaCreacion = p.fechaCreacion;
        }
        db.gastos[mesSiguiente].push(gastoMovido);
        migrados++;
    });

    guardarYRenderizar();
    notificarExito(`Se han migrado ${migrados} pendientes al mes ${mesSiguiente}`);
}

/**
 * Genera las cuotas de un plan de compra en cuotas.
 *
 * Única salida para crear cuotas, compartida por la carga de cuotas
 * iguales y la de cuotas variables, para que el formato del
 * concepto y la identidad del plan no se dupliquen en dos lugares.
 *
 * Todas las cuotas del plan comparten un mismo `grupoId`, que es lo
 * que permite después editar el plan completo (no sólo una cuota).
 *
 * Deduplica por concepto dentro de cada mes: cargar dos veces la
 * misma compra no duplica las cuotas.
 *
 * @param {Object} opciones
 * @param {string} opciones.mesInicio "YYYY-MM" de la primera cuota
 * @param {string} opciones.conceptoBase Concepto sin la parte "(Cuota n/total)"
 * @param {number} [opciones.cuotaInicio=1] Primera cuota (para compras que arrancan en la cuota 3)
 * @param {number} opciones.totalCuotas Total de cuotas del plan
 * @param {number} [opciones.montoFijo] Monto repetido cuando todas las cuotas valen igual
 * @param {number[]} [opciones.montos] Montos por cuota (índice 0 = cuota 1) cuando son variables
 * @returns {{generadas:number, omitidas:number, grupoId:string}}
 */
function generarCuotasPlan({ mesInicio, conceptoBase, cuotaInicio = 1, totalCuotas, montoFijo, montos }) {
    if (!db.gastos) db.gastos = {};

    const base = String(conceptoBase || '').trim();
    const grupoId = `plan-${slug(base)}-${generarId()}`;
    const resultado = { generadas: 0, omitidas: 0, grupoId };
    const listaMontos = Array.isArray(montos) ? montos : null;
    const fechaCreacion = new Date().toISOString();

    for (let nro = cuotaInicio; nro <= totalCuotas; nro++) {
        const mesKey = mesDesplazado(mesInicio, nro - cuotaInicio);
        if (!db.gastos[mesKey]) db.gastos[mesKey] = [];

        const nombreCuota = formatearCuota(base, nro, totalCuotas);
        const monto = listaMontos ? aNumero(listaMontos[nro - 1]) : aNumero(montoFijo);

        if (db.gastos[mesKey].some(g => g.concepto === nombreCuota)) {
            resultado.omitidas++;
            continue;
        }

        db.gastos[mesKey].push({
            id: generarId(),
            concepto: nombreCuota,
            categoria: 'Cuotas',
            monto,
            pagado: false,
            grupoId,
            cuotaNro: nro,
            cuotaTotal: totalCuotas,
            fechaCreacion
        });
        resultado.generadas++;
    }

    return resultado;
}

export function guardarCompraTarjeta(e) {
    e.preventDefault();
    const mesInicio = obtenerMesActual();
    const conceptoBase = document.getElementById('tar-concepto').value.trim();
    const cuotaInicio = parseInt(document.getElementById('tar-cuota-inicio').value, 10) || 1;
    const totalCuotas = parseInt(document.getElementById('tar-cuotas').value, 10);
    const montoCuota = aNumero(document.getElementById('tar-monto').value);

    if (!conceptoBase) {
        mostrarNotificacion('La compra necesita un concepto.', 'warning');
        return;
    }
    if (!Number.isFinite(totalCuotas) || totalCuotas < 1) {
        mostrarNotificacion('El total de cuotas debe ser 1 o más.', 'warning');
        return;
    }
    if (cuotaInicio > totalCuotas) {
        mostrarNotificacion('La cuota inicial no puede superar el total de cuotas.', 'warning');
        return;
    }

    const { generadas } = generarCuotasPlan({
        mesInicio,
        conceptoBase,
        cuotaInicio,
        totalCuotas,
        montoFijo: montoCuota
    });

    document.getElementById('form-tarjeta').reset();
    guardarYRenderizar();
    notificarExito(`Programadas ${generadas} cuotas`);
}

/**
 * Lee los montos de las cuotas variables del formulario.
 *
 * Se leen por atributo `[data-cuota-monto]` y no por id: los campos
 * se generan dinámicamente y un id interpolado habría que
 * construirlo y escaparlo a mano en cada escritura.
 *
 * @param {number} total
 * @returns {number[]} Montos por cuota (índice 0 = cuota 1)
 */
function leerMontosCuotasVariables(total) {
    const contenedor = document.getElementById('tar-var-montos');
    const montos = [];
    for (let i = 1; i <= total; i++) {
        const input = contenedor ? contenedor.querySelector(`[data-cuota-monto="${i}"]`) : null;
        montos.push(aNumero(input ? input.value : 0));
    }
    return montos;
}

/**
 * Recalcula y muestra el total de una carga de cuotas variables.
 * Se engancha al `input` de cada campo y al cambiar el total.
 */
function actualizarTotalCuotasVariables() {
    const totalEl = document.getElementById('tar-var-total');
    if (!totalEl) return;
    const total = parseInt(document.getElementById('tar-var-cuotas')?.value, 10) || 0;
    const suma = leerMontosCuotasVariables(total).reduce((acc, monto) => acc + monto, 0);
    totalEl.innerText = formatARS(suma);
}

/**
 * Regenera los campos de monto según el total de cuotas indicado.
 *
 * Se construyen con createElement y no con innerHTML interpolado: el
 * total lo escribe la persona, y aunque sea numérico, construir por
 * DOM evita cualquier sorpresa de escapado. Cada input lleva su
 * `data-cuota-monto` para poder leerlo luego sin ids dinámicos.
 */
export function generarCamposCuotasVariables() {
    const totalEl = document.getElementById('tar-var-cuotas');
    const contenedor = document.getElementById('tar-var-montos');
    if (!totalEl || !contenedor) return;

    const total = parseInt(totalEl.value, 10);
    contenedor.innerHTML = '';

    if (!Number.isFinite(total) || total < 1) {
        actualizarTotalCuotasVariables();
        return;
    }

    const fragmento = document.createDocumentFragment();
    for (let i = 1; i <= total; i++) {
        const fila = document.createElement('div');
        fila.className = 'flex items-center gap-2';

        const etiqueta = document.createElement('label');
        etiqueta.className = 'text-[11px] text-gray-600 w-24 shrink-0';
        etiqueta.setAttribute('for', `tar-var-monto-${i}`);
        etiqueta.textContent = `Cuota ${i}/${total}`;

        const input = document.createElement('input');
        input.type = 'text';
        input.inputMode = 'decimal';
        input.id = `tar-var-monto-${i}`;
        input.dataset.cuotaMonto = String(i);
        input.dataset.mascara = 'moneda';
        input.placeholder = '0,00';
        input.className = 'w-full p-2 text-xs border rounded-xl bg-gray-50';
        input.addEventListener('input', actualizarTotalCuotasVariables);
        aplicarMascaraMonedaEnInput(input);

        fila.appendChild(etiqueta);
        fila.appendChild(input);
        fragmento.appendChild(fila);
    }

    contenedor.appendChild(fragmento);
    actualizarTotalCuotasVariables();
}

/**
 * Guarda una compra en cuotas con montos distintos por cuota.
 *
 * No pide "cuota inicio": una compra variable se carga desde la
 * cuota 1 porque el monto de cada cuota es individual.
 */
export function guardarCompraTarjetaVariable(e) {
    e.preventDefault();
    const mesInicio = obtenerMesActual();
    const conceptoBase = document.getElementById('tar-var-concepto').value.trim();
    const totalCuotas = parseInt(document.getElementById('tar-var-cuotas').value, 10);

    if (!conceptoBase) {
        mostrarNotificacion('La compra necesita un concepto.', 'warning');
        return;
    }
    if (!Number.isFinite(totalCuotas) || totalCuotas < 1) {
        mostrarNotificacion('El total de cuotas debe ser 1 o más.', 'warning');
        return;
    }

    const montos = leerMontosCuotasVariables(totalCuotas);
    const { generadas } = generarCuotasPlan({
        mesInicio,
        conceptoBase,
        cuotaInicio: 1,
        totalCuotas,
        montos
    });

    document.getElementById('form-tarjeta-variable').reset();
    const contenedorMontos = document.getElementById('tar-var-montos');
    if (contenedorMontos) contenedorMontos.innerHTML = '';
    actualizarTotalCuotasVariables();
    guardarYRenderizar();
    notificarExito(`Programadas ${generadas} cuotas`);
}

/**
 * Conmuta entre la carga de cuotas iguales y la de cuotas variables.
 *
 * @param {'iguales'|'variables'} modo
 */
export function cambiarModoCargaCuotas(modo) {
    const esIguales = modo !== 'variables';
    const panelIguales = document.getElementById('panel-cuotas-iguales');
    const panelVariables = document.getElementById('panel-cuotas-variables');
    const btnIguales = document.getElementById('btn-modo-cuotas-iguales');
    const btnVariables = document.getElementById('btn-modo-cuotas-variables');

    if (panelIguales) panelIguales.classList.toggle('hidden', !esIguales);
    if (panelVariables) panelVariables.classList.toggle('hidden', esIguales);

    // El estado activo se marca con clases y con aria-pressed: el
    // color distingue a simple vista y aria lo anuncia en lectores
    // de pantalla.
    const marcar = (btn, activo) => {
        if (!btn) return;
        btn.classList.toggle('bg-purple-600', activo);
        btn.classList.toggle('text-white', activo);
        btn.classList.toggle('bg-gray-100', !activo);
        btn.classList.toggle('text-gray-600', !activo);
        btn.setAttribute('aria-pressed', activo ? 'true' : 'false');
    };
    marcar(btnIguales, esIguales);
    marcar(btnVariables, !esIguales);
}

/**
 * Abre el editor de UNA cuota puntual: concepto y monto de esa fila.
 * No toca el resto del plan.
 *
 * @param {string} id ID del gasto (la cuota) a editar
 */
export function editarCuota(id) {
    const mes = obtenerMesActual();
    const gasto = (db.gastos && db.gastos[mes])
        ? db.gastos[mes].find(g => coincideId(g.id, id))
        : null;
    const card = document.getElementById('card-editar-cuota');
    if (!gasto || normalizarCategoria(gasto.categoria) !== 'cuotas' || !card) {
        mostrarNotificacion('No se encontró la cuota a editar.', 'warning');
        return;
    }

    document.getElementById('ec-id').value = gasto.id;
    document.getElementById('ec-concepto').value = gasto.concepto;
    document.getElementById('ec-monto').value = formatearTextoMoneda(gasto.monto);

    // Los dos editores son excluyentes: abrir uno cierra el otro para
    // que no queden dos formularios pisándose.
    const cardPlan = document.getElementById('card-editar-plan');
    if (cardPlan) cardPlan.classList.add('hidden');
    card.classList.remove('hidden');
    window.scrollTo({ top: 300, behavior: 'smooth' });
}

export function guardarEdicionCuota(e) {
    e.preventDefault();
    const mes = obtenerMesActual();
    const id = document.getElementById('ec-id').value;
    const concepto = document.getElementById('ec-concepto').value.trim();
    const monto = aNumero(document.getElementById('ec-monto').value);

    const gasto = (db.gastos && db.gastos[mes])
        ? db.gastos[mes].find(g => coincideId(g.id, id))
        : null;
    if (!gasto) {
        // No se inventa el gasto si desapareció (la persona pudo
        // borrarlo o cambiar de mes mientras editaba).
        mostrarNotificacion('La cuota ya no existe: puede haberla eliminado o haber cambiado de mes.', 'warning');
        cancelarEdicionCuota();
        return;
    }
    if (!concepto) {
        mostrarNotificacion('El concepto no puede quedar vacío.', 'warning');
        return;
    }

    if (esPagado(gasto)) {
        if (!confirm('Esta cuota YA está PAGADA. ¿Confirmás cambiar el monto de una cuota ya pagada (plata cerrada)?')) {
            mostrarNotificacion('Edición cancelada.', 'info');
            return;
        }
    }

    gasto.concepto = concepto;
    gasto.monto = monto;

    cancelarEdicionCuota();
    guardarYRenderizar();
}

export function cancelarEdicionCuota() {
    const card = document.getElementById('card-editar-cuota');
    if (card) card.classList.add('hidden');
    const form = document.getElementById('form-editar-cuota');
    if (form) form.reset();
}

/**
 * Abre el editor del plan: concepto base, monto por cuota y total de
 * cuotas. Sólo abarca las cuotas EN ALCANCE (impagas del mes activo o
 * de meses futuros del mismo grupo); las pagadas y las de meses
 * pasados nunca se editan desde acá.
 *
 * El total se precarga con la CANTIDAD de cuotas en alcance y NO con
 * el `cuotaTotal` guardado en el string: si el plan tenía cuotas
 * pagadas, ese total ya no representa lo que queda por pagar, y
 * usarlo provocaba altas no deseadas al guardar.
 *
 * @param {string} grupoId
 */
export function editarPlanCuotas(grupoId) {
    const mesActual = obtenerMesActual();
    const enAlcance = cuotasEnAlcance(db.gastos || {}, grupoId, mesActual);
    const card = document.getElementById('card-editar-plan');
    if (enAlcance.length === 0 || !card) {
        mostrarNotificacion(
            'No hay cuotas pendientes del mes actual ni de meses futuros para este plan.',
            'warning'
        );
        return;
    }

    const primera = enAlcance[0].gasto;
    const partes = parsearCuota(primera.concepto);
    const base = partes ? partes.base : primera.concepto;

    document.getElementById('ep-grupo-id').value = String(grupoId);
    document.getElementById('ep-concepto').value = base;
    document.getElementById('ep-monto').value = formatearTextoMoneda(primera.monto);
    document.getElementById('ep-total').value = enAlcance.length;

    dibujarCuotasDelPlan(enAlcance);

    const cardCuota = document.getElementById('card-editar-cuota');
    if (cardCuota) cardCuota.classList.add('hidden');
    card.classList.remove('hidden');
    window.scrollTo({ top: 300, behavior: 'smooth' });
}

/**
 * Lista en el editor del plan EXACTAMENTE las cuotas que se van a
 * tocar (las que están en alcance). Es informativo: se construye por
 * DOM con textContent, nunca con innerHTML, porque el concepto es
 * texto que escribió la persona y podría traer etiquetas.
 *
 * @param {Array<{mes:string, gasto:Object}>} cuotas
 */
function dibujarCuotasDelPlan(cuotas) {
    const contenedor = document.getElementById('ep-cuotas-lista');
    if (!contenedor) return;

    contenedor.innerHTML = '';

    const titulo = document.createElement('p');
    titulo.className = 'text-[10px] font-bold text-gray-500 uppercase';
    titulo.textContent = `Cuotas a editar (${cuotas.length})`;

    const lista = document.createElement('ul');
    lista.className = 'space-y-0.5';

    for (const { mes, gasto } of cuotas) {
        const item = document.createElement('li');
        item.className = 'flex justify-between gap-2 text-[10px] text-gray-600';
        item.textContent = `${mes} · ${gasto.concepto} · ${formatARS(aNumero(gasto.monto))}`;
        lista.appendChild(item);
    }

    contenedor.appendChild(titulo);
    contenedor.appendChild(lista);
}

/**
 * Aplica la edición del plan.
 *
 * Reglas (el cálculo puro vive en js/negocio/cuotas-plan.js, así que
 * esto es sólo lectura de formulario, validación y aplicación):
 *   1. Sólo se toca el CONJUNTO EN ALCANCE: cuotas del mismo grupo,
 *      impagas y del mes activo o de meses futuros. Las pagadas y las
 *      de meses pasados quedan intactas.
 *   2. Crecer: agrega cuotas después de la última en alcance, mismo
 *      grupoId, sin duplicar por concepto.
 *   3. Reducir: quita SÓLO la cola en alcance.
 *   4. Renumerar y reescribir concepto/monto: sólo en alcance.
 *
 * MONTO: el formulario tiene un único campo de monto. Si el plan tiene
 * montos distintos por cuota y el campo quedó con el valor precargado
 * (la primera cuota en alcance), NO se reescriben los montos: guardar
 * sin cambios no debe aplanar un plan variable. Si el monto cambió, se
 * aplana adrede y el módulo emite el aviso correspondiente.
 */
export function guardarEdicionPlanCuotas(e) {
    e.preventDefault();
    const grupoId = document.getElementById('ep-grupo-id').value;
    const base = document.getElementById('ep-concepto').value.trim();
    const monto = aNumero(document.getElementById('ep-monto').value);
    const nuevoTotal = parseInt(document.getElementById('ep-total').value, 10);

    if (!base) {
        mostrarNotificacion('El concepto del plan no puede quedar vacío.', 'warning');
        return;
    }
    if (!Number.isFinite(nuevoTotal) || nuevoTotal < 1) {
        mostrarNotificacion('El total de cuotas debe ser 1 o más.', 'warning');
        return;
    }

    const mesActual = obtenerMesActual();
    const gastos = db.gastos || {};
    const enAlcance = cuotasEnAlcance(gastos, grupoId, mesActual);

    if (enAlcance.length === 0) {
        mostrarNotificacion(
            'El plan ya no tiene cuotas pendientes del mes actual ni de meses futuros.',
            'warning'
        );
        cancelarEdicionPlanCuotas();
        return;
    }

    // H6: verificar si alguna cuota en alcance ya está pagada.
    // Si hay cuotas pagadas, pedir confirmación explícita antes de guardar,
    // ya que se cambiaría el monto de una cuota YA PAGADA (plata cerrada).
    const hayPagadas = enAlcance.some(g => esPagado(g.gasto));
    if (hayPagadas) {
        const mensaje = 'Advertencia: Algunas cuotas de este plan ya están pagadas. ¿Estás seguro de que querés cambiar el monto de una cuota YA PAGADA?';
        if (!confirm(mensaje)) {
            mostrarNotificacion('Edición cancelada: no se guardaron los cambios.', 'info');
            cancelarEdicionPlanCuotas();
            return;
        }
    }

    // Montos deseados por cuota en alcance. Si el plan es variable y el
    // monto del formulario sigue siendo el de la primera cuota (es
    // decir, no se tocó), se pasan los montos ACTUALES para preservarlos.
    // En cualquier otro caso se aplana con el valor del formulario.
    const montosActuales = enAlcance.map(c => aNumero(c.gasto.monto));
    const esVariable = new Set(montosActuales.map(String)).size > 1;
    const montoSinCambios = esVariable && monto === montosActuales[0];
    const montos = montoSinCambios
        ? montosActuales
        : new Array(enAlcance.length).fill(monto);

    const plan = planificarEdicionPlan({
        cuotasPorMes: gastos,
        grupoId,
        mesActual,
        base,
        montos,
        nuevoTotal
    });

    aplicarPlanCuotas(plan);

    cancelarEdicionPlanCuotas();
    guardarYRenderizar();

    // Los avisos del plan (aplanado, cuota duplicada) se muestran tal
    // cual, antes del mensaje de éxito.
    for (const aviso of plan.avisos) {
        mostrarNotificacion(aviso.mensaje, aviso.tipo || 'info');
    }

    const finales = cuotasEnAlcance(db.gastos || {}, grupoId, mesActual);
    notificarExito(`Plan actualizado: ${finales.length} cuotas.`);
}

/**
 * Aplica sobre la base el plan calculado por planificarEdicionPlan.
 * Es el único punto donde esta edición muta `db.gastos`.
 *
 * Orden: bajas, actualizaciones y altas. Las altas van a meses
 * posteriores a la última cuota en alcance, así que no se pisan con
 * las bajas (que son la cola en alcance).
 *
 * @param {{actualizaciones:Array, altas:Array, bajas:Array}} plan
 */
function aplicarPlanCuotas(plan) {
    if (!db.gastos) db.gastos = {};

    // 1. Bajas: sacar las cuotas de la cola en alcance.
    for (const baja of plan.bajas) {
        const lista = db.gastos[baja.mes];
        if (Array.isArray(lista)) {
            db.gastos[baja.mes] = lista.filter(g => !coincideId(g.id, baja.id));
            if (db.gastos[baja.mes].length === 0) {
                delete db.gastos[baja.mes];
            }
        }
    }

    // 2. Actualizaciones: reescribir concepto, monto, número y total de
    //    las cuotas que cambiaron. Se busca por id en su mes: si la
    //    cuota desapareció (la borró la persona mientras editaba), se
    //    saltea sin romper el resto.
    for (const act of plan.actualizaciones) {
        const lista = db.gastos[act.mes];
        if (!Array.isArray(lista)) continue;
        const gasto = lista.find(g => coincideId(g.id, act.id));
        if (!gasto) continue;
        gasto.concepto = act.concepto;
        gasto.monto = act.monto;
        gasto.cuotaNro = act.cuotaNro;
        gasto.cuotaTotal = act.cuotaTotal;
    }

    // 3. Altas: agregar las cuotas nuevas en su mes.
    for (const alta of plan.altas) {
        if (!db.gastos[alta.mes]) db.gastos[alta.mes] = [];
        db.gastos[alta.mes].push(alta.gasto);
    }
}

export function cancelarEdicionPlanCuotas() {
    const card = document.getElementById('card-editar-plan');
    if (card) card.classList.add('hidden');
    const form = document.getElementById('form-editar-plan');
    if (form) form.reset();
    // La lista de cuotas en alcance se vacía para no dejar a la vista
    // un detalle de un plan que ya se cerró.
    const lista = document.getElementById('ep-cuotas-lista');
    if (lista) lista.innerHTML = '';
}

export function togglePagoGasto(id) {
    const mes = obtenerMesActual();
    const lista = (db.gastos && db.gastos[mes]) || [];
    const gasto = lista.find(g => coincideId(g.id, id));
    if (!gasto) {
        mostrarNotificacion('No se encontró el gasto a marcar.', 'warning');
        return;
    }
    if (gasto && gasto.pasado) {
        return mostrarNotificacion('Este gasto ya fue pasado al mes siguiente.', 'info');
    }
    if (gasto && gasto.origenCompartidoId) {
        return mostrarNotificacion('Este gasto proviene de Compartidos y su estado se actualiza automáticamente.', 'info');
    }
    // Se escribe SIEMPRE como booleano: es el atributo único de
    // estado en fijos, cuotas y únicos. Cualquier otro formato
    // heredado de un JSON importado se normaliza acá.
    gasto.pagado = !esPagado(gasto);
    guardarYRenderizar();
}

export function eliminarGasto(id) {
    const mes = obtenerMesActual();
    const lista = (db.gastos && db.gastos[mes]) || [];
    const gasto = lista.find(g => coincideId(g.id, id));
    if (!gasto || !confirm(`¿Estás seguro de que querés eliminar el gasto "${gasto.concepto}"?`)) return;

    if (normalizarCategoria(gasto.categoria) === 'fijos') {
        const conceptoTarget = normalizarTexto(gasto.concepto);
        const mesesFuturos = generarMesesFuturos(mes, 25);
        mesesFuturos.unshift(mes);
        mesesFuturos.forEach(mVal => {
            if (db.gastos && db.gastos[mVal]) {
                db.gastos[mVal] = db.gastos[mVal].filter(g => !(normalizarCategoria(g.categoria) === 'fijos' && normalizarTexto(g.concepto) === conceptoTarget));
            }
        });
    } else {
        db.gastos[mes] = lista.filter(g => !coincideId(g.id, id));
    }
    guardarYRenderizar();
}

// 4.C. Pasivos, Deseos y Utilidades (Dólar, WhatsApp)
let pasivoEditandoId = null;

function actualizarEstadoFormularioPasivo(pasivo = null) {
    const form = document.getElementById('form-pasivo');
    const inputNombre = document.getElementById('pas-nombre');
    const inputKeyword = document.getElementById('pas-keyword');
    const titulo = document.getElementById('titulo-form-pasivo');
    const btnSubmit = document.getElementById('btn-submit-pasivo');
    const btnCancelar = document.getElementById('btn-cancelar-edicion-pasivo');

    if (pasivo) {
        pasivoEditandoId = pasivo.id;
        if (inputNombre) inputNombre.value = pasivo.nombre || '';
        if (inputKeyword) inputKeyword.value = pasivo.keyword || '';
        if (titulo) titulo.textContent = 'Editar agrupación de deuda';
        if (btnSubmit) btnSubmit.textContent = 'Guardar cambios';
        if (btnCancelar) btnCancelar.classList.remove('hidden');
    } else {
        pasivoEditandoId = null;
        if (form) form.reset();
        if (titulo) titulo.textContent = 'Agrupar deudas manualmente';
        if (btnSubmit) btnSubmit.textContent = 'Guardar agrupación';
        if (btnCancelar) btnCancelar.classList.add('hidden');
    }
}

export function editarPasivo(id) {
    const lista = Array.isArray(db.pasivos) ? db.pasivos : [];
    const pasivo = lista.find(p => coincideId(p.id, id));
    if (!pasivo) {
        return notificarAdvertencia('No se encontró la agrupación de deuda a editar.');
    }
    actualizarEstadoFormularioPasivo(pasivo);
    const form = document.getElementById('form-pasivo');
    if (form && typeof form.scrollIntoView === 'function') {
        form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    document.getElementById('pas-nombre')?.focus();
}

export function cancelarEdicionPasivo() {
    actualizarEstadoFormularioPasivo(null);
}

export function guardarReglaPasivo(e) {
    e.preventDefault();
    const keyword = (document.getElementById('pas-keyword')?.value || '').trim().toLowerCase();
    const nombre = (document.getElementById('pas-nombre')?.value || '').trim();
    if (!nombre || !keyword) {
        return notificarAdvertencia('Completá el nombre de la deuda y la palabra clave.');
    }
    if (!Array.isArray(db.pasivos)) db.pasivos = [];

    if (pasivoEditandoId !== null) {
        const idx = db.pasivos.findIndex(p => coincideId(p.id, pasivoEditandoId));
        if (idx !== -1) {
            const actual = db.pasivos[idx];
            db.pasivos[idx] = {
                ...actual,
                id: actual.id,
                nombre,
                keyword,
                excluidos: Array.isArray(actual.excluidos) ? actual.excluidos : []
            };
            actualizarEstadoFormularioPasivo(null);
            guardarYRenderizar();
            notificarExito('Agrupación de deuda actualizada.');
            return;
        }
        actualizarEstadoFormularioPasivo(null);
    }

    db.pasivos.push({ id: generarId(), keyword, nombre, excluidos: [] });
    actualizarEstadoFormularioPasivo(null);
    guardarYRenderizar();
    notificarExito('Agrupación de deuda agregada.');
}

export function eliminarPasivo(id) {
    if (pasivoEditandoId !== null && coincideId(pasivoEditandoId, id)) {
        actualizarEstadoFormularioPasivo(null);
    }
    pasivosExpandidos.delete(String(id));
    db.pasivos = (db.pasivos || []).filter(p => !coincideId(p.id, id));
    guardarYRenderizar();
}

function asegurarPasivosAutoPrefs() {
    if (!db.pasivosAutoPrefs || typeof db.pasivosAutoPrefs !== 'object' || Array.isArray(db.pasivosAutoPrefs)) {
        db.pasivosAutoPrefs = { confirmados: [], ocultos: [], separados: [] };
    }
    if (!Array.isArray(db.pasivosAutoPrefs.confirmados)) db.pasivosAutoPrefs.confirmados = [];
    if (!Array.isArray(db.pasivosAutoPrefs.ocultos)) db.pasivosAutoPrefs.ocultos = [];
    if (!Array.isArray(db.pasivosAutoPrefs.separados)) db.pasivosAutoPrefs.separados = [];
    return db.pasivosAutoPrefs;
}

function confirmarDeudaAuto(clave) {
    const key = String(clave || '').trim();
    if (!key) return;
    const prefs = asegurarPasivosAutoPrefs();
    prefs.ocultos = prefs.ocultos.filter(c => c !== key);
    if (!prefs.confirmados.includes(key)) {
        prefs.confirmados.push(key);
    }
    guardarYRenderizar();
    notificarExito('Deuda confirmada en tu lista.');
}

function ocultarDeudaAuto(clave) {
    const key = String(clave || '').trim();
    if (!key) return;
    const prefs = asegurarPasivosAutoPrefs();
    prefs.confirmados = prefs.confirmados.filter(c => c !== key);
    if (!prefs.ocultos.includes(key)) {
        prefs.ocultos.push(key);
    }
    pasivosExpandidos.delete(key);
    guardarYRenderizar();
    notificarInfo('Deuda ocultada. Podés restaurarla cuando quieras.');
}

function restaurarDeudaAuto(clave) {
    const key = String(clave || '').trim();
    if (!key) return;
    const prefs = asegurarPasivosAutoPrefs();
    prefs.ocultos = prefs.ocultos.filter(c => c !== key);
    guardarYRenderizar();
    notificarExito('Deuda restaurada a tu lista.');
}

function separarDeudaAuto(clave) {
    const key = String(clave || '').trim();
    if (!key) return;
    const prefs = asegurarPasivosAutoPrefs();
    if (!prefs.separados.includes(key)) {
        prefs.separados.push(key);
    }
    pasivosExpandidos.delete(key);
    guardarYRenderizar();
    notificarInfo('Deuda separada en sus planes individuales.');
}

function reagruparDeudaAuto(clave) {
    const key = String(clave || '').trim();
    if (!key) return;
    const prefs = asegurarPasivosAutoPrefs();
    prefs.separados = prefs.separados.filter(c => c !== key);
    guardarYRenderizar();
    notificarExito('Deuda reagrupada nuevamente.');
}

function toggleDeudasOcultas(el) {
    deudasOcultasExpandido = !deudasOcultasExpandido;
    const lista = document.querySelector('[data-deudas-ocultas-lista]');
    if (lista) {
        lista.classList.toggle('hidden', !deudasOcultasExpandido);
    }
    if (el) {
        el.setAttribute('aria-expanded', deudasOcultasExpandido ? 'true' : 'false');
        const icono = el.querySelector('[data-deudas-ocultas-icono]');
        if (icono) {
            icono.textContent = deudasOcultasExpandido ? '▲' : '▼';
        }
    }
}

export function actualizarPasivosConsolidados() {
    const lista = Array.isArray(db.pasivos) ? db.pasivos : [];
    const autoVisibles = obtenerDeudasAutomaticas().filter(d => d.estado !== 'oculta');
    renderizarTodo();
    const totalGrupos = lista.length + autoVisibles.length;
    if (totalGrupos === 0) {
        return notificarInfo('No hay deudas pendientes registradas.');
    }
    let totalCuotas = 0;
    let totalDeuda = 0;
    autoVisibles.forEach(d => {
        totalCuotas += d.calculo.cuotasRestantes;
        totalDeuda += d.calculo.totalDeuda;
    });
    lista.forEach(p => {
        const calc = calcularPasivoPorKeyword(p.keyword, p.excluidos);
        totalCuotas += calc.cuotasRestantes;
        totalDeuda += calc.totalDeuda;
    });
    notificarExito(`Deudas actualizadas (${totalGrupos} ${totalGrupos === 1 ? 'deuda' : 'deudas'}, ${totalCuotas} ${totalCuotas === 1 ? 'cuota pendiente' : 'cuotas pendientes'}, ${formatARS(totalDeuda)}).`);
}

function actualizarPasivoIndividual(id) {
    const lista = Array.isArray(db.pasivos) ? db.pasivos : [];
    const pasivo = lista.find(p => coincideId(p.id, id));
    if (!pasivo) {
        return notificarAdvertencia('No se encontró la deuda a actualizar.');
    }
    renderizarTodo();
    const calc = calcularPasivoPorKeyword(pasivo.keyword, pasivo.excluidos);
    notificarExito(`${pasivo.nombre}: ${calc.cuotasRestantes} ${calc.cuotasRestantes === 1 ? 'cuota pendiente' : 'cuotas pendientes'} (${formatARS(calc.totalDeuda)}).`);
}

function excluirConceptoPasivo(pasivoId, gastoId) {
    if (pasivoId === undefined || pasivoId === null || gastoId === undefined || gastoId === null || String(gastoId) === '') {
        return;
    }
    const lista = Array.isArray(db.pasivos) ? db.pasivos : [];
    const pasivo = lista.find(p => coincideId(p.id, pasivoId));
    if (!pasivo) {
        return notificarAdvertencia('No se encontró la agrupación de deuda.');
    }
    if (!Array.isArray(pasivo.excluidos)) {
        pasivo.excluidos = [];
    }
    const gastoKey = String(gastoId);
    if (!pasivo.excluidos.some(x => String(x) === gastoKey)) {
        pasivo.excluidos.push(gastoKey);
    }
    guardarYRenderizar();
    notificarInfo('Cuota quitada de esta agrupación. Podés restaurarla cuando quieras.');
}

function restaurarExcluidosPasivo(id) {
    const lista = Array.isArray(db.pasivos) ? db.pasivos : [];
    const pasivo = lista.find(p => coincideId(p.id, id));
    if (!pasivo) {
        return notificarAdvertencia('No se encontró la agrupación de deuda.');
    }
    const cantidad = Array.isArray(pasivo.excluidos) ? pasivo.excluidos.length : 0;
    pasivo.excluidos = [];
    guardarYRenderizar();
    notificarExito(`Se restauraron ${cantidad} ${cantidad === 1 ? 'cuota excluida' : 'cuotas excluidas'} en ${pasivo.nombre}.`);
}

export function guardarDeseo(e) {
    e.preventDefault();
    const concepto = document.getElementById('des-concepto').value.trim();
    const moneda = document.getElementById('des-moneda').value;
    const monto = aNumero(document.getElementById('des-monto').value);
    if (!db.deseos) db.deseos = [];
    db.deseos.push({ id: generarId(), concepto, moneda, monto });
    document.getElementById('form-deseo').reset();
    guardarYRenderizar();
}

export function eliminarDeseo(id) {
    db.deseos = (db.deseos || []).filter(d => d.id !== id);
    guardarYRenderizar();
}

export async function editarDolarManual() {
    const valorActual = db.dolar || 1250;
    const entrada = prompt('Cotización Dólar Oficial ($):', valorActual);
    if (entrada !== null && entrada.trim() !== '') {
        const num = parseFloat(entrada.replace(',', '.'));
        if (!isNaN(num) && num > 0) {
            db.dolar = num;
            await guardarYRenderizar();
        } else {
            mostrarNotificacion('Por favor, ingresá un número válido para el dólar.', 'warning');
        }
    }
}

export async function obtenerDolarOficialAPI() {
    try {
        const response = await fetch('https://dolarapi.com/v1/dolares/oficial');
        if (response.ok) {
            const data = await response.json();
            if (data && data.venta) {
                const cotizacion = parseFloat(data.venta);
                if (!isNaN(cotizacion) && cotizacion > 0) {
                    db.dolar = cotizacion;
                    renderizarTodo();
                }
            }
        }
    } catch (e) {
        console.warn('No se pudo sincronizar automáticamente la cotización del dólar:', e);
    }
}

export function limpiarFiltroGastos() {
    const input = document.getElementById('filtro-gastos');
    if (input) {
        input.value = '';
        input.focus();
    }
    filtroEstadoGastos = 'todos';
    renderizarTodo();
}

export function toggleFiltroEstadoGastos(estado) {
    if ((estado !== 'pendientes' && estado !== 'pagados') || filtroEstadoGastos === estado) {
        filtroEstadoGastos = 'todos';
    } else {
        filtroEstadoGastos = estado;
    }

    if (filtroEstadoGastos !== 'todos') {
        const mes = obtenerMesActual();
        const gastosMes = (db.gastos && db.gastos[mes]) || [];
        const filtroTexto = textoFiltroGastos();
        const coincidentes = gastosQueCoincidenFiltro(gastosMes, filtroTexto, filtroEstadoGastos);
        ['fijos', 'unicos', 'cuotas'].forEach(cat => {
            if (coincidentes.some(g => normalizarCategoria(g.categoria) === cat)) {
                gastosExpandidos[cat] = true;
            }
        });
    }

    renderizarTodo();
}

export function accionReporteWpGastos() {
    // Llamar directamente preserva el user gesture para Web Share API en Chrome Android
    return enviarReporteWhatsApp();
}

export async function enviarReporteWhatsApp() {
    try {
        const mes = obtenerMesActual();
        const filtroEl = document.getElementById('filtro-gastos');
        const filtroTexto = filtroEl ? (filtroEl.value || '').toLowerCase().trim() : '';
        const listaOriginal = (db.gastos && db.gastos[mes]) || [];

        // Toda la lógica del recibo vive en js/comprobante.js.
        // Acá sólo se lee el DOM, se delega y se abre WhatsApp.
        const comprobante = construirComprobante({
            gastos: listaOriginal,
            filtro: filtroTexto,
            periodo: mes
        });

        if (comprobante.vacio) {
            mostrarNotificacion('No hay conceptos para incluir en el comprobante.', 'warning');
            return;
        }

        const whatsappUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(comprobante.texto)}`;

        let blob;
        try {
            blob = await generarComprobantePngBlob(comprobante, {
                periodo: mes,
                filtro: filtroTexto
            });
        } catch (imgErr) {
            console.warn('No se pudo generar la imagen del comprobante, enviando solo texto:', imgErr);
            window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
            return;
        }

        if (typeof File === 'function' && navigator.canShare && typeof navigator.share === 'function') {
            const pngFile = new File([blob], 'comprobante-pagos.png', { type: 'image/png' });
            if (navigator.canShare({ files: [pngFile] })) {
                try {
                    await navigator.share({ files: [pngFile], text: comprobante.texto });
                    return;
                } catch (shareErr) {
                    if (shareErr && shareErr.name === 'AbortError') {
                        return;
                    }
                    console.warn('Web Share con imagen falló, usando descarga + WhatsApp:', shareErr);
                }
            }
        }

        // Fallback (PC o navegadores sin Web Share de archivos)
        const blobUrl = URL.createObjectURL(blob);
        try {
            const enlace = document.createElement('a');
            enlace.href = blobUrl;
            enlace.download = 'comprobante-pagos.png';
            document.body.appendChild(enlace);
            enlace.click();
            enlace.remove();
        } finally {
            setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
        }

        try {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                await navigator.clipboard.writeText(comprobante.texto);
            }
        } catch (clipErr) {
            console.warn('No se pudo copiar el texto al portapapeles:', clipErr);
        }

        window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
        mostrarNotificacion('Imagen descargada y texto copiado: adjuntala en WhatsApp', 'success');
    } catch (err) {
        console.error('Error al preparar reporte:', err);
        manejarError('Comprobante de gastos', err);
    }
}

export function toggleAcordeon(contentId, iconId) {
    const content = document.getElementById(contentId);
    const icon = document.getElementById(iconId);
    if (!content) return;
    if (content.classList.contains('hidden')) {
        content.classList.remove('hidden');
        if (icon) icon.style.transform = 'rotate(180deg)';
    } else {
        content.classList.add('hidden');
        if (icon) icon.style.transform = 'rotate(0deg)';
    }
}

export function cambiarTab(tabId) {
    document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
    const tabEl = document.getElementById('tab-' + tabId);
    if (tabEl) tabEl.classList.add('active');
    ['resumen', 'ingresos', 'gastos', 'compras', 'compartidos', 'pasivos', 'deseos', 'anual', 'instructivos'].forEach(t => {
        const btn = document.getElementById('nav-' + t);
        if (btn) {
            btn.className = (t === tabId) 
                ? "flex flex-col md:flex-row md:gap-1.5 items-center justify-center text-indigo-600 focus:outline-none py-1 md:py-1.5 md:px-3 md:rounded-lg font-bold shrink-0" 
                : "flex flex-col md:flex-row md:gap-1.5 items-center justify-center text-gray-400 hover:text-indigo-600 focus:outline-none py-1 md:py-1.5 md:px-3 md:rounded-lg shrink-0";
        }
    });
    window.scrollTo(0, 0);
    renderizarTodo();
    if (tabId === 'anual') setTimeout(renderizarGraficoAnual, 50);
    if (tabId === 'deseos') setTimeout(renderizarDeseosYProyeccion, 50);
    if (tabId === 'compras') setTimeout(renderizarCompras, 50);
    if (tabId === 'compartidos') setTimeout(renderizarCompartidos, 50);
    if (tabId === 'instructivos') setTimeout(renderizarInstructivos, 50);
}

/* =========================================================
   5. MOTOR DE RENDERIZADO Y GRÁFICOS
   ========================================================= */
// 5.A. Renderizado de gráficos (Chart.js)
export function renderizarGraficoAnual() {
    const ctx = document.getElementById('graficoAnual');
    const selectorAnio = document.getElementById('selector-anio');
    if (!ctx || !selectorAnio) return;
    const baseYear = selectorAnio.value;
    const labels = [], saldos = [];
    const mesesNombres = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

    for (let m = 1; m <= 12; m++) {
        const mKey = `${baseYear}-${m < 10 ? '0' + m : m}`;
        labels.push(`${mesesNombres[m-1]} ${baseYear}`);
        saldos.push(calcularNetoMes(mKey).neto - calcularGastosMes(mKey).total);
    }

    if (myChart) myChart.destroy();
    myChart = new Chart(ctx, {
        type: 'line',
        data: { labels, datasets: [{ label: 'Saldo Real ($)', data: saldos, borderColor: '#4f46e5', backgroundColor: 'rgba(79, 70, 229, 0.1)', borderWidth: 2, fill: true, tension: 0.3 }] },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
    });
}

// 5.B. Renderizado integral de la UI (DOM updates)
/**
 * Guarda y vuelve a dibujar. El parámetro `motivo` es opcional:
 * los llamadores internos no lo pasan (quedan como 'auto'), y el
 * botón "Guardar" pasa 'manual' para que el usuario reciba
 * confirmación de que llegó a la nube.
 *
 * Devuelve el resultado de guardarTodo para que quien lo llame
 * (por ejemplo, el cierre por inactividad) pueda saber si el
 * guardado llegó a la nube. Ese contrato no cambia: sigue
 * devolviendo la promesa con {ok, destino, error} y sigue sin
 * resolverse hasta que la nube respondió.
 *
 * El orden interno SÍ cambió, y a propósito. Antes se esperaba a
 * guardarTodo (o sea, a Firebase) y recién después se renderizaba.
 * La copia local se escribe sincrónica dentro de guardarTodo, pero
 * la función se quedaba colgada de la red: el usuario tocaba
 * "Subir", el gasto se movía en memoria y la lista no cambiaba
 * hasta que respondía la nube. Si la paciencia se agotaba y volvía
 * a tocar, el menú ya se había cerrado y el segundo toque no hacía
 * nada. Ahora se arranca el guardado y se renderiza enseguida.
 *
 * @param {string} [motivo]
 * @returns {Promise<{ok:boolean, destino:string, error?:Error}>}
 */
import { iniciarAutoguardado, detenerAutoguardado } from './core/inactividad.js';

export async function guardarYRenderizar(motivo) {
    // 1. Se ARRANCA el guardado y no se espera. El cuerpo de
    //    guardarTodo corre sincrónico hasta su primer await, que es
    //    el de Firestore: cuando esta línea termina, la copia de
    //    localStorage ya está escrita y el evento db:cargado ya
    //    salió. La nube sigue en segundo plano.
    //
    //    Ojo con cambiarlo por dos llamadas separadas (una sólo
    //    local y otra a la nube): guardarTodo es el único que
    //    sanitiza y emite los eventos, y partirlo duplicaría esa
    //    lógica en dos lugares.
    const guardado = guardarTodo(motivo || 'edicion');

    // 2. La pantalla se actualiza YA, sin esperar a la nube. Antes
    //    esto iba después del await y era la causa del "hay que
    //    tocar dos veces".
    renderizarCuadriculaMeses();
    renderizarTodo();
    if (document.getElementById('tab-anual')?.classList.contains('active')) renderizarGraficoAnual();

    // 3. Se espera el resultado para devolverlo. El .catch de más
    //    abajo sólo existe para que la promesa original quede
    //    observada: si el render de arriba lanzara antes de este
    //    await, un fallo de red aparecería como "unhandled
    //    rejection" en lugar de llegar al llamador. Re-lanza, así
    //    que no se tapa ningún error.
    const resultado = await guardado.catch((error) => { throw error; });

    // Descargar JSON solo cuando el usuario apretó el botón "Guardar" ('manual')
    // y el guardado no fue bloqueado por candados de seguridad.
    const motivosConDescarga = new Set(['manual']);
    const guardadoBloqueado = resultado?.ok === false && ['nube-no-lista', 'anti-borrado', 'bloqueado', 'sesion-bloqueada'].includes(resultado.motivo);
    if (motivosConDescarga.has(motivo || 'edicion') && !guardadoBloqueado) {
        try {
            descargarJson(db, `cf_${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
            try {
                localStorage.setItem('cf:last_json_ts', String(Date.now()));
            } catch (_) {}
        } catch (e) {
            console.warn('[app] generar JSON al guardar:', e);
        }
    }

    return resultado;
}

// 5.B.1. Renderizar dólar
function renderizarDolar() {
    const dolarEl = document.getElementById('dolar-oficial-val');
    if (dolarEl) dolarEl.innerText = '$ ' + Number(db.dolar || 1250).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// 5.B.2. Renderizar resumen de ingresos
function renderizarResumenIngresos(ingCalc) {
    const recRem = document.getElementById('recibo-tot-rem');
    if (recRem) recRem.innerText = formatARS(ingCalc.rem);
    const recNoRem = document.getElementById('recibo-tot-norem');
    if (recNoRem) recNoRem.innerText = formatARS(ingCalc.norem);
    const recDed = document.getElementById('recibo-tot-ded');
    if (recDed) recDed.innerText = formatARS(ingCalc.ded);
    const recNeto = document.getElementById('recibo-neto-final');
    if (recNeto) recNeto.innerText = formatARS(ingCalc.neto);
}

// 5.B.3. Renderizar lista de ingresos con paginación
const ITEMS_POR_PAGINA = 20;
let paginaActualIngresos = 0;

function renderizarListaIngresos(ingresosMes) {
    const listIng = document.getElementById('lista-ingresos');
    if (!listIng) return;
    listIng.innerHTML = '';
    paginaActualIngresos = 0;

    delegar(listIng, 'click', {
        'eliminar-ingreso': (_el, id) => eliminarIngreso(id),
        'editar-ingreso': (_el, id) => editarIngreso(id)
    });

    // H4: computar básicos por trabajo para calcular porcentaje en pantalla.
    // Igual que calcularNetoDesde, usamos el último básico encontrado por trabajo.
    const basicosPorTrabajo = new Map();
    for (const ing of ingresosMes) {
        if (ing && ing.tipo === 'Basico') {
            basicosPorTrabajo.set(normalizarTexto(ing.trabajo), aNumero(ing.valor));
        }
    }
    
    const inicio = paginaActualIngresos * ITEMS_POR_PAGINA;
    const fin = inicio + ITEMS_POR_PAGINA;
    const itemsPagina = ingresosMes.slice(inicio, fin);
    
    itemsPagina.forEach(i => {
        // El trabajo se muestra como etiqueta aparte sólo si está
        // cargado: en la carga simple queda vacío y no ensucia la
        // fila con un chip vacío.
        const trabajoEtiqueta = (i.trabajo && String(i.trabajo).trim() !== '')
            ? `<span class="inline-block px-1.5 py-0.5 rounded text-[9px] font-medium mt-0.5 ml-1 bg-emerald-100 text-emerald-700">${escapeHTML(i.trabajo)}</span>`
            : '';
        // Mostrar valor calculado para porcentajes, o el valor formateado si no es %
        const valorMostrar = i.modo === 'porcentaje'
            ? valorCalculadoIngreso(i, basicosPorTrabajo)
            : formatARS(i.valor || 0);
        const etiquetaTipo = i.categoria
            ? escapeHTML(i.categoria)
            : escapeHTML(i.tipo || 'Ingreso');
        const idAttr = escapeHTML(String(i.id));
        const div = document.createElement('div');
        div.className = 'flex justify-between items-center bg-gray-50 p-2.5 rounded-xl border border-gray-100 text-xs';
        div.innerHTML = `<div><span class="font-bold block text-gray-800">${escapeHTML(i.concepto)}</span><span class="inline-block px-1.5 py-0.5 rounded text-[9px] font-medium mt-0.5 bg-indigo-100 text-indigo-700">${etiquetaTipo}</span>${trabajoEtiqueta}</div><div class="flex items-center space-x-1.5"><span class="font-mono font-bold text-gray-900 mr-1">${valorMostrar}</span><button type="button" data-accion="editar-ingreso" data-id="${idAttr}" aria-label="Editar ingreso" title="Editar ingreso" class="text-indigo-600 hover:text-indigo-800 text-xs p-1.5 rounded-lg hover:bg-indigo-50 transition"><i class="fa-solid fa-pen-to-square"></i></button><button type="button" data-accion="eliminar-ingreso" data-id="${idAttr}" aria-label="Eliminar ingreso" title="Eliminar ingreso" class="text-red-500 hover:text-red-700 text-xs p-1.5 rounded-lg hover:bg-red-50 transition"><i class="fa-solid fa-trash-can"></i></button></div>`;
        listIng.appendChild(div);
    });
    
    if (fin < ingresosMes.length) {
        const btnMas = document.createElement('button');
        btnMas.className = 'w-full py-2 mt-2 text-xs font-bold text-indigo-600 bg-indigo-50 rounded-xl hover:bg-indigo-100 transition';
        btnMas.textContent = `Cargar más (${ingresosMes.length - fin} restantes)`;
        btnMas.onclick = () => {
            paginaActualIngresos++;
            const nuevoInicio = paginaActualIngresos * ITEMS_POR_PAGINA;
            const nuevoFin = nuevoInicio + ITEMS_POR_PAGINA;
            ingresosMes.slice(nuevoInicio, nuevoFin).forEach(i => {
                const trabajoEtiqueta = (i.trabajo && String(i.trabajo).trim() !== '')
                    ? `<span class="inline-block px-1.5 py-0.5 rounded text-[9px] font-medium mt-0.5 ml-1 bg-emerald-100 text-emerald-700">${escapeHTML(i.trabajo)}</span>`
                    : '';
                // H4: Mostrar valor calculado para porcentajes, o el valor formateado si no es %
                const valorMostrar = i.modo === 'porcentaje'
                    ? valorCalculadoIngreso(i, basicosPorTrabajo)
                    : formatARS(i.valor || 0);
                const etiquetaTipo = i.categoria
                    ? escapeHTML(i.categoria)
                    : escapeHTML(i.tipo || 'Ingreso');
                const idAttr = escapeHTML(String(i.id));
                const div = document.createElement('div');
                div.className = 'flex justify-between items-center bg-gray-50 p-2.5 rounded-xl border border-gray-100 text-xs';
                div.innerHTML = `<div><span class="font-bold block text-gray-800">${escapeHTML(i.concepto)}</span><span class="inline-block px-1.5 py-0.5 rounded text-[9px] font-medium mt-0.5 bg-indigo-100 text-indigo-700">${etiquetaTipo}</span>${trabajoEtiqueta}</div><div class="flex items-center space-x-1.5"><span class="font-mono font-bold text-gray-900 mr-1">${valorMostrar}</span><button type="button" data-accion="editar-ingreso" data-id="${idAttr}" aria-label="Editar ingreso" title="Editar ingreso" class="text-indigo-600 hover:text-indigo-800 text-xs p-1.5 rounded-lg hover:bg-indigo-50 transition"><i class="fa-solid fa-pen-to-square"></i></button><button type="button" data-accion="eliminar-ingreso" data-id="${idAttr}" aria-label="Eliminar ingreso" title="Eliminar ingreso" class="text-red-500 hover:text-red-700 text-xs p-1.5 rounded-lg hover:bg-red-50 transition"><i class="fa-solid fa-trash-can"></i></button></div>`;
                listIng.appendChild(div);
            });
            if (nuevoFin >= ingresosMes.length) btnMas.remove();
        };
        listIng.appendChild(btnMas);
    }
}

// 5.B.4. Renderizar tarjetas de saldo
function renderizarTarjetasSaldo(ingCalc, gasCalc, saldoReal) {
    const cardSaldo = document.getElementById('card-saldo-real');
    if (cardSaldo) cardSaldo.innerText = formatARS(saldoReal);
    const cardIng = document.getElementById('card-total-ingresos');
    if (cardIng) cardIng.innerText = formatARS(ingCalc.neto);
    const cardEgr = document.getElementById('card-total-egresos');
    if (cardEgr) cardEgr.innerText = formatARS(gasCalc.total);
    const cardPag = document.getElementById('card-gastos-pagados');
    if (cardPag) cardPag.innerText = formatARS(gasCalc.pagado);
    const cardPen = document.getElementById('card-gastos-pendientes');
    if (cardPen) cardPen.innerText = formatARS(gasCalc.pendientes);
}

// 5.B.5. Renderizar desglose de egresos
function renderizarDesgloseEgresos(gasCalc) {
    const sumFijos = document.getElementById('summary-col-fijos');
    if (sumFijos) sumFijos.innerText = formatARS(gasCalc.fijos);
    const sumUnicos = document.getElementById('summary-col-unicos');
    if (sumUnicos) sumUnicos.innerText = formatARS(gasCalc.unicos);
    const sumCuotas = document.getElementById('summary-col-cuotas');
    if (sumCuotas) sumCuotas.innerText = formatARS(gasCalc.cuotas);
}

// 5.B.6. Renderizar totales de gastos
function renderizarTotalesGastos(ingCalc, gasCalc) {
    const resultadoMes = ingCalc.neto - gasCalc.total;
    const resultadoEl = document.getElementById('gastos-resultado-mes');
    const cardResultadoEl = document.getElementById('card-gastos-resultado');
    const esPositivo = resultadoMes >= 0;

    if (resultadoEl) {
        resultadoEl.innerText = formatARS(resultadoMes);
        resultadoEl.classList.remove('text-emerald-700', 'text-rose-700');
        resultadoEl.classList.add(esPositivo ? 'text-emerald-700' : 'text-rose-700');
    }
    if (cardResultadoEl) {
        cardResultadoEl.classList.remove(
            'bg-emerald-50', 'border-emerald-200',
            'bg-rose-50', 'border-rose-200'
        );
        if (esPositivo) {
            cardResultadoEl.classList.add('bg-emerald-50', 'border-emerald-200');
        } else {
            cardResultadoEl.classList.add('bg-rose-50', 'border-rose-200');
        }
    }

    const gastosSueldoEl = document.getElementById('gastos-sueldo-neto');
    if (gastosSueldoEl) gastosSueldoEl.innerText = formatARS(ingCalc.neto);
    const gastosDispEl = document.getElementById('gastos-saldo-disponible');
    const flujoCompartidos = calcularFlujoCompartidosMes(obtenerMesActual());
    const disponibleCaja = ingCalc.neto - gasCalc.pagado + flujoCompartidos.impactoCajaMes;
    if (gastosDispEl) gastosDispEl.innerText = formatARS(disponibleCaja);
    const totGen = document.getElementById('gastos-tot-general');
    if (totGen) totGen.innerText = formatARS(gasCalc.total);
    const totPag = document.getElementById('gastos-tot-pagado');
    if (totPag) totPag.innerText = formatARS(gasCalc.pagado);
    const totPen = document.getElementById('gastos-tot-pendiente');
    if (totPen) totPen.innerText = formatARS(gasCalc.pendientes);
}

// 5.B.7. Renderizar lista de gastos por categoría (colapsable)
let gastosExpandidos = { fijos: false, unicos: false, cuotas: false };
let filtroEstadoGastos = 'todos'; // 'todos' | 'pendientes' | 'pagados'

export function toggleGastosCategoria(categoria) {
    gastosExpandidos[categoria] = !gastosExpandidos[categoria];
    renderizarTodo();
}

function renderizarListaGastos(gastosFiltrados, gasCalc) {
    const listaFijos = document.getElementById('lista-gastos-fijos');
    const listaUnicos = document.getElementById('lista-gastos-unicos');
    const listaCuotas = document.getElementById('lista-gastos-cuotas');

    // OJO: los contenedores NO se vacían acá. Se vacían recién al
    // final, cuando los tres bloques están construidos (ver el forEach
    // de más abajo). Vaciar al entrar era el fallo del 9-oct-2026: si
    // crearItemGasto reventaba a mitad, la pantalla quedaba vacía y sin
    // el encabezado de la categoría.

    const gastosFijos = gastosFiltrados.filter(g => normalizarCategoria(g.categoria) === 'fijos');
    const gastosUnicos = gastosFiltrados.filter(g => normalizarCategoria(g.categoria) === 'unicos');
    const gastosCuotas = gastosFiltrados.filter(g => normalizarCategoria(g.categoria) === 'cuotas');

    function crearItemGasto(g) {
        const item = document.createElement('div');
        const esCuotas = normalizarCategoria(g.categoria) === 'cuotas';
        const pagado = esPagado(g);
        const desestimado = !!g.desestimado;
        const pasado = !!g.pasado;
        const tieneR = tieneRollover(g);

        // Colores tenues de fondo por tipo de gasto:
        // Fijos = ámbar tenue, Únicos = azul tenue, Cuotas = púrpura tenue.
        // Los gastos con rollover tienen un borde izquierdo distintivo.
        // Los gastos desestimados se muestran en gris/deshabilitado.
        let claseFondo = 'bg-gray-50 border-gray-100';
        if (desestimado) {
            claseFondo = 'bg-gray-100 border-gray-200 opacity-60';
        } else if (esCuotas) {
            claseFondo = 'bg-purple-50 border-purple-100';
        } else if (normalizarCategoria(g.categoria) === 'unicos') {
            claseFondo = 'bg-blue-50 border-blue-100';
        } else {
            claseFondo = 'bg-amber-50 border-amber-100';
        }

        item.className = `${claseFondo} rounded-xl p-2.5 border cursor-pointer active:scale-[0.98] transition`;
        if (tieneR && !desestimado) {
            item.className += ' border-l-4 border-l-amber-400';
        }

        // El ID viaja como dato en data-id, ya escapado, y no
        // interpolado dentro de JavaScript. Ver js/dom/delegacion.js.
        const idAttr = escapeHTML(String(g.id));
        // Para "Editar plan" el dato que viaja es el grupoId, no el id de
        // la fila: el editor de plan trabaja sobre todas las cuotas del
        // grupo. Sólo se ofrece el botón cuando el grupo existe.
        const tieneGrupo = typeof g.grupoId === 'string' && g.grupoId.trim() !== '';
        const concepto = escapeHTML(g.concepto || 'Sin concepto');
        const etiqueta = esCuotas ? 'Cuota / Tarjeta' : (normalizarCategoria(g.categoria) === 'unicos' ? 'Único' : 'Fijo');
        const fechaCorta = formatearFechaCorta(obtenerFechaCreacionGasto(g));
        const etiquetaConFecha = fechaCorta ? `${etiqueta} · ${escapeHTML(fechaCorta)}` : etiqueta;

        // Cadena de trazabilidad: si tiene cadenaOrigen, mostrar la cadena completa
        const cadenaOrigen = (typeof g.cadenaOrigen === 'string' && g.cadenaOrigen.trim() !== '')
            ? g.cadenaOrigen.trim()
            : '';
        const origenTxt = cadenaOrigen
            ? `<p class="text-[9px] text-amber-600 mt-0.5 font-medium">Viene de: ${escapeHTML(cadenaOrigen)}</p>`
            : (g.origenMes ? `<p class="text-[9px] text-gray-400 mt-0.5">Desde: ${escapeHTML(g.origenMes)}</p>` : '');
        const pasadoTxt = pasado ? `<p class="text-[9px] text-amber-700 mt-0.5">Pasado → ${escapeHTML(g.pasadoAMes || '')}</p>` : '';
        const desestimadoTxt = desestimado ? `<p class="text-[9px] text-gray-500 mt-0.5 italic">Desestimado (no cuenta)</p>` : '';
        const esCompartido = Boolean(g.origenCompartidoId);
        const badgeCompartido = esCompartido
            ? '<span class="inline-flex items-center px-1.5 py-0.5 rounded-md bg-indigo-100 text-indigo-700 text-[9px] font-bold ml-1 align-middle">Compartido</span>'
            : '';

        item.draggable = true;
        item.dataset.gastoId = g.id;
        // Sin stopPropagation: los botones dentro del menú desplegable
        // necesitan que el click burbujee al contenedor para que la delegación
        // (delegar) pueda ejecutar su acción. Solo el botón ⋮ (data-accion
        // "toggle-menu-gasto") abre/cierra el menú.
        // Los botones llevan draggable="false" a propósito. La fila
        // entera es arrastrable (item.draggable = true, más abajo) y
        // en los navegadores móviles el primer toque sobre un botón
        // hijo de una zona arrastrable a veces se lo queda el gesto
        // de arrastre: el click se pierde y hay que tocar dos veces.
        // Marcarlos como no arrastrables es la mitad del arreglo; la
        // otra está en configurarDragDropGastos, que cancela el
        // dragstart cuando el gesto nació en un botón.
        item.innerHTML = `
            <div class="flex justify-between items-center gap-2">
                <div class="min-w-0 flex-1">
                    <p class="font-bold text-xs ${pagado || pasado || desestimado ? 'line-through text-gray-400' : 'text-gray-800'} truncate">${concepto}${badgeCompartido}</p>
                    <p class="text-[10px] text-gray-500">${etiquetaConFecha}</p>
                    ${origenTxt}
                    ${pasadoTxt}
                    ${desestimadoTxt}
                </div>
                <div class="flex items-center gap-2">
                    <p class="font-mono font-bold text-xs ${pagado || pasado || desestimado ? 'line-through text-gray-400' : 'text-gray-900'}">${formatARS(g.monto)}</p>
                    <button draggable="false" class="gasto-menu-toggle w-11 h-11 flex items-center justify-center text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100 transition" data-accion="toggle-menu-gasto" data-id="${idAttr}" aria-label="Opciones del gasto" aria-expanded="false">
                        <i class="fa-solid fa-ellipsis-vertical"></i>
                    </button>
                </div>
            </div>
            <div class="gasto-menu hidden mt-2 pt-2 border-t border-gray-200" data-gasto-menu="${idAttr}">
                <div class="grid grid-cols-2 gap-2 mb-2">
                    <button draggable="false" data-accion="subir-al-principio" data-id="${idAttr}" class="py-2 min-h-[44px] bg-gray-100 hover:bg-gray-200 rounded-xl text-xs font-bold text-gray-700 transition" aria-label="Subir al principio de la lista">
                        <i class="fa-solid fa-angles-up mr-1"></i> Al principio
                    </button>
                    <button draggable="false" data-accion="al-final" data-id="${idAttr}" class="py-2 min-h-[44px] bg-gray-100 hover:bg-gray-200 rounded-xl text-xs font-bold text-gray-700 transition" aria-label="Enviar al final de la lista">
                        <i class="fa-solid fa-angles-down mr-1"></i> Al final
                    </button>
                    <button draggable="false" data-accion="subir-un-lugar" data-id="${idAttr}" class="py-2 min-h-[44px] bg-gray-100 hover:bg-gray-200 rounded-xl text-xs font-bold text-gray-700 transition" aria-label="Subir una posición">
                        <i class="fa-solid fa-arrow-up mr-1"></i> Subir
                    </button>
                    <button draggable="false" data-accion="bajar-un-lugar" data-id="${idAttr}" class="py-2 min-h-[44px] bg-gray-100 hover:bg-gray-200 rounded-xl text-xs font-bold text-gray-700 transition" aria-label="Bajar una posición">
                        <i class="fa-solid fa-arrow-down mr-1"></i> Bajar
                    </button>
                </div>
                ${esCompartido ? `
                <button draggable="false" type="button" disabled class="w-full py-2 min-h-[44px] mb-1 bg-gray-100 text-gray-400 rounded-xl text-xs font-bold text-left px-3 cursor-not-allowed" title="Gestionado desde Compartidos">
                    <i class="fa-solid fa-lock mr-2"></i> Pagado gestionado en Compartidos
                </button>
                ` : `
                <button draggable="false" data-accion="toggle-pago" data-id="${idAttr}" class="w-full py-2 min-h-[44px] mb-1 ${pagado ? 'bg-amber-50 hover:bg-amber-100 text-amber-700' : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700'} rounded-xl text-xs font-bold transition text-left px-3" aria-label="${pagado ? 'Marcar como pendiente' : 'Marcar como pagado'}">
                    <i class="fa-solid ${pagado ? 'fa-rotate-left' : 'fa-check'} mr-2"></i> ${pagado ? 'Marcar como pendiente' : 'Marcar como pagado'}
                </button>
                `}
                ${!esCuotas ? `
                <button draggable="false" data-accion="editar-gasto" data-id="${idAttr}" class="w-full py-2 min-h-[44px] mb-1 bg-indigo-50 hover:bg-indigo-100 rounded-xl text-xs font-bold text-indigo-700 transition text-left px-3" aria-label="Editar gasto">
                    <i class="fa-solid fa-pen mr-2"></i> Editar
                </button>
                ` : `
                <button draggable="false" data-accion="editar-cuota" data-id="${idAttr}" class="w-full py-2 min-h-[44px] mb-1 bg-indigo-50 hover:bg-indigo-100 rounded-xl text-xs font-bold text-indigo-700 transition text-left px-3" aria-label="Editar esta cuota">
                    <i class="fa-solid fa-pen mr-2"></i> Editar cuota
                </button>
                ${tieneGrupo ? `
                <button draggable="false" data-accion="editar-plan-cuotas" data-id="${escapeHTML(String(g.grupoId))}" class="w-full py-2 min-h-[44px] mb-1 bg-purple-50 hover:bg-purple-100 rounded-xl text-xs font-bold text-purple-700 transition text-left px-3" aria-label="Editar el plan de cuotas completo">
                    <i class="fa-solid fa-layer-group mr-2"></i> Editar plan
                </button>
                ` : ''}
                `}
                <button draggable="false" data-accion="eliminar-gasto" data-id="${idAttr}" class="w-full py-2 min-h-[44px] mb-1 bg-red-50 hover:bg-red-100 rounded-xl text-xs font-bold text-red-500 hover:text-red-700 transition text-left px-3" aria-label="Eliminar gasto">
                    <i class="fa-solid fa-trash-can mr-2"></i> Eliminar
                </button>
                <button draggable="false" data-accion="desestimar-gasto" data-id="${idAttr}" class="w-full py-2 min-h-[44px] mb-1 ${desestimado ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700' : 'bg-gray-100 hover:bg-gray-200 text-gray-700'} rounded-xl text-xs font-bold transition text-left px-3" aria-label="${desestimado ? 'Restaurar gasto (sí cuenta)' : 'Desestimar gasto (no cuenta)'}">
                    <i class="fa-solid ${desestimado ? 'fa-rotate-left' : 'fa-eye-slash'} mr-2"></i> ${desestimado ? 'Restaurar (sí cuenta)' : 'Desestimar (no cuenta)'}
                </button>
                ${!pagado ? `
                <button draggable="false" data-accion="pasar-al-siguiente" data-id="${idAttr}" class="w-full py-2 min-h-[44px] mb-1 bg-amber-50 hover:bg-amber-100 rounded-xl text-xs font-bold text-amber-700 transition text-left px-3" aria-label="Pasar al mes siguiente">
                    <i class="fa-solid fa-forward mr-2"></i> Pasar al mes siguiente
                </button>
                <button draggable="false" data-accion="pasar-al-anterior" data-id="${idAttr}" class="w-full py-2 min-h-[44px] mb-1 bg-sky-50 hover:bg-sky-100 rounded-xl text-xs font-bold text-sky-700 transition text-left px-3" aria-label="Pasar al mes anterior">
                    <i class="fa-solid fa-backward mr-2"></i> Pasar al mes anterior
                </button>
                ` : ''}
                ${tieneR ? `
                <button draggable="false" data-accion="deshacer-rollover" data-id="${idAttr}" class="w-full py-2 min-h-[44px] mb-1 bg-purple-50 hover:bg-purple-100 rounded-xl text-xs font-bold text-purple-700 transition text-left px-3" aria-label="Deshacer rollover">
                    <i class="fa-solid fa-rotate-left mr-2"></i> Deshacer rollover
                </button>
                ` : ''}
            </div>
        `;

        return item;
    }

    function crearBloqueCategoria(titulo, total, gastos, categoria, expandido) {
        const bloque = document.createElement('div');
        bloque.className = 'bg-white rounded-xl border border-gray-200 overflow-hidden';
        const icono = expandido ? '▲' : '▼';
        bloque.innerHTML = `
            <div class="flex justify-between items-center p-3 cursor-pointer hover:bg-gray-50 transition" data-accion="toggle-categoria" data-id="${categoria}" role="button" tabindex="0" aria-expanded="${expandido ? 'true' : 'false'}">
                <span class="font-bold text-xs text-gray-700">${titulo} (${gastos.length})</span>
                <div class="flex items-center gap-2">
                    <span class="font-mono font-bold text-xs text-gray-900">${formatARS(total)}</span>
                    <span class="text-[10px] text-gray-400">${icono}</span>
                </div>
            </div>
            ${expandido ? '<div class="px-3 pb-3 space-y-2 border-t border-gray-100 pt-2"></div>' : ''}
        `;
        if (expandido) {
            const container = bloque.querySelector('.px-3.pb-3');
            gastos.forEach(g => container.appendChild(crearItemGasto(g)));
        }
        return bloque;
    }

    // Un único listener por contenedor y tipo de evento, registrado
    // la primera vez. El render recrea los botones en cada llamada,
    // pero los contenedores viven en index.html, así que delegar una
    // vez alcanza y no hay que reconectar nada después.
    const acciones = {
        'toggle-categoria': (_el, id) => toggleGastosCategoria(id),
        'toggle-menu-gasto': (_el, id) => toggleMenuGasto(id),
        'subir-al-principio': (_el, id) => { subirGastoAlPrincipio(id); cerrarMenuGasto(); },
        'al-final': (_el, id) => { bajarGastoAlFinal(id); cerrarMenuGasto(); },
        'subir-un-lugar': (_el, id) => { subirGastoUnLugar(id); cerrarMenuGasto(); },
        'bajar-un-lugar': (_el, id) => { bajarGastoUnLugar(id); cerrarMenuGasto(); },
        'toggle-pago': (_el, id) => { togglePagoGasto(id); cerrarMenuGasto(); },
        'editar-gasto': (_el, id) => { editarGasto(id); cerrarMenuGasto(); },
        'editar-cuota': (_el, id) => { editarCuota(id); cerrarMenuGasto(); },
        'editar-plan-cuotas': (_el, id) => { editarPlanCuotas(id); cerrarMenuGasto(); },
        'eliminar-gasto': (_el, id) => { eliminarGasto(id); cerrarMenuGasto(); },
        'desestimar-gasto': (_el, id) => { desestimarGasto(id); cerrarMenuGasto(); },
        'pasar-al-siguiente': (_el, id) => { pasarGastoAlSiguiente(id); cerrarMenuGasto(); },
        'pasar-al-anterior': (_el, id) => { pasarGastoAlAnterior(id); cerrarMenuGasto(); },
        'deshacer-rollover': (_el, id) => { deshacerRollover(id); cerrarMenuGasto(); }
    };

    // Se construyen los TRES bloques COMPLETOS y recién después se
    // tocan los contenedores.
    //
    // Antes se vaciaban al entrar (innerHTML = '') y se construían
    // los ítems después: si crearItemGasto reventaba a mitad, la
    // pantalla quedaba vacía y sin el encabezado de la categoría. Es
    // exactamente el fallo del 9-oct-2026. Construir primero y
    // mostrar después deja el DOM anterior intacto cuando algo
    // falla, que es mucho menos grave que una lista vacía.
    //
    // En el camino feliz el resultado es idéntico: mismos bloques,
    // mismo orden, mismas delegaciones.
    const contenedores = [listaFijos, listaUnicos, listaCuotas];
    const bloques = [
        listaFijos && crearBloqueCategoria('Fijos', gasCalc.fijos, gastosFijos, 'fijos', gastosExpandidos.fijos),
        listaUnicos && crearBloqueCategoria('Únicos', gasCalc.unicos, gastosUnicos, 'unicos', gastosExpandidos.unicos),
        listaCuotas && crearBloqueCategoria('Cuotas', gasCalc.cuotas, gastosCuotas, 'cuotas', gastosExpandidos.cuotas)
    ];

    contenedores.forEach((lista, i) => {
        if (!lista || !bloques[i]) return;
        delegar(lista, 'click', acciones);
        configurarDragDropGastos(lista);
        // Recién acá se reemplaza: si la construcción de arriba
        // lanzó, esta línea nunca corre y queda lo que había.
        lista.innerHTML = '';
        lista.appendChild(bloques[i]);
    });
}

/* Registro de contenedores que ya tienen el drag & drop conectado.
   Mismo patrón que js/dom/delegacion.js: WeakMap por elemento y Set
   de marcas, con retorno temprano.

   Hace falta porque renderizarListaGastos llama a
   configurarDragDropGastos en CADA render, y los contenedores
   (lista-gastos-fijos / -unicos / -cuotas) son nodos fijos de
   index.html que no se recrean: sólo se les vacía el innerHTML.
   Sin este registro, cada render sumaba 8 listeners más sobre el
   mismo nodo. El efecto se vio en la auditoría: a la quinta
   pantalla pintada, un solo drop ejecutaba el movimiento 5 veces y
   escribía 5 veces en Firestore, moviendo el gasto 5 posiciones en
   cascada. Y el problema crecía con cada render.

   La marca es una sola y no una por tipo de evento a propósito:
   los 8 handlers comparten el estado `origenGesto`, así que se
   conectan como una unidad o no se conectan. */
const dragGastosRegistrado = new WeakMap();

/**
 * Conecta el arrastre de filas sobre un contenedor de gastos.
 * Idempotente: la segunda llamada sobre el mismo contenedor no
 * vuelve a registrar nada.
 *
 * @param {Element} listaContainer
 * @returns {boolean} true si conectó ahora, false si ya estaba
 */
function configurarDragDropGastos(listaContainer) {
    if (!listaContainer) return false;

    const marcas = dragGastosRegistrado.get(listaContainer) || new Set();
    if (marcas.has('drag')) return false;
    marcas.add('drag');
    dragGastosRegistrado.set(listaContainer, marcas);

    // Dónde empezó el gesto. El dragstart llega con e.target = la
    // fila arrastrable (el "source node" del arrastre), aunque el
    // toque haya empezado sobre un botón hijo: mirando sólo
    // e.target es imposible saberlo. Hay que acordarse en
    // pointerdown / mousedown / touchstart, que sí burbujean desde
    // el botón.
    let origenGesto = null;
    ['pointerdown', 'mousedown', 'touchstart'].forEach((tipo) => {
        listaContainer.addEventListener(tipo, (e) => { origenGesto = e.target; }, true);
    });

    // ¿El gesto nació sobre un botón (⋮, Subir, Bajar, Eliminar…)?
    // En Mobile Chrome el primer toque sobre un botón dentro de una
    // fila draggable a veces se lo queda el gesto de arrastre y el
    // click se pierde: hay que tocar dos veces. Cancelar el
    // dragstart en ese caso le devuelve el toque al click, que es
    // lo que la persona quiso hacer.
    const gestoEnBoton = () => !!(origenGesto && typeof origenGesto.closest === 'function'
        && origenGesto.closest('button, [role="button"], [data-accion]'));

    listaContainer.addEventListener('dragstart', (e) => {
        if (gestoEnBoton()) {
            e.preventDefault();
            origenGesto = null;
            return;
        }
        const item = e.target.closest('[data-gasto-id]');
        if (item) {
            e.dataTransfer.setData('text/plain', item.dataset.gastoId);
            item.classList.add('opacity-50');
        }
    }, true);
    listaContainer.addEventListener('dragend', (e) => {
        origenGesto = null;
        const item = e.target.closest('[data-gasto-id]');
        if (item) item.classList.remove('opacity-50');
    }, true);
    listaContainer.addEventListener('dragover', (e) => {
        const item = e.target.closest('[data-gasto-id]');
        if (item) {
            e.preventDefault();
            item.classList.add('ring-2', 'ring-indigo-400');
        }
    }, true);
    listaContainer.addEventListener('dragleave', (e) => {
        const item = e.target.closest('[data-gasto-id]');
        if (item) item.classList.remove('ring-2', 'ring-indigo-400');
    }, true);
    listaContainer.addEventListener('drop', async (e) => {
        origenGesto = null;
        const item = e.target.closest('[data-gasto-id]');
        if (!item) return;
        e.preventDefault();
        item.classList.remove('ring-2', 'ring-indigo-400');
        const draggedId = e.dataTransfer.getData('text/plain');
        const targetId = item.dataset.gastoId;
        if (!draggedId || draggedId === targetId) return;
        await moverGastoArrastrado(draggedId, targetId, e);
    }, true);

    return true;
}

/**
 * Arma la lista con `movido` pegado a `referencia` EN EL ORDEN
 * VISIBLE, no en el orden del array.
 *
 * La pantalla agrupa por categoría y manda pasados y pagados al
 * final, así que dos gastos de bloques distintos pueden estar
 * lejísimos en la pantalla y pegados en el array (o al revés).
 * Insertar "al lado de" en el array crudo producía swaps que no se
 * veían. Acá se mide sobre el orden que la persona está mirando:
 * se saca el móvil, se busca dónde queda la referencia en ESE
 * orden, y se la inserta justo antes o justo después.
 *
 * La mutación es mínima: el resto de los ítems queda en el mismo
 * orden relativo, sólo se mueve uno.
 *
 * @param {Array<Object>} lista Array del mes
 * @param {Object} movido Gasto arrastrado
 * @param {Object} referencia Gasto sobre el que se soltó
 * @param {boolean} ante true = antes, false = después
 * @param {string} filtro Texto del buscador ya normalizado
 * @returns {Array<Object>|null} Propuesta, o null si no se puede
 */
function armarInsercionVisible(lista, movido, referencia, ante, filtro, filtroEstado = 'todos') {
    const resto = lista.filter(g => g !== movido);
    // El orden visible SIN el móvil: es contra este que se mide la
    // referencia, porque el móvil ya no está en la lista.
    const visibles = ordenarGastosParaVista(resto, filtro, filtroEstado);
    const posRef = visibles.indexOf(referencia);
    if (posRef === -1) return null;

    const lugar = ante ? posRef : posRef + 1;
    if (lugar <= 0) {
        resto.unshift(movido);
        return resto;
    }

    // El ancla es el ítem que debe quedar INMEDIATAMENTE antes en
    // pantalla. Se inserta pegado a ella en el array: dentro de un
    // mismo bloque, el orden visible es el orden del array, así que
    // alcanza. Los ítems de otros bloques que haya en el medio no
    // afectan nada.
    const ancla = visibles[lugar - 1];
    const idxAncla = resto.indexOf(ancla);
    if (idxAncla === -1) return null;

    resto.splice(idxAncla + 1, 0, movido);
    return resto;
}

/**
 * ¿Se soltó sobre la mitad de arriba del renglón destino?
 *
 * La prueba de clientY es explícita contra null/undefined y no
 * "si es truthy": clientY === 0 es un drop perfectamente válido,
 * pegado al borde superior de la ventana, y con la prueba truthy
 * caía siempre al "después", incluso soltando arriba de la mitad.
 *
 * @param {Object} e Evento de drop
 * @param {Element|null} targetEl Renglón destino
 * @returns {boolean} true = insertar antes; false = después
 */
function soltoEnMitadSuperior(e, targetEl) {
    if (!e || e.clientY == null || !targetEl
        || typeof targetEl.getBoundingClientRect !== 'function') {
        // Sin posición no se puede saber. Se inserta después, que es
        // el comportamiento histórico y el menos sorprendente: no
        // adelanta al renglón sobre el que se soltó.
        return false;
    }
    const rect = targetEl.getBoundingClientRect();
    return (e.clientY - rect.top) < rect.height / 2;
}

/**
 * Mueve un gasto arrastrado hasta el lado del renglón sobre el que
 * se soltó, EN EL ORDEN VISIBLE.
 *
 * Mismas reglas que los botones de subir/bajar, y por la misma
 * razón: si el drop cruzara de bloque (otra categoría, o de
 * pendiente a pagado), el array cambiaría y la pantalla no, así que
 * la persona vería que el arrastre "no hizo nada". En esos casos se
 * deja todo como estaba. Mover dentro del mismo bloque siempre se
 * ve.
 *
 * @param {string} idOrigen ID del gasto arrastrado
 * @param {string} idDestino ID del renglón sobre el que se soltó
 * @param {Object} e Evento de drop (para leer clientY y el destino)
 * @returns {Promise<void>}
 */
async function moverGastoArrastrado(idOrigen, idDestino, e) {
    const mes = obtenerMesActual();
    const lista = (db.gastos && db.gastos[mes]) || [];

    const movido = lista.find(g => g && coincideId(g.id, idOrigen));
    const destino = lista.find(g => g && coincideId(g.id, idDestino));
    if (!movido || !destino) return;      // id inexistente: no lanza
    if (movido === destino) return;        // soltado sobre sí mismo

    // El renglón sobre el que se soltó. Se busca comparando
    // dataset, nunca con un selector interpolado: los IDs pueden
    // traer "+", comillas o corchetes, que rompen el selector CSS y
    // harían fallar la búsqueda en silencio.
    let targetEl = null;
    if (e && e.target && typeof e.target.closest === 'function') {
        targetEl = e.target.closest('[data-gasto-id]');
    }
    if (!targetEl && e && e.currentTarget && typeof e.currentTarget.querySelectorAll === 'function') {
        const items = e.currentTarget.querySelectorAll('[data-gasto-id]');
        for (const item of items) {
            if (item.dataset.gastoId === String(idDestino)) { targetEl = item; break; }
        }
    }

    // ¿Se ven en el mismo bloque? Si no, el movimiento no se vería.
    if (!mismoBloqueVisible(movido, destino)) return;

    const filtro = textoFiltroGastos();
    const visibles = ordenarGastosParaVista(lista, filtro, filtroEstadoGastos);
    // Si alguno de los dos no está en pantalla (filtrado, o categoría
    // que no se dibuja), no hay adónde moverlo que se note.
    if (visibles.indexOf(movido) === -1 || visibles.indexOf(destino) === -1) return;

    const propuesta = armarInsercionVisible(
        lista, movido, destino, soltoEnMitadSuperior(e, targetEl), filtro, filtroEstadoGastos
    );

    if (!aplicarReordenVisible(lista, propuesta, visibles, filtro, filtroEstadoGastos)) return;

    replicarOrdenGastosHaciaAdelante(db.gastos, mes);
    guardarYRenderizar();
}

/* =========================================================
   5.B.7.A. REORDENAMIENTO DE GASTOS (SUBIR / BAJAR)
   =========================================================
   Funciones para mover gastos dentro de la lista sin drag & drop,
   pensadas para el menú contextual touch.

   Todas las movidas se calculan sobre el orden que la persona VE
   en pantalla (ver ordenarGastosParaVista), no sobre el orden
   crudo del array. La lista se agrupa por categoría (fijos,
   únicos, cuotas) y dentro de cada grupo van primero los
   pendientes y al final los pasados y los pagados. Ese agrupamiento
   es una decisión de producto y NO se toca; lo que se corrigió es
   mover el ítem respecto de su vecino visible, que es lo que
   entiende cualquiera por "subir un lugar". Antes el swap se hacía
   sobre el array y, si el vecino era de otro grupo, la pantalla no
   cambiaba: el gasto parecía no haberse movido.
   ========================================================= */

/**
 * Texto del buscador de gastos, normalizado igual que en el
 * render (minúsculas y sin espacios de sobra).
 * @returns {string} '' si no hay buscador en el DOM
 */
function textoFiltroGastos() {
    const filtroEl = document.getElementById('filtro-gastos');
    return filtroEl ? (filtroEl.value || '').toLowerCase().trim() : '';
}

/**
 * Gastos que pasan el filtro de texto del buscador y el filtro de estado.
 *
 * El filtrado vive acá, y no replicado en cada lugar, porque el
 * reordenamiento necesita exactamente el mismo criterio que el
 * render para saber qué está viendo la persona.
 *
 * @param {Array<Object>} gastos Lista del mes
 * @param {string} [filtroTexto] Texto ya normalizado (minúsculas)
 * @param {'todos'|'pendientes'|'pagados'} [filtroEstado='todos'] Estado activo
 * @returns {Array<Object>} Copia filtrada (nunca el array original)
 */
function gastosQueCoincidenFiltro(gastos, filtroTexto = '', filtroEstado = 'todos') {
    const lista = Array.isArray(gastos) ? gastos : [];
    const texto = (filtroTexto || '').trim();
    if (!texto && filtroEstado === 'todos') return lista.slice();
    // Se exige que concepto sea string y que el gasto exista: con
    // un elemento null en la lista, el filter original reventaba
    // con un TypeError y se llevaba puesto medio render.
    return lista.filter(g => {
        if (!g) return false;
        if (texto && (typeof g.concepto !== 'string' || !g.concepto.toLowerCase().includes(texto))) {
            return false;
        }
        if (filtroEstado === 'pendientes') {
            return !g.desestimado && !g.pasado && !esPagado(g);
        }
        if (filtroEstado === 'pagados') {
            return !g.desestimado && !g.pasado && esPagado(g);
        }
        return true;
    });
}

/**
 * Orden en que los gastos del mes se muestran en pantalla.
 *
 * Única definición del orden visual, compartida por
 * renderizarTodo (5.B.10) y por las funciones de reordenamiento de
 * arriba. Si estuviera duplicada, alcanzaría con cambiar una para
 * que los botones vuelvan a mover cosas que no se ven.
 *
 * Reglas, en este orden:
 *   1. buscar: sólo los que coinciden con el filtro de texto.
 *   2. categoría: fijos, únicos y cuotas, en el orden de los
 *      bloques del HTML.
 *   3. dentro de cada categoría: pasados al final y pagados al
 *      final (sort estable, así que el resto respeta el orden del
 *      array).
 *
 * Los gastos cuya categoría no es ninguna de las tres quedan
 * AFUERA a propósito: renderizarListaGastos no los dibuja en
 * ningún bloque, así que moverlos no podría cambiar nada en
 * pantalla.
 *
 * @param {Array<Object>} gastos Lista del mes, en orden de array
 * @param {string} [filtroTexto] Texto ya normalizado (minúsculas)
 * @param {'todos'|'pendientes'|'pagados'} [filtroEstado='todos'] Estado activo
 * @returns {Array<Object>} Los mismos objetos, en orden de pantalla
 */
function ordenarGastosParaVista(gastos, filtroTexto = '', filtroEstado = 'todos') {
    const visibles = gastosQueCoincidenFiltro(gastos, filtroTexto, filtroEstado);

    // Mismo comparador de estado que usaba el render: pasados
    // primero al final, y dentro de ellos los pagados al final.
    const porEstado = (a, b) => {
        const pa = a && a.pasado;
        const pb = b && b.pasado;
        if (pa !== pb) return pa ? 1 : -1;
        const pagA = esPagado(a);
        const pagB = esPagado(b);
        if (pagA !== pagB) return pagA ? 1 : -1;
        return 0;
    };

    return ['fijos', 'unicos', 'cuotas'].flatMap(categoria =>
        visibles
            .filter(g => normalizarCategoria(g.categoria) === categoria)
            .sort(porEstado)
    );
}

/**
 * ¿Dos gastos se ven en el mismo bloque de la lista?
 *
 * Bloque = misma categoría y mismo estado, que es exactamente lo
 * que decide el orden de pantalla: el render agrupa por categoría
 * (fijos, únicos, cuotas) y dentro de cada grupo manda los pasados
 * al final y los pagados al final. Dos gastos de bloques distintos
 * nunca pueden intercambiarse de lugar en la pantalla.
 *
 * @param {Object} a
 * @param {Object} b
 * @returns {boolean}
 */
function mismoBloqueVisible(a, b) {
    if (!a || !b) return false;
    return normalizarCategoria(a.categoria) === normalizarCategoria(b.categoria)
        && !!a.pasado === !!b.pasado
        && esPagado(a) === esPagado(b);
}

/**
 * Aplica una propuesta de reordenamiento SÓLO si cambia el orden
 * visible. Si el resultado se ve igual (el movimiento era inútil), no
 * toca la base: así no se genera un guardado en la nube por un toque
 * que no cambió nada en pantalla.
 *
 * @param {Array<Object>} lista Array del mes (se modifica en el lugar)
 * @param {Array<Object>|null} propuesta Orden propuesto, o null
 * @param {Array<Object>} visibles Orden visible actual
 * @param {string} filtro Texto del buscador ya normalizado
 * @returns {boolean} true si se aplicó el cambio
 */
function aplicarReordenVisible(lista, propuesta, visibles, filtro, filtroEstado = 'todos') {
    if (!propuesta) return false;

    const ordenPropuesto = ordenarGastosParaVista(propuesta, filtro, filtroEstado);
    if (ordenPropuesto.length === visibles.length
        && ordenPropuesto.every((g, i) => g === visibles[i])) {
        return false;
    }

    // El array de db se modifica en el lugar (splice), no se
    // reemplaza: otros módulos ya tienen la referencia a
    // db.gastos[mes].
    lista.splice(0, lista.length, ...propuesta);
    return true;
}

/**
 * Arma una lista con `movido` pegado a `referencia`: justo antes o
 * justo después, en el orden del array.
 *
 * Es la forma corta y directa (un vecino, un borde). Para colocar un
 * gasto donde se soltó en un arrastre usar
 * armarInsercionVisible(), que razona sobre el orden de pantalla.
 *
 * @returns {Array<Object>|null} null si la referencia no está
 */
function armarMovimientoSimple(lista, movido, referencia, despues) {
    // filter y no splice sobre el original: así el array de db queda
    // intacto si la propuesta después se descarta.
    const propuesta = lista.filter(g => g !== movido);
    const idxReferencia = propuesta.indexOf(referencia);
    if (idxReferencia === -1) return null;

    const insertarEn = Math.min(despues ? idxReferencia + 1 : idxReferencia, propuesta.length);
    propuesta.splice(insertarEn, 0, movido);
    return propuesta;
}

/**
 * Mueve un gasto dentro del orden VISIBLE de la lista.
 *
 * Devuelve true sólo si el movimiento cambió algo de lo que se ve.
 * Si no (ya está primero, ya está último, el vecino visible es de
 * otro grupo, el id no existe), no toca la base ni guarda: la
 * persona no percibe ningún cambio y un guardado en la nube para
 * nada sólo ensucia el historial.
 *
 * @param {string} id ID del gasto
 * @param {'subir'|'bajar'|'principio'|'final'} modo
 * @returns {boolean} true si hubo movimiento real
 */
function moverGastoEnOrdenVisible(id, modo) {
    const mes = obtenerMesActual();
    const lista = (db.gastos && db.gastos[mes]) || [];
    if (lista.length === 0) return false;

    const movido = lista.find(g => g && coincideId(g.id, id));
    if (!movido) return false; // id inexistente: no lanza, no cambia nada

    const filtro = textoFiltroGastos();
    const visibles = ordenarGastosParaVista(lista, filtro, filtroEstadoGastos);
    const pos = visibles.indexOf(movido);
    if (pos === -1) return false; // no se ve en pantalla (filtrado o sin categoría)

    // A dónde se mueve, medido en posiciones de la lista VISIBLE.
    let destino;
    if (modo === 'subir') {
        destino = pos - 1;
    } else if (modo === 'bajar') {
        destino = pos + 1;
    } else if (modo === 'principio' || modo === 'final') {
        // "Al principio" / "al final" apuntan al borde del BLOQUE
        // visible del gasto, no al borde de la lista entera. Un
        // pendiente no puede aparecer debajo de un pagado (el render
        // los manda al final), así que "al final" significa el final
        // de SU grupo: es lo más lejos que puede llegar en pantalla.
        // Si se apuntara al último de la lista, el movimiento no se
        // vería y el botón parecería no hacer nada.
        let primero = pos;
        while (primero > 0 && mismoBloqueVisible(visibles[primero - 1], movido)) primero--;
        let ultimo = pos;
        while (ultimo < visibles.length - 1 && mismoBloqueVisible(visibles[ultimo + 1], movido)) ultimo++;
        destino = modo === 'principio' ? primero : ultimo;
    } else {
        return false; // modo desconocido
    }

    if (destino < 0 || destino > visibles.length - 1) return false; // borde
    if (destino === pos) return false;

    const referencia = visibles[destino];
    const propuesta = armarMovimientoSimple(lista, movido, referencia, modo === 'bajar' || modo === 'final');

    if (!aplicarReordenVisible(lista, propuesta, visibles, filtro, filtroEstadoGastos)) return false;

    replicarOrdenGastosHaciaAdelante(db.gastos, mes);
    return true;
}

/**
 * Mueve un gasto una posición hacia arriba en la lista visible.
 * @param {string} id ID del gasto
 */
export function subirGastoUnLugar(id) {
    if (moverGastoEnOrdenVisible(id, 'subir')) guardarYRenderizar();
}

/**
 * Mueve un gasto una posición hacia abajo en la lista visible.
 * @param {string} id ID del gasto
 */
export function bajarGastoUnLugar(id) {
    if (moverGastoEnOrdenVisible(id, 'bajar')) guardarYRenderizar();
}

/**
 * Mueve un gasto al principio de su grupo en la lista visible.
 * @param {string} id ID del gasto
 */
export function subirGastoAlPrincipio(id) {
    if (moverGastoEnOrdenVisible(id, 'principio')) guardarYRenderizar();
}

/**
 * Mueve un gasto al final de su grupo en la lista visible.
 * @param {string} id ID del gasto
 */
export function bajarGastoAlFinal(id) {
    if (moverGastoEnOrdenVisible(id, 'final')) guardarYRenderizar();
}

/**
 * Ordena los gastos del mes actual según el criterio elegido y replica
 * ese mismo orden relativo hacia todos los meses futuros (mes > mesActual).
 *
 * @param {'monto-desc'|'monto-asc'|'az'} [criterio='monto-desc']
 */
export function ordenarGastosMasivo(criterio = 'monto-desc') {
    const mes = obtenerMesActual();
    const lista = db.gastos && db.gastos[mes];
    if (!Array.isArray(lista) || lista.length === 0) {
        mostrarNotificacion('No hay gastos en este mes para ordenar.', 'info');
        return;
    }

    const { cambioMesActual, mesesReordenados } = ordenarYReplicarHaciaAdelante(db.gastos, mes, criterio);

    const etiquetas = {
        'monto-desc': 'mayor a menor monto',
        'monto-asc': 'menor a mayor monto',
        'az': 'orden alfabético (A–Z)',
        'fecha-desc': 'más recientes'
    };
    const etiqueta = etiquetas[criterio] || etiquetas['monto-desc'];

    if (!cambioMesActual && mesesReordenados === 0) {
        notificarInfo(`Los gastos ya estaban ordenados por ${etiqueta}.`);
        return;
    }

    guardarYRenderizar();
    const sufijoFuturos = mesesReordenados > 0
        ? ` y replicado en ${mesesReordenados} mes(es) siguiente(s)`
        : '';
    notificarExito(`Gastos ordenados por ${etiqueta}${sufijoFuturos}.`);
}

/* =========================================================
   5.B.7.B. DESESTIMAR GASTOS
   =========================================================
   Los gastos desestimados no cuentan en totales pero se muestran
   visualmente en gris/deshabilitado.
   ========================================================= */

/**
 * Marca o desmarca un gasto como desestimado.
 * Un gasto desestimado no suma a ningún total (ni fijos, ni únicos,
 * ni cuotas, ni total, ni pagado, ni pendientes) pero sigue visible
 * en la lista con estilo atenuado.
 * @param {string} id ID del gasto
 */
export function desestimarGasto(id) {
    const mes = obtenerMesActual();
    const lista = (db.gastos && db.gastos[mes]) || [];
    const gasto = lista.find(g => coincideId(g.id, id));
    if (!gasto) {
        mostrarNotificacion('No se encontró el gasto.', 'warning');
        return;
    }
    gasto.desestimado = !gasto.desestimado;
    guardarYRenderizar();
}

/* =========================================================
   5.B.7.C. MÚS DESPLEGABLE DE GASTO (DROPDOWN EN RENGLÓN)
   =========================================================
   Al hacer tap en un gasto, se despliega un menú dentro del
   mismo renglón con opciones de reordenamiento, edición,
   eliminación, desestimación y rollover.
   ========================================================= */

/**
 * Abre el menú desplegable de un gasto.
 * Cierra cualquier otro menú abierto antes.
 * @param {string} id ID del gasto
 */
function obtenerItemGasto(id) {
    const items = document.querySelectorAll('[data-gasto-id]');
    for (const item of items) {
        if (item.dataset.gastoId === String(id)) return item;
    }
    return null;
}

function abrirMenuGasto(id) {
    // Cerrar cualquier otro menú abierto
    cerrarMenuGasto();

    // Abrir el menú del gasto seleccionado (querySelectorAll a prueba de caracteres especiales)
    const item = obtenerItemGasto(id);
    if (!item) return;

    const menu = item.querySelector('[data-gasto-menu]');
    if (!menu) return;

    menu.classList.remove('hidden');
    menu.classList.add('gasto-menu-abierto');
    gastoMenuAbiertoId = id;

    // Actualizar aria-expanded del botón toggle
    const toggleBtn = item.querySelector('.gasto-menu-toggle');
    if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'true');
}

/**
 * Cierra el menú desplegable abierto.
 */
function cerrarMenuGasto() {
    if (!gastoMenuAbiertoId) return;

    const item = obtenerItemGasto(gastoMenuAbiertoId);
    if (item) {
        const menu = item.querySelector('[data-gasto-menu]');
        if (menu) {
            menu.classList.add('hidden');
            menu.classList.remove('gasto-menu-abierto');
        }
        const toggleBtn = item.querySelector('.gasto-menu-toggle');
        if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'false');
    }

    gastoMenuAbiertoId = null;
}

/**
 * Abre o cierra el menú desplegable de un gasto.
 * Si el menú ya está abierto, lo cierra. Si no, lo abre.
 * @param {string} id ID del gasto
 */
export function toggleMenuGasto(id) {
    if (gastoMenuAbiertoId === id) {
        cerrarMenuGasto();
    } else {
        abrirMenuGasto(id);
    }
}

/**
 * Cierra el menú desplegable del gasto.
 * Se mantiene como alias para compatibilidad con llamadas existentes.
 */
export function cerrarMenuContextualGasto() {
    cerrarMenuGasto();
}

// Evento global: cerrar el menú desplegable al hacer click fuera de él.
// Se registra una sola vez a nivel de módulo.
//
// CORRECCIÓN: El selector querySelector con data-gasto-id="${id}" fallaba
// silenciosamente cuando el ID contenía caracteres especiales (ej: "+"),
// haciendo que el listener global cerrara el menú inmediatamente después
// de abrirlo. Ahora se usa querySelectorAll con filtrado por atributo para
// evitar problemas de escape en selectores CSS.
document.addEventListener('click', (e) => {
    if (!gastoMenuAbiertoId) return;

    // Si el click fue dentro del menú abierto, no cerrar.
    // Los botones del menú (Editar, Eliminar, etc.) ya llaman a cerrarMenuGasto()
    // en su acción, así que aquí solo necesitamos no interferir.
    const menus = document.querySelectorAll('[data-gasto-menu]');
    for (const menu of menus) {
        if (menu.dataset.gastoMenu === String(gastoMenuAbiertoId) && menu.contains(e.target)) return;
    }

    // Si el click fue en el item del gasto con menú abierto:
    // - Si fue en el botón toggle, no cerrar (el toggle ya lo manejó)
    // - Si fue en otro lugar del item (fuera del menú), cerrar
    const items = document.querySelectorAll('[data-gasto-id]');
    for (const item of items) {
        if (item.dataset.gastoId === String(gastoMenuAbiertoId) && item.contains(e.target)) {
            if (e.target.closest('[data-accion="toggle-menu-gasto"]')) return;
            break; // Click en el item pero fuera del menú → cerrar
        }
    }

    cerrarMenuGasto();
});

// Modal de edición de ingresos: cerrar con Escape o click en el fondo oscuro
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        const modal = document.getElementById('modal-editar-ingreso');
        if (modal && !modal.classList.contains('hidden')) {
            cerrarModalEditarIngreso();
        }
    }
});

document.addEventListener('click', (e) => {
    const modal = document.getElementById('modal-editar-ingreso');
    if (modal && !modal.classList.contains('hidden') && e.target === modal) {
        cerrarModalEditarIngreso();
    }
});

// 5.B.8. Renderizar lista de pasivos
const pasivosExpandidos = new Set();
let deudasOcultasExpandido = false;

function formatearMesAnioPasivo(mesKey) {
    const partes = String(mesKey || '').split('-');
    if (partes.length !== 2) return String(mesKey || '');
    const [anio, mesNum] = partes;
    const nombre = obtenerNombreMes(Number(mesNum));
    return nombre ? `${nombre} ${anio}` : String(mesKey);
}

function togglePasivoDetalle(el, id) {
    const key = String(id);
    const panel = document.querySelector(`[data-pasivo-detalle="${CSS.escape ? CSS.escape(key) : key}"]`);
    const expandido = !pasivosExpandidos.has(key);
    if (expandido) {
        pasivosExpandidos.add(key);
    } else {
        pasivosExpandidos.delete(key);
    }
    if (panel) {
        panel.classList.toggle('hidden', !expandido);
    }
    if (el) {
        el.setAttribute('aria-expanded', expandido ? 'true' : 'false');
        const icono = el.querySelector('[data-pasivo-icono]');
        if (icono) {
            icono.textContent = expandido ? '▲' : '▼';
        }
    }
}

function exportarPasivoIndividualExcel(id) {
    const lista = Array.isArray(db.pasivos) ? db.pasivos : [];
    const pasivo = lista.find(p => coincideId(p.id, id));
    if (pasivo) {
        const calculo = calcularPasivoPorKeyword(pasivo.keyword, pasivo.excluidos);
        const nombreSlug = slug(pasivo.nombre || 'deuda') || 'deuda';
        descargarExcelPasivos([{ nombre: pasivo.nombre, keyword: pasivo.keyword, calculo }], `deuda-${nombreSlug}.xls`);
        notificarExito('Excel de la deuda descargado.');
        return;
    }

    const deudaAuto = obtenerDeudasAutomaticas().find(d => d.clave === String(id));
    if (!deudaAuto) {
        return notificarAdvertencia('No se encontró la deuda a exportar.');
    }
    const nombreSlug = slug(deudaAuto.nombre || 'deuda') || 'deuda';
    descargarExcelPasivos([{ nombre: deudaAuto.nombre, keyword: 'Detección automática', calculo: deudaAuto.calculo }], `deuda-${nombreSlug}.xls`);
    notificarExito('Excel de la deuda descargado.');
}

function exportarTodosPasivosExcel() {
    const autoVisibles = obtenerDeudasAutomaticas().filter(d => d.estado !== 'oculta');
    const lista = Array.isArray(db.pasivos) ? db.pasivos : [];
    if (autoVisibles.length === 0 && lista.length === 0) {
        return notificarInfo('No hay deudas pendientes para exportar.');
    }
    const datosAuto = autoVisibles.map(d => ({
        nombre: d.nombre,
        keyword: d.estado === 'confirmada' ? 'Automática (Confirmada)' : 'Detectada automáticamente',
        calculo: d.calculo
    }));
    const datosManuales = lista.map(p => ({
        nombre: p.nombre,
        keyword: p.keyword,
        calculo: calcularPasivoPorKeyword(p.keyword, p.excluidos)
    }));
    descargarExcelPasivos([...datosAuto, ...datosManuales], 'deudas-pendientes.xls');
    notificarExito('Excel de deudas descargado.');
}

function exportarGastosMesExcel() {
    const mes = obtenerMesActual();
    const listaOriginal = (db.gastos && db.gastos[mes]) || [];
    const filtroEl = document.getElementById('filtro-gastos');
    const filtroTexto = filtroEl ? (filtroEl.value || '').trim() : '';
    const filtroMin = filtroTexto.toLowerCase();
    const listaFiltrada = filtroMin
        ? listaOriginal.filter(g => String(g?.concepto || '').toLowerCase().includes(filtroMin))
        : listaOriginal;

    if (listaFiltrada.length === 0) {
        return notificarInfo(
            filtroTexto
                ? 'No hay gastos que coincidan con el filtro para exportar.'
                : 'No hay gastos en este mes para exportar.'
        );
    }

    const nombreArchivo = filtroTexto ? `gastos-${mes}-filtrado.xlsx` : `gastos-${mes}.xlsx`;
    descargarExcelGastos({ mes, gastos: listaFiltrada, filtro: filtroTexto }, nombreArchivo);
    notificarExito('Excel de gastos del mes descargado.');
}

function renderizarDetalleMesesPasivoHTML(detalle, idAttr, permitirExcluir = false) {
    if (!Array.isArray(detalle) || detalle.length === 0) {
        return '<p class="text-[11px] text-gray-500 italic px-1">No hay cuotas pendientes para esta deuda.</p>';
    }
    return detalle.map(m => {
        const itemsHTML = (m.items || []).map(item => {
            const puedeExcluir = permitirExcluir && item.id !== null && item.id !== undefined && String(item.id) !== '';
            const btnExcluir = puedeExcluir
                ? `<button type="button" data-accion="excluir-concepto-pasivo" data-pasivo-id="${idAttr}" data-gasto-id="${escapeHTML(String(item.id))}" class="text-gray-400 hover:text-red-600 hover:bg-red-50 p-1 rounded transition shrink-0" title="Quitar de esta agrupación" aria-label="Quitar cuota de esta agrupación"><i class="fa-solid fa-xmark"></i></button>`
                : '';
            return `
                <div class="flex justify-between items-center gap-2 text-[11px] py-1 border-b border-gray-100 last:border-b-0">
                    <span class="text-gray-700 truncate">${escapeHTML(item.concepto)}</span>
                    <div class="flex items-center gap-1.5 shrink-0">
                        <span class="font-mono text-gray-900">${formatARS(item.monto)}</span>
                        ${btnExcluir}
                    </div>
                </div>
            `;
        }).join('');
        return `
            <div class="bg-white rounded-lg border border-gray-200 p-2 space-y-1">
                <div class="flex flex-wrap justify-between items-center gap-1 text-[11px] font-bold text-gray-800 pb-1 border-b border-gray-100">
                    <span>${escapeHTML(formatearMesAnioPasivo(m.mes))} <span class="font-normal text-gray-500">(${m.cantidad} ${m.cantidad === 1 ? 'cuota' : 'cuotas'})</span></span>
                    <span class="font-mono text-indigo-700">${formatARS(m.subtotal)}</span>
                </div>
                <div>${itemsHTML}</div>
            </div>
        `;
    }).join('');
}

function renderizarListaPasivos(pasivos, saldoReal) {
    const pasivosList = document.getElementById('lista-pasivos-consolidados');
    if (!pasivosList) return;
    pasivosList.innerHTML = '';

    delegar(pasivosList, 'click', {
        'actualizar-pasivo': (_el, id) => actualizarPasivoIndividual(id),
        'editar-pasivo': (_el, id) => editarPasivo(id),
        'eliminar-pasivo': (_el, id) => eliminarPasivo(id),
        'toggle-pasivo-detalle': (el, id) => togglePasivoDetalle(el, id),
        'exportar-pasivo-excel': (_el, id) => exportarPasivoIndividualExcel(id),
        'excluir-concepto-pasivo': (el) => excluirConceptoPasivo(el.dataset.pasivoId, el.dataset.gastoId),
        'restaurar-excluidos-pasivo': (_el, id) => restaurarExcluidosPasivo(id),
        'confirmar-deuda-auto': (_el, id) => confirmarDeudaAuto(id),
        'ocultar-deuda-auto': (_el, id) => ocultarDeudaAuto(id),
        'restaurar-deuda-auto': (_el, id) => restaurarDeudaAuto(id),
        'separar-deuda-auto': (_el, id) => separarDeudaAuto(id),
        'reagrupar-deuda-auto': (_el, id) => reagruparDeudaAuto(id),
        'toggle-deudas-ocultas': (el) => toggleDeudasOcultas(el)
    });

    const deudasAuto = obtenerDeudasAutomaticas();
    const autoVisibles = deudasAuto.filter(d => d.estado !== 'oculta');
    const autoOcultas = deudasAuto.filter(d => d.estado === 'oculta');

    if (autoVisibles.length === 0 && pasivos.length === 0 && autoOcultas.length === 0) {
        pasivosList.innerHTML = '<p class="text-xs text-gray-500 italic py-2">No tenés cuotas pendientes ni agrupaciones de deuda registradas.</p>';
        return;
    }

    autoVisibles.forEach(d => {
        const calculo = d.calculo;
        const alcanza = saldoReal >= calculo.totalDeuda;
        const claveStr = String(d.clave);
        const idAttr = escapeHTML(claveStr);
        const expandido = pasivosExpandidos.has(claveStr);
        const detalle = Array.isArray(calculo.detallePorMes) ? calculo.detallePorMes : [];
        const detalleHTML = renderizarDetalleMesesPasivoHTML(detalle, idAttr, false);

        const badgeEstadoHTML = d.estado === 'confirmada'
            ? '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200"><i class="fa-solid fa-check"></i> Confirmada</span>'
            : '<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800 border border-sky-200"><i class="fa-solid fa-wand-magic-sparkles"></i> Detectada automáticamente</span>';

        const badgeEntidadHTML = d.tipoAgrupacion === 'entidad'
            ? `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-100 text-violet-800 border border-violet-200"><i class="fa-solid fa-layer-group"></i> Agrupada por "${escapeHTML(d.nombre)}"</span>`
            : '';

        const badgeHTML = `<div class="flex flex-wrap items-center gap-1">${badgeEstadoHTML}${badgeEntidadHTML}</div>`;

        const btnConfirmarHTML = d.estado === 'nueva'
            ? `<button type="button" data-accion="confirmar-deuda-auto" data-id="${idAttr}" class="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-900 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2 py-1 rounded-lg text-[11px] font-bold transition" title="Confirmar deuda en mi lista" aria-label="Confirmar deuda en mi lista"><i class="fa-solid fa-check"></i> Confirmar</button>`
            : '';

        const btnSepararHTML = d.tipoAgrupacion === 'entidad'
            ? `<button type="button" data-accion="separar-deuda-auto" data-id="${idAttr}" class="inline-flex items-center gap-1 text-violet-700 hover:text-violet-900 bg-violet-50 hover:bg-violet-100 border border-violet-200 px-2 py-1 rounded-lg text-[11px] font-bold transition" title="Separar en planes individuales" aria-label="Separar deuda agrupada"><i class="fa-solid fa-code-branch"></i> Separar</button>`
            : '';

        const div = document.createElement('div');
        div.className = 'bg-gray-50 p-3 rounded-xl border border-gray-200 space-y-2';
        div.innerHTML = `
            <div class="flex flex-wrap justify-between items-start gap-2">
                <div class="min-w-0 flex-1 space-y-1">
                    <span class="font-bold text-xs text-gray-800 block truncate">${escapeHTML(d.nombre)}</span>
                    ${badgeHTML}
                </div>
                <div class="flex items-center gap-1 shrink-0 flex-wrap">
                    ${btnConfirmarHTML}
                    ${btnSepararHTML}
                    <button type="button" data-accion="exportar-pasivo-excel" data-id="${idAttr}" class="text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50 p-1.5 rounded-lg text-xs transition" title="Exportar deuda a Excel" aria-label="Exportar deuda a Excel">
                        <i class="fa-solid fa-file-excel"></i>
                    </button>
                    <button type="button" data-accion="ocultar-deuda-auto" data-id="${idAttr}" class="inline-flex items-center gap-1 text-gray-500 hover:text-gray-800 hover:bg-gray-200/70 px-2 py-1 rounded-lg text-[11px] font-semibold transition" title="Ocultar deuda detectada (no borra tus cuotas)" aria-label="Ocultar deuda">
                        <i class="fa-solid fa-eye-slash"></i> Ocultar
                    </button>
                </div>
            </div>
            <div class="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-gray-200">
                <div><span class="text-[10px] text-gray-500 block">Cuotas Pendientes</span><span class="font-mono font-bold">${calculo.cuotasRestantes} ${calculo.cuotasRestantes === 1 ? 'cuota' : 'cuotas'}</span></div>
                <div class="text-right"><span class="text-[10px] text-gray-500 block">Deuda Total</span><span class="font-mono font-bold text-red-600 text-sm">${formatARS(calculo.totalDeuda)}</span></div>
            </div>
            <div class="text-[10px] p-2 rounded-lg ${alcanza ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}">
                ${alcanza ? '✔ Te alcanza el saldo actual para cancelar esta deuda hoy.' : '⚠ Tu saldo actual todavía no cubre el total de esta deuda.'}
            </div>
            <div>
                <button type="button" data-accion="toggle-pasivo-detalle" data-id="${idAttr}" aria-expanded="${expandido ? 'true' : 'false'}" class="w-full flex items-center justify-between px-2.5 py-2 bg-white hover:bg-gray-100 rounded-lg border border-gray-200 text-[11px] font-semibold text-gray-700 transition">
                    <span>Desglose por mes (${detalle.length} ${detalle.length === 1 ? 'mes' : 'meses'})</span>
                    <span data-pasivo-icono class="text-[10px] text-gray-400">${expandido ? '▲' : '▼'}</span>
                </button>
                <div data-pasivo-detalle="${idAttr}" class="${expandido ? '' : 'hidden'} mt-2 space-y-2">
                    ${detalleHTML}
                </div>
            </div>
        `;
        pasivosList.appendChild(div);
    });

    pasivos.forEach(p => {
        const excluidos = Array.isArray(p.excluidos) ? p.excluidos : [];
        const calculo = calcularPasivoPorKeyword(p.keyword, excluidos);
        const alcanza = saldoReal >= calculo.totalDeuda;
        const idStr = String(p.id);
        const idAttr = escapeHTML(idStr);
        const expandido = pasivosExpandidos.has(idStr);
        const detalle = Array.isArray(calculo.detallePorMes) ? calculo.detallePorMes : [];
        const detalleHTML = renderizarDetalleMesesPasivoHTML(detalle, idAttr, true);

        const bloqueExcluidosHTML = excluidos.length > 0
            ? `
                <div class="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-indigo-50/70 border border-indigo-100 rounded-lg px-2.5 py-1.5">
                    <span class="text-indigo-700">${excluidos.length} ${excluidos.length === 1 ? 'cuota quitada' : 'cuotas quitadas'}</span>
                    <button type="button" data-accion="restaurar-excluidos-pasivo" data-id="${idAttr}" class="inline-flex items-center gap-1 text-indigo-700 hover:text-indigo-900 font-bold underline decoration-indigo-300 transition" title="Restaurar cuotas quitadas" aria-label="Restaurar cuotas quitadas">
                        <i class="fa-solid fa-rotate-left"></i> Restaurar quitadas (${excluidos.length})
                    </button>
                </div>
            `
            : '';

        const div = document.createElement('div');
        div.className = 'bg-gray-50 p-3 rounded-xl border border-gray-200 space-y-2';
        div.innerHTML = `
            <div class="flex justify-between items-center gap-2">
                <div class="min-w-0">
                    <span class="font-bold text-xs text-gray-800 block truncate">${escapeHTML(p.nombre)}</span>
                    <span class="text-[10px] text-gray-500">Agrupación manual · Palabra clave: "${escapeHTML(p.keyword)}"</span>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                    <button type="button" data-accion="actualizar-pasivo" data-id="${idAttr}" class="text-sky-600 hover:text-sky-800 hover:bg-sky-50 p-1.5 rounded-lg text-xs transition" title="Actualizar deuda" aria-label="Actualizar deuda">
                        <i class="fa-solid fa-arrows-rotate"></i>
                    </button>
                    <button type="button" data-accion="editar-pasivo" data-id="${idAttr}" class="text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 p-1.5 rounded-lg text-xs transition" title="Editar agrupación" aria-label="Editar agrupación">
                        <i class="fa-solid fa-pen-to-square"></i>
                    </button>
                    <button type="button" data-accion="exportar-pasivo-excel" data-id="${idAttr}" class="text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50 p-1.5 rounded-lg text-xs transition" title="Exportar deuda a Excel" aria-label="Exportar deuda a Excel">
                        <i class="fa-solid fa-file-excel"></i>
                    </button>
                    <button type="button" data-accion="eliminar-pasivo" data-id="${idAttr}" class="text-red-500 hover:text-red-700 hover:bg-red-50 p-1.5 rounded-lg text-xs transition" title="Eliminar agrupación" aria-label="Eliminar agrupación">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </div>
            </div>
            <div class="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-gray-200">
                <div><span class="text-[10px] text-gray-500 block">Cuotas Pendientes</span><span class="font-mono font-bold">${calculo.cuotasRestantes} ${calculo.cuotasRestantes === 1 ? 'cuota' : 'cuotas'}</span></div>
                <div class="text-right"><span class="text-[10px] text-gray-500 block">Deuda Total</span><span class="font-mono font-bold text-red-600 text-sm">${formatARS(calculo.totalDeuda)}</span></div>
            </div>
            <div class="text-[10px] p-2 rounded-lg ${alcanza ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'}">
                ${alcanza ? '✔ Te alcanza el saldo actual para cancelar esta deuda hoy.' : '⚠ Tu saldo actual todavía no cubre el total de esta deuda.'}
            </div>
            ${bloqueExcluidosHTML}
            <div>
                <button type="button" data-accion="toggle-pasivo-detalle" data-id="${idAttr}" aria-expanded="${expandido ? 'true' : 'false'}" class="w-full flex items-center justify-between px-2.5 py-2 bg-white hover:bg-gray-100 rounded-lg border border-gray-200 text-[11px] font-semibold text-gray-700 transition">
                    <span>Desglose por mes (${detalle.length} ${detalle.length === 1 ? 'mes' : 'meses'})</span>
                    <span data-pasivo-icono class="text-[10px] text-gray-400">${expandido ? '▲' : '▼'}</span>
                </button>
                <div data-pasivo-detalle="${idAttr}" class="${expandido ? '' : 'hidden'} mt-2 space-y-2">
                    ${detalleHTML}
                </div>
            </div>
        `;
        pasivosList.appendChild(div);
    });

    if (autoOcultas.length > 0) {
        const ocultasHTML = autoOcultas.map(d => {
            const idAttr = escapeHTML(String(d.clave));
            return `
                <div class="flex flex-wrap items-center justify-between gap-2 bg-white p-2.5 rounded-lg border border-gray-200 text-xs">
                    <div class="min-w-0 flex-1">
                        <span class="font-semibold text-gray-700 block truncate">${escapeHTML(d.nombre)}</span>
                        <span class="text-[10px] text-gray-500">${d.calculo.cuotasRestantes} ${d.calculo.cuotasRestantes === 1 ? 'cuota' : 'cuotas'} · ${formatARS(d.calculo.totalDeuda)}</span>
                    </div>
                    <button type="button" data-accion="restaurar-deuda-auto" data-id="${idAttr}" class="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-lg text-[11px] font-bold transition shrink-0" title="Volver a mostrar esta deuda" aria-label="Restaurar deuda">
                        <i class="fa-solid fa-rotate-left"></i> Restaurar
                    </button>
                </div>
            `;
        }).join('');

        const seccionOcultas = document.createElement('div');
        seccionOcultas.className = 'pt-2 border-t border-gray-200';
        seccionOcultas.innerHTML = `
            <button type="button" data-accion="toggle-deudas-ocultas" aria-expanded="${deudasOcultasExpandido ? 'true' : 'false'}" class="w-full flex items-center justify-between px-3 py-2 bg-gray-100 hover:bg-gray-200/70 rounded-xl text-xs font-bold text-gray-600 transition">
                <span class="inline-flex items-center gap-1.5"><i class="fa-solid fa-eye-slash"></i> Deudas ocultas (${autoOcultas.length})</span>
                <span data-deudas-ocultas-icono class="text-[10px] text-gray-500">${deudasOcultasExpandido ? '▲' : '▼'}</span>
            </button>
            <div data-deudas-ocultas-lista class="${deudasOcultasExpandido ? '' : 'hidden'} mt-2 space-y-2">
                ${ocultasHTML}
            </div>
        `;
        pasivosList.appendChild(seccionOcultas);
    }

    const prefsAuto = asegurarPasivosAutoPrefs();
    const separados = Array.isArray(prefsAuto.separados) ? prefsAuto.separados : [];
    if (separados.length > 0) {
        const chipsHTML = separados.map(clave => {
            const claveStr = String(clave);
            const idAttr = escapeHTML(claveStr);
            const etiqueta = claveStr.startsWith('entidad:')
                ? claveStr.slice('entidad:'.length).replace(/^\w/, c => c.toUpperCase())
                : claveStr;
            return `
                <button type="button" data-accion="reagrupar-deuda-auto" data-id="${idAttr}" class="inline-flex items-center gap-1 px-2.5 py-1 bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 rounded-full text-[11px] font-semibold transition" title="Volver a agrupar por ${escapeHTML(etiqueta)}" aria-label="Volver a agrupar ${escapeHTML(etiqueta)}">
                    <i class="fa-solid fa-layer-group"></i> ${escapeHTML(etiqueta)}
                </button>
            `;
        }).join('');

        const seccionSeparados = document.createElement('div');
        seccionSeparados.className = 'pt-2 border-t border-gray-200 flex flex-wrap items-center gap-1.5 text-[11px] text-gray-500';
        seccionSeparados.innerHTML = `
            <span class="font-semibold">Agrupaciones separadas (volver a agrupar):</span>
            ${chipsHTML}
        `;
        pasivosList.appendChild(seccionSeparados);
    }
}

// 5.B.9. Renderizar tabla anual
function irAMesGastosDesdeAnual(mesKey) {
    if (!mesKey || typeof mesKey !== 'string') return;
    db.mesActivo = mesKey;
    const anio = mesKey.split('-')[0];
    if (anio) asegurarAnioEnSelect(anio);
    guardarTodo();
    renderizarCuadriculaMeses();
    cambiarTab('gastos');
}

function renderizarTablaAnual(baseYear) {
    const tablaAnual = document.getElementById('tabla-anual-body');
    if (!tablaAnual) return;

    delegar(tablaAnual, 'click', {
        'ir-a-mes-gastos': (_el, mesKey) => irAMesGastosDesdeAnual(mesKey)
    });

    tablaAnual.innerHTML = '';
    const mesesNombres = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

    for (let m = 1; m <= 12; m++) {
        const key = `${baseYear}-${m < 10 ? '0' + m : m}`;
        const net = calcularNetoMes(key).neto;
        const gasto = calcularGastosMes(key);
        const saldo = net - gasto.total;
        const tr = document.createElement('tr');
        tr.className = 'border-b border-gray-100';
        const etiquetaMes = `${escapeHTML(mesesNombres[m - 1])} ${escapeHTML(String(baseYear))}`;
        tr.innerHTML = `<td class="py-2 font-medium"><button type="button" data-accion="ir-a-mes-gastos" data-id="${escapeHTML(key)}" class="text-left font-medium text-indigo-600 hover:text-indigo-800 hover:underline focus:outline-none cursor-pointer">${etiquetaMes}</button></td>
            <td class="py-2 text-right font-mono ${net >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${formatARS(net)}</td>
            <td class="py-2 text-right font-mono ${gasto.total >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${formatARS(gasto.total)}</td>
            <td class="py-2 text-right font-mono ${saldo >= 0 ? 'text-emerald-700' : 'text-rose-700'}">${formatARS(saldo)}</td>`;
        tablaAnual.appendChild(tr);
    }
}

/**
 * Texto legible de un error, para el log y para el aviso.
 *
 * Firebase da errores con `code` y a veces sin `message`; un
 * TypeError sólo tiene `message`. Se cubren los dos. Es la misma
 * forma que ya usa db.js con su textoError(), que es privado de ese
 * módulo: se repite acá antes que exportar algo sólo para esto.
 *
 * @param {*} err
 * @returns {string}
 */
function textoDeError(err) {
    if (!err) return 'sin error';
    if (typeof err === 'string') return err;
    return `${err.code || err.name || 'Error'}: ${err.message || err}`;
}

// 5.B.10. Función principal de renderizado
export function renderizarTodo() {
    // `paso` y `contexto` se actualizan mientras se pinta para que el
    // log del catch diga QUÉ se estaba dibujando. Sin esto, "falló
    // renderizarTodo" no distingue un error en la lista de gastos de
    // uno en la tabla anual, y el log no sirve para diagnosticar.
    let paso = 'inicio';
    const contexto = { mes: null, gastos: 0, filtro: null };

    try {
        paso = 'calculos';
        const mes = obtenerMesActual();
        contexto.mes = mes;
        const ingCalc = calcularNetoMes(mes);
        const gasCalc = calcularGastosMes(mes);
        const saldoReal = ingCalc.neto - gasCalc.total;

        paso = 'resumen';
        renderizarDolar();
        renderizarResumenIngresos(ingCalc);
        renderizarListaIngresos((db.ingresos && db.ingresos[mes]) || []);
        renderizarTarjetasSaldo(ingCalc, gasCalc, saldoReal);
        renderizarDesgloseEgresos(gasCalc);
        renderizarTotalesGastos(ingCalc, gasCalc);
        if (typeof actualizarBannerCeroConocimiento === 'function') {
            actualizarBannerCeroConocimiento();
        }

        paso = 'filtro';
        const filtroTexto = textoFiltroGastos();
        contexto.filtro = filtroTexto || null;
        const btnLimpiar = document.getElementById('btn-limpiar-filtro');
        const badgeEl = document.getElementById('filtro-total-badge');

        if ((filtroTexto || filtroEstadoGastos !== 'todos') && btnLimpiar) btnLimpiar.classList.remove('hidden');
        else if (btnLimpiar) btnLimpiar.classList.add('hidden');

        const cardPagado = document.getElementById('card-filtro-gastos-pagado');
        if (cardPagado) {
            const activo = filtroEstadoGastos === 'pagados';
            cardPagado.setAttribute('aria-pressed', String(activo));
            cardPagado.classList.toggle('ring-2', activo);
            cardPagado.classList.toggle('ring-emerald-500', activo);
            cardPagado.classList.toggle('bg-emerald-50/70', activo);
            cardPagado.classList.toggle('bg-white', !activo);
        }

        const cardPendiente = document.getElementById('card-filtro-gastos-pendiente');
        if (cardPendiente) {
            const activo = filtroEstadoGastos === 'pendientes';
            cardPendiente.setAttribute('aria-pressed', String(activo));
            cardPendiente.classList.toggle('ring-2', activo);
            cardPendiente.classList.toggle('ring-rose-500', activo);
            cardPendiente.classList.toggle('bg-rose-50/70', activo);
            cardPendiente.classList.toggle('bg-white', !activo);
        }

        paso = 'gastos';
        let totalFiltrado = 0;
        const gastosMes = (db.gastos && db.gastos[mes]) || [];
        contexto.gastos = gastosMes.length;

        // El badge suma TODO lo que pasa el filtro, incluidos los
        // gastos con categoría no reconocida (que se cuentan en
        // calcularGastosMes pero no se listan en ningún bloque). Es
        // el mismo criterio de siempre, así que el total sigue
        // coincidiendo con el del resumen.
        gastosQueCoincidenFiltro(gastosMes, filtroTexto, filtroEstadoGastos).forEach(g => { totalFiltrado += Number(g.monto || 0); });
        if (badgeEl) badgeEl.innerText = `Total: ${formatARS(totalFiltrado)}`;

        // El orden de pantalla sale de ordenarGastosParaVista, la
        // misma función que usan los botones de subir/bajar y el
        // arrastre de filas. Antes estaba acá, escrito aparte, y ya
        // se había desfasado.
        renderizarListaGastos(ordenarGastosParaVista(gastosMes, filtroTexto, filtroEstadoGastos), gasCalc);
        renderizarListaPasivos(db.pasivos || [], saldoReal);

        paso = 'deseos';
        if (document.getElementById('tab-deseos')?.classList.contains('active')) {
            renderizarDeseosYProyeccion();
        }

        paso = 'compras';
        if (document.getElementById('tab-compras')?.classList.contains('active')) {
            renderizarCompras();
        }

        paso = 'compartidos';
        if (document.getElementById('tab-compartidos')?.classList.contains('active')) {
            renderizarCompartidos();
        }

        paso = 'instructivos';
        if (document.getElementById('tab-instructivos')?.classList.contains('active')) {
            renderizarInstructivos();
        }

        paso = 'anual';
        const selectorAnio = document.getElementById('selector-anio');
        if (selectorAnio) renderizarTablaAnual(selectorAnio.value);
    } catch (err) {
        // Antes esto era sólo un console.error: la pantalla se quedaba
        // a medias y la persona no tenía forma de enterarse. Es el
        // mismo patrón que el 9-oct-2026 dejó la lista de gastos vacía
        // sin ninguna explicación (ver el encabezado de
        // tests/item-gasto.test.js).
        //
        // NO se relanza a propósito. Los 13 llamadores (guardarGasto,
        // cambiarTab, el oninput del buscador, el autoguardado...)
        // invocan renderizarTodo sin try/catch, y el cierre por
        // inactividad hace `await guardarYRenderizar('cierre')`: una
        // excepción acá llegaría hasta ese await, impediría el signOut
        // y dejaría la sesión abierta. El error se registra y se
        // avisa, que es lo que necesita la persona.
        console.error('[Render] No se pudo pintar la pantalla', {
            fecha: new Date().toISOString(),
            modulo: 'js/app.js',
            proceso: 'renderizarTodo',
            paso,
            descripcion: 'Falló el pintado de la pantalla; se conserva el DOM anterior',
            error: textoDeError(err),
            contexto
        }, err);

        try {
            // La clave deduplica: si el fallo se repite en cada
            // render, se refresca el aviso en vez de apilar copias
            // idénticas (mismo mecanismo que usa core/avisos.js).
            notificarError(
                'No se pudo actualizar la pantalla. Tus datos están guardados; recargá la página si ves algo desactualizado.',
                { clave: 'render-error' }
            );
        } catch (eAviso) {
            // El aviso es accesorio: si mostrarlo también falla, no
            // debe tapar el error original ni romper al llamador.
            console.error('[Render] No se pudo mostrar el aviso del fallo:', eAviso);
        }
    }
}

/* =========================================================
   6. ASIGNACIÓN GLOBAL INMEDIATA AL OBJETO WINDOW
   ========================================================= */
// 6.A. Asignación directa y explícita de cada handler al entorno global
window.iniciarSesionGoogle = handleIniciarSesionGoogle;
window.cerrarSesion = handleCerrarSesion;
window.editarDolarManual = editarDolarManual;
window.obtenerDolarOficialAPI = obtenerDolarOficialAPI;
window.mesAnterior = mesAnterior;
window.mesSiguiente = mesSiguiente;
window.cambiarAnioCuadricula = cambiarAnioCuadricula;
window.seleccionarMesCuadricula = seleccionarMesCuadricula;
window.toggleAcordeon = toggleAcordeon;
window.guardarIngreso = guardarIngreso;
window.toggleIngresoAvanzado = toggleIngresoAvanzado;
window.eliminarIngreso = eliminarIngreso;
window.editarIngreso = editarIngreso;
window.guardarEdicionIngreso = guardarEdicionIngreso;
window.cerrarModalEditarIngreso = cerrarModalEditarIngreso;
window.toggleTipoIngreso = toggleTipoIngreso;
window.toggleModoMonto = toggleModoMonto;
window.replicarIngresosMes = replicarIngresosMes;
window.guardarGasto = guardarGasto;
window.editarGasto = editarGasto;
window.cancelarEdicionGasto = cancelarEdicionGasto;
window.eliminarGasto = eliminarGasto;
window.togglePagoGasto = togglePagoGasto;
window.toggleGastosCategoria = toggleGastosCategoria;
window.pasarGastoAlSiguiente = pasarGastoAlSiguiente;
window.pasarGastoAlAnterior = pasarGastoAlAnterior;
window.deshacerRollover = deshacerRollover;
window.exportarTodosPasivosExcel = exportarTodosPasivosExcel;
window.exportarGastosMesExcel = exportarGastosMesExcel;
window.actualizarPasivosConsolidados = actualizarPasivosConsolidados;
window.subirGastoUnLugar = subirGastoUnLugar;
window.bajarGastoUnLugar = bajarGastoUnLugar;
window.subirGastoAlPrincipio = subirGastoAlPrincipio;
window.bajarGastoAlFinal = bajarGastoAlFinal;
window.ordenarGastosMasivo = ordenarGastosMasivo;
window.desestimarGasto = desestimarGasto;
window.mostrarMenuContextualGasto = function(id) { toggleMenuGasto(id); };
window.toggleMenuGasto = toggleMenuGasto;
window.cerrarMenuContextualGasto = cerrarMenuContextualGasto;
window.guardarCompraTarjeta = guardarCompraTarjeta;
// Carga variable de cuotas: el modo se conmuta con botones inline y el
// contenedor de montos se regenera al cambiar el total, así que ambos
// handlers deben estar en window.
window.cambiarModoCargaCuotas = cambiarModoCargaCuotas;
window.generarCamposCuotasVariables = generarCamposCuotasVariables;
window.guardarCompraTarjetaVariable = guardarCompraTarjetaVariable;
// Edición de cuotas: los formularios de edición se envían inline
// (onsubmit), por eso guardar/cancelar van a window. editarCuota y
// editarPlanCuotas NO se exponen: los invoca la delegación del menú ⋮,
// no un atributo inline.
window.guardarEdicionCuota = guardarEdicionCuota;
window.cancelarEdicionCuota = cancelarEdicionCuota;
window.guardarEdicionPlanCuotas = guardarEdicionPlanCuotas;
window.cancelarEdicionPlanCuotas = cancelarEdicionPlanCuotas;
window.ejecutarRollOverDeudas = ejecutarRollOverDeudas;
window.limpiarFiltroGastos = limpiarFiltroGastos;
window.toggleFiltroEstadoGastos = toggleFiltroEstadoGastos;
window.accionReporteWpGastos = accionReporteWpGastos;
window.guardarReglaPasivo = guardarReglaPasivo;
window.cancelarEdicionPasivo = cancelarEdicionPasivo;
window.eliminarPasivo = eliminarPasivo;
window.guardarDeseo = guardarDeseo;
window.eliminarDeseo = eliminarDeseo;
window.formatearTextoMoneda = formatearTextoMoneda;
window.aplicarMascaraMonedaEnInput = aplicarMascaraMonedaEnInput;
window.conectarMascarasEnDocumento = conectarMascarasEnDocumento;
window.renderizarDeseosYProyeccion = renderizarDeseosYProyeccion;
window.forzarSincronizacion = forzarSincronizacion;
// El botón "Guardar" del Centro de Operaciones lo invoca desde un
// onclick inline. Sin esta línea el clic lanzaba
// "window.guardarYRenderizar is not a function" y el guardado
// manual nunca ocurría.
window.guardarYRenderizar = guardarYRenderizar;
window.accionGuardarJSON = accionGuardarJSON;
window.accionIniciarImportacionJSON = accionIniciarImportacionJSON;
window.importarRespaldoJSONAuto = importarRespaldoJSONAuto;
window.accionActualizarApp = accionActualizarApp;
window.accionExportarPDF = accionExportarPDF;
window.cambiarTab = cambiarTab;
window.renderizarCompras = renderizarCompras;
window.guardarItemCompra = guardarItemCompra;
window.cancelarEdicionCompra = cancelarEdicionCompra;
window.pasarCompraAGastos = pasarCompraAGastos;
window.limpiarComprasCompradas = limpiarComprasCompradas;
window.vaciarListaCompras = vaciarListaCompras;
window.setFiltroEstadoCompras = setFiltroEstadoCompras;
window.toggleItemCompra = toggleItemCompra;
window.iniciarEdicionCompra = iniciarEdicionCompra;
window.eliminarItemCompra = eliminarItemCompra;
window.crearNuevaCategoriaCompra = crearNuevaCategoriaCompra;
window.manejarCambioCategoriaCompra = manejarCambioCategoriaCompra;
window.toggleAcordeonCompra = toggleAcordeonCompra;
window.expandirTodasCompras = expandirTodasCompras;
window.contraerTodasCompras = contraerTodasCompras;
window.poblarSelectCategorias = poblarSelectCategorias;
window.renderizarCompartidos = renderizarCompartidos;
window.abrirModalContactoCompartido = abrirModalContactoCompartido;
window.cerrarModalContactoCompartido = cerrarModalContactoCompartido;
window.guardarContactoCompartido = guardarContactoCompartido;
window.eliminarContactoCompartido = eliminarContactoCompartido;
window.abrirModalGrupoCompartido = abrirModalGrupoCompartido;
window.cerrarModalGrupoCompartido = cerrarModalGrupoCompartido;
window.guardarGrupoCompartido = guardarGrupoCompartido;
window.eliminarGrupoCompartido = eliminarGrupoCompartido;
window.seleccionarGrupoCompartido = seleccionarGrupoCompartido;
window.abrirFormGastoCompartido = abrirFormGastoCompartido;
window.cerrarFormGastoCompartido = cerrarFormGastoCompartido;
window.actualizarParticipantesFormGasto = actualizarParticipantesFormGasto;
window.actualizarPreviewRepartoCompartido = actualizarPreviewRepartoCompartido;
window.guardarGastoCompartido = guardarGastoCompartido;
window.eliminarMovimientoCompartido = eliminarMovimientoCompartido;
window.abrirModalSaldarDeuda = abrirModalSaldarDeuda;
window.cerrarModalSaldarDeuda = cerrarModalSaldarDeuda;
window.confirmarSaldarDeuda = confirmarSaldarDeuda;
window.compartirLiquidacionWhatsApp = compartirLiquidacionWhatsApp;
window.renderizarInstructivos = renderizarInstructivos;
window.filtrarInstructivos = filtrarInstructivos;
window.limpiarBusquedaInstructivos = limpiarBusquedaInstructivos;
window.toggleAcordeonInstructivo = toggleAcordeonInstructivo;
window.expandirTodosInstructivos = expandirTodosInstructivos;
window.contraerTodosInstructivos = contraerTodosInstructivos;
window.setFiltroCategoriaInstructivos = setFiltroCategoriaInstructivos;
window.renderizarTodo = renderizarTodo;
window.compartirApp = compartirApp;
window.toggleModoVista = toggleModoVista;
window.aplicarModoVista = aplicarModoVista;

// 6.B. Cifrado Cero Conocimiento y Biometría (Fase 2)
export function handleAbrirModalConfigurarCifrado() {
    abrirModalConfigurarCifrado(auth?.currentUser?.uid);
}
export function handleCerrarModalConfigurarCifrado() {
    cerrarModalConfigurarCifrado();
}
export function tieneCifradoActivo(usuarioId = null) {
    const uid = usuarioId || auth?.currentUser?.uid;
    if (!uid) return false;
    if (typeof tieneCifradoActivoLocal === 'function' && tieneCifradoActivoLocal(uid)) {
        return true;
    }
    if (typeof localStorage === 'undefined') return false;
    try {
        return Boolean(
            localStorage.getItem(`cero_conocimiento_salt_${uid}`) ||
            localStorage.getItem(`cero_conocimiento_activo_${uid}`)
        );
    } catch {
        return false;
    }
}

export function actualizarBannerCeroConocimiento() {
    const banner = document.getElementById('banner-cero-conocimiento');
    if (!banner) return;
    const uid = auth?.currentUser?.uid;
    if (!uid || tieneCifradoActivo(uid)) {
        banner.classList.add('hidden');
    } else {
        banner.classList.remove('hidden');
    }
}

export function handleGuardarConfiguracionCifrado(event) {
    const uid = auth?.currentUser?.uid;
    if (!uid || !estaNubeListaPara(uid)) {
        if (event && typeof event.preventDefault === 'function') event.preventDefault();
        notificarError('Esperá a que termine la carga desde la nube antes de activar Cero Conocimiento.');
        return Promise.resolve(false);
    }

    const teniaCifradoPrevio = tieneCifradoActivo(uid);
    return guardarConfiguracionCifrado(event, uid, null, async (res) => {
        const resGuardado = await guardarTodo('activacion-cifrado').catch((e) => ({
            ok: false,
            destino: 'local',
            error: e
        }));

        if (resGuardado?.ok && resGuardado?.destino === 'nube') {
            try {
                if (typeof localStorage !== 'undefined') {
                    if (res?.salt) {
                        localStorage.setItem(`cero_conocimiento_salt_${uid}`, res.salt);
                    }
                    localStorage.setItem(`cero_conocimiento_activo_${uid}`, 'true');
                    localStorage.removeItem(`finanzas_db_${uid}`);
                    localStorage.removeItem('finanzas_db_fallback');
                }
            } catch (_) {}
            marcarCifradoConfirmado(uid);
            limpiarStorageCompras(uid);
            limpiarHistorialCopias(uid, typeof localStorage !== 'undefined' ? localStorage : null);
            actualizarBannerCeroConocimiento();
            notificarExito('¡Cero Conocimiento activado! Tus finanzas quedaron 100% cifradas en la nube.');
        } else {
            if (!teniaCifradoPrevio) {
                try {
                    if (typeof localStorage !== 'undefined') {
                        localStorage.removeItem(`cero_conocimiento_salt_${uid}`);
                        localStorage.removeItem(`cero_conocimiento_activo_${uid}`);
                    }
                } catch (_) {}
                bloquearSesionCripto(uid);
            }
            actualizarBannerCeroConocimiento();
            const detalle = resGuardado?.error?.message || resGuardado?.motivo || 'sin confirmación de la nube';
            console.error('[Cifrado] Error al migrar base a Firestore cifrado:', resGuardado);
            notificarError(`No se pudo activar Cero Conocimiento: falló el guardado en la nube (${detalle}).`);
        }
    });
}
export function handleToggleMostrarNuevoPin() {
    toggleMostrarPin('input-nuevo-pin', 'icon-toggle-nuevo-pin');
}
export function handleToggleMostrarConfirmarPin() {
    toggleMostrarPin('input-confirmar-pin', 'icon-toggle-confirmar-pin');
}
export function handleToggleMostrarDesbloquearPin() {
    toggleMostrarPin('input-desbloquear-pin', 'icon-toggle-desbloquear-pin');
}
export function handleDesbloquearConBiometriaUI() {
    return desbloquearConBiometriaUI();
}
export function handleDesbloquearConPin(event) {
    return desbloquearConPin(event);
}
export function handleTecladoPinPresionar(digito) {
    tecladoPinPresionar(digito);
}
export function handleTecladoPinBorrar() {
    tecladoPinBorrar();
}
export function handleTecladoPinLimpiar() {
    tecladoPinLimpiar();
}
export function handleCancelarDesbloqueoOCerrar() {
    cancelarDesbloqueoOCerrar();
    if (!cierreSesionEnCurso) {
        handleCerrarSesion();
    }
}
export function handleBloquearFinanzas() {
    bloquearSesionCripto(auth?.currentUser?.uid);
    notificarInfo('Sesión cifrada bloqueada');
    abrirModalDesbloquearCifrado({
        usuarioId: auth?.currentUser?.uid,
        salt: (typeof localStorage !== 'undefined' && auth?.currentUser?.uid) ? localStorage.getItem(`cero_conocimiento_salt_${auth.currentUser.uid}`) : null,
        alDesbloquear: () => {
            notificarExito('Finanzas desbloqueadas');
        },
        alCancelar: () => {
            handleCerrarSesion();
        }
    });
}

/* =========================================================
   6.F. MODAL Y GESTIÓN DE COPIAS DE RESPALDO ROTATIVAS (5 COPIAS)
   ========================================================= */

export function renderizarListaRespaldosModal() {
    const contenedor = document.getElementById('lista-copias-respaldo');
    if (!contenedor) return;

    const uid = auth?.currentUser?.uid || null;
    if (uid && tieneCifradoActivo(uid)) {
        contenedor.innerHTML = `
            <div class="p-6 text-center text-indigo-700 bg-indigo-50 rounded-xl border border-indigo-200">
                <i class="fa-solid fa-shield-halved text-2xl mb-2 text-indigo-500"></i>
                <p class="text-xs font-bold">Historial local desactivado en modo Cero Conocimiento</p>
                <p class="text-[11px] text-indigo-600 mt-1">Para proteger tu privacidad, no se guardan copias en texto plano en este navegador. Podés descargar respaldos manuales cuando lo necesites.</p>
            </div>
        `;
        return;
    }

    const storage = typeof localStorage !== 'undefined' ? localStorage : null;
    const copias = obtenerHistorialCopias(storage, uid);
    if (!copias || copias.length === 0) {
        contenedor.innerHTML = `
            <div class="p-6 text-center text-gray-400 bg-gray-50 rounded-xl border border-dashed border-gray-200">
                <i class="fa-solid fa-clock-rotate-left text-2xl mb-2 text-gray-300"></i>
                <p class="text-xs font-medium">Aún no hay copias de respaldo guardadas en este dispositivo.</p>
                <p class="text-[11px] text-gray-400 mt-1">Se generará la primera copia (Copia #1) al guardar tus finanzas o al cerrar la sesión.</p>
            </div>
        `;
        return;
    }

    let html = '';
    copias.forEach((copia) => {
        const idSeguro = escapeHTML(String(copia.id ?? ''));
        const numeroSeguro = escapeHTML(String(copia.numero ?? ''));
        const fechaSegura = escapeHTML(copia.fecha || 'Sin fecha');
        const nombreArchivo = escapeHTML(`Finanzas_Lineage_Copia_${copia.numero}.json`);
        const resumenTexto = escapeHTML(copia.resumen || 'Copia de respaldo');
        html += `
            <div class="p-3 bg-white border border-gray-200 hover:border-indigo-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm transition">
                <div class="space-y-1">
                    <div class="flex items-center gap-2">
                        <span class="px-2 py-0.5 text-[10px] font-bold rounded-md bg-indigo-100 text-indigo-800 border border-indigo-200">
                            Copia #${numeroSeguro}
                        </span>
                        <span class="text-xs font-semibold text-gray-700">
                            ${fechaSegura}
                        </span>
                    </div>
                    <div class="text-[11px] text-gray-500 flex items-center gap-1.5">
                        <i class="fa-solid fa-file-code text-gray-400"></i>
                        <span class="font-mono text-gray-600">${nombreArchivo}</span>
                        <span>•</span>
                        <span>${resumenTexto}</span>
                    </div>
                </div>
                <div class="flex items-center gap-2 flex-shrink-0 pt-1 sm:pt-0">
                    <button type="button" onclick="window.accionRestaurarCopia('${idSeguro}')" class="flex-1 sm:flex-none px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs flex items-center justify-center gap-1.5 transition shadow-sm" title="Restaurar este estado">
                        <i class="fa-solid fa-rotate-left"></i>
                        <span>Restaurar</span>
                    </button>
                    <button type="button" onclick="window.accionDescargarCopia('${idSeguro}')" class="flex-1 sm:flex-none px-3 py-1.5 bg-slate-700 hover:bg-slate-800 text-white font-bold rounded-lg text-xs flex items-center justify-center gap-1.5 transition shadow-sm" title="Descargar archivo JSON">
                        <i class="fa-solid fa-download"></i>
                        <span>Descargar</span>
                    </button>
                </div>
            </div>
        `;
    });

    contenedor.innerHTML = html;
}

export function abrirModalRespaldos() {
    renderizarListaRespaldosModal();
    const modal = document.getElementById('modal-historial-respaldos');
    if (modal) modal.classList.remove('hidden');
}

export function cerrarModalRespaldos() {
    const modal = document.getElementById('modal-historial-respaldos');
    if (modal) modal.classList.add('hidden');
}

export function accionPurgarCopiasViejas() {
    const uid = auth?.currentUser?.uid || null;
    const storage = typeof localStorage !== 'undefined' ? localStorage : null;
    const restantes = purgarCopiasAntiguas(storage, uid);
    renderizarListaRespaldosModal();
    notificarExito(`Copias depuradas con éxito. Se mantienen ${restantes.length} copias en el historial.`);
}

export async function accionRestaurarCopia(idCopia) {
    if (!idCopia) return;
    const confirmacion = window.confirm(
        '¿Confirmas restaurar esta copia de respaldo?\n\nTus datos actuales se reemplazarán por el contenido de esta copia y se guardarán automáticamente.'
    );
    if (!confirmacion) return;

    try {
        const uid = auth?.currentUser?.uid || null;
        const storage = typeof localStorage !== 'undefined' ? localStorage : null;
        const datos = restaurarCopiaDesdeHistorial(idCopia, storage, uid);
        if (!datos) {
            notificarError('No se encontró la copia seleccionada.');
            return;
        }

        const { base: baseLista } = prepararBase(datos);
        delete baseLista.uid;
        delete baseLista.usuario;
        delete baseLista.user;

        Object.keys(db).forEach(k => delete db[k]);
        Object.assign(db, baseLista);
        if (!Array.isArray(db.compras)) db.compras = [];
        if (!Array.isArray(db.comprasCategorias)) db.comprasCategorias = [];

        const resGuardado = await guardarYRenderizar('manual');
        cerrarModalRespaldos();
        if (resGuardado?.ok && resGuardado?.destino === 'nube') {
            notificarExito('¡Copia de respaldo restaurada y guardada en la nube con éxito!');
        } else {
            notificarAdvertencia('La copia se restauró localmente, pero no se pudo sincronizar con la nube. Revisá tu conexión o desbloqueo.');
        }
    } catch (err) {
        console.error('[respaldos] Error al restaurar copia:', err);
        notificarError('Error al restaurar copia: ' + (err.message || String(err)));
    }
}

export function accionDescargarCopia(idCopia) {
    if (!idCopia) return;
    const uid = auth?.currentUser?.uid || null;
    const storage = typeof localStorage !== 'undefined' ? localStorage : null;
    const copias = obtenerHistorialCopias(storage, uid);
    const encontrada = copias.find(c => c.id === idCopia);
    if (!encontrada || !encontrada.data) {
        notificarError('No se encontró la copia para descargar.');
        return;
    }
    const nombre = `Finanzas_Lineage_Copia_${encontrada.numero}.json`;
    descargarJson(encontrada.data, nombre);
    notificarInfo(`Descargando ${nombre}…`);
}

window.abrirModalConfigurarCifrado = handleAbrirModalConfigurarCifrado;
window.cerrarModalConfigurarCifrado = handleCerrarModalConfigurarCifrado;
window.guardarConfiguracionCifrado = handleGuardarConfiguracionCifrado;
window.toggleMostrarNuevoPin = handleToggleMostrarNuevoPin;
window.toggleMostrarConfirmarPin = handleToggleMostrarConfirmarPin;
window.toggleMostrarDesbloquearPin = handleToggleMostrarDesbloquearPin;
window.desbloquearConBiometriaUI = handleDesbloquearConBiometriaUI;
window.mostrarFormularioPinYEnfocar = mostrarFormularioPinYEnfocar;
window.desbloquearConPin = handleDesbloquearConPin;
window.tecladoPinPresionar = handleTecladoPinPresionar;
window.tecladoPinBorrar = handleTecladoPinBorrar;
window.tecladoPinLimpiar = handleTecladoPinLimpiar;
window.cancelarDesbloqueoOCerrar = handleCancelarDesbloqueoOCerrar;
window.bloquearFinanzas = handleBloquearFinanzas;
window.solicitarDesbloqueoCifrado = solicitarDesbloqueoCifrado;
window.tieneCifradoActivo = tieneCifradoActivo;
window.actualizarBannerCeroConocimiento = actualizarBannerCeroConocimiento;
window.abrirModalRespaldos = abrirModalRespaldos;
window.cerrarModalRespaldos = cerrarModalRespaldos;
window.accionPurgarCopiasViejas = accionPurgarCopiasViejas;
window.accionRestaurarCopia = accionRestaurarCopia;
window.accionDescargarCopia = accionDescargarCopia;

console.log('[Script] Funciones expuestas a window correctamente. forzarSincronizacion es:', typeof window.forzarSincronizacion);

/* =========================================================
   7. CICLO DE VIDA E INICIALIZACIÓN DE LA APP
   ========================================================= */
let inicializandoApp = false;
let appInicializada = false;
let monitorEntorno = null;
let botonReintentoConectado = false;

function actualizarUIBloqueoEntorno(estado) {
    if (typeof document === 'undefined') return;
    const modal = document.getElementById('modal-bloqueo-entorno');
    if (!modal) return;

    if (!estado || !estado.bloqueado) {
        modal.classList.add('hidden');
        return;
    }

    const iconoWrap = document.getElementById('bloqueo-entorno-icono-wrap');
    const icono = document.getElementById('bloqueo-entorno-icono');
    const titulo = document.getElementById('bloqueo-entorno-titulo');
    const mensaje = document.getElementById('bloqueo-entorno-mensaje');
    const btnTexto = document.getElementById('btn-reintentar-entorno-texto');

    if (estado.motivo === 'BATERIA_BAJA') {
        const pct = typeof estado.porcentajeBateria === 'number' ? estado.porcentajeBateria : 0;
        if (iconoWrap) {
            iconoWrap.className = 'mx-auto w-16 h-16 rounded-2xl bg-amber-50 border border-amber-100 flex items-center justify-center text-amber-600';
        }
        if (icono) icono.className = 'fa-solid fa-battery-quarter text-2xl';
        if (titulo) titulo.textContent = `Batería baja (${pct}%)`;
        if (mensaje) {
            mensaje.textContent = 'Conectá el cargador para seguir usando tus finanzas de forma segura y evitar cortes durante el guardado.';
        }
        if (btnTexto) btnTexto.textContent = 'Volver a comprobar';
    } else {
        if (iconoWrap) {
            iconoWrap.className = 'mx-auto w-16 h-16 rounded-2xl bg-rose-50 border border-rose-100 flex items-center justify-center text-rose-600';
        }
        if (icono) icono.className = 'fa-solid fa-wifi text-2xl';
        if (titulo) titulo.textContent = 'Sin conexión a internet o Firebase';
        if (mensaje) {
            mensaje.textContent = 'Para proteger tus datos financieros y evitar errores de sincronización, la app requiere conexión activa.';
        }
        if (btnTexto) btnTexto.textContent = 'Reintentar conexión';
    }

    modal.classList.remove('hidden');
}

function pausarCiclosPorEntorno() {
    try { detenerAutoguardado(); } catch (_) {}
    detenerInactividad();
}

function reanudarTrasDesbloqueoEntorno() {
    if (!appInicializada && !inicializandoApp) {
        initApp();
        return;
    }
    if (appInicializada && auth.currentUser) {
        try {
            iniciarAutoguardado(async () => {
                await guardarYRenderizar('auto');
            });
        } catch (e) {
            console.warn('[app] iniciarAutoguardado (reanudación):', e);
        }
        armarInactividad();
    }
}

function conectarBotonReintentoEntorno() {
    if (botonReintentoConectado || typeof document === 'undefined') return;
    const btn = document.getElementById('btn-reintentar-entorno');
    if (!btn) return;
    botonReintentoConectado = true;

    btn.addEventListener('click', async () => {
        if (!monitorEntorno) return;
        const iconoBtn = document.getElementById('btn-reintentar-entorno-icono');
        const textoBtn = document.getElementById('btn-reintentar-entorno-texto');
        btn.disabled = true;
        if (iconoBtn) iconoBtn.className = 'fa-solid fa-spinner fa-spin';
        if (textoBtn) textoBtn.textContent = 'Comprobando…';

        try {
            const estado = await monitorEntorno.reintentar();
            actualizarUIBloqueoEntorno(estado);
        } finally {
            btn.disabled = false;
            if (iconoBtn) iconoBtn.className = 'fa-solid fa-rotate-right';
            const estadoActual = monitorEntorno.obtenerEstado();
            if (estadoActual.bloqueado) {
                actualizarUIBloqueoEntorno(estadoActual);
            } else if (textoBtn) {
                textoBtn.textContent = 'Reintentar conexión';
            }
        }
    });
}

async function asegurarMonitorEntorno() {
    conectarBotonReintentoEntorno();
    if (!monitorEntorno) {
        monitorEntorno = crearMonitorEntorno({
            verificarFirebase: () => verificarConexionFirebase(),
            onCambio: (estado) => {
                actualizarUIBloqueoEntorno(estado);
                if (estado.bloqueado) {
                    pausarCiclosPorEntorno();
                } else {
                    reanudarTrasDesbloqueoEntorno();
                }
            }
        });
        return monitorEntorno.iniciar();
    }
    return monitorEntorno.obtenerEstado();
}

let _stickyMesInicializado = false;

function actualizarOffsetStickyMes() {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const header = document.getElementById('app-header') || document.querySelector('header');
    if (!header) return;

    const headerRect = header.getBoundingClientRect();
    const headerHeight = Math.max(0, Math.ceil(Math.max(headerRect.height || 0, header.offsetHeight || 0)));
    document.documentElement.style.setProperty('--offset-sticky-nav', `${headerHeight}px`);

    const esDesktop = window.innerWidth >= 768;
    let navHeight = 0;

    if (esDesktop) {
        const nav = document.getElementById('app-nav') || document.querySelector('nav');
        if (nav) {
            const navRect = nav.getBoundingClientRect();
            navHeight = Math.max(0, Math.ceil(Math.max(navRect.height || 0, nav.offsetHeight || 0)));
        }
    }

    const offsetMes = Math.max(0, Math.ceil(headerHeight + navHeight + 4));
    document.documentElement.style.setProperty('--offset-sticky-mes', `${offsetMes}px`);

    const selectorMes = document.getElementById('barra-selector-mes');
    const selectorRect = selectorMes ? selectorMes.getBoundingClientRect() : null;
    const selectorHeight = selectorMes
        ? Math.max(0, Math.ceil(Math.max(selectorRect?.height || 0, selectorMes.offsetHeight || 0)))
        : 0;
    const offsetGastos = Math.max(offsetMes, Math.ceil(offsetMes + selectorHeight + 8));
    document.documentElement.style.setProperty('--offset-sticky-gastos', `${offsetGastos}px`);
}

function programarActualizacionOffsetStickyMes() {
    actualizarOffsetStickyMes();
    if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => actualizarOffsetStickyMes());
    }
}

function inicializarStickyMes() {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    programarActualizacionOffsetStickyMes();
    if (_stickyMesInicializado) return;
    _stickyMesInicializado = true;

    window.addEventListener('resize', programarActualizacionOffsetStickyMes);
    const header = document.getElementById('app-header') || document.querySelector('header');
    if (header && typeof ResizeObserver !== 'undefined') {
        try {
            const ro = new ResizeObserver(() => programarActualizacionOffsetStickyMes());
            ro.observe(header);
        } catch (_) {}
    }

    if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
        document.fonts.ready
            .then(() => programarActualizacionOffsetStickyMes())
            .catch(() => {});
    }
}

// 7.A. Función principal de inicio
export async function initApp() {
    if (inicializandoApp) return;
    inicializandoApp = true;
    try {
        inicializarStickyMes();
        const estadoEntorno = await asegurarMonitorEntorno();
        if (estadoEntorno?.bloqueado) {
            actualizarUIBloqueoEntorno(estadoEntorno);
            pausarCiclosPorEntorno();
            return;
        }
        actualizarUIBloqueoEntorno(estadoEntorno);
        // Inicializar preferencia de modo vista (celular / escritorio)
        try {
            const modoGuardado = typeof localStorage !== 'undefined' ? (localStorage.getItem('lineage_vista_modo') || 'escritorio') : 'escritorio';
            aplicarModoVista(modoGuardado);
        } catch (_) {}

        const fechaObj = new Date();
        const dateEl = document.getElementById('current-date-label');
        if (dateEl) {
            dateEl.innerText = fechaObj.toLocaleDateString('es-AR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
        }
        programarActualizacionOffsetStickyMes();

        const estado = document.getElementById('debug-app-status');
        if (estado) estado.textContent = 'Cargando datos de la sesión…';

        // 1. Cargar ÚNICAMENTE desde Firebase (nube). NO usar fallback local automático al iniciar sesión.
        let resultado = null;
        try {
            resultado = await cargarBaseDatosRemota();
        } catch (e) {
            console.warn('[app] cargarDesdeNube (arranque):', e);
            resultado = { user: null, database: null, error: e };
        }

        if (!resultado || !resultado.user || resultado.cancelado || resultado.obsoleta || resultado.error?.message === 'DESBLOQUEO_CANCELADO') {
            mostrarPantallaLogin();
            // Sin sesión válida o desbloqueo cancelado: el control queda
            // detenido para no dejar un temporizador corriendo.
            try { detenerAutoguardado(); } catch (_) {}
            detenerInactividad();
            if (estado) estado.textContent = resultado?.cancelado ? 'Desbloqueo cancelado' : 'Sin sesión activa';
            appInicializada = true;
            return;
        }

        // La nube es la fuente de verdad al iniciar sesión (así lo
        // define el diseño: al iniciar sesión solamente vale lo de
        // la nube). Pero si la lectura remota FALLÓ (reglas, red,
        // cuota), quedarse con la base vacía haría que la persona
        // pierda de vista todo lo guardado en este dispositivo sin
        // ningún aviso. Sólo en ese caso (y jamás con Cero Conocimiento)
        // se muestra la copia local, con el estado visible para que no
        // se crea que está viendo la nube.
        if (resultado.error) {
            const conCifrado = resultado.user?.uid && tieneCifradoActivo(resultado.user.uid);
            if (!conCifrado) {
                try {
                    if (resultado.user?.uid && typeof localStorage !== 'undefined') {
                        const rawUserLocal = localStorage.getItem(`finanzas_db_${resultado.user.uid}`);
                        if (rawUserLocal) {
                            const parsed = JSON.parse(rawUserLocal);
                            const datos = parsed?.db || parsed;
                            const { base: baseLocal } = prepararBase(datos);
                            Object.assign(db, baseLocal);
                        }
                    }
                } catch (eUser) {
                    console.warn('[app] error leyendo finanzas_db_uid en fallback:', eUser);
                }
                if (estado) estado.textContent = 'La nube no respondió: se muestra la copia local guardada en este dispositivo.';
            } else {
                if (estado) estado.textContent = 'No se pudo cargar tu información cifrada desde la nube.';
            }
        }

        ocultarPantallaLogin();
        programarActualizacionOffsetStickyMes();

        if (db && db.mesActivo) {
            asegurarAnioEnSelect(db.mesActivo.split('-')[0]);
        } else {
            const now = new Date();
            db.mesActivo = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
            asegurarAnioEnSelect(now.getFullYear());
        }

        obtenerDolarOficialAPI().catch(() => {});

        if (estado) estado.textContent = 'Aplicación lista';
        toggleTipoIngreso();
        renderizarCuadriculaMeses();
        renderizarTodo();
        conectarMascarasEnDocumento();

        // Sólo con sesión activa y datos en pantalla. Si se armara
        // antes, los 15 minutos correrían durante la carga y el
        // cierre por inactividad dispararía sin que nadie la haya
        // usado todavía.
        // Autoguardado fijo cada 15 minutos (nube + JSON)
        try {
            iniciarAutoguardado(async () => {
                await guardarYRenderizar('auto');
            });
        } catch (e) {
            console.warn('[app] iniciarAutoguardado:', e);
        }

        armarInactividad();
        appInicializada = true;
    } catch (error) {
        console.error('No se pudo inicializar la aplicación:', error);
        const estado = document.getElementById('debug-app-status');
        if (estado) estado.textContent = 'Error al iniciar la aplicación';
        mostrarPantallaLogin();
    } finally {
        inicializandoApp = false;
    }
}

// 7.B. Reacción a cambios de autenticación
busEventos.on('auth:cambio', async ({ user }) => {
    if (user) {
        await initApp();
    } else {
        mostrarPantallaLogin();
        try { detenerAutoguardado(); } catch (_) {}
        detenerInactividad();
    }
});

// 7.C. Disparo del arranque
try {
    if (typeof document !== 'undefined') conectarMascarasEnDocumento();
} catch (_) {}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
} else {
    initApp();
}
