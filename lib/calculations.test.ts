import { describe, expect, it } from "vitest";
import { cajaLiquidaArs, capitalEnStock, patrimonioTotal, profitRealizado, saldoUsdt, ultimaCotizacionUsdt } from "./calculations";
import type { Movimiento, StockItem } from "./types";
import { deleteMovement, editMovement } from "./mutations";

const movement = (tipo: Movimiento["tipo"], monto_ars: number, extra: Partial<Movimiento> = {}): Movimiento => ({
  id: `${tipo}-${monto_ars}`,
  tipo,
  descripcion: tipo,
  monto_ars,
  fecha: "2026-12-24",
  created_at: "2026-12-24T12:00:00Z",
  ...extra,
});

describe("motor financiero", () => {
  it("calcula caja, USDT y gastos según la semántica del negocio", () => {
    const movements = [movement("venta", 300000), movement("compra_stock", 100000), movement("gasto", 20000), movement("compra_usdt", 50000, { monto_usdt: 40 }), movement("venta_usdt", 10000, { monto_usdt: 8 })];
    expect(cajaLiquidaArs(movements)).toBe(140000);
    expect(saldoUsdt(movements)).toBe(32);
    expect(profitRealizado(movements, [])).toBe(280000);
  });

  it("mantiene compra de USDT fuera de gastos y respeta compras múltiples", () => {
    const movements = [movement("compra_stock", 300000), movement("compra_usdt", 50000, { monto_usdt: 40 })];
    const stock: StockItem[] = [
      { id: "a", nombre: "RAM", costo_compra: 100000, estado: "disponible", fecha_compra: "2026-12-24" },
      { id: "b", nombre: "RAM", costo_compra: 100000, estado: "disponible", fecha_compra: "2026-12-24" },
      { id: "c", nombre: "RAM", costo_compra: 100000, estado: "disponible", fecha_compra: "2026-12-24" },
    ];
    expect(cajaLiquidaArs(movements)).toBe(-350000);
    expect(capitalEnStock(stock)).toBe(300000);
    expect(profitRealizado(movements, stock)).toBe(0);
  });

  it("separa capital disponible de profit realizado", () => {
    const stock: StockItem[] = [{ id: "gpu", nombre: "GPU", costo_compra: 100000, estado: "vendido", fecha_compra: "2026-12-20" }];
    const movements = [movement("venta", 150000, { stock_item_id: "gpu" }), movement("gasto", 10000)];
    expect(capitalEnStock(stock)).toBe(0);
    expect(profitRealizado(movements, stock)).toBe(40000);
    expect(patrimonioTotal(movements, stock, 1200)).toBe(140000);
  });

  it("edita compras por lote y elimina venta revirtiendo el stock", () => {
    const stock: StockItem[] = [
      { id: "a", nombre: "RAM vieja", costo_compra: 100000, estado: "disponible", fecha_compra: "2026-12-24" },
      { id: "b", nombre: "RAM vieja", costo_compra: 100000, estado: "disponible", fecha_compra: "2026-12-24" },
      { id: "gpu", nombre: "GPU", costo_compra: 200000, estado: "vendido", fecha_compra: "2026-12-20", fecha_venta: "2026-12-22", precio_venta: 250000 },
    ];
    const purchase = movement("compra_stock", 200000, { stock_item_ids: ["a", "b"] });
    const sale = movement("venta", 250000, { stock_item_id: "gpu" });
    const snapshot = { movimientos: [purchase, sale], stock, updated_at: "2026-12-24T12:00:00Z" };
    const edited = editMovement(snapshot, purchase.id, 240000, "RAM nueva", "2026-12-25");
    expect(edited.updated_at).toBe(snapshot.updated_at);
    expect(edited.stock.filter((item) => item.id === "a" || item.id === "b").every((item) => item.costo_compra === 120000 && item.nombre === "RAM nueva")).toBe(true);
    const reverted = deleteMovement(edited, sale.id);
    expect(reverted.stock.find((item) => item.id === "gpu")?.estado).toBe("disponible");
  });

  it("usa la última cotización USDT registrada", () => {
    const movements = [
      movement("compra_usdt", 50000, { monto_usdt: 40, cotizacion: 1250, created_at: "2026-12-20T12:00:00Z" }),
      movement("compra_usdt", 60000, { monto_usdt: 45, cotizacion: 1325, created_at: "2026-12-24T12:00:00Z" }),
    ];
    expect(ultimaCotizacionUsdt(movements, 1190)).toBe(1325);
  });

  it("conserva stock vendido al eliminar su compra de origen", () => {
    const sold: StockItem = { id: "gpu", nombre: "GPU", costo_compra: 200000, estado: "vendido", fecha_compra: "2026-12-20", fecha_venta: "2026-12-22", precio_venta: 250000 };
    const purchase = movement("compra_stock", 200000, { stock_item_ids: [sold.id] });
    const result = deleteMovement({ movimientos: [purchase], stock: [sold], updated_at: "2026-12-24T12:00:00Z" }, purchase.id);
    expect(result.stock).toEqual([sold]);
  });

  it("mantiene los saldos en cero cuando no hay ventas ni movimientos", () => {
    expect(cajaLiquidaArs([])).toBe(0);
    expect(saldoUsdt([])).toBe(0);
    expect(capitalEnStock([])).toBe(0);
    expect(profitRealizado([], [])).toBe(0);
    expect(patrimonioTotal([], [], 1200)).toBe(0);
  });

  it("revierte a disponible una venta vinculada al stock aunque sea el único movimiento", () => {
    const sold: StockItem = { id: "ssd", nombre: "SSD", costo_compra: 50000, estado: "vendido", fecha_compra: "2026-12-20", fecha_venta: "2026-12-24", precio_venta: 70000 };
    const sale = movement("venta", 70000, { stock_item_id: sold.id });
    const result = deleteMovement({ movimientos: [sale], stock: [sold], updated_at: "2026-12-24T12:00:00Z" }, sale.id);
    expect(result.movimientos).toEqual([]);
    expect(result.stock[0]).toMatchObject({ id: sold.id, estado: "disponible" });
    expect(result.stock[0].fecha_venta).toBeUndefined();
    expect(result.stock[0].precio_venta).toBeUndefined();
  });
});
