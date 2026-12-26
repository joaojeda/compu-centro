import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(url && anonKey);
export const supabase: SupabaseClient | null = isSupabaseConfigured ? createClient(url!, anonKey!) : null;

export async function uploadStockImage(userId: string, stockId: string, dataUrl: string): Promise<string> {
  if (!supabase) throw new Error("Supabase no está configurado.");
  const response = await fetch(dataUrl);
  const blob = await response.blob();
  const extension = blob.type.split("/")[1] || "png";
  const path = `${userId}/${stockId}.${extension}`;
  const { error } = await supabase.storage.from("stock-images").upload(path, blob, { upsert: true, contentType: blob.type || "image/png" });
  if (error) throw error;
  return path;
}

export async function getStockImageUrl(path: string): Promise<string> {
  if (!supabase) throw new Error("Supabase no está configurado.");
  const { data, error } = await supabase.storage.from("stock-images").createSignedUrl(path, 60 * 60 * 24);
  if (error) throw error;
  return data.signedUrl;
}
