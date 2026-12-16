import React, { createContext, useContext, useState, useCallback } from 'react';
import { getCurrentPosition, reverseGeocode, messageErreurPosition } from '../utils/geo.js';

const LocationContext = createContext();

export const useLocation = () => {
  const context = useContext(LocationContext);
  if (!context) throw new Error('useLocation must be used within LocationProvider');
  return context;
};

// Position du visiteur, lue seulement sur un geste (« Utiliser ma position »).
//
// 2026-12-16 : refreshLocation() renvoie désormais { lat, lng, city, address }
// ou { erreur } — la barre de recherche lisait jusqu'ici l'adresse dans un état
// pas encore mis à jour et inscrivait « Localisé » (ou « Casablanca, Maroc »,
// que le catalogue ne trouvait dans aucune ville) dans le champ de recherche.
export const LocationProvider = ({ children }) => {
  const [position, setPosition] = useState(null);
  const [address,  setAddress]  = useState(null);   // « Ville, Pays » — null = pas encore détecté
  const [city,     setCity]     = useState(null);   // ville seule : ce que cherche le catalogue
  const [loading,  setLoading]  = useState(false);  // ne pas bloquer le rendu initial
  const [error,    setError]    = useState(null);

  const getCurrentLocation = useCallback(() => {
    setLoading(true);
    setError(null);

    return new Promise((resolve) => {
      getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const r = await reverseGeocode(lat, lng);
          const ville = r?.city || null;
          const addr = ville ? `${ville}${r?.country ? `, ${r.country}` : ""}` : `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
          setPosition({ lat, lng });
          setCity(ville);
          setAddress(addr);
          setLoading(false);
          resolve({ lat, lng, city: ville, address: addr });
        },
        (err) => {
          const message = messageErreurPosition(err);
          setError(message);
          setLoading(false);
          resolve({ erreur: message });
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
      );
    });
  }, []);

  const refreshLocation = useCallback(() => getCurrentLocation(), [getCurrentLocation]);

  // Ne pas déclencher automatiquement : l'utilisateur choisit quand utiliser sa position

  return (
    <LocationContext.Provider value={{ position, address, city, loading, error, refreshLocation }}>
      {children}
    </LocationContext.Provider>
  );
};
