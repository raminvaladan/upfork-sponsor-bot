"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { api, ApiError } from "./api";

export type Role = "owner" | "admin" | "operator" | "viewer";

export interface Workspace {
  name: string;
  timeZone: string;
}

export interface Me {
  user: { id: string; name: string; email: string; role: Role };
  workspace: Workspace;
}

export const meKey = ["me"] as const;

/** Who is signed in. Resolves to null (not an error) when nobody is. */
export function useMe() {
  return useQuery({
    queryKey: meKey,
    queryFn: async ({ signal }) => {
      try {
        return await api<Me>("/auth/me", { signal });
      } catch (error) {
        if (error instanceof ApiError && error.isUnauthenticated) return null;
        throw error;
      }
    },
    staleTime: 60_000,
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
  });
}

export function useSetupStatus(enabled = true) {
  return useQuery({
    queryKey: ["setup"],
    queryFn: ({ signal }) => api<{ needsSetup: boolean }>("/setup", { signal }),
    enabled,
    staleTime: 10_000,
  });
}

export function useSignOut() {
  const client = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: () => api<void>("/auth/sign-out", { method: "POST" }),
    onSettled: () => {
      client.clear();
      router.replace("/sign-in");
    },
  });
}

export const roleLabels: Record<Role, string> = {
  owner: "Owner",
  admin: "Admin",
  operator: "Operator",
  viewer: "Viewer",
};
