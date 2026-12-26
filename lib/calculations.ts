import type { Movimiento, StockItem, TipoMovimiento } from "./types";

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

export function cajaLiquidaArs(movimientos: Movimiento[]): number {
  return sum(movimientos.map((m) => {
    if (m.tipo === "ajuste_caja") return m.cuenta_ajuste === "ars" ? (m.accion_ajuste === "ingreso" ? m.monto_ars : -m.monto_ars) : 0;
    if (m.tipo === "venta" || m.tipo === "venta_usdt") return m.monto_ars;
    return -m.monto_ars;
  }));
}

export function saldoUsdt(movimientos: Movimiento[]): number {
  return sum(movimientos.map((m) => m.tipo === "compra_usdt" ? (m.monto_usdt ?? 0) : m.tipo === "venta_usdt" ? -(m.monto_usdt ?? 0) : m.tipo === "ajuste_caja" && m.cuenta_ajuste === "usdt" ? (m.accion_ajuste === "ingreso" ? (m.monto_usdt ?? 0) : -(m.monto_usdt ?? 0)) : 0));
}

export function capitalEnStock(stock: StockItem[]): number {
  return sum(stock.filter((item) => item.estado === "disponible").map((item) => item.costo_compra));
}

export function profitRealizado(movimientos: Movimiento[], stock: StockItem[]): number {
  const ventas = movimientos.filter((m) => m.tipo === "venta");
  return sum(ventas.map((sale) => {
    const item = stock.find((stockItem) => stockItem.id === sale.stock_item_id);
    return sale.monto_ars - (item?.costo_compra ?? 0);
  })) - sum(movimientos.filter((m) => m.tipo === "gasto").map((m) => m.monto_ars));
}

export function patrimonioTotal(movimientos: Movimiento[], stock: StockItem[], ultimaCotizacion: number): number {
  return cajaLiquidaArs(movimientos) + capitalEnStock(stock) + saldoUsdt(movimientos) * ultimaCotizacion;
}

export function totalConsolidadoArs(cajaEnPesosArs: number, saldoUsdtValue: number, cotizacionVenta: number): number {
  return cajaEnPesosArs + saldoUsdtValue * cotizacionVenta;
}

export function ultimaCotizacionUsdt(movimientos: Movimiento[], fallback = 0): number {
  const quoted = movimientos
    .filter((movement) => (movement.tipo.includes("usdt") || (movement.tipo === "ajuste_caja" && movement.cuenta_ajuste === "usdt")) && typeof movement.cotizacion === "number" && Number.isFinite(movement.cotizacion) && movement.cotizacion > 0)
    .sort((left, right) => `${right.fecha}T${right.created_at}`.localeCompare(`${left.fecha}T${left.created_at}`));
  return quoted[0]?.cotizacion ?? fallback;
}

export function movimientosPorTipo(movimientos: Movimiento[], tipo: TipoMovimiento): Movimiento[] {
  return movimientos.filter((movement) => movement.tipo === tipo);
}
