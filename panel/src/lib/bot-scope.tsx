"use client";

import * as React from "react";
import { useBots } from "./bots";

/**
 * Which bot the panel is looking at: all of them (null) or one. Chosen in the top bar, remembered in this browser,
 * and read by every page that can show one bot's numbers.
 */
interface BotScope {
  botId: string | null;
  setBotId: (id: string | null) => void;
}

const BotScopeContext = React.createContext<BotScope>({ botId: null, setBotId: () => {} });
const storageKey = "sponsorbot.bot-scope";

function readStored() {
  try {
    return window.localStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

export function BotScopeProvider({ children }: { children: React.ReactNode }) {
  const [botId, setState] = React.useState<string | null>(null);
  const { data } = useBots();

  // Read the remembered choice after hydration; drop it when that bot no longer exists.
  const [loaded, setLoaded] = React.useState(false);
  if (!loaded && typeof window !== "undefined" && data) {
    setLoaded(true);
    const stored = readStored();
    if (stored && data.bots.some((b) => b.id === stored)) setState(stored);
  }
  if (botId && data && !data.bots.some((b) => b.id === botId)) setState(null);

  const setBotId = React.useCallback((id: string | null) => {
    setState(id);
    try {
      if (id) window.localStorage.setItem(storageKey, id);
      else window.localStorage.removeItem(storageKey);
    } catch {
      // Private windows may refuse storage; the choice just isn't remembered.
    }
  }, []);

  return <BotScopeContext.Provider value={{ botId, setBotId }}>{children}</BotScopeContext.Provider>;
}

export function useBotScope() {
  return React.useContext(BotScopeContext);
}
