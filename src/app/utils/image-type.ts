export type ImageExt = 'png' | 'jpg' | 'webp';

// The type of a picture from its first bytes: names and declared types can lie. SVG is
// not a type here on purpose, because it can hold scripts.
export function imageType(bytes: Uint8Array): ImageExt | null {
  const starts = (text: string, at = 0) => [...text].every((c, i) => bytes[at + i] === c.charCodeAt(0));
  if (starts('\x89PNG\r\n\x1a\n')) return 'png';
  if (starts('\xff\xd8\xff')) return 'jpg';
  if (starts('RIFF') && starts('WEBP', 8)) return 'webp';
  return null;
}
