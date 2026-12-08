"use client";

import * as React from "react";

type ToastItem = {
  id: string;
  title?: string;
  description?: string;
  variant?: "default" | "success" | "destructive";
};

const listeners = new Set<(toasts: ToastItem[]) => void>();
let memory: ToastItem[] = [];

function emit() {
  for (const listener of listeners) listener([...memory]);
}

export function toast(input: Omit<ToastItem, "id">) {
  const item: ToastItem = { id: Math.random().toString(36).slice(2), ...input };
  memory = [item, ...memory].slice(0, 5);
  emit();
  setTimeout(() => {
    memory = memory.filter((t) => t.id !== item.id);
    emit();
  }, 4000);
  return item.id;
}

export function useToast() {
  const [toasts, setToasts] = React.useState<ToastItem[]>(memory);
  React.useEffect(() => {
    listeners.add(setToasts);
    return () => {
      listeners.delete(setToasts);
    };
  }, []);
  return { toasts, toast };
}
