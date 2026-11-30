import { NextResponse } from 'next/server';
import { createAdminSessionClient, getAdminProfile } from '@/lib/admin-auth';
import { BLOG_IMAGE_MAX_BYTES, BLOG_IMAGE_EXTENSIONS, validBlogImageSignature } from '@/lib/blog-image';

const bucket = 'blog-images';
export const runtime = 'nodejs';

export async function POST(request: Request) {
  // Enforce same-origin requests as well as Supabase authentication and RLS.
  const origin = request.headers.get('origin');
  if (!origin || origin !== new URL(request.url).origin) {
    return NextResponse.json({ error: 'Image uploads must come from this website.' }, { status: 403 });
  }
  const admin = await getAdminProfile();
  if (!admin) return NextResponse.json({ error: 'An active admin session is required to upload images.' }, { status: 401 });
  const client = createAdminSessionClient();
  if (!client) return NextResponse.json({ error: 'Supabase Storage is not configured.' }, { status: 503 });
  try {
    const input = await request.json();
    const type = String(input?.type ?? '');
    const size = Number(input?.size);
    const extension = Object.prototype.hasOwnProperty.call(BLOG_IMAGE_EXTENSIONS, type) ? BLOG_IMAGE_EXTENSIONS[type] : null;
    if (!extension || !Number.isSafeInteger(size) || size < 1 || size > BLOG_IMAGE_MAX_BYTES) {
      return NextResponse.json({ error: 'Choose a JPG, JPEG, PNG, or WebP image no larger than 5 MB.' }, { status: 400 });
    }
    if (input.phase === 'prepare') {
      const path = `incoming/${admin.user.id}/${crypto.randomUUID()}.${extension}`;
      const { data, error } = await client.storage.from(bucket).createSignedUploadUrl(path);
      if (error || !data?.signedUrl) {
        console.error('Blog image upload preparation failed', error?.name);
        return NextResponse.json({ error: 'Could not prepare upload. Check the blog-images bucket migration and admin permissions.' }, { status: 503 });
      }
      return NextResponse.json({ path, signedUrl: data.signedUrl });
    }
    if (input.phase !== 'complete' || typeof input.path !== 'string' ||
        !/^incoming\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.(jpg|png|webp)$/.test(input.path) ||
        !input.path.startsWith(`incoming/${admin.user.id}/`) || !input.path.endsWith(`.${extension}`)) {
      return NextResponse.json({ error: 'Invalid upload reference. Select the image again.' }, { status: 400 });
    }
    // Do not trust the browser's declared size/type or signature check. Download
    // the actual stored object and verify it before issuing a final cover URL.
    const { data: file, error: downloadError } = await client.storage.from(bucket).download(input.path);
    if (downloadError || !file) return NextResponse.json({ error: 'Could not verify the uploaded image. Try uploading again.' }, { status: 503 });
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (file.size !== size || file.size > BLOG_IMAGE_MAX_BYTES || !validBlogImageSignature(bytes, type)) {
      await client.storage.from(bucket).remove([input.path]);
      return NextResponse.json({ error: 'The uploaded file does not match the selected image format or size.' }, { status: 400 });
    }
    // Copy verified bytes to a fresh path. The incoming signed URL can never
    // overwrite the verified cover. Never remove any previously saved cover.
    const path = `covers/${admin.user.id}/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await client.storage.from(bucket).upload(path, bytes, { contentType: type, upsert: false, cacheControl: '31536000' });
    if (uploadError) return NextResponse.json({ error: 'Image verification succeeded, but saving the cover failed. Check Storage permissions and try again.' }, { status: 503 });
    await client.storage.from(bucket).remove([input.path]);
    return NextResponse.json({ url: client.storage.from(bucket).getPublicUrl(path).data.publicUrl });
  } catch {
    return NextResponse.json({ error: 'Could not process the image upload. Please try again.' }, { status: 400 });
  }
}
