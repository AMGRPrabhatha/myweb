import { BLOG_IMAGE_EXTENSIONS, BLOG_IMAGE_MAX_BYTES, validBlogImageSignature } from './blog-image';

export async function uploadBlogImage(file: File, onProgress: (progress: number) => void): Promise<string> {
  if (!Object.prototype.hasOwnProperty.call(BLOG_IMAGE_EXTENSIONS, file.type) || file.size < 1 || file.size > BLOG_IMAGE_MAX_BYTES) {
    throw new Error('Choose a JPG, JPEG, PNG, or WebP image no larger than 5 MB.');
  }
  if (!validBlogImageSignature(new Uint8Array(await file.slice(0, 16).arrayBuffer()), file.type)) {
    throw new Error('This file does not match a supported image format.');
  }
  const api = async (body: object) => {
    const response = await fetch('/api/upload-blog-image', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const json = await response.json().catch(() => null);
    if (!response.ok || !json) throw new Error(json?.error || `Image upload failed (HTTP ${response.status}). Please try again.`);
    return json;
  };
  const details = { type: file.type, size: file.size };
  onProgress(0);
  const signed = await api({ phase: 'prepare', ...details });
  if (!signed.signedUrl || !signed.path) throw new Error('Could not prepare the image upload.');
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', signed.signedUrl);
    xhr.timeout = 120000;
    // Match Supabase uploadToSignedUrl's multipart request; Storage extracts
    // the file and caches it using the supplied cacheControl field.
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.upload.onprogress = event => {
      if (event.lengthComputable) onProgress(Math.min(95, Math.round(event.loaded / event.total * 95)));
    };
    xhr.onerror = () => reject(new Error('Network error while uploading. Please try again.'));
    xhr.ontimeout = () => reject(new Error('Image upload timed out. Please try again.'));
    xhr.onload = () => xhr.status >= 200 && xhr.status < 300 ? resolve()
      : reject(new Error('Supabase rejected the image upload. Check the file size and blog-images Storage configuration.'));
    const body = new FormData();
    body.append('cacheControl', '3600');
    body.append('', file);
    xhr.send(body);
  });
  const completed = await api({ phase: 'complete', path: signed.path, ...details });
  if (!completed.url) throw new Error('The uploaded image could not be verified.');
  onProgress(100);
  return completed.url;
}
