import type { AttachedDocument } from '../agentTypes/agentTypes.ts';
import { parseUploadedFile } from '../parseUploadedFile/parseUploadedFile.ts';

export async function attachFilesToSession(files: FileList): Promise<{
  attached: AttachedDocument[];
  errors: string[];
}> {
  const attached: AttachedDocument[] = [];
  const errors: string[] = [];

  for (const file of Array.from(files)) {
    try {
      attached.push(await parseUploadedFile(file));
    } catch (err) {
      errors.push(err instanceof Error ? err.message : `Failed to attach ${file.name}.`);
    }
  }

  return { attached, errors };
}
