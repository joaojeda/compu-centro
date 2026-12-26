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

export function deleteStockItem(snapshot: FinanceSnapshot, stockId: string): FinanceSnapshot {
  const item = snapshot.stock.find((stockItem) => stockItem.id === stockId);
  if (!item || item.estado !== "disponible") return snapshot;

  const purchase = snapshot.movimientos.find((movement) => movement.tipo === "compra_stock" && movement.stock_item_ids?.includes(stockId));
  let movimientos = snapshot.movimientos;
  if (purchase?.stock_item_ids) {
    const remainingIds = purchase.stock_item_ids.filter((id) => id !== stockId);
    movimientos = remainingIds.length === 0
      ? movimientos.filter((movement) => movement.id !== purchase.id)
      : movimientos.map((movement) => movement.id === purchase.id
        ? { ...movement, monto_ars: Math.max(0, movement.monto_ars - item.costo_compra), stock_item_ids: remainingIds }
        : movement);
  }

  return { movimientos, stock: snapshot.stock.filter((stockItem) => stockItem.id !== stockId), updated_at: snapshot.updated_at };
}
