/** Same limit as the server; checked here so a too large file fails before it is uploaded. */
const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

export function importFileProblem(file: File) {
  if (!file.name.toLowerCase().endsWith('.xlsx')) return 'Upload an .xlsx file.';
  if (file.size > MAX_IMPORT_BYTES) return 'The file is larger than 2 MB. Split it into smaller files.';
  return '';
}
