import type { FinanceSnapshot, Movimiento } from "./types";

export function editMovement(snapshot: FinanceSnapshot, movementId: string, amount: number, description: string, date: string): FinanceSnapshot {
  const movement = snapshot.movimientos.find((item) => item.id === movementId);
  if (!movement) return snapshot;
  const movimientos = snapshot.movimientos.map((item) => item.id === movementId ? { ...item, monto_ars: amount, descripcion: description, fecha: date } : item);
  const stock = snapshot.stock.map((item) => {
    if (movement.tipo === "venta" && item.id === movement.stock_item_id) return { ...item, precio_venta: amount, fecha_venta: date };
    if (movement.tipo === "compra_stock" && movement.stock_item_ids?.includes(item.id)) return { ...item, costo_compra: amount / movement.stock_item_ids.length, nombre: description, fecha_compra: date };
    return item;
  });
  return { movimientos, stock, updated_at: snapshot.updated_at };
}

export function deleteMovement(snapshot: FinanceSnapshot, movementId: string): FinanceSnapshot {
  const movement = snapshot.movimientos.find((item) => item.id === movementId);
  if (!movement) return snapshot;
  const movimientos = snapshot.movimientos.filter((item) => item.id !== movementId);
  let stock = snapshot.stock;
  if (movement.tipo === "venta" && movement.stock_item_id) stock = stock.map((item) => item.id === movement.stock_item_id ? { ...item, estado: "disponible" as const, fecha_venta: undefined, precio_venta: undefined } : item);
  if (movement.tipo === "compra_stock" && movement.stock_item_ids) {
    // A sold item remains as historical inventory so linked sales never become orphaned.
    stock = stock.filter((item) => !movement.stock_item_ids?.includes(item.id) || item.estado === "vendido");
  }
  return { movimientos, stock, updated_at: snapshot.updated_at };
}
