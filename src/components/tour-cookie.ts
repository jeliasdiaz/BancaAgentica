/** Set once the visitor finished or skipped "Cómo funciona", so Inicio stops sending them there. */
export const TOUR_COOKIE = "bm_tour";

/** Browser-side: remember the tour for a year. */
export function markTourSeen() {
  document.cookie = `${TOUR_COOKIE}=1; path=/; max-age=31536000; samesite=lax`;
}
