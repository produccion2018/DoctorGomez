// Tareas programadas en Vercel:
// - recordatorios de citas todos los días a las 8:00 a. m. de Colombia (13:00 UTC)
// - copia de seguridad diaria a las 3:00 a. m. de Colombia (08:00 UTC)
export default {
  vercel: {
    config: {
      crons: [
        { path: "/api/recordatorios", schedule: "0 13 * * *" },
        { path: "/api/respaldo", schedule: "0 8 * * *" },
        // 6:00 a. m. en Colombia: alertas de vencimiento de farmacia
        { path: "/api/farmacia-alertas", schedule: "0 11 * * *" },
        // 6:30 a. m. en Colombia: contratos, mantenimientos, órdenes atrasadas y déficit de equipos y activos
        { path: "/api/activos-alertas", schedule: "30 11 * * *" },
      ],
    },
  },
};
