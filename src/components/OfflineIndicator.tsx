import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

/**
 * A slim banner that appears when the device goes offline and clears
 * itself when the connection returns. Matters most for the installed
 * PWA: the app shell is cached and keeps running, but anything that
 * hits /api (health records, AI Health Assistant, appointments) will fail in a
 * dead zone — this tells the user why instead of letting buttons
 * silently do nothing. Mounted once, app-wide.
 */
export function OfflineIndicator() {
  // navigator.onLine is the starting truth; events keep it current. Read
  // right after mounting, not during the first render: the pre-rendered
  // public pages were built "online", and the first render must match them
  // (offline, the service worker serves those pages too).
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (navigator.onLine === false) setOffline(true);
    const goOffline = () => setOffline(true);
    const goOnline = () => setOffline(false);
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, []);

  // Also when the session check could not reach the server although the
  // browser thinks it is online (a dead zone): she is in the app on the
  // session saved on this device (AuthContext).
  const { offline: sessionUnverified } = useAuth();

  if (!offline && !sessionUnverified) return null;

  return (
    <div
      className="fixed inset-x-0 top-0 z-[60] flex items-center justify-center gap-2 bg-muted px-4 py-2 text-center text-xs font-medium text-muted-foreground shadow-sm pt-[calc(env(safe-area-inset-top)+0.5rem)]"
      role="status"
      aria-live="polite"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      You're offline — saved info still shows, but new data won't load until you reconnect.
    </div>
  );
}

export default OfflineIndicator;
