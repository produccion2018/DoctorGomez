-- Revierte la autorización de pagos de nómina (16/12/2026).
-- Antes de correrlo: haga un respaldo. Borra el historial de autorizaciones y su auditoría.
-- Las nóminas guardadas en «registros» no se tocan.
DROP TRIGGER IF EXISTS nomina_exigir_aprobacion ON registros;
DROP FUNCTION IF EXISTS nomina_exigir_aprobacion();
DROP TRIGGER IF EXISTS nomina_aprobaciones_inalterable ON nomina_aprobaciones;
DROP TRIGGER IF EXISTS nomina_auditoria_inalterable ON nomina_auditoria;
DROP FUNCTION IF EXISTS nomina_solo_agregar();
DROP TABLE IF EXISTS nomina_desafios;
DROP TABLE IF EXISTS nomina_contactos;
DROP TABLE IF EXISTS nomina_aprobaciones;
DROP TABLE IF EXISTS nomina_auditoria;
-- Además hay que volver el código al commit anterior: la app vuelve a crear estas tablas al arrancar.
