import { useSyncExternalStore } from "react";

function abonner(prevenir: () => void) {
  window.addEventListener("online", prevenir);
  window.addEventListener("offline", prevenir);
  return () => {
    window.removeEventListener("online", prevenir);
    window.removeEventListener("offline", prevenir);
  };
}

/** Le téléphone a-t-il du réseau ? */
export function useOnline(): boolean {
  return useSyncExternalStore(abonner, () => navigator.onLine);
}
