import React, { useState, useEffect, useCallback, useRef } from "react";
import { Link } from "react-router-dom";
import VehicleCard from "../VehicleCard/VehicleCard";
import { useVehicles } from "../../context/VehicleContext";
import styles from "../VehicleList/VehicleList.module.css";
import { useI18n } from "../../context/I18nContext";

const VISIBLE = 4; // cartes visibles à la fois sur desktop

const VehicleList = () => {
  const { t } = useI18n();
  // Bug réel corrigé (audit) : cette section affichait jusqu'ici les
  // premiers véhicules disponibles du catalogue général (page 1, triés par
  // date), jamais une vraie sélection admin — n'importe quelle annonce
  // approuvée pouvait s'y retrouver sans validation explicite. `featured`
  // (voir VehicleContext.loadFeaturedVehicles) ne contient QUE les annonces
  // explicitement marquées par un admin (bouton "⭐", AdminPanel.jsx).
  const { featuredVehicles, featuredInternational } = useVehicles();
  const featured = featuredVehicles.slice(0, 8);
  const total = featured.length;

  const [start, setStart]       = useState(0);
  const [animDir, setAnimDir]   = useState(""); // "left" | "right"
  const intervalRef = useRef(null);

  const maxStart = Math.max(0, total - VISIBLE);

  const goNext = useCallback(() => {
    setAnimDir("left");
    setStart((s) => (s + VISIBLE >= total ? 0 : s + VISIBLE));
    setTimeout(() => setAnimDir(""), 400);
  }, [total]);

  const goPrev = useCallback(() => {
    setAnimDir("right");
    setStart((s) => (s - VISIBLE < 0 ? maxStart : s - VISIBLE));
    setTimeout(() => setAnimDir(""), 400);
  }, [maxStart]);

  // Auto-défilement toutes les 9 secondes, décalé au démarrage pour ne
  // jamais tourner en même temps que le carrousel Hero (25s)
  useEffect(() => {
    if (total <= VISIBLE) return;
    const start = setTimeout(() => {
      const timer = setInterval(goNext, 9000);
      intervalRef.current = timer;
    }, 4000);
    return () => {
      clearTimeout(start);
      clearInterval(intervalRef.current);
    };
  }, [goNext, total]);

  const visible = featured.slice(start, start + VISIBLE);
  // compléter avec wrap-around si nécessaire
  const extraNeeded = VISIBLE - visible.length;
  const displayCards = extraNeeded > 0 && total > VISIBLE
    ? [...visible, ...featured.slice(0, extraNeeded)]
    : visible;

  const pageCount = Math.ceil(total / VISIBLE);
  const currentPage = Math.floor(start / VISIBLE);

  // Rien à afficher tant qu'aucun admin n'a mis d'annonce en avant — jamais
  // de repli sur des véhicules non curatés (voir commentaire ci-dessus).
  if (total === 0) return null;

  return (
    <section className={styles.container}>
      <div className={styles.header}>
        <div>
          <span className={styles.tag}>{featuredInternational ? t("home.featuredTagIntl") : t("home.featuredTag")}</span>
          <h2>{t("home.featuredTitle")}</h2>
        </div>
        <Link to="/catalogue" className={styles.ctaLink}>
          {t("home.seeCatalogue")}
        </Link>
      </div>

      <div className={styles.carouselWrapper}>
        {/* Bouton précédent */}
        {total > VISIBLE && (
          <button
            type="button"
            className={`${styles.carouselBtn} ${styles.carouselPrev}`}
            onClick={goPrev}
            aria-label={t("hero.previous")}
          >
            ‹
          </button>
        )}

        {/* Grille de cartes */}
        <div className={`${styles.grid} ${animDir === "left" ? styles.animLeft : animDir === "right" ? styles.animRight : ""}`}>
          {displayCards.map((car, i) => (
            <VehicleCard key={`${car._id || car.id}-${i}`} car={car} compact />
          ))}
        </div>

        {/* Bouton suivant */}
        {total > VISIBLE && (
          <button
            type="button"
            className={`${styles.carouselBtn} ${styles.carouselNext}`}
            onClick={goNext}
            aria-label={t("hero.next")}
          >
            ›
          </button>
        )}
      </div>

      {/* Dots pagination */}
      {pageCount > 1 && (
        <div className={styles.dots}>
          {Array.from({ length: pageCount }).map((_, i) => (
            <button
              key={i}
              type="button"
              className={`${styles.dot} ${i === currentPage ? styles.dotActive : ""}`}
              onClick={() => setStart(i * VISIBLE)}
              aria-label={`Page ${i + 1}`}
            />
          ))}
        </div>
      )}
    </section>
  );
};

export default VehicleList;
