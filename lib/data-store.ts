import { mockMovimientos, mockStock } from "./mock-data";
import type { FinanceSnapshot, Movimiento, StockItem } from "./types";
import { getStockImageUrl, isSupabaseConfigured, supabase, uploadStockImage } from "./supabase";

const STORAGE_KEY = "compu-centro.finance-snapshot.v1";
const PENDING_SYNC_KEY = "compu-centro.pending-sync.v1";
const SALE_QUOTE_KEY = "compu-centro.sale-quote-ars.v1";
export const DEFAULT_SALE_QUOTE = 1190;

export function getStoredSaleQuote(): number {
  try {
    const value = Number(window.localStorage.getItem(SALE_QUOTE_KEY));
    return Number.isFinite(value) && value > 0 ? value : DEFAULT_SALE_QUOTE;
  } catch {
    return DEFAULT_SALE_QUOTE;
  }
}

export async function loadSaleQuote(userId: string): Promise<number> {
  const localQuote = getStoredSaleQuote();
  if (!supabase) return localQuote;
  try {
    const { data, error } = await supabase.from("user_preferences").select("venta_cotizacion").eq("user_id", userId).maybeSingle();
    const remoteQuote = Number(data?.venta_cotizacion);
    if (!error && Number.isFinite(remoteQuote) && remoteQuote > 0) {
      window.localStorage.setItem(SALE_QUOTE_KEY, String(remoteQuote));
      return remoteQuote;
    }
  } catch {
    // Local storage remains the safe fallback when the optional preference table is unavailable.
  }
  return localQuote;
}

export async function persistSaleQuote(userId: string | undefined, quote: number): Promise<{ synced: boolean }> {
  if (!Number.isFinite(quote) || quote <= 0) throw new Error("La cotización debe ser mayor a cero.");
  window.localStorage.setItem(SALE_QUOTE_KEY, String(quote));
  if (!supabase || !userId) return { synced: false };
  try {
    const { error } = await supabase.from("user_preferences").upsert({ user_id: userId, venta_cotizacion: quote, updated_at: new Date().toISOString() });
    if (error) return { synced: false };
    return { synced: true };
  } catch {
    // Keep the local value when the optional cloud preference cannot be reached.
    return { synced: false };
  }
}

export function initialSnapshot(): FinanceSnapshot {
  if (typeof window === "undefined") return { movimientos: mockMovimientos, stock: mockStock, updated_at: new Date().toISOString() };
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored) {
      const parsed: unknown = JSON.parse(stored);
      if (isFinanceSnapshot(parsed)) return parsed;
    }
  } catch {
    // A corrupted local cache must never prevent the app from opening.
  }
  return { movimientos: mockMovimientos, stock: mockStock, updated_at: new Date().toISOString() };
}

export async function persistSnapshot(snapshot: FinanceSnapshot): Promise<{ synced: boolean }> {
  const safeSnapshot = { ...snapshot, updated_at: new Date().toISOString() };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(safeSnapshot));
  } catch {
    return { synced: false };
  }
  // Local-first persistence is the offline safety net. Cloud sync is handled by
  // persistRemoteSnapshot, which uses the Step 4 tables and the authenticated user.
  return { synced: false };
}

export function setPendingSync(snapshot: FinanceSnapshot): void {
  try { window.localStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(snapshot)); } catch { /* local persistence already attempted */ }
}

export function takePendingSync(): FinanceSnapshot | null {
  try {
    const raw = window.localStorage.getItem(PENDING_SYNC_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isFinanceSnapshot(parsed) ? parsed : null;
  } catch { return null; }
}

export function clearPendingSync(): void {
  try { window.localStorage.removeItem(PENDING_SYNC_KEY); } catch { /* ignore storage errors */ }
}

export async function loadRemoteSnapshot(userId: string): Promise<FinanceSnapshot> {
  if (!supabase) throw new Error("Supabase no está configurado.");
  const [{ data: stockRows, error: stockError }, { data: movementRows, error: movementError }] = await Promise.all([
    supabase.from("stock_items").select("*").eq("user_id", userId).order("created_at", { ascending: true }),
    supabase.from("movimientos").select("*").eq("user_id", userId).order("created_at", { ascending: true }),
  ]);
  if (stockError) throw stockError;
  if (movementError) throw movementError;
  return {
    stock: await Promise.all((stockRows ?? []).map(async (row) => ({ id: row.id, nombre: row.nombre, costo_compra: Number(row.costo_compra), estado: row.estado, fecha_compra: row.fecha_compra, fecha_venta: row.fecha_venta ?? undefined, precio_venta: row.precio_venta == null ? undefined : Number(row.precio_venta), imagen_path: row.imagen_url ?? undefined, imagen_url: row.imagen_url ? await getStockImageUrl(row.imagen_url) : undefined } satisfies StockItem))),
    movimientos: (movementRows ?? []).map((row) => ({ id: row.id, tipo: row.tipo, descripcion: row.descripcion, monto_ars: Number(row.monto_ars), monto_usdt: row.monto_usdt == null ? undefined : Number(row.monto_usdt), cotizacion: row.cotizacion == null ? undefined : Number(row.cotizacion), cuenta_ajuste: row.cuenta_ajuste ?? undefined, accion_ajuste: row.accion_ajuste ?? undefined, categoria: row.categoria ?? undefined, metodo_pago: row.metodo_pago ?? undefined, stock_item_id: row.stock_item_id ?? undefined, stock_item_ids: row.stock_item_ids ?? undefined, fecha: row.fecha, created_at: row.created_at } satisfies Movimiento)),
    updated_at: new Date().toISOString(),
  };
}

export async function persistRemoteSnapshot(snapshot: FinanceSnapshot, userId: string): Promise<FinanceSnapshot> {
  if (!supabase) throw new Error("Supabase no está configurado.");
  const [{ data: oldStock }, { data: oldMovements }] = await Promise.all([
    supabase.from("stock_items").select("id").eq("user_id", userId),
    supabase.from("movimientos").select("id").eq("user_id", userId),
  ]);
  const syncedStock = await Promise.all(snapshot.stock.map(async (item) => {
    if (item.imagen_path) return item;
    if (item.imagen_url?.startsWith("data:")) return { ...item, imagen_path: await uploadStockImage(userId, item.id, item.imagen_url) };
    return item;
  }));
  const stockRows = syncedStock.map((item) => ({ id: item.id, user_id: userId, nombre: item.nombre, costo_compra: item.costo_compra, estado: item.estado, fecha_compra: item.fecha_compra, fecha_venta: item.fecha_venta ?? null, precio_venta: item.precio_venta ?? null, imagen_url: item.imagen_path ?? null }));
  const movementRows = snapshot.movimientos.map((item) => ({ id: item.id, user_id: userId, tipo: item.tipo, descripcion: item.descripcion, monto_ars: item.monto_ars, monto_usdt: item.monto_usdt ?? null, cotizacion: item.cotizacion ?? null, cuenta_ajuste: item.cuenta_ajuste ?? null, accion_ajuste: item.accion_ajuste ?? null, categoria: item.categoria ?? null, metodo_pago: item.metodo_pago ?? null, stock_item_id: item.stock_item_id ?? null, stock_item_ids: item.stock_item_ids ?? null, fecha: item.fecha, created_at: item.created_at }));
  const [{ error: stockError }, { error: movementError }] = await Promise.all([
    supabase.from("stock_items").upsert(stockRows),
    supabase.from("movimientos").upsert(movementRows),
  ]);
  if (stockError) throw stockError;
  if (movementError) throw movementError;
  const stockIds = new Set(snapshot.stock.map((item) => item.id));
  const movementIds = new Set(snapshot.movimientos.map((item) => item.id));
  const staleStock = (oldStock ?? []).map((row) => row.id).filter((id) => !stockIds.has(id));
  const staleMovements = (oldMovements ?? []).map((row) => row.id).filter((id) => !movementIds.has(id));
  if (staleStock.length) { const { error } = await supabase.from("stock_items").delete().eq("user_id", userId).in("id", staleStock); if (error) throw error; }
  if (staleMovements.length) { const { error } = await supabase.from("movimientos").delete().eq("user_id", userId).in("id", staleMovements); if (error) throw error; }
  const normalizedStock = await Promise.all(syncedStock.map(async (item) => ({ ...item, imagen_url: item.imagen_path ? await getStockImageUrl(item.imagen_path) : item.imagen_url })));
  return { ...snapshot, stock: normalizedStock, updated_at: new Date().toISOString() };
}

function isFinanceSnapshot(value: unknown): value is FinanceSnapshot {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<FinanceSnapshot>;
  return Array.isArray(candidate.movimientos)
    && Array.isArray(candidate.stock)
    && typeof candidate.updated_at === "string"
    && candidate.movimientos.every((item) => isMovement(item))
    && candidate.stock.every((item) => isStockItem(item));
}

function isMovement(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<import("./types").Movimiento>;
  const validTypes = ["venta", "compra_stock", "gasto", "compra_usdt", "venta_usdt", "ajuste_caja"];
  const validArs = typeof item.monto_ars === "number" && Number.isFinite(item.monto_ars) && (item.monto_ars > 0 || (item.tipo === "ajuste_caja" && item.cuenta_ajuste === "usdt" && item.monto_ars === 0));
  return typeof item.id === "string" && validTypes.includes(item.tipo ?? "") && typeof item.descripcion === "string" && item.descripcion.trim().length > 0 && validArs && isValidDate(item.fecha) && typeof item.created_at === "string" && !Number.isNaN(Date.parse(item.created_at)) && (item.monto_usdt === undefined || (typeof item.monto_usdt === "number" && Number.isFinite(item.monto_usdt) && item.monto_usdt > 0)) && (item.cotizacion === undefined || (typeof item.cotizacion === "number" && Number.isFinite(item.cotizacion) && item.cotizacion > 0)) && (item.tipo !== "ajuste_caja" || ((item.cuenta_ajuste === "ars" || item.cuenta_ajuste === "usdt") && (item.accion_ajuste === "ingreso" || item.accion_ajuste === "egreso"))) && (item.categoria === undefined || typeof item.categoria === "string") && (item.metodo_pago === undefined || typeof item.metodo_pago === "string") && (item.stock_item_id === undefined || typeof item.stock_item_id === "string") && (item.stock_item_ids === undefined || (Array.isArray(item.stock_item_ids) && item.stock_item_ids.every((id) => typeof id === "string")));
}

function isStockItem(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<import("./types").StockItem>;
  return typeof item.id === "string" && typeof item.nombre === "string" && typeof item.costo_compra === "number" && Number.isFinite(item.costo_compra) && item.costo_compra >= 0 && (item.estado === "disponible" || item.estado === "vendido") && isValidDate(item.fecha_compra) && (item.fecha_venta === undefined || isValidDate(item.fecha_venta)) && (item.precio_venta === undefined || (typeof item.precio_venta === "number" && Number.isFinite(item.precio_venta) && item.precio_venta >= 0)) && (item.imagen_url === undefined || typeof item.imagen_url === "string") && (item.imagen_path === undefined || typeof item.imagen_path === "string");
}

function isValidDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return date.toISOString().slice(0, 10) === value;
}
