import { spawn } from 'node:child_process';
import { join } from 'node:path';

export const MAX_PDF_BYTES = 15 * 1024 * 1024;
const MAX_RESULT = 24 * 1024 * 1024;

export function processPdf(original, pages = null, documentType = '') {
  const worker = join(import.meta.dirname, 'pdf_worker.py');
  const args = pages ? [worker, 'packet', pages.join(',')] : [worker, documentType || 'inspect'];
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.MTCS_PYTHON || 'python', args, {
      stdio: ['pipe','pipe','ignore'], windowsHide: true, timeout: 240_000,
    });
    const chunks = [];
    let size = 0;
    child.stdout.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_RESULT) child.kill();
      else chunks.push(chunk);
    });
    child.on('error', () => reject(new Error('Local PDF tools are unavailable.')));
    child.stdin.on('error', () => {});
    child.on('close', code => {
      if (code === 0 && size <= MAX_RESULT) resolve(Buffer.concat(chunks,size));
      else reject(new Error('PDF processing failed. Check the file and local PDF/OCR setup.'));
    });
    child.stdin.end(original);
  });
}
