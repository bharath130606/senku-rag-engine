import { createContext, useContext, useState, type ReactNode } from "react";
import type { TutorContext, TutorTurn } from "./services/tutorService";

export function tutorKey(context?: TutorContext): string {
  return JSON.stringify(context
    ? ["course", context.course_origin, context.course_id, context.topic_id]
    : ["general"]);
}

function useConversations() {
  const [conversations, setConversations] = useState(() => new Map<string, TutorTurn[]>());
  function add(key: string, turn: TutorTurn) {
    setConversations(previous => {
      const updated = new Map(previous);
      updated.delete(key);
      updated.set(key, [...(previous.get(key) ?? []).slice(-7), turn]);
      // Keep the current and most recently updated conversations.
      if (updated.size > 32) {
        const oldest = updated.keys().next();
        if (!oldest.done) updated.delete(oldest.value);
      }
      return updated;
    });
  }
  function clear(key: string) {
    setConversations(previous => {
      const updated = new Map(previous);
      updated.delete(key);
      return updated;
    });
  }
  return { conversations, add, clear };
}

const Context = createContext<ReturnType<typeof useConversations> | null>(null);
export function TutorProvider({ children }: { children: ReactNode }) {
  const store = useConversations();
  return <Context.Provider value={store}>{children}</Context.Provider>;
}

export function useTutor() {
  const store = useContext(Context);
  if (!store) throw new Error("Tutor provider is required");
  return store;
}
