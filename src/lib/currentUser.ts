// The logged-in user is stored by Login.tsx under localStorage "user". `userType` is the literal
// account type ("admin" | "manager" | "guard"); `role` can be a custom Role-table name, so it must
// not be used to tell managers from admins.
export const getCurrentUser = (): any | null => {
  try {
    const userStr = localStorage.getItem("user");
    return userStr ? JSON.parse(userStr) : null;
  } catch {
    return null;
  }
};

export const isManagerUser = (user: any = getCurrentUser()): boolean => user?.userType === "manager";

// The fixed manager portal: Dashboard, Guard Management, Site Management, Incidents, Scheduling, Patrol Report (+ Settings, Logout).
export const MANAGER_NAV_PATHS = ["/dashboard", "/dashboard/guards", "/dashboard/sites", "/dashboard/incidents", "/dashboard/scheduling", "/dashboard/patrol-reports"];
const MANAGER_ALLOWED_PATHS = [...MANAGER_NAV_PATHS, "/dashboard/settings"];

export const isManagerPathAllowed = (pathname: string): boolean => {
  const path = pathname.replace(/\/+$/, "") || "/";
  // The dashboard root must match exactly (every other page also starts with "/dashboard/").
  return MANAGER_ALLOWED_PATHS.some(
    (allowed) => path === allowed || (allowed !== "/dashboard" && path.startsWith(`${allowed}/`)),
  );
};

// Mirrors the API's checkPermission(): the super admin role has everything, otherwise the role's permission list must
// contain the exact key (e.g. "delete_incident") or its legacy parent ("incident"). Managers never get delete actions.
export const hasRolePermission = (key: string, user: any = getCurrentUser()): boolean => {
  if (!user) return false;
  if (user.userType === "manager") return false;
  if (user.role === "admin") return true;
  const perms: string[] = user.permissions || [];
  const parent = key.includes("_") ? key.split("_")[1] : undefined;
  return perms.includes(key) || (!!parent && perms.includes(parent));
};

// Delete image / delete report buttons (the API enforces the same rules; this only hides the buttons).
export const canDeletePatrol = (user: any = getCurrentUser()): boolean => hasRolePermission("delete_patrol", user);
export const canDeleteIncident = (user: any = getCurrentUser()): boolean => hasRolePermission("delete_incident", user);
export const canDeleteUniform = (user: any = getCurrentUser()): boolean => hasRolePermission("delete_uniform", user);
