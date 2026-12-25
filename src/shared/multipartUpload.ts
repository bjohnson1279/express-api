import { FastifyRequest } from 'fastify';
import { randomUUID } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import path from 'path';
import { getStorageAdapter, isS3Storage } from './storage';

// Read every part so fields can arrive before or after the file.
export async function saveMultipartUpload(req: FastifyRequest, fieldname: string, directory: string) {
  const fields: Record<string, string> = {};
  let content: Buffer | undefined;
  let extension = '';
  let contentType = 'application/octet-stream';
  for await (const part of req.parts({ limits: { files: 1, fields: 10, fileSize: 5 * 1024 * 1024 } })) {
    if (part.type === 'file') {
      const buffer = await part.toBuffer();
      if (part.fieldname !== fieldname) {
        throw Object.assign(new Error('Unexpected file field'), { statusCode: 400 });
      }
      content = buffer;
      contentType = part.mimetype || contentType;
      extension = path.extname(part.filename).replace(/[^.a-zA-Z0-9]/g, '').slice(0, 12);
    } else {
      fields[part.fieldname] = String(part.value);
    }
  }
  if (!content) throw Object.assign(new Error('No file uploaded'), { statusCode: 400 });
  const filename = randomUUID() + extension;

  if (isS3Storage()) {
    const uploadsRoot = path.resolve(process.cwd(), 'uploads');
    const relDir = path.relative(uploadsRoot, path.resolve(directory)).replace(/\\/g, '/');
    const storageKey = relDir && !relDir.startsWith('..') ? `${relDir}/${filename}` : filename;
    const filepath = await getStorageAdapter().putObject(storageKey, content, contentType);
    return { fields, filename, filepath };
  }

  const filepath = path.join(directory, filename);
  await mkdir(directory, { recursive: true });
  await writeFile(filepath, content, { flag: 'wx' });
  return { fields, filename, filepath };
}
