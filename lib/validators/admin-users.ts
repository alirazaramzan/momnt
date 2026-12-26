import { z } from "zod";
import type { UserRole } from "@/lib/auth/roles";
import { DELETE_CONFIRMATION } from "@/lib/validators/profile";
import type {
  VerificationDecision,
  VerificationStatusValue,
} from "@/lib/validators/verification";

export const ADMIN_USERS_PAGE_SIZE = 20;

export const USER_ROLE_TABS = [
  "all",
  "client",
  "agency",
  "photographer",
  "vendor",
  "admin",
] as const;

export type UserRoleTab = (typeof USER_ROLE_TABS)[number];

export const USER_VERIFICATION_FILTERS = [
  "all",
  "pending",
  "under_review",
  "verified",
  "rejected",
  "none",
] as const;

export type UserVerificationFilter = (typeof USER_VERIFICATION_FILTERS)[number];

export const USER_SORT_OPTIONS = ["newest", "name"] as const;

export type UserSortOption = (typeof USER_SORT_OPTIONS)[number];

export interface AdminUsersFilters {
  q: string;
  role: UserRoleTab;
  verification: UserVerificationFilter;
  sort: UserSortOption;
  page: number;
}

export interface AdminUserListItem {
  id: string;
  fullName: string | null;
  displayName: string;
  businessName: string | null;
  email: string | null;
  role: UserRole;
  city: string | null;
  avatarUrl: string | null;
  verificationStatus: VerificationStatusValue | null;
  verificationDecision: VerificationDecision | null;
  latestVerificationRequestId: string | null;
  createdAt: string;
}

export interface AdminUsersListData {
  items: AdminUserListItem[];
  counts: Record<UserRoleTab, number>;
  filters: AdminUsersFilters;
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  currentAdminId: string;
}

const roleTabSet = new Set<string>(USER_ROLE_TABS);
const verificationFilterSet = new Set<string>(USER_VERIFICATION_FILTERS);
const sortOptionSet = new Set<string>(USER_SORT_OPTIONS);

function firstParam(
  raw: Record<string, string | string[] | undefined>,
  key: string
): string {
  const val = raw[key];
  if (Array.isArray(val)) return val[0] ?? "";
  return val ?? "";
}

/**
 * Parses and sanitizes URL search params for `/admin/users`.
 * Invalid or missing params fall back safely to defaults.
 */
export function parseAdminUsersSearchParams(
  raw: Record<string, string | string[] | undefined>
): AdminUsersFilters {
  const q = firstParam(raw, "q").trim().slice(0, 100);

  const rawRole = firstParam(raw, "role").trim().toLowerCase();
  const role: UserRoleTab = roleTabSet.has(rawRole)
    ? (rawRole as UserRoleTab)
    : "all";

  const rawVerification = firstParam(raw, "verification").trim().toLowerCase();
  const verification: UserVerificationFilter = verificationFilterSet.has(
    rawVerification
  )
    ? (rawVerification as UserVerificationFilter)
    : "all";

  const rawSort = firstParam(raw, "sort").trim().toLowerCase();
  const sort: UserSortOption = sortOptionSet.has(rawSort)
    ? (rawSort as UserSortOption)
    : "newest";

  const parsedPage = Number.parseInt(firstParam(raw, "page"), 10);
  const page =
    Number.isFinite(parsedPage) && parsedPage >= 1 && parsedPage <= 10000
      ? parsedPage
      : 1;

  return { q, role, verification, sort, page };
}

/**
 * Serializes non-default filters into a URL query string for `/admin/users`.
 */
export function buildAdminUsersQueryString(
  filters: Partial<AdminUsersFilters>
): string {
  const params = new URLSearchParams();
  if (filters.role && filters.role !== "all") {
    params.set("role", filters.role);
  }
  if (filters.verification && filters.verification !== "all") {
    params.set("verification", filters.verification);
  }
  if (filters.q && filters.q.trim()) {
    params.set("q", filters.q.trim());
  }
  if (filters.sort && filters.sort !== "newest") {
    params.set("sort", filters.sort);
  }
  if (filters.page && filters.page > 1) {
    params.set("page", String(filters.page));
  }
  return params.toString();
}

export const adminDeleteUserSchema = z.object({
  userId: z.string().uuid({ error: "Invalid user ID." }),
  confirmation: z.literal(DELETE_CONFIRMATION, {
    error: `Type ${DELETE_CONFIRMATION} to confirm`,
  }),
});

export type AdminDeleteUserInput = z.input<typeof adminDeleteUserSchema>;

export function roleLabel(role: UserRole): string {
  switch (role) {
    case "client":
      return "Client";
    case "agency":
      return "Agency";
    case "photographer":
      return "Photographer";
    case "vendor":
      return "Vendor";
    case "admin":
      return "Admin";
  }
}

export function verificationChipMeta(
  status: VerificationStatusValue | null,
  decision?: VerificationDecision | null
): {
  label: string;
  variant: "verified" | "brass-outline" | "alert" | "neutral";
} | null {
  if (!status) return null;
  if (status === "verified") {
    return { label: "Verified", variant: "verified" };
  }
  if (status === "under_review") {
    return { label: "Under review", variant: "brass-outline" };
  }
  if (status === "pending") {
    return { label: "Pending", variant: "brass-outline" };
  }
  if (decision === "more_info_requested") {
    return { label: "More info requested", variant: "neutral" };
  }
  return { label: "Rejected", variant: "alert" };
}
