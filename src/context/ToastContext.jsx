import React, { createContext, useContext, useState, useCallback, useRef } from "react";

const ToastContext = createContext(null);

export const useToast = () => {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within ToastProvider");
  return context;
};

export const ToastProvider = ({ children }) => {
  const [toasts, setToasts] = useState([]);

  // Déclaré AVANT addToast, qui l'utilise : la référence était faite avant la
  // déclaration. Sans conséquence ici (elle n'est lue qu'au déclenchement du
  // minuteur), mais c'est exactement la forme qui, dans un TABLEAU DE
  // DÉPENDANCES, a fait planter tout le panneau d'administration en septembre.
  // Identifiants par compteur (Date.now() donnait le même id à deux toasts
  // créés dans la même milliseconde) et minuteurs par toast.
  const compteur = useRef(0);
  const minuteurs = useRef(new Map());
  const affiches = useRef([]);

  const removeToast = useCallback((id) => {
    clearTimeout(minuteurs.current.get(id));
    minuteurs.current.delete(id);
    affiches.current = affiches.current.filter((t) => t.id !== id);
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Un message identique déjà à l'écran n'est pas empilé une seconde fois
  // (double appui, action relancée, même succès signalé par deux chemins —
  // lot 4, 25/12/2026) : son délai repart, rien d'autre.
  const addToast = useCallback((message, type = "info", duration = 3000) => {
    const present = affiches.current.find((t) => t.message === message && t.type === type);
    const id = present ? present.id : ++compteur.current;
    if (!present) {
      affiches.current = [...affiches.current, { id, message, type }];
      setToasts((prev) => [...prev, { id, message, type }]);
    }
    clearTimeout(minuteurs.current.get(id));
    if (duration > 0) minuteurs.current.set(id, setTimeout(() => removeToast(id), duration));
    return id;
  }, [removeToast]);

  const success = useCallback((message, duration = 3000) => addToast(message, "success", duration), [addToast]);
  const error = useCallback((message, duration = 5000) => addToast(message, "error", duration), [addToast]);
  const info = useCallback((message, duration = 3000) => addToast(message, "info", duration), [addToast]);

  return (
    <ToastContext.Provider value={{ toasts, addToast, removeToast, success, error, info }}>
      {children}
    </ToastContext.Provider>
  );
};
