// API client for the IBVAP backend. All requests go through this module.
// Authentication: bearer token stored in localStorage (set on login).

const TOKEN_KEY = "ibvap_token";
const USER_KEY = "ibvap_user";

const API_BASE = (import.meta.env.VITE_API_BASE || "").replace(/\/$/, "");

export function apiUrl(path: string): string {
  return path.startsWith("http") ? path : `${API_BASE}${path}`;
}

export function wsUrl(path: string): string {
  if (/^wss?:\/\//i.test(path)) return path;
  if (API_BASE) {
    const url = new URL(`${API_BASE}${path}`);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    return url.toString();
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}${path}`;
}

export interface UserInfo {
  username: string;
  role: string;
  email?: string | null;
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null, user: UserInfo | null = null) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  } else {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }
}

export function getStoredUser(): UserInfo | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as UserInfo) : null;
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    isForm?: boolean;
    raw?: boolean;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getToken();
  if (token) headers["Authorization"] = `Bearer ${token}`;

  let body: BodyInit | undefined;
  if (options.body !== undefined && options.body !== null) {
    if (options.isForm) {
      body = options.body as FormData;
    } else {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(options.body);
    }
  }

  const res = await fetch(apiUrl(path), {
    method: options.method || (body ? "POST" : "GET"),
    headers,
    body,
  });

  if (!res.ok) {
    let detail = "Request failed";
    try {
      const data = await res.json();
      detail = data.detail || data.message || detail;
      if (Array.isArray(detail)) detail = detail.map((d) => d.msg || JSON.stringify(d)).join("; ");
    } catch {
      try {
        detail = await res.text();
      } catch {
        /* ignore */
      }
    }
    if (res.status === 401) {
      // Token expired — drop it so the app returns to the login screen
      setToken(null);
      throw new ApiError(401, "Session expired");
    }
    throw new ApiError(res.status, detail || `Request failed (${res.status})`);
  }

  if (options.raw) {
    return (await res.text()) as unknown as T;
  }
  const text = await res.text();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    return text as unknown as T;
  }
}

// raw downloads (CSV / JPEG) — fetch through the proxy with auth header
export async function downloadRaw(path: string, params?: Record<string, string>): Promise<Blob> {
  const token = getToken();
  const headers: Record<string, string> = {};
  if (token) headers["Authorization"] = `Bearer ${token}`;
  const qs = params ? "?" + new URLSearchParams(params).toString() : "";
  const res = await fetch(apiUrl(path) + qs, { headers });
  if (!res.ok) throw new ApiError(res.status, "Download failed");
  return await res.blob();
}

export const api = {
  // auth
  login: (username: string, password: string) =>
    request<{ token: string; role: string; username: string; email?: string | null }>("/api/auth/login", {
      method: "POST",
      body: { username, password },
    }),
  me: () =>
    request<{ id: number; username: string; email?: string | null; role: string; created_at: string; last_login_at?: string | null }>(
      "/api/auth/me",
    ),
  logout: () => request<{ message: string }>("/api/auth/logout", { method: "POST" }),

  // health/system
  health: () => request<{ status: string; app: string; version: string; database: string; cameras: number; uptime_seconds: number; timestamp: string }>("/api/health"),
  systemHealth: () => request<import("../types").HealthStatus>("/api/system/health"),
  systemAbout: () => request<Record<string, unknown>>("/api/system/about"),

  // cameras
  cameras: (status?: string) => request<import("../types").CameraOut[]>(
    "/api/cameras" + (status ? `?status=${encodeURIComponent(status)}` : ""),
  ),
  createCamera: (body: { name: string; location: string; stream_type: "file" | "rtsp"; rtsp_url?: string; sample_source?: string; description?: string; ai_enabled?: boolean }) =>
    request<import("../types").CameraOut>("/api/cameras", { method: "POST", body }),
  updateCamera: (id: number, body: Partial<import("../types").CameraOut> & { rtsp_url?: string }) =>
    request<import("../types").CameraOut>(`/api/cameras/${id}`, { method: "PATCH", body }),
  deleteCamera: (id: number) => request<{ message: string }>(`/api/cameras/${id}`, { method: "DELETE" }),
  connectCamera: (id: number) => request<{ id: number; status: string; message: string; detail?: string | null }>(`/api/cameras/${id}/connect`, { method: "POST" }),
  disconnectCamera: (id: number) => request<{ id: number; status: string; message: string }>(`/api/cameras/${id}/disconnect`, { method: "POST" }),
  cameraVideos: (id: number) => request<import("../types").VideoFileOut[]>(`/api/cameras/${id}/videos`),
  cameraFrameUrl: (id: number) => apiUrl(`/api/cameras/${id}/frame`),

  // videos
  uploadVideo: async (cameraId: number, file: File) => {
    const form = new FormData();
    form.append("file", file);
    form.append("camera_id", String(cameraId));
    return request<import("../types").VideoFileOut>("/api/videos/upload", { method: "POST", body: form, isForm: true });
  },
  seedSample: (name: string, location: string) => {
    const form = new FormData();
    form.append("name", name);
    form.append("location", location);
    return request<import("../types").VideoFileOut>("/api/videos/sample", { method: "POST", body: form, isForm: true });
  },

  // analysis
  startAnalysis: (body: { camera_id: number; video_file_id?: number; imgsz?: number; stride?: number; confidence?: number; save_video?: boolean }) =>
    request<{ message: string; camera_id: number; state: string }>("/api/analysis/start", { method: "POST", body }),
  stopAnalysis: (cameraId: number) =>
    request<{ message: string; camera_id: number; stopped: boolean }>("/api/analysis/stop", { method: "POST", body: { camera_id: cameraId } }),
  analysisStatus: (cameraId: number) => request<import("../types").AnalysisStatus>(`/api/analysis/status/${cameraId}`),

  // zones
  zones: (cameraId: number) => request<import("../types").ZoneOut[]>(`/api/zones?camera_id=${cameraId}`),
  createZone: (body: { camera_id: number; name: string; points: [number, number][]; enabled?: boolean }) =>
    request<import("../types").ZoneOut>("/api/zones", {
      method: "POST",
      body: {
        camera_id: body.camera_id,
        name: body.name,
        points: body.points.map(([x, y]) => ({ x, y })),
        enabled: body.enabled ?? true,
      },
    }),
  updateZone: (id: number, body: { name?: string; points?: [number, number][]; enabled?: boolean }) =>
    request<import("../types").ZoneOut>(`/api/zones/${id}`, {
      method: "PATCH",
      body: {
        name: body.name,
        points: body.points?.map(([x, y]) => ({ x, y })),
        enabled: body.enabled,
      },
    }),
  deleteZone: (id: number) => request<{ message: string }>(`/api/zones/${id}`, { method: "DELETE" }),

  // alerts
  alerts: (params?: { category?: string; status?: string; camera_id?: number; severity?: string; q?: string; limit?: number; offset?: number }) => {
    const qs = new URLSearchParams();
    if (params?.category) qs.set("category", params.category);
    if (params?.status) qs.set("status", params.status);
    if (params?.camera_id !== undefined) qs.set("camera_id", String(params.camera_id));
    if (params?.severity) qs.set("severity", params.severity);
    if (params?.q) qs.set("q", params.q);
    if (params?.limit !== undefined) qs.set("limit", String(params.limit));
    if (params?.offset) qs.set("offset", String(params.offset));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request<import("../types").AlertOut[]>(`/api/alerts${suffix}`);
  },
  alertStats: () => request<{ total: number; by_status: Record<string, number>; by_category: Record<string, number> }>("/api/alerts/stats"),
  alert: (id: number) => request<import("../types").AlertOut>(`/api/alerts/${id}`),
  updateAlert: (id: number, body: { status?: string; note?: string }) =>
    request<import("../types").AlertOut>(`/api/alerts/${id}`, { method: "PATCH", body }),

  // incidents
  incidents: (params?: { status?: string; type?: string; camera_id?: number; q?: string; limit?: number; offset?: number }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set("status", params.status);
    if (params?.type) qs.set("type", params.type);
    if (params?.camera_id !== undefined) qs.set("camera_id", String(params.camera_id));
    if (params?.q) qs.set("q", params.q);
    if (params?.limit !== undefined) qs.set("limit", String(params.limit));
    if (params?.offset) qs.set("offset", String(params.offset));
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return request<import("../types").IncidentOut[]>(`/api/incidents${suffix}`);
  },
  incident: (id: number) => request<import("../types").IncidentOut>(`/api/incidents/${id}`),
  updateIncident: (id: number, body: { status?: string; priority?: string; resolution_notes?: string }) =>
    request<import("../types").IncidentOut>(`/api/incidents/${id}`, { method: "PATCH", body }),

  // analytics
  overview: () => request<import("../types").Overview>("/api/analytics/overview"),
  trends: (days = 7) => request<import("../types").TrendReport>(`/api/analytics/trends?days=${days}`),

  // reports
  reportSummary: (days = 7) => request<import("../types").ReportSummary>(`/api/reports/summary?days=${days}`),
  alertsCsv: (days = 30) => downloadRaw("/api/reports/alerts.csv", { days: String(days) }),
  incidentsCsv: (days = 30) => downloadRaw("/api/reports/incidents.csv", { days: String(days) }),

  // audit
  audit: (limit = 50, offset = 0) => request<import("../types").AuditEntry[]>(`/api/audit?limit=${limit}&offset=${offset}`),

  // settings
  settings: () => request<Record<string, unknown>>("/api/settings"),
  updateSettings: (body: Record<string, unknown>) => request<{ message: string; settings: Record<string, unknown> }>("/api/settings", { method: "PUT", body }),
};
