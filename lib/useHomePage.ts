import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { fetchHomePage, HOME_SETTING_KEYS, type HomePage, type LookPhoto } from './homePage';
import { supabase } from './supabase';

export type CollectionPhoto = LookPhoto & {
  // The name of its bundle on the Collections page
  collection: string;
};

type Home = { homePage: HomePage; photos: CollectionPhoto[] };

// In the same order as the customer app, which works out the newest from it.
async function fetchCollectionPhotos(): Promise<CollectionPhoto[]> {
  const { data, error } = await supabase
    .from('collections')
    .select('id, year, title, image_url, created_at')
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) throw error;

  return data
    .filter((row) => row.image_url?.trim())
    .map((row) => ({
      addedOn: String(row.created_at ?? '').slice(0, 10),
      collection: row.title?.trim() || String(row.year ?? ''),
      id: row.id,
      imageUrl: row.image_url,
    }));
}

/** What customers see on their Home page, for staff to change. */
export function useHomePage() {
  // null until it has loaded. Starting from the original words instead could
  // save those over the salon's own.
  const [home, setHome] = useState<Home | null>(null);
  const newestLoad = useRef(0);

  const reload = useCallback(async () => {
    newestLoad.current += 1;
    const load = newestLoad.current;

    try {
      const [homePage, photos] = await Promise.all([fetchHomePage(), fetchCollectionPhotos()]);
      if (load === newestLoad.current) setHome({ homePage, photos });
    } catch {
      // What was here stays, and the next visit to Home tries again.
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload])
  );

  const save = async (changes: Partial<HomePage>) => {
    const updated_at = new Date().toISOString();
    const rows = (Object.keys(changes) as (keyof HomePage)[]).map((name) => {
      const value = changes[name];
      return { key: HOME_SETTING_KEYS[name], value: Array.isArray(value) ? value.join(',') : value, updated_at };
    });
    const { error } = await supabase.from('app_settings').upsert(rows);

    if (error) throw error;

    // An answer still on its way could be from before this.
    newestLoad.current += 1;
    setHome((current) => current && { ...current, homePage: { ...current.homePage, ...changes } });
  };

  return { home, reload, save };
}
