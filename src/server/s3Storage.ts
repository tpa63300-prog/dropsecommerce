import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';

export interface S3StorageConfig {
  configured: boolean;
  provider: 'clever_cellar' | 's3_generic' | 'local';
  host: string;
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBaseUrl: string;
}

const ALLOWED_IMAGE_MIMES: Record<string, { ext: string; magicCheck: (buf: Buffer) => boolean }> = {
  'image/png': {
    ext: 'png',
    magicCheck: (b) => b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  },
  'image/jpeg': {
    ext: 'jpg',
    magicCheck: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  'image/jpg': {
    ext: 'jpg',
    magicCheck: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  'image/webp': {
    ext: 'webp',
    magicCheck: (b) =>
      b.length >= 12 &&
      b.subarray(0, 4).toString('ascii') === 'RIFF' &&
      b.subarray(8, 12).toString('ascii') === 'WEBP',
  },
  'image/gif': {
    ext: 'gif',
    magicCheck: (b) => b.length >= 6 && (b.subarray(0, 6).toString('ascii') === 'GIF87a' || b.subarray(0, 6).toString('ascii') === 'GIF89a'),
  },
  'image/x-icon': {
    ext: 'ico',
    magicCheck: (b) => b.length >= 4 && b[0] === 0x00 && b[1] === 0x00 && (b[2] === 0x01 || b[2] === 0x02) && b[3] === 0x00,
  },
  'image/vnd.microsoft.icon': {
    ext: 'ico',
    magicCheck: (b) => b.length >= 4 && b[0] === 0x00 && b[1] === 0x00 && (b[2] === 0x01 || b[2] === 0x02) && b[3] === 0x00,
  },
};

const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 Mo max

function sanitizeBucketName(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 63);
  return cleaned.length >= 3 ? cleaned : 'stockage-photos';
}

export function getS3StorageConfig(): S3StorageConfig {
  const cellarHost = (process.env.CELLAR_ADDON_HOST || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  const cellarKey = (process.env.CELLAR_ADDON_KEY_ID || '').trim();
  const cellarSecret = (process.env.CELLAR_ADDON_KEY_SECRET || '').trim();

  if (cellarHost && cellarKey && cellarSecret) {
    const rawBucket =
      (process.env.CELLAR_BUCKET || process.env.S3_BUCKET || 'stockage-photos').trim();
    const bucket = sanitizeBucketName(rawBucket);
    const publicBaseUrl = (process.env.CELLAR_PUBLIC_BASE_URL || process.env.S3_PUBLIC_BASE_URL || '')
      .trim()
      .replace(/\/+$/, '');
    return {
      configured: true,
      provider: 'clever_cellar',
      host: cellarHost,
      endpoint: `https://${cellarHost}`,
      region: (process.env.S3_REGION || 'us-east-1').trim(),
      bucket,
      accessKeyId: cellarKey,
      secretAccessKey: cellarSecret,
      publicBaseUrl,
    };
  }

  const s3EndpointRaw = (process.env.S3_ENDPOINT || '').trim().replace(/\/+$/, '');
  const s3Key = (process.env.S3_ACCESS_KEY_ID || '').trim();
  const s3Secret = (process.env.S3_SECRET_ACCESS_KEY || '').trim();
  const s3Bucket = (process.env.S3_BUCKET || '').trim();

  if (s3EndpointRaw && s3Key && s3Secret && s3Bucket) {
    const endpoint = /^https?:\/\//i.test(s3EndpointRaw) ? s3EndpointRaw : `https://${s3EndpointRaw}`;
    const host = endpoint.replace(/^https?:\/\//i, '');
    return {
      configured: true,
      provider: 's3_generic',
      host,
      endpoint,
      region: (process.env.S3_REGION || 'auto').trim(),
      bucket: sanitizeBucketName(s3Bucket),
      accessKeyId: s3Key,
      secretAccessKey: s3Secret,
      publicBaseUrl: (process.env.S3_PUBLIC_BASE_URL || '').trim().replace(/\/+$/, ''),
    };
  }

  return {
    configured: false,
    provider: 'local',
    host: '',
    endpoint: '',
    region: '',
    bucket: '',
    accessKeyId: '',
    secretAccessKey: '',
    publicBaseUrl: '',
  };
}

let cachedClient: S3Client | null = null;
let cachedSignature = '';
let bucketVerifiedName = '';

function getS3Client(): { client: S3Client; config: S3StorageConfig } | null {
  const config = getS3StorageConfig();
  if (!config.configured) return null;
  const sig = `${config.endpoint}|${config.accessKeyId}|${config.region}|${config.bucket}`;
  if (!cachedClient || cachedSignature !== sig) {
    cachedClient = new S3Client({
      region: config.region || 'us-east-1',
      endpoint: config.endpoint,
      forcePathStyle: true,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });
    cachedSignature = sig;
    bucketVerifiedName = '';
  }
  return { client: cachedClient, config };
}

export async function ensureS3BucketExists(): Promise<{ ok: boolean; created: boolean; bucket: string }> {
  const handle = getS3Client();
  if (!handle) {
    throw new Error('Stockage S3 / Cellar non configuré dans les variables d’environnement.');
  }
  const { client, config } = handle;
  if (bucketVerifiedName === config.bucket) {
    return { ok: true, created: false, bucket: config.bucket };
  }

  try {
    await client.send(new HeadBucketCommand({ Bucket: config.bucket }));
    bucketVerifiedName = config.bucket;
    return { ok: true, created: false, bucket: config.bucket };
  } catch (err: any) {
    const status = err?.$metadata?.httpStatusCode;
    const code = String(err?.name || err?.Code || '');
    if (status === 404 || code === 'NotFound' || code === 'NoSuchBucket') {
      try {
        await client.send(new CreateBucketCommand({ Bucket: config.bucket, ACL: 'public-read' }));
      } catch {
        await client.send(new CreateBucketCommand({ Bucket: config.bucket }));
      }
      bucketVerifiedName = config.bucket;
      return { ok: true, created: true, bucket: config.bucket };
    }
    throw err;
  }
}

export function getPublicS3Status() {
  const cfg = getS3StorageConfig();
  return {
    configured: cfg.configured,
    provider: cfg.provider,
    host: cfg.host || null,
    bucket: cfg.bucket || null,
    publicBaseUrl: cfg.publicBaseUrl || null,
  };
}

export async function testS3StorageConnection(): Promise<{
  ok: boolean;
  provider: string;
  host: string;
  bucket: string;
  bucketCreated: boolean;
  publicAclSupported: boolean;
  message: string;
}> {
  const handle = getS3Client();
  if (!handle) {
    return {
      ok: false,
      provider: 'local',
      host: '',
      bucket: '',
      bucketCreated: false,
      publicAclSupported: false,
      message: 'Aucune variable Cellar S3 (CELLAR_ADDON_HOST / KEY_ID / KEY_SECRET) détectée.',
    };
  }
  const { client, config } = handle;
  const bucketRes = await ensureS3BucketExists();
  const probeKey = `_healthcheck/probe-${crypto.randomBytes(6).toString('hex')}.txt`;
  let publicAclSupported = false;
  try {
    await client.send(
      new PutObjectCommand({
        Bucket: config.bucket,
        Key: probeKey,
        Body: Buffer.from('ok', 'utf8'),
        ContentType: 'text/plain',
        ACL: 'public-read',
      })
    );
    publicAclSupported = true;
  } catch {
    await client.send(
      new PutObjectCommand({
        Bucket: config.bucket,
        Key: probeKey,
        Body: Buffer.from('ok', 'utf8'),
        ContentType: 'text/plain',
      })
    );
  } finally {
    try {
      await client.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: probeKey }));
    } catch {
      // ignore cleanup error
    }
  }

  return {
    ok: true,
    provider: config.provider,
    host: config.host,
    bucket: config.bucket,
    bucketCreated: bucketRes.created,
    publicAclSupported,
    message: bucketRes.created
      ? `Connexion réussie : bucket « ${config.bucket} » créé automatiquement et écriture vérifiée sur ${config.host}.`
      : `Connexion réussie : bucket « ${config.bucket} » accessible en lecture/écriture sur ${config.host}.`,
  };
}

export function parseValidatedImageDataUrl(dataUrl: string): {
  buffer: Buffer;
  mimeType: string;
  ext: string;
} {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl.trim());
  if (!match) {
    throw new Error('Format d’image invalide. Formats acceptés : PNG, JPEG, WebP, GIF, ICO.');
  }
  const mimeType = match[1].toLowerCase();
  const spec = ALLOWED_IMAGE_MIMES[mimeType];
  if (!spec) {
    throw new Error(`Type d’image non autorisé (${mimeType}). Utilisez PNG, JPEG, WebP, GIF ou ICO.`);
  }
  const buffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
  if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
    throw new Error('Taille d’image invalide (maximum 8 Mo par image).');
  }
  if (!spec.magicCheck(buffer)) {
    throw new Error('Contenu binaire de l’image incohérent avec le format déclaré.');
  }
  return {
    buffer,
    mimeType: mimeType === 'image/jpg' ? 'image/jpeg' : mimeType,
    ext: spec.ext,
  };
}

function sanitizeFolderName(folder: string): string {
  const clean = folder
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32);
  return clean || 'products';
}

export async function uploadImageBuffer(params: {
  buffer: Buffer;
  mimeType: string;
  ext: string;
  folder?: string;
  localUploadsDir: string;
}): Promise<{ url: string; key: string; storage: 's3' | 'local'; size: number }> {
  const folder = sanitizeFolderName(params.folder || 'products');
  const now = new Date();
  const ym = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const fileName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${params.ext}`;
  const key = `${folder}/${ym}/${fileName}`;

  const handle = getS3Client();
  if (handle) {
    const { client, config } = handle;
    await ensureS3BucketExists();
    let uploadedWithPublicAcl = false;
    try {
      await client.send(
        new PutObjectCommand({
          Bucket: config.bucket,
          Key: key,
          Body: params.buffer,
          ContentType: params.mimeType,
          CacheControl: 'public, max-age=31536000, immutable',
          ACL: 'public-read',
        })
      );
      uploadedWithPublicAcl = true;
    } catch (aclErr: any) {
      const msg = String(aclErr?.message || aclErr?.name || '');
      if (/AccessControlListNotSupported|InvalidArgument|NotImplemented|ACL/i.test(msg)) {
        await client.send(
          new PutObjectCommand({
            Bucket: config.bucket,
            Key: key,
            Body: params.buffer,
            ContentType: params.mimeType,
            CacheControl: 'public, max-age=31536000, immutable',
          })
        );
      } else {
        throw aclErr;
      }
    }

    let url: string;
    if (config.publicBaseUrl) {
      url = `${config.publicBaseUrl}/${key}`;
    } else if (uploadedWithPublicAcl && process.env.CELLAR_FORCE_PROXY !== 'true') {
      url = `https://${config.bucket}.${config.host}/${key}`;
    } else {
      url = `/api/media/s3/${key}`;
    }
    return { url, key, storage: 's3', size: params.buffer.length };
  }

  // Fallback local sur disque (/uploads/images/...) si Cellar S3 non configuré (dev local)
  const relDir = path.join('images', folder);
  const absDir = path.resolve(params.localUploadsDir, relDir);
  if (!absDir.startsWith(path.resolve(params.localUploadsDir) + path.sep)) {
    throw new Error('Chemin de stockage local invalide.');
  }
  await fs.mkdir(absDir, { recursive: true });
  const absFile = path.resolve(absDir, fileName);
  await fs.writeFile(absFile, params.buffer);
  return {
    url: `/uploads/images/${folder}/${fileName}`,
    key: `images/${folder}/${fileName}`,
    storage: 'local',
    size: params.buffer.length,
  };
}

/**
 * Si une URL est une image data:image/... base64 et que Cellar S3 est actif,
 * décharge automatiquement l'image vers Cellar S3 pour garder PostgreSQL léger (100k+ produits).
 */
export async function offloadDataUrlToS3IfConfigured(
  rawUrl: string,
  folder: string,
  localUploadsDir: string
): Promise<string> {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed.startsWith('data:image/')) return trimmed;
  const cfg = getS3StorageConfig();
  if (!cfg.configured) return trimmed;
  try {
    const parsed = parseValidatedImageDataUrl(trimmed);
    const uploaded = await uploadImageBuffer({
      buffer: parsed.buffer,
      mimeType: parsed.mimeType,
      ext: parsed.ext,
      folder,
      localUploadsDir,
    });
    return uploaded.url;
  } catch (err) {
    console.warn('Déchargement S3 ignoré (fallback URL conservée):', err);
    return trimmed;
  }
}

export async function readS3ObjectForProxy(rawKey: string): Promise<{
  body: Buffer;
  contentType: string;
  cacheControl: string;
} | null> {
  const handle = getS3Client();
  if (!handle) return null;
  const cleanKey = rawKey.replace(/^\/+/, '');
  if (!cleanKey || cleanKey.includes('..') || !/^[a-zA-Z0-9/_\-.]+$/.test(cleanKey)) {
    return null;
  }
  const { client, config } = handle;
  const resp = await client.send(
    new GetObjectCommand({
      Bucket: config.bucket,
      Key: cleanKey,
    })
  );
  if (!resp.Body) return null;
  const bytes = await resp.Body.transformToByteArray();
  return {
    body: Buffer.from(bytes),
    contentType: resp.ContentType || 'application/octet-stream',
    cacheControl: resp.CacheControl || 'public, max-age=31536000, immutable',
  };
}
