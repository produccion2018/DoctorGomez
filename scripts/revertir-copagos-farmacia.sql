-- Reversión manual de las tablas de Copagos y de Farmacia por lotes (agregadas el 16/12/2026).
-- NO se ejecuta sola. Antes de usarla, saque una copia de seguridad: estas tablas guardan cobros,
-- verificaciones, auditoría, alertas y devoluciones, y al borrarlas se pierden.
-- Los movimientos de inventario (tabla registros, colección gb_inv_movimientos) NO se tocan.
BEGIN;
DROP TRIGGER IF EXISTS cop_verificaciones_inalterable ON cop_verificaciones;
DROP TRIGGER IF EXISTS cop_auditoria_inalterable ON cop_auditoria;
DROP TRIGGER IF EXISTS cop_liquidacion_reglas ON cop_liquidaciones;
DROP TRIGGER IF EXISTS cop_normativa_reglas ON cop_normativa;
DROP TRIGGER IF EXISTS inv_auditoria_inalterable ON inv_auditoria;
DROP TRIGGER IF EXISTS inv_devoluciones_sin_borrar ON inv_devoluciones;
DROP TABLE IF EXISTS cop_liquidaciones, cop_verificaciones, cop_afiliados, cop_eps, cop_servicios, cop_normativa, cop_auditoria;
DROP TABLE IF EXISTS inv_lote_estado, inv_alertas, inv_devoluciones, inv_auditoria;
DELETE FROM consecutivos WHERE clave IN ('COP|liquidacion', 'INV|devolucion');
COMMIT;
-- Las funciones hego_solo_agregar, cop_liquidacion_reglas y cop_normativa_reglas pueden quedar: no afectan nada.
