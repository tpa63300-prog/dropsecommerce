import fs from 'node:fs';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

let projectId = process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || '';
try {
  const raw = fs.readFileSync(new URL('../../firebase-applet-config.json', import.meta.url), 'utf8');
  const parsed = JSON.parse(raw) as { projectId?: string };
  if (parsed?.projectId) {
    projectId = parsed.projectId;
  }
} catch {
  // Config Firebase optionnelle en environnement autonome (Clever Cloud / VPS)
}

if (!getApps().length) {
  initializeApp(projectId ? { projectId } : undefined);
}

export const adminAuth = getAuth();
