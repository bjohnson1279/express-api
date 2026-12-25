import fs from 'fs';
import { mkdir, unlink, writeFile } from 'fs/promises';
import path from 'path';
import { Readable } from 'stream';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export type StorageDriver = 'local' | 's3';

export interface StorageAdapter {
  readonly driver: StorageDriver;
  putObject(key: string, body: Buffer, contentType?: string): Promise<string>;
  getObjectStream(key: string): Promise<NodeJS.ReadableStream | null>;
  deleteObject(key: string): Promise<void>;
  getSignedDownloadUrl(key: string, expiresInSeconds?: number): Promise<string | null>;
  getSignedUploadUrl(key: string, contentType: string, expiresInSeconds?: number): Promise<string | null>;
}

function normalizeKey(key: string): string {
  return key.replace(/^\/+/, '').replace(/\\/g, '/');
}

export class LocalDiskStorage implements StorageAdapter {
  public readonly driver: StorageDriver = 'local';
  private readonly baseDir: string;

  constructor(baseDir: string = path.join(process.cwd(), 'uploads')) {
    this.baseDir = path.resolve(baseDir);
  }

  private resolveSafePath(key: string): string {
    const clean = normalizeKey(key);
    const full = path.resolve(this.baseDir, clean);
    if (!full.startsWith(this.baseDir + path.sep)) {
      throw new Error('Invalid storage key');
    }
    return full;
  }

  async putObject(key: string, body: Buffer): Promise<string> {
    const filepath = this.resolveSafePath(key);
    await mkdir(path.dirname(filepath), { recursive: true });
    await writeFile(filepath, body, { flag: 'w' });
    return filepath;
  }

  async getObjectStream(key: string): Promise<NodeJS.ReadableStream | null> {
    const filepath = this.resolveSafePath(key);
    if (!fs.existsSync(filepath)) return null;
    return fs.createReadStream(filepath);
  }

  async deleteObject(key: string): Promise<void> {
    const filepath = this.resolveSafePath(key);
    await unlink(filepath).catch(() => {});
  }

  async getSignedDownloadUrl(key: string): Promise<string | null> {
    return `/uploads/${normalizeKey(key)}`;
  }

  async getSignedUploadUrl(): Promise<string | null> {
    return null;
  }
}

export interface S3StorageOptions {
  bucket: string;
  prefix?: string;
  client?: S3Client;
}

export class S3Storage implements StorageAdapter {
  public readonly driver: StorageDriver = 's3';
  private readonly bucket: string;
  private readonly prefix: string;
  private readonly client: S3Client;

  constructor(options: S3StorageOptions) {
    if (!options.bucket) {
      throw new Error('STORAGE_S3_BUCKET is required when STORAGE_DRIVER=s3');
    }
    this.bucket = options.bucket;
    this.prefix = (options.prefix || '').replace(/^\/+|\/+$/g, '');
    this.client = options.client || new S3Client({ region: process.env.AWS_REGION || 'us-east-1' });
  }

  private fullKey(key: string): string {
    const clean = normalizeKey(key);
    return this.prefix ? `${this.prefix}/${clean}` : clean;
  }

  async putObject(key: string, body: Buffer, contentType = 'application/octet-stream'): Promise<string> {
    const Key = this.fullKey(key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key,
        Body: body,
        ContentType: contentType,
      })
    );
    return `s3://${this.bucket}/${Key}`;
  }

  async getObjectStream(key: string): Promise<NodeJS.ReadableStream | null> {
    try {
      const Key = key.startsWith(`s3://${this.bucket}/`)
        ? key.slice(`s3://${this.bucket}/`.length)
        : this.fullKey(key);
      const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key }));
      if (!res.Body) return null;
      if (res.Body instanceof Readable) return res.Body;
      const bytes = await (res.Body as any).transformToByteArray();
      return Readable.from(Buffer.from(bytes));
    } catch (err: any) {
      if (err?.name === 'NoSuchKey' || err?.$metadata?.httpStatusCode === 404) return null;
      throw err;
    }
  }

  async deleteObject(key: string): Promise<void> {
    const Key = key.startsWith(`s3://${this.bucket}/`)
      ? key.slice(`s3://${this.bucket}/`.length)
      : this.fullKey(key);
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key }));
  }

  async getSignedDownloadUrl(key: string, expiresInSeconds = 900): Promise<string | null> {
    const Key = key.startsWith(`s3://${this.bucket}/`)
      ? key.slice(`s3://${this.bucket}/`.length)
      : this.fullKey(key);
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.bucket, Key }), {
      expiresIn: expiresInSeconds,
    });
  }

  async getSignedUploadUrl(key: string, contentType: string, expiresInSeconds = 900): Promise<string | null> {
    const Key = this.fullKey(key);
    return getSignedUrl(
      this.client,
      new PutObjectCommand({ Bucket: this.bucket, Key, ContentType: contentType }),
      { expiresIn: expiresInSeconds }
    );
  }
}

export function isS3Storage(): boolean {
  return (process.env.STORAGE_DRIVER || 'local').toLowerCase() === 's3';
}

let cachedAdapter: StorageAdapter | null = null;
let cachedDriver: string | null = null;

export function getStorageAdapter(): StorageAdapter {
  const driver = (process.env.STORAGE_DRIVER || 'local').toLowerCase();
  if (cachedAdapter && cachedDriver === driver) return cachedAdapter;
  cachedDriver = driver;
  cachedAdapter =
    driver === 's3'
      ? new S3Storage({
          bucket: process.env.STORAGE_S3_BUCKET || '',
          prefix: process.env.STORAGE_S3_PREFIX,
        })
      : new LocalDiskStorage();
  return cachedAdapter;
}

export function resetStorageAdapterForTest() {
  cachedAdapter = null;
  cachedDriver = null;
}
