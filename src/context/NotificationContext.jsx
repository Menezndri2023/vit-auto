import { createContext, useContext, useState, useEffect, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import { useAuth } from "./AuthContext";
import { useSocket } from "./SocketContext";

const NotificationContext = createContext(null);

export const useNotifications = () => {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error("useNotifications must be used within NotificationProvider");
  return ctx;
};

// ── Signature sonore VIT AUTO ────────────────────────────────────────────────
// Synthétisée en Web Audio API (aucun fichier audio à charger/héberger) pour
// rester distinctive et reconnaissable, plutôt qu'un bip générique à deux
// notes : un "thump" grave évoquant une portière/un contact moteur (clin
// d'œil "auto"), suivi d'un arpège ascendant à 3 notes puis d'une note finale
// tenue avec un léger harmonique en couche (effet "shimmer") — signature audio
// propre à la marque, reconnaissable en quelques centaines de millisecondes.
//
// Audit du 14/12/2026 :
//  · UN seul contexte audio pour toute la session. Avant, chaque son créait
//    un AudioContext jamais refermé : les navigateurs en limitent le nombre,
//    et au-delà le son devenait muet sans erreur visible.
//  · Le navigateur bloque le son tant que la page n'a reçu aucun geste : le
//    contexte est « déverrouillé » au premier toucher/clic/touche.
//  · Deux sonorités : la notification ordinaire, et l'ALERTE admin (mêmes
//    types que les alertes immédiates du serveur, utils/adminAlertEmail.js) —
//    plus insistante, pour qu'un litige ou un paiement à vérifier ne sonne pas
//    comme une nouvelle annonce.
let contexteAudio = null;
function audio() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!contexteAudio || contexteAudio.state === "closed") contexteAudio = new AudioCtx();
    if (contexteAudio.state === "suspended") contexteAudio.resume().catch(() => {});
    return contexteAudio;
  } catch { return null; }
}

if (typeof window !== "undefined") {
  const deverrouiller = () => {
    audio();
    for (const ev of ["pointerdown", "keydown", "touchstart"]) window.removeEventListener(ev, deverrouiller, true);
  };
  for (const ev of ["pointerdown", "keydown", "touchstart"]) window.addEventListener(ev, deverrouiller, { capture: true, passive: true });
}

function note(ctx, freq, start, duration, { type = "triangle", peak = 0.24, harmonic = false } = {}) {
  const now = ctx.currentTime;
  const couche = (f, p, forme) => {
    const osc  = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = forme;
    osc.frequency.setValueAtTime(f, now + start);
    osc.connect(gain);
    gain.connect(ctx.destination);
    gain.gain.setValueAtTime(0, now + start);
    gain.gain.linearRampToValueAtTime(p, now + start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + start + duration);
    osc.start(now + start);
    osc.stop(now + start + duration);
  };
  couche(freq, peak, type);
  // Harmonique discrète (octave supérieure, volume réduit) pour donner du
  // corps à la note finale — évite le son "plat" d'un simple sinus isolé.
  if (harmonic) couche(freq * 2, peak * 0.35, "sine");
}

export function playNotifSound() {
  const ctx = audio();
  if (!ctx) return;
  try {
    // Contact/portière — grave, très bref, quasi subsonique.
    note(ctx, 130, 0, 0.09, { type: "sine", peak: 0.16 });
    // Arpège ascendant (ré, fa#, la) — signature mélodique de la marque.
    note(ctx, 587.33, 0.09, 0.10, { type: "triangle", peak: 0.20 });
    note(ctx, 739.99, 0.17, 0.10, { type: "triangle", peak: 0.22 });
    note(ctx, 880.00, 0.25, 0.12, { type: "triangle", peak: 0.24 });
    // Résolution tenue (ré aigu) avec harmonique — la note qu'on reconnaît.
    note(ctx, 1174.66, 0.36, 0.32, { type: "sine", peak: 0.26, harmonic: true });
  } catch { /* Audio non disponible */ }
}

// Alerte admin : deux appels « la–mi aigus » répétés, nets et brefs — se
// distingue de la signature (arpège ascendant) dès la première demi-seconde,
// sans être criard (pas d'onde carrée).
export function playAlerteSound() {
  const ctx = audio();
  if (!ctx) return;
  try {
    for (const t of [0, 0.42]) {
      note(ctx, 1318.51, t,        0.13, { type: "triangle", peak: 0.30, harmonic: true });
      note(ctx, 987.77,  t + 0.15, 0.20, { type: "triangle", peak: 0.30, harmonic: true });
    }
  } catch { /* Audio non disponible */ }
}

// Miroir de TYPES_EMAIL_ADMIN (server/utils/adminAlertEmail.js) : les alertes
// qui justifient d'interrompre l'admin.
export const TYPES_ALERTE_SONORE = new Set([
  "system", "email_bounce", "warning", "ie_dispute", "ie_payment", "ie_delivery", "report", "booking_dispute", "dossier_admin",
]);
export const estAlerte = (notif) => TYPES_ALERTE_SONORE.has(notif?.type);

export const NotificationProvider = ({ children }) => {
  const { token, isAuthenticated, authReady } = useAuth();
  const { on } = useSocket();
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount,   setUnreadCount]   = useState(0);
  const [soundEnabled,  setSoundEnabled]  = useState(() => {
    try { return localStorage.getItem("vit-notif-sound") !== "false"; } catch { return true; }
  });
  const prevUnreadRef = useRef(0);
  // Lu par la vérification périodique, dont l'intervalle garde la fonction du
  // premier rendu : sans cette référence, couper le son n'avait AUCUN effet
  // sur les sons déclenchés par le polling (audit du 14/12/2026).
  const soundEnabledRef = useRef(soundEnabled);
  useEffect(() => { soundEnabledRef.current = soundEnabled; }, [soundEnabled]);
  const vusRef = useRef(new Set());
  const intervalRef   = useRef(null);
  const isFirstFetch  = useRef(true);

  // ── Célébration (profil approuvé, 1ère transaction…) ─────────────────────
  // { title, message, emoji? } | null — voir components/Celebration/Celebration.jsx,
  // monté globalement dans Layout.jsx. Déclenchée soit par le backend (payload
  // socket avec `celebrate: true`, ex: adminReviewKyc/notify Founding Partner),
  // soit directement par une page (ex: 1ère réservation confirmée), sans
  // attendre un aller-retour serveur.
  const [celebration, setCelebration] = useState(null);
  const dismissCelebration = useCallback(() => setCelebration(null), []);
  const triggerCelebration = useCallback((c) => setCelebration(c), []);

  const toggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try { localStorage.setItem("vit-notif-sound", String(next)); } catch { /* ignore */ }
      return next;
    });
  }, []);

  const fetchNotifications = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch("/api/notifications", {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data     = await res.json();
      const newList  = data.notifications || [];
      const newCount = data.nonLues || 0;

      setNotifications(newList);
      setUnreadCount(newCount);

      const nouvelles = newList.filter((n) => !n.lu && n._id && !vusRef.current.has(n._id));
      newList.forEach((n) => n._id && vusRef.current.add(n._id));
      if (!isFirstFetch.current && soundEnabledRef.current && newCount > prevUnreadRef.current) {
        if (nouvelles.some(estAlerte)) playAlerteSound(); else playNotifSound();
      }
      prevUnreadRef.current = newCount;
      isFirstFetch.current  = false;
    } catch { /* backend indisponible */ }
  }, [token]);

  // Polling — filet de secours si la connexion Socket.io tombe (voir écoute
  // temps réel ci-dessous, même principe que ChatContext.jsx).
  useEffect(() => {
    if (!authReady || !isAuthenticated || !token) {
      setNotifications([]);
      setUnreadCount(0);
      prevUnreadRef.current = 0;
      isFirstFetch.current  = true;
      vusRef.current = new Set();
      return;
    }

    fetchNotifications();
    intervalRef.current = setInterval(fetchNotifications, 20_000); // toutes les 20s

    return () => clearInterval(intervalRef.current);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, isAuthenticated, token]);

  // Temps réel — le backend émet déjà "notification_new" (InternalChannel,
  // bookingController, etc.) mais rien ne l'écoutait côté client jusqu'ici, ce
  // qui obligeait à attendre jusqu'à 20s (prochain polling) pour voir une
  // notification. useSocket() ne lance jamais d'erreur si le Provider est
  // absent (NOOP_SOCKET), donc pas de risque de crash à l'ajouter ici.
  useEffect(() => {
    if (!authReady || !isAuthenticated || !token) return undefined;

    return on("notification_new", (payload) => {
      // Déjà reçue (relance du socket, ou arrivée par le relevé périodique) :
      // ni nouveau compte, ni son, ni célébration une seconde fois.
      if (payload?._id && vusRef.current.has(payload._id)) return;
      setNotifications((prev) => (
        prev.some((n) => n._id === payload._id) ? prev : [{ ...payload, lu: false }, ...prev]
      ));
      setUnreadCount((prev) => prev + 1);
      prevUnreadRef.current += 1;
      if (payload?._id) vusRef.current.add(payload._id);
      if (soundEnabledRef.current) { if (estAlerte(payload)) playAlerteSound(); else playNotifSound(); }
      if (payload.celebrate) setCelebration({ title: payload.titre, message: payload.message });
      // Hors du français, le texte poussé en temps réel est celui enregistré
      // (français) : relevé immédiat, le serveur renvoie la version traduite.
      if (typeof document !== "undefined" && document.documentElement.lang && document.documentElement.lang !== "fr") fetchNotifications();
    });
  }, [authReady, isAuthenticated, token, on, fetchNotifications]);

  // Push natif (iOS/Android) — en plus du polling ci-dessus, jamais à sa place :
  // le polling/Socket.io reste le canal universel (web + natif), le push ne
  // sert qu'à réveiller l'app quand elle est fermée/en arrière-plan.
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || !authReady || !isAuthenticated || !token) return;
    // Sur Android, register() sans google-services.json ne renvoie pas une
    // erreur : Firebase n'étant pas initialisé, l'app PLANTE. Tant que le
    // projet Firebase n'existe pas, le push Android reste coupé (le polling et
    // Socket.io couvrent les notifications app ouverte) ; le build qui embarque
    // google-services.json pose VITE_PUSH_ANDROID=1.
    if (Capacitor.getPlatform() === "android" && import.meta.env.VITE_PUSH_ANDROID !== "1") return;

    let registrationListener, receivedListener, actionListener;

    (async () => {
      const perm = await PushNotifications.checkPermissions();
      if (perm.receive !== "granted") {
        const req = await PushNotifications.requestPermissions();
        if (req.receive !== "granted") return;
      }

      registrationListener = await PushNotifications.addListener("registration", (t) => {
        fetch("/api/notifications/push-token", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ token: t.value }),
        }).catch(() => {});
      });

      receivedListener = await PushNotifications.addListener("pushNotificationReceived", () => {
        fetchNotifications();
      });

      actionListener = await PushNotifications.addListener("pushNotificationActionPerformed", (action) => {
        const lien = action.notification?.data?.lien;
        if (lien) navigate(lien);
      });

      await PushNotifications.register();
    })();

    return () => {
      registrationListener?.remove();
      receivedListener?.remove();
      actionListener?.remove();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, isAuthenticated, token]);

  const markAsRead = useCallback(async (id) => {
    if (!token) return;
    try {
      await fetch(`/api/notifications/${id}/read`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      });
      setNotifications((prev) => prev.map((n) => (n._id === id ? { ...n, lu: true } : n)));
      setUnreadCount((prev) => Math.max(0, prev - 1));
      prevUnreadRef.current = Math.max(0, prevUnreadRef.current - 1);
    } catch { /* ignore */ }
  }, [token]);

  const markAllRead = useCallback(async () => {
    if (!token) return;
    try {
      await fetch("/api/notifications/read-all", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}` },
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, lu: true })));
      setUnreadCount(0);
      prevUnreadRef.current = 0;
    } catch { /* ignore */ }
  }, [token]);

  const deleteNotification = useCallback(async (id) => {
    if (!token) return;
    const wasUnread = notifications.find((n) => n._id === id && !n.lu);
    try {
      await fetch(`/api/notifications/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      setNotifications((prev) => prev.filter((n) => n._id !== id));
      if (wasUnread) {
        setUnreadCount((prev) => Math.max(0, prev - 1));
        prevUnreadRef.current = Math.max(0, prevUnreadRef.current - 1);
      }
    } catch { /* ignore */ }
  }, [token, notifications]);

  const refresh = useCallback(() => fetchNotifications(), [fetchNotifications]);

  const value = {
    notifications,
    unreadCount,
    soundEnabled,
    toggleSound,
    previewSound: playNotifSound, // écouter la signature sonore sans attendre une vraie notification
    previewAlerte: playAlerteSound, // écouter l'alerte admin
    markAsRead,
    markAllRead,
    markAllAsRead: markAllRead,
    deleteNotification,
    fetchNotifications: refresh,
    celebration,
    triggerCelebration,
    dismissCelebration,
  };

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
};
