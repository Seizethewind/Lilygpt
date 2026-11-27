import type { AttachedDocument } from '../agentTypes/agentTypes.ts';

export async function parseUploadedFile(file: File): Promise<AttachedDocument> {
  const maxBytes = 4 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(`${file.name} exceeds the 4 MB upload limit.`);
  }

  const lower = file.name.toLowerCase();
  const isTextLike =
    file.type.startsWith('text/') ||
    /\.(txt|md|markdown|csv|json|ts|tsx|js|jsx|py|yaml|yml|xml|log|html|css)$/i.test(lower);

  const id = `doc-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const addedAt = new Date().toISOString();

  if (isTextLike) {
    const textContent = await file.text();
    return {
      id,
      name: file.name,
      mimeType: file.type || 'text/plain',
      sizeBytes: file.size,
      textContent,
      addedAt,
    };
  }

  const supportedBinary =
    file.type === 'application/pdf' ||
    file.type.startsWith('image/') ||
    lower.endsWith('.pdf');

  if (!supportedBinary) {
    throw new Error(
      `Unsupported file type for ${file.name}. Upload text, markdown, CSV, JSON, code, PDF, or image files.`
    );
  }

  const base64Data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}.`));
    reader.readAsDataURL(file);
  });

  return {
    id,
    name: file.name,
    mimeType: file.type || 'application/pdf',
    sizeBytes: file.size,
    base64Data,
    addedAt,
  };
}
