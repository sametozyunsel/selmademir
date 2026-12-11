import type { AdminUser, BlogEvent, BlogPost, ContactMessage } from "@shared/blog";

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "include",
    headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.headers || {}) },
  });
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const message = body?.message || body?.error || `İstek tamamlanamadı (${response.status}).`;
    throw new Error(message);
  }
  return body as T;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, payload?: unknown) => request<T>(path, { method: "POST", body: payload === undefined ? undefined : JSON.stringify(payload) }),
  put: <T>(path: string, payload: unknown) => request<T>(path, { method: "PUT", body: JSON.stringify(payload) }),
  patch: <T>(path: string, payload: unknown) => request<T>(path, { method: "PATCH", body: JSON.stringify(payload) }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
};

export type { AdminUser, BlogEvent, BlogPost, ContactMessage };

export async function uploadImage(file: File, purpose: "cover" | "inline") {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error("JPG, PNG veya WebP görsel seçin.");
  if (file.size > 3 * 1024 * 1024) throw new Error("Görsel boyutu 3 MB altında olmalı.");
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Dosya okunamadı."));
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1] || "");
    reader.readAsDataURL(file);
  });
  return api.post<{ filename: string; url: string }>("/api/blog/admin/upload", { filename: file.name, mimeType: file.type, base64, purpose });
}
