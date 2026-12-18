import JSZip from 'jszip';
import { ValidationError } from '../utils/errors';

// Inspect the ZIP directory without inflating any user-controlled entries.
async function isDocx(data: Buffer): Promise<boolean> {
  if (data.subarray(0, 4).toString('hex') !== '504b0304') return false;
  try {
    const zip = await JSZip.loadAsync(data);
    return !!zip.file('[Content_Types].xml') && !!zip.file('word/document.xml') && !zip.file('word/vbaProject.bin');
  } catch {
    return false;
  }
}

/** Check the declared type against the file signature before assigning a server-side extension. */
export async function documentExtension(type: string, data: Buffer): Promise<string> {
  const header = data.subarray(0, 8).toString('hex');
  switch (type) {
    case 'application/pdf':
      if (header.startsWith('255044462d') && data.subarray(-1024).includes('%%EOF')) return '.pdf';
      break;
    case 'image/jpeg':
    case 'image/jpg':
      if (header.startsWith('ffd8ff') && data.includes(Buffer.from([0xff, 0xd9]))) return '.jpg';
      break;
    case 'image/png':
      if (header === '89504e470d0a1a0a' && data.subarray(12, 16).equals(Buffer.from('IHDR')) && data.includes('IEND')) return '.png';
      break;
    case 'application/msword':
      if (header === 'd0cf11e0a1b11ae1' && data.includes(Buffer.from('WordDocument\0', 'utf16le'))) return '.doc';
      break;
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
      if (await isDocx(data)) return '.docx';
      break;
  }
  throw new ValidationError('Fișier invalid sau tip neacceptat. Tipuri permise: PDF, JPG, PNG, DOC, DOCX');
}
