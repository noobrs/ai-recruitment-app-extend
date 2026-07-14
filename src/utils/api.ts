import { publicConfig } from "@/config/public";

export const API_BASE_URL = publicConfig.apiOrigin;

export async function fetchFromFastAPI(
  endpoint: string,
  options: RequestInit = {}
) {
  const url = `${API_BASE_URL}${endpoint}`;
  try {
    const res = await fetch(url, options);
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`HTTP ${res.status}: ${text}`);
    }
    return await res.json(); // ✅ returns parsed JSON
  } catch (err) {
    console.error(`[FastAPI Fetch Error] ${endpoint}`, err);
    throw err;
  }
}
