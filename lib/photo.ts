/**
 * The bytes of a photo chosen on this phone, ready to upload.
 *
 * Bytes, as Supabase asks for on phones: a Blob upload can arrive empty or fail
 * outright from an iPhone.
 *
 * A photo that's no longer there (a full phone clears its temporary files)
 * doesn't fail by itself. It comes back as a 404 holding the words "File not
 * found", which would then be saved as the picture, so that's checked here.
 */
export async function readPhoto(uri: string): Promise<ArrayBuffer> {
  let response = await fetch(uri);

  // Android looks for the name exactly as written, so one with coded characters
  // in it ("%2540", as in Expo Go) is only found once they're decoded.
  if (!response.ok && uri.includes('%')) {
    response = await fetch(decodeURIComponent(uri));
  }

  const photo = response.ok ? await response.arrayBuffer() : null;

  if (!photo || photo.byteLength === 0) {
    throw new Error("That photo couldn't be opened. Choose it again.");
  }

  return photo;
}
