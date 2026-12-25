import type { Movimiento, StockItem } from "./types";

export const mockStock: StockItem[] = [
  { id: "gpu-01", nombre: "RTX 4060 Ti 8GB", costo_compra: 485000, estado: "disponible", fecha_compra: "2026-12-20" },
  { id: "ram-01", nombre: "Memoria DDR5 16GB 5600MHz", costo_compra: 92000, estado: "disponible", fecha_compra: "2026-12-19" },
  { id: "ssd-01", nombre: "SSD NVMe 1TB Gen 4", costo_compra: 118000, estado: "vendido", fecha_compra: "2026-12-15", fecha_venta: "2026-12-22", precio_venta: 154000 },
];

export const mockMovimientos: Movimiento[] = [
  { id: "mov-01", tipo: "venta", descripcion: "SSD NVMe 1TB Gen 4", monto_ars: 154000, metodo_pago: "Transferencia", stock_item_id: "ssd-01", fecha: "2026-12-22", created_at: "2026-12-22T14:20:00Z" },
  { id: "mov-02", tipo: "compra_stock", descripcion: "RTX 4060 Ti 8GB", monto_ars: 485000, stock_item_ids: ["gpu-01"], fecha: "2026-12-20", created_at: "2026-12-20T11:00:00Z" },
  { id: "mov-03", tipo: "gasto", descripcion: "Flete retiro proveedor", monto_ars: 18500, categoria: "Envío / Flete", fecha: "2026-12-20", created_at: "2026-12-20T09:30:00Z" },
  { id: "mov-04", tipo: "compra_usdt", descripcion: "Resguardo semanal", monto_ars: 120000, monto_usdt: 100.84, cotizacion: 1190, fecha: "2026-12-18", created_at: "2026-12-18T18:00:00Z" },
];
