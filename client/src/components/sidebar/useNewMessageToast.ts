import { useEffect, useRef } from "react";
import { useToast } from "@/hooks/use-toast";
import { shellText } from "@/i18n/catalog/shell";

/** Announces chat messages that arrive while a sidebar is open; the first count seen is only the starting point. */
export function useNewMessageToast(unreadCount: number | undefined) {
  const { toast } = useToast();
  const previousRef = useRef<number>(-1);

  useEffect(() => {
    const count = unreadCount || 0;
    if (previousRef.current !== -1 && count > previousRef.current)
      toast({ title: shellText("shell.newMessage"), description: shellText("shell.unreadMessages", { count }) });
    previousRef.current = count;
  }, [unreadCount, toast]);
}
