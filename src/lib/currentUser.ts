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

// Patrol report delete actions (the API enforces the same rule; this only hides the buttons).
export const canDeletePatrol = (user: any = getCurrentUser()): boolean => {
  if (!user) return false;
  if (user.userType === "admin" || user.role === "admin") return true;
  const perms: string[] = user.permissions || [];
  return perms.includes("delete_patrol") || perms.includes("patrol");
};
