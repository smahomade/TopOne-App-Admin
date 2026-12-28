import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

// On an iPad, Apple's page for cropping a photo doesn't open: the photo gets its
// tick, and then nothing happens. So an iPad uses the whole photo.
const CAN_CROP = !(Platform.OS === 'ios' && Platform.isPad);

// A whole photo is 4 MB or more, and every customer's phone would have to load
// it. In pixels: as sharp as the ones cropped on an iPhone, which are smaller.
const LONGEST_SIDE = 1600;

async function shrinkPhoto(uri: string, quality: number): Promise<string> {
  // Loaded here because only an iPad needs it, and not every Android version of
  // the app was built with it in.
  const { ImageManipulator, SaveFormat } =
    require('expo-image-manipulator') as typeof import('expo-image-manipulator');
  const limits = { maxWidth: LONGEST_SIDE, maxHeight: LONGEST_SIDE };
  const photo = await ImageManipulator.manipulate(uri, limits).renderAsync();
  const smaller = await photo.saveAsync({ compress: quality, format: SaveFormat.JPEG });

  return smaller.uri;
}

/**
 * Lets staff choose a photo, and gives its place on this phone, or null if they
 * changed their mind.
 *
 * There's no need to ask for access to all their photos: the phone's own picker
 * only hands over the one that's chosen.
 */
export async function choosePhoto(options: { aspect?: [number, number]; quality: number }): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    ...options,
    mediaTypes: ['images'],
    allowsEditing: CAN_CROP,
    // Shrinking it saves it again, so nothing is taken off before that.
    quality: CAN_CROP ? options.quality : 1,
    // A photo that wasn't cropped can be HEIC, which not every phone can show:
    // ask for a JPEG copy of those.
    preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });

  const uri = result.canceled ? null : result.assets?.[0]?.uri;

  if (!uri) return null;

  return CAN_CROP ? uri : shrinkPhoto(uri, options.quality);
}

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
