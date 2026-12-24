import { useEffect, useState } from "react";

/** L'heure actuelle, remise à jour toutes les 15 secondes (comptes à rebours). */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(id);
  }, []);
  return now;
}
