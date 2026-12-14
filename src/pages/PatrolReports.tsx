import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { LIST_QUERY_OPTIONS } from "@/config/queryCache";
import { api } from "@/config/api";
import { MapPin, ClipboardList, Eye, MoreVertical, Trash2 } from "lucide-react";
import StateMessage from "@/components/common/StateMessage";
import TableToolbar from "@/components/common/TableToolbar";
import SelectDropdown from "@/components/common/SelectDropdown";
import TablePagination from "@/components/common/TablePagination";
import SortButton from "@/components/common/SortButton";
import DateSelect from "@/components/common/DateSelect";
import { SortState, ariaSort, nextSort } from "@/lib/tableSort";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import ConfirmDeleteDialog from "@/components/common/ConfirmDeleteDialog";
import { useToast } from "@/hooks/use-toast";
import { canDeletePatrol } from "@/lib/currentUser";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";

export const getInitials = (name: string) =>
  name.split(" ").filter(Boolean).map((n) => n[0]).join("").toUpperCase().slice(0, 2);

export const formatSubmitted = (iso: string) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return { date: "-", time: "" };
  return {
    date: d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
    time: d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }),
  };
};

const PatrolReports = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const canDelete = canDeletePatrol();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [siteFilter, setSiteFilter] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [sort, setSort] = useState<SortState | null>(null);
  const [page, setPage] = useState(1);
  const limit = 10;

  useEffect(() => {
    const handler = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(handler);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, siteFilter, startDate, endDate, sort]);

  const { data: siteList = [] } = useQuery({
    queryKey: ["sites"],
    queryFn: async () => {
      try {
        const response = await api.sites.list();
        const raw = response.data as any;
        let list: any[] = [];
        if (Array.isArray(raw)) list = raw;
        else if (Array.isArray(raw?.data)) list = raw.data;
        else if (raw?.data && typeof raw.data === "object") {
          list = raw.data.site || raw.data.sites || raw.data.items || raw.data.results || [];
        } else {
          list = raw?.site || raw?.sites || raw?.items || raw?.results || [];
        }
        return (Array.isArray(list) ? list : []).map((s: any) => ({ id: s.id || s._id, name: s.name || "Unnamed Site" }));
      } catch {
        return [];
      }
    },
  });

  const { data, isLoading, isError, error } = useQuery({
    ...LIST_QUERY_OPTIONS,
    queryKey: ["patrol-reports", debouncedSearch, siteFilter, startDate, endDate, sort, page],
    queryFn: async () => {
      const params: any = { page, limit };
      if (debouncedSearch.trim()) params.search = debouncedSearch.trim();
      if (siteFilter !== "all") params.siteId = siteFilter;
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;
      if (sort) {
        params.sortBy = sort.key;
        params.sortOrder = sort.direction;
      }
      const response = await api.patrolReports.list(params);
      const payload = response.data?.data || {};
      return {
        reports: Array.isArray(payload.reports) ? payload.reports : [],
        pagination: payload.pagination || { totalItems: 0, totalPages: 1, currentPage: page, pageSize: limit },
      };
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.patrolReports.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["patrol-reports"] });
      queryClient.invalidateQueries({ queryKey: ["patrol-reports-day"] });
      toast({ title: "Report deleted", description: "The report and its images were deleted." });
      setDeletingId(null);
    },
    onError: (err: any) => {
      toast({ title: "Delete failed", description: err?.response?.data?.message || err?.message || "Could not delete the report.", variant: "destructive" });
    },
  });

  const reports = data?.reports ?? [];
  const pagination = data?.pagination ?? { totalItems: 0, totalPages: 1, currentPage: 1, pageSize: limit };
  const hasFilters = siteFilter !== "all" || !!startDate || !!endDate;

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div className="module-page-header">
        <div>
          <h1 className="module-page-title">Patrol Reports</h1>
          <p className="text-sm text-muted-foreground">
            Review patrol photos and notes submitted by guards from the mobile app.
          </p>
        </div>
      </div>

      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search guard, site or description..."
        hasActiveFilters={hasFilters}
        onResetFilters={() => {
          setSiteFilter("all");
          setStartDate("");
          setEndDate("");
        }}
      >
        <SelectDropdown
          value={siteFilter}
          onChange={setSiteFilter}
          options={[{ value: "all", label: "All Sites" }, ...siteList.map((s: any) => ({ value: s.id, label: s.name }))]}
          placeholder="Site"
          searchable
          searchPlaceholder="Search sites..."
          className="w-full sm:w-[160px]"
        />
        <DateSelect value={startDate} onChange={setStartDate} placeholder="From date" isFilter className="mb-1 w-full sm:w-[160px]" />
        <DateSelect value={endDate} onChange={setEndDate} placeholder="To date" isFilter className="mb-1 w-full sm:w-[160px]" />
      </TableToolbar>

      {isLoading && <StateMessage type="loading" message="Loading patrol reports..." />}
      {isError && (
        <StateMessage
          type="error"
          title="Failed to load patrol reports"
          message={error instanceof Error ? error.message : "Error connecting to the API."}
        />
      )}
      {!isLoading && !isError && reports.length === 0 && (
        <StateMessage type="empty" title="No Patrol Reports Found" message="No patrol reports match the search criteria." icon={ClipboardList} />
      )}

      {!isLoading && !isError && reports.length > 0 && (
        <>
          <div className="data-table">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="bg-secondary/50 border-b border-border">
                    <th className="text-left text-xs font-semibold text-muted-foreground px-5 py-4 uppercase tracking-wider" aria-sort={ariaSort(sort, "guard")}>
                      <SortButton label="Guard" direction={sort?.key === "guard" ? sort.direction : undefined} onClick={() => setSort(nextSort(sort, "guard"))} />
                    </th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-5 py-4 uppercase tracking-wider" aria-sort={ariaSort(sort, "site")}>
                      <SortButton label="Site" direction={sort?.key === "site" ? sort.direction : undefined} onClick={() => setSort(nextSort(sort, "site"))} />
                    </th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-5 py-4 uppercase tracking-wider" aria-sort={ariaSort(sort, "submittedAt")}>
                      <SortButton label="Submitted" direction={sort?.key === "submittedAt" ? sort.direction : undefined} onClick={() => setSort(nextSort(sort, "submittedAt"))} />
                    </th>
                    <th className="text-left text-xs font-semibold text-muted-foreground px-5 py-4 uppercase tracking-wider">Description</th>
                    <th className="text-right text-xs font-semibold text-muted-foreground px-5 py-4 uppercase tracking-wider">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {reports.map((r: any) => {
                    const submitted = formatSubmitted(r.submittedAt);
                    const guardName = r.guard?.name || "Unknown Guard";
                    return (
                      <tr
                        key={r.id}
                        onClick={() => navigate(`/dashboard/patrol-reports/${r.id}`)}
                        className="hover:bg-secondary/30 transition-colors cursor-pointer text-sm font-medium"
                      >
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar className="w-9 h-9 border border-border shrink-0">
                              <AvatarImage src={r.guard?.profilePhoto || undefined} alt={guardName} className="object-cover" />
                              <AvatarFallback className="bg-primary/5 text-primary text-xs font-bold flex items-center justify-center h-full w-full">
                                {getInitials(guardName)}
                              </AvatarFallback>
                            </Avatar>
                            <span className="font-bold text-foreground text-sm truncate">{guardName}</span>
                          </div>
                        </td>
                        <td className="px-5 py-4 text-muted-foreground text-xs">
                          <div className="flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 shrink-0" />
                            <span>{r.site?.name || "-"}</span>
                          </div>
                          {typeof r.latitude === "number" && typeof r.longitude === "number" && (
                            <div className="pl-5 text-[10px] mt-0.5">GPS: {r.latitude.toFixed(6)}, {r.longitude.toFixed(6)}</div>
                          )}
                        </td>
                        <td className="px-5 py-4 text-muted-foreground text-xs whitespace-nowrap">
                          <div className="font-semibold text-foreground">{submitted.date}</div>
                          <div>{submitted.time}</div>
                        </td>
                        <td className="px-5 py-4 text-muted-foreground text-xs max-w-[280px]">
                          {r.description ? (
                            <span className="line-clamp-2">{r.description}</span>
                          ) : (
                            <Badge variant="inactive" className="h-5 text-[10px]">No description</Badge>
                          )}
                        </td>
                        <td className="px-5 py-4 text-right" onClick={(e) => e.stopPropagation()}>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-primary hover:text-primary hover:bg-secondary font-semibold text-xs inline-flex gap-1 items-center"
                            onClick={() => navigate(`/dashboard/patrol-reports/${r.id}`)}
                          >
                            <Eye className="w-3.5 h-3.5" /> View
                          </Button>
                          {canDelete && (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button className="ml-1 p-1.5 rounded hover:bg-secondary text-muted-foreground" aria-label="Report actions">
                                  <MoreVertical className="w-4 h-4" />
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-44">
                                <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setDeletingId(r.id)}>
                                  <Trash2 className="w-4 h-4 mr-2" /> Delete Report
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <TablePagination
            page={page}
            totalPages={pagination.totalPages}
            totalItems={pagination.totalItems}
            limit={limit}
            onPageChange={setPage}
            itemLabel="reports"
            className="mt-6 rounded-xl border border-border bg-card"
          />
        </>
      )}

      <ConfirmDeleteDialog
        open={!!deletingId}
        title="Delete Report?"
        description="Are you sure you want to delete this entire report? All associated images will also be deleted. This action cannot be undone."
        confirmLabel="Delete Report"
        loading={deleteMutation.isPending}
        onConfirm={() => deletingId && deleteMutation.mutate(deletingId)}
        onCancel={() => setDeletingId(null)}
      />
    </div>
  );
};

export default PatrolReports;
