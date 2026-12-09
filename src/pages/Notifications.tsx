import { useState, useMemo, useEffect } from "react";
import { Bell, AlertTriangle, Calendar, Settings, CheckCircle, Inbox, EyeOff, Trash2 } from "lucide-react";
import { useQuery, useMutation, keepPreviousData } from "@tanstack/react-query";
import { api } from "@/config/api";
import StateMessage from "@/components/common/StateMessage";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import TableToolbar from "@/components/common/TableToolbar";
import TablePagination from "@/components/common/TablePagination";
import { useToast } from "@/hooks/use-toast";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const iconMap = {
  incident: AlertTriangle,
  compliance: Bell,
  schedule: Calendar,
  system: Settings,
};

const ALERT_RULES = [
  { key: "incident_priority", label: "High Priority Incidents", desc: "Instant critical security updates" },
  { key: "document_expiry", label: "License Expirations", desc: "Alerts when files expire soon" },
  { key: "assignment_rejected", label: "Shift Discrepancies", desc: "Actual hours differ from schedule" },
  { key: "password_change", label: "System Updates", desc: "Security and system adjustments" },
];

const Notifications = () => {
  const userStr = localStorage.getItem("user");
  const user = userStr ? JSON.parse(userStr) : null;
  const permissions = user?.permissions || [];
  const isAdmin = user?.role === "admin";

  const hasViewPermission = isAdmin || permissions.includes("view_notification") || permissions.includes("notification");
  const hasDeletePermission = isAdmin || permissions.includes("delete_notification") || permissions.includes("notification");
  const hasEditPermission = isAdmin || permissions.includes("edit_notification") || permissions.includes("notification");

  // State for search and active inbox filter tabs
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [activeTab, setActiveTab] = useState<"all" | "unread" | "high">("all");
  const [page, setPage] = useState(1);
  const limit = 10;

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 300);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, activeTab]);

  // 1. Query for live notifications
  const { data: response = { notifications: [], pagination: { totalItems: 0, totalPages: 1, currentPage: 1, pageSize: limit }, unreadCount: 0, highPriorityUnreadCount: 0, totalCount: 0, highPriorityCount: 0 }, isLoading, error, refetch } = useQuery({
    queryKey: ["notifications-list", debouncedSearch, activeTab, page],
    queryFn: () => api.notifications.list({
      page,
      limit,
      search: debouncedSearch.trim() || undefined,
      tab: activeTab
    }).then(res => res.data),
    enabled: hasViewPermission,
    // Keep the previous result (and its tab counts) on screen while another tab/page loads, so counts don't flicker
    placeholderData: keepPreviousData,
  });

  // 2. Mutation to mark all notifications as read
  const markAllReadMutation = useMutation({
    mutationFn: () => api.notifications.markAllAsRead(),
    onSuccess: async () => {
      await refetch();
    },
  });

  // Delete every notification in this section
  const { toast } = useToast();
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const deleteAllMutation = useMutation({
    mutationFn: () => api.notifications.deleteAll(),
    onSuccess: async () => {
      setConfirmDeleteAll(false);
      setPage(1);
      await refetch();
      toast({ title: "Notifications deleted", description: "All notifications have been removed." });
    },
    onError: (error: any) => {
      toast({
        title: "Delete failed",
        description: error.response?.data?.message || "Could not delete notifications.",
        variant: "destructive",
      });
    },
  });

  // 3. Mutation to mark a single notification as read
  const markReadMutation = useMutation({
    mutationFn: (id: string) => api.notifications.markAsRead(id),
    onSuccess: async () => {
      await refetch();
    },
  });

  // 4. Query for alert configurations
  const { data: configsResponse, refetch: refetchConfigs } = useQuery({
    queryKey: ["alert-configs"],
    queryFn: () => api.alerts.list().then(res => res.data),
    enabled: hasViewPermission,
  });

  const configs = configsResponse?.configs || [];

  // 5. Mutation to toggle configuration
  const toggleConfigMutation = useMutation({
    mutationFn: (data: { alertType: string; enabled: boolean }) => api.alerts.upsert(data),
    onSuccess: async () => {
      await refetchConfigs();
      await refetch(); // the inbox and its counts depend on which rules are enabled
    },
    onError: () => {
      toast({ title: "Could not update rule", description: "Please try again.", variant: "destructive" });
    },
  });

  const isEnabled = (key: string) => {
    const config = configs.find((c: any) => c.alertType === key);
    return config ? config.enabled : true; // Default to true
  };

  const handleToggle = (key: string) => {
    if (!hasEditPermission) return;
    const currentVal = isEnabled(key);
    toggleConfigMutation.mutate({ alertType: key, enabled: !currentVal });
  };

  const notificationList = response?.notifications || [];
  const unreadCount = response?.unreadCount || 0;
  const highPriorityUnreadCount = response?.highPriorityUnreadCount || 0;
  // Tab counts come from the server and cover all notifications, so they stay the same whichever tab is active
  const totalCount = response?.totalCount ?? 0;
  const highPriorityCount = response?.highPriorityCount ?? 0;

  const filteredNotifications = notificationList;

  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
    } catch {
      return dateStr;
    }
  };

  if (!hasViewPermission) {
    return (
      <div className="p-4 sm:p-6">
        <StateMessage
          type="error"
          title="Access Denied"
          message="You do not have permission to view Notifications."
        />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 space-y-6">
      {/* Header section with Action Button */}
      <div className="module-page-header">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="module-page-title">Notifications & Alerts</h1>
          </div>
          <p className="text-sm text-muted-foreground">
            {isLoading ? "Checking notifications..." : `Manage alert configurations and review recent events`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hasEditPermission && (
            <Button
              onClick={() => markAllReadMutation.mutate()}
              disabled={isLoading || unreadCount === 0 || markAllReadMutation.isPending}
              loading={markAllReadMutation.isPending}
              variant="secondary"
            >
              Mark All Read
            </Button>
          )}
          {hasDeletePermission && (
            <Button
              onClick={() => setConfirmDeleteAll(true)}
              disabled={isLoading || totalCount === 0 || deleteAllMutation.isPending}
              variant="destructive"
              className="gap-1.5 bg-red-600 text-white hover:bg-red-700 active:bg-red-800 shadow-sm hover:shadow-md"
            >
              <Trash2 className="w-4 h-4" />
              Delete All
            </Button>
          )}
        </div>
      </div>

      <AlertDialog open={confirmDeleteAll} onOpenChange={(open) => !deleteAllMutation.isPending && setConfirmDeleteAll(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete all notifications?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes all {totalCount} notifications from this list. It cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel asChild>
              <Button variant="outline" disabled={deleteAllMutation.isPending}>Cancel</Button>
            </AlertDialogCancel>
            <AlertDialogAction asChild>
              <Button
                variant="destructive"
                onClick={(e) => {
                  e.preventDefault();
                  if (!deleteAllMutation.isPending) deleteAllMutation.mutate();
                }}
                loading={deleteAllMutation.isPending}
              >
                Delete All
              </Button>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Overview Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-card p-4 rounded-xl border border-border flex items-center justify-between shadow-xs">
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Unread Alerts</p>
            <h3 className="text-2xl font-bold text-foreground mt-1">{unreadCount}</h3>
          </div>
          <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
            <Bell className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-card p-4 rounded-xl border border-border flex items-center justify-between shadow-xs">
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">High Priority</p>
            <h3 className="text-2xl font-bold text-destructive mt-1">
              {highPriorityUnreadCount}
            </h3>
          </div>
          <div className="w-10 h-10 rounded-lg bg-destructive/10 flex items-center justify-center text-destructive">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-card p-4 rounded-xl border border-border flex items-center justify-between shadow-xs">
          <div>
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Monitored Services</p>
            <h3 className="text-2xl font-bold text-success mt-1">
              {ALERT_RULES.filter((r) => isEnabled(r.key)).length} / {ALERT_RULES.length}
            </h3>
          </div>
          <div className="w-10 h-10 rounded-lg bg-success/10 flex items-center justify-center text-success">
            <CheckCircle className="w-5 h-5" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left Column: Notifications Listing with search/filter tabs */}
        <div className="col-span-1 lg:col-span-2 space-y-4">
          <TableToolbar
            search={searchQuery}
            onSearchChange={setSearchQuery}
            searchPlaceholder="Search alert title or body..."
          >
            <div className="flex flex-wrap bg-secondary rounded-lg p-1 max-w-full">
              {(
                [
                  { id: "all", label: "All", count: totalCount, icon: <Inbox className="w-4 h-4" /> },
                  { id: "unread", label: "Unread", count: unreadCount, icon: <EyeOff className="w-4 h-4" /> },
                  { id: "high", label: "Critical", count: highPriorityCount, icon: <AlertTriangle className="w-4 h-4" /> },
                ] as const
              ).map((tab) => (
                <Button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  variant={activeTab === tab.id ? "default" : "ghost"}
                  size="sm"
                  className="rounded flex items-center gap-1.5"
                >
                  {tab.icon}
                  <span>{tab.label} ({tab.count})</span>
                </Button>
              ))}
            </div>

          </TableToolbar>

          {/* Notifications List Content */}
          {isLoading ? (
            <StateMessage type="loading" message="Loading notifications..." />
          ) : error ? (
            <StateMessage
              type="error"
              title="Error Loading Notifications"
              message="Failed to connect to the alerts server."
            />
          ) : (
            <div className="space-y-3">
              {filteredNotifications.length > 0 ? (
                filteredNotifications.map((notif: any) => {
                  const Icon = iconMap[notif.type] || Bell;
                  const isHigh = notif.priority === "high";
                  const isUnread = !notif.read;

                  return (
                    <div
                      key={notif.id}
                      onClick={() => {
                        if (isUnread && hasEditPermission && !markReadMutation.isPending) {
                          markReadMutation.mutate(notif.id);
                        }
                      }}
                      className={`group relative flex items-start gap-4 pl-6 pr-5 py-4 border rounded-xl overflow-hidden transition-all duration-200 cursor-pointer shadow-2xs hover:shadow-xs hover:border-border/80 ${isUnread
                        ? "bg-card border-border"
                        : "bg-card/60 border-border hover:bg-card"
                        }`}
                    >
                      {/* Left color bar indicator for unread alerts */}
                      {isUnread && (
                        <div className={`absolute left-0 top-0 bottom-0 w-1 ${isHigh ? "bg-destructive" : "bg-primary"}`} />
                      )}

                      {/* Icon */}
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 duration-200 ${isHigh ? "bg-destructive/10 text-destructive border border-destructive/20" :
                        notif.priority === "medium" ? "bg-warning/10 text-warning border border-warning/20" :
                          notif.type === "compliance" ? "bg-primary/10 text-primary border border-primary/20" :
                            "bg-secondary text-muted-foreground border border-border"
                        }`}>
                        <Icon className="w-5 h-5" />
                      </div>

                      {/* Details */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className={`text-sm tracking-tight ${isUnread ? "font-bold text-foreground" : "font-medium text-foreground/80"}`}>
                                {notif.title}
                              </p>
                              {isHigh && (
                                <Badge variant="destructive" className="text-[10px] px-1.5 py-0">Critical</Badge>
                              )}
                              {notif.type && (
                                <Badge variant={
                                  notif.type === "incident" ? "destructive" :
                                    notif.type === "compliance" ? "warning" :
                                      notif.type === "schedule" ? "info" : "secondary"
                                } className="text-[9px] px-1.5 py-0 opacity-80 uppercase tracking-wider">{notif.type}</Badge>
                              )}
                            </div>
                            <p className="mt-1.5 text-xs text-muted-foreground leading-relaxed">
                              {notif.message}
                            </p>
                          </div>

                          <div className="flex flex-col items-end gap-1.5 shrink-0">
                            <span className="text-[10px] text-muted-foreground font-medium">
                              {formatDate(notif.createdAt)}
                            </span>
                            {/* Unread mark / Hover action */}
                            {isUnread ? (
                              <div className="flex items-center gap-1">
                                <span className="w-2 h-2 rounded-full bg-primary status-pulse" />
                                <span className="text-[9px] text-primary font-bold opacity-0 group-hover:opacity-100 transition-opacity">Mark as read</span>
                              </div>
                            ) : (
                              <span className="text-[9px] text-muted-foreground/60 italic">Read</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="bg-card border border-border rounded-xl py-16 text-center shadow-xs">
                  <CheckCircle className="w-10 h-10 mx-auto text-success/60 mb-3" />
                  <p className="text-sm font-bold text-foreground">No alerts match your filter</p>
                  <p className="text-xs text-muted-foreground mt-1">Try clearing your search query or selecting a different tab.</p>
                </div>
              )}

              {response?.pagination && response.pagination.totalPages > 1 && (
                <TablePagination
                  page={page}
                  totalPages={response.pagination.totalPages}
                  totalItems={response.pagination.totalItems}
                  limit={limit}
                  onPageChange={setPage}
                  itemLabel="notifications"
                  className="mt-6 rounded-xl border border-border bg-card"
                />
              )}
            </div>
          )}
        </div>

        {/* Right Column: Alert Configurations */}
        <div className="space-y-6">
          <div className="bg-card rounded-xl border border-border p-5 shadow-xs">
            <div className="flex items-center gap-2 mb-4">
              <Settings className="w-4 h-4 text-primary" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-muted-foreground">Alert Channel Rules</h2>
            </div>

            <p className="text-xs text-muted-foreground mb-4">
              Configure alert routing rules. Disabling an option silences corresponding in-app banner alerts.
            </p>

            <div className="space-y-3">
              {ALERT_RULES.map(item => {
                const enabled = isEnabled(item.key);
                return (
                  <div key={item.key} className="flex items-start justify-between gap-4 p-3.5 bg-secondary/30 rounded-xl border border-border/50 hover:bg-secondary/50 transition-colors">
                    <div className="space-y-0.5">
                      <p className="text-xs font-bold text-foreground">{item.label}</p>
                      <p className="text-[10px] text-muted-foreground">{item.desc}</p>
                    </div>
                    <button
                      onClick={() => handleToggle(item.key)}
                      disabled={!hasEditPermission || toggleConfigMutation.isPending}
                      className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-primary/20 ${enabled ? "bg-primary" : "bg-muted-foreground/30"
                        }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${enabled ? "translate-x-4" : "translate-x-0"
                          }`}
                      />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Quick Help / Info box */}
          <div className="bg-gradient-to-br from-primary/10 to-primary/5 rounded-xl border border-primary/20 p-5 shadow-xs">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-primary/10 rounded-lg text-primary shrink-0">
                <Settings className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-foreground uppercase tracking-wider">System Log Integration</h4>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                  Alert logs are generated autoritatively by backend monitoring services. High priority security breaches trigger real-time SMS relays to managers.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Notifications;
