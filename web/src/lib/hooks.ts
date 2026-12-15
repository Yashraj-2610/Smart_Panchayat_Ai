import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import type { Household, Issue, Ward } from "./types";

export function useMyHouseholds() {
  return useQuery({
    queryKey: ["my-households"],
    queryFn: () => api.get<Household[]>("/household/my"),
  });
}

export function useMyIssues() {
  return useQuery({
    queryKey: ["my-issues"],
    queryFn: () => api.get<Issue[]>("/household/my/issues"),
  });
}

export function useWards() {
  return useQuery({
    queryKey: ["wards"],
    queryFn: () => api.get<Ward[]>("/household/wards"),
    staleTime: 10 * 60_000,
  });
}

export const ISSUE_CATEGORIES = [
  "Water",
  "Sanitation",
  "Road & Infrastructure",
  "Health",
  "Education",
  "Agriculture",
  "Electricity",
  "Other",
] as const;

export const ISSUE_STATUSES = ["Submitted", "Under Review", "In Progress", "Resolved", "Rejected"] as const;
