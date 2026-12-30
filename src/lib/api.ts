import { auth } from './firebase.ts';

let simulatedEmployeeId: number | null = null;
let nativeAdminToken: string | null = null;

export function setSimulatedEmployeeId(id: number | null) {
  simulatedEmployeeId = id;
}

export function getSimulatedEmployeeId(): number | null {
  return simulatedEmployeeId;
}

export function setNativeAdminToken(token: string | null) {
  nativeAdminToken = token && token.trim() ? token.trim() : null;
}

export function getNativeAdminToken(): string | null {
  return nativeAdminToken;
}

export async function apiFetch<T = any>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  let token = nativeAdminToken;
  if (!token) {
    const user = auth.currentUser;
    if (!user) {
      throw new Error('Session non authentifiée. Veuillez vous connecter.');
    }
    token = await user.getIdToken();
  }

  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${token}`);
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (simulatedEmployeeId !== null) {
    headers.set('X-Simulate-Employee-Id', String(simulatedEmployeeId));
  }
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    credentials: 'include',
    ...options,
    headers,
  });

  const text = await res.text();
  let data: any = null;
  let parsedJson = false;
  if (text) {
    try {
      data = JSON.parse(text);
      parsedJson = true;
    } catch {
      data = { error: text };
    }
  } else {
    parsedJson = true;
  }

  if (!res.ok) {
    const rawErr = parsedJson ? data?.error : null;
    throw new Error(rawErr || `Erreur serveur (${res.status})`);
  }

  if (!parsedJson) {
    throw new Error('Réponse serveur non-JSON reçue (serveur en cours de redémarrage). Veuillez réessayer.');
  }

  if (
    typeof window !== 'undefined' &&
    (/\/api\/(ai|ai-hub|settings\/ai|seo|accounting\/documents\/scan-ai|google-center\/ai|video-studio|external-scraper)/.test(url) ||
      /find-similar-suppliers|preimport/.test(url)) &&
    !/\/api\/ai-hub\/telemetry/.test(url)
  ) {
    window.dispatchEvent(new CustomEvent('erp:ai-telemetry-dirty'));
  }

  return data as T;
}
