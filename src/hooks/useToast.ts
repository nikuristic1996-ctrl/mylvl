import { useEffect, useState } from "react";

/** A single transient message that hides itself after 3.2 s. */
export function useToast() {
  const [toast, setToast] = useState("");
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 3200);
    return () => clearTimeout(timer);
  }, [toast]);
  return [toast, setToast] as const;
}
