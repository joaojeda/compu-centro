export type TipoMovimiento =
  | "venta"
  | "compra_stock"
  | "gasto"
  | "compra_usdt"
  | "venta_usdt"
  | "ajuste_caja";

export type EstadoStock = "disponible" | "vendido";

export interface Movimiento {
  id: string;
  tipo: TipoMovimiento;
  descripcion: string;
  monto_ars: number;
  monto_usdt?: number;
  cotizacion?: number;
  cuenta_ajuste?: "ars" | "usdt";
  accion_ajuste?: "ingreso" | "egreso";
  categoria?: string;
  metodo_pago?: string;
  stock_item_id?: string;
  stock_item_ids?: string[];
  fecha: string;
  created_at: string;
}

export interface StockItem {
  id: string;
  nombre: string;
  costo_compra: number;
  estado: EstadoStock;
  fecha_compra: string;
  fecha_venta?: string;
  precio_venta?: number;
  imagen_url?: string;
  imagen_path?: string;
}

export type ColorSemantico = "emerald" | "coral" | "indigo" | "amber";

export interface FinanceSnapshot {
  movimientos: Movimiento[];
  stock: StockItem[];
  updated_at: string;
}
