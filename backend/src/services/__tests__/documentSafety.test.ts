import { mkdtemp, open, rm, symlink } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import JSZip from 'jszip';
import { expect, it } from 'vitest';
import { documentExtension } from '../documentFormat';
import { LocalStorageService } from '../storage/LocalStorageService';

const docx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

it('rejects spoofed MIME types and non-Word archives', async () => {
  for (const type of ['application/pdf', 'image/jpeg', 'image/png', 'application/msword', docx, 'text/html']) {
    await expect(documentExtension(type, Buffer.from('<html>'))).rejects.toThrow();
  }
  const zip = new JSZip().file('[Content_Types].xml', '<Types/>');
  const bytes = () => zip.generateAsync({ type: 'nodebuffer' });
  await expect(documentExtension(docx, await bytes())).rejects.toThrow();
  zip.file('word/document.xml', '<document/>');
  expect(await documentExtension(docx, await bytes())).toBe('.docx');
  zip.file('word/vbaProject.bin', 'test');
  await expect(documentExtension(docx, await bytes())).rejects.toThrow();
});

it('recognizes the supported binary signatures', async () => {
  expect(await documentExtension('application/pdf', Buffer.from('%PDF-1.4\n%%EOF'))).toBe('.pdf');
  expect(await documentExtension('image/jpeg', Buffer.from('ffd8ffe00000ffd9', 'hex'))).toBe('.jpg');
  expect(await documentExtension('image/png', Buffer.from('89504e470d0a1a0a0000000d4948445249454e44', 'hex'))).toBe('.png');
  const doc = Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.from('WordDocument\0', 'utf16le')]);
  expect(await documentExtension('application/msword', doc)).toBe('.doc');
});

it('stores private files exclusively and rejects symlinks on write, read and delete', async () => {
  const root = await mkdtemp(join(tmpdir(), 'storage-'));
  const storage = new LocalStorageService(root);
  const options = { folder: 'documents/1', filename: 'test.pdf', mimetype: 'application/pdf' };
  try {
    const file = await storage.upload(Buffer.from('original'), options);
    const path = await storage.getFilePath(file);
    await expect(storage.upload(Buffer.from('changed'), options)).rejects.toThrow();
    await symlink(join(root, 'documents/1'), join(root, 'link'));
    await expect(storage.upload(Buffer.alloc(1), { ...options, folder: 'link/sub' })).rejects.toThrow();
    await expect(storage.getFilePath('link/test.pdf')).rejects.toThrow();
    await expect(storage.delete('link/test.pdf')).rejects.toThrow();
    const handle = await open(path, 'r');
    try {
      expect((await handle.stat()).mode & 0o777).toBe(0o600);
      expect(await handle.readFile('utf8')).toBe('original');
    } finally {
      await handle.close();
    }
    await storage.delete(file);
    expect(await storage.exists(file)).toBe(false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
