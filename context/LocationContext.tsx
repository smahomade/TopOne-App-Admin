import React, { createContext, useContext, useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';

export type LocationOption = {
  id: string;
  name: string;
  address_line_1: string | null;
  postcode: string | null;
  phone: string | null;
};

type LocationContextType = {
  selectedLocationId: string | null;
  selectedLocationName: string;
  locations: LocationOption[];
  // The last try at loading the salons failed. With none loaded before, pages
  // have no salon to show anything for.
  locationsFailed: boolean;
  setSelectedLocation: (id: string, name: string) => void;
  refreshLocations: () => Promise<void>;
};

const LocationContext = createContext<LocationContextType>({
  selectedLocationId: null,
  selectedLocationName: '',
  locations: [],
  locationsFailed: false,
  setSelectedLocation: () => {},
  refreshLocations: async () => {},
});

export const LocationProvider = ({ children }: { children: React.ReactNode }) => {
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [locations, setLocations] = useState<LocationOption[]>([]);
  const [locationsFailed, setLocationsFailed] = useState(false);
  // The first salon until staff choose one, or if the chosen one is deleted.
  const selected = locations.find((location) => location.id === chosenId) ?? locations[0] ?? null;

  useEffect(() => {
    fetchLocations();
  }, []);

  const fetchLocations = async () => {
    setLocationsFailed(false);
    const { data, error } = await supabase
      .from('locations')
      .select('id, name, address_line_1, postcode, phone')
      .order('sort_order', { ascending: true });
    setLocationsFailed(!!error);
    if (!error) setLocations(data ?? []);
  };

  return (
    <LocationContext.Provider
      value={{
        selectedLocationId: selected?.id ?? null,
        selectedLocationName: selected?.name ?? '',
        locations,
        locationsFailed,
        setSelectedLocation: (id) => setChosenId(id),
        refreshLocations: fetchLocations,
      }}
    >
      {children}
    </LocationContext.Provider>
  );
};

export const useLocation = () => useContext(LocationContext);
