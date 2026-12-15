import { useState, useMemo, useEffect } from "react";
import { LIST_QUERY_OPTIONS } from "@/config/queryCache";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/config/api";
import TablePagination from "@/components/common/TablePagination";
import { Download, Sparkles, Camera, X, AlertCircle, MoreVertical, CheckCircle2, Clock, AlertTriangle, FileWarning, Trash2, Printer } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogBody, DialogFooter } from "@/components/ui/dialog";
import { canDeleteIncident } from "@/lib/currentUser";
import ConfirmDeleteDialog from "@/components/common/ConfirmDeleteDialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import StateMessage from "@/components/common/StateMessage";
import SelectDropdown from "@/components/common/SelectDropdown";
import DateSelect from "@/components/common/DateSelect";
import TableToolbar from "@/components/common/TableToolbar";
import DataTable from "@/components/common/DataTable";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { UserAvatar } from "@/components/common/UserAvatar";
import { formatUTCTime, formatUTCDate } from "@/lib/dateUtils";
import { SortState } from "@/lib/tableSort";
import { downloadIncidentReportPDF, downloadIncidentListPDF, parseRefinedReport } from "@/lib/incidentPdfGenerator";
import logoImg from "@/assets/logo.png";
interface Incident {
  id: string;
  title: string;
  type: string;
  site: string;
  guard: string;
  guardDetails?: {
    id: string;
    name: string;
    profilePhoto: string | null;
  } | null;
  priority: "high" | "medium" | "low" | "critical";
  status: "open" | "in-progress" | "resolved";
  date: string;
  time: string;
  description: string;
  hasPhotos?: boolean;
  images?: string[];
  // Registry ids so a single photo can be deleted (the API returns them next to the image list)
  imageItems?: { id: string; url: string }[];
  pdfUrl?: string | null;
  isRefinedByAdmin?: boolean;
}

// Table column -> field the API sorts by
const INCIDENT_SORT_FIELDS: Record<string, string> = {
  incident: "incidentType",
  site: "site",
  guard: "guard",
  priority: "priority",
  status: "solved",
  date: "time",
};

const resolveImageUrl = (pathOrData: string | undefined | null) => {
  if (!pathOrData) return "";
  if (pathOrData.startsWith("data:") || pathOrData.startsWith("http:") || pathOrData.startsWith("https:")) {
    return pathOrData;
  }
  const cleanPath = pathOrData.replace(/\\/g, "/");
  const apiBase = import.meta.env.VITE_API_BASE_URL || "http://localhost:4001/api/v1";
  const host = apiBase.replace("/api/v1", "");
  if (cleanPath.startsWith("uploads/")) {
    return `${host}/${cleanPath}`;
  }
  return `${host}/uploads/${encodeURIComponent(cleanPath)}`;
};

const normalizeIncidentsResponse = (response: any): Incident[] => {
  if (!response) return [];
  // Unpaginated requests return a bare array
  if (Array.isArray(response)) return response;
  // The user confirmed the data is in the "incidents" key
  const list = response.incidents || (response.data && response.data.incidents);
  if (Array.isArray(list)) return list;

  if (Array.isArray(response.data)) return response.data;
  const data = response.data || response;
  return data.incidents || data.items || data.results || data.data || [];
};

const normalizeIncident = (inc: any, index: number): Incident => {
  if (!inc) return {} as Incident;
  const data = inc.data || inc;

  // Parse date and time from ISO string "2026-05-07T10:30:00.000Z"
  let date = "N/A";
  let time = "N/A";
  if (data.time) {
    const d = new Date(data.time);
    if (!isNaN(d.getTime())) {
      date = formatUTCDate(d.toISOString());
      time = formatUTCTime(d.toISOString());
    }
  } else if (data.createdAt) {
    const d = new Date(data.createdAt);
    if (!isNaN(d.getTime())) {
      date = formatUTCDate(d.toISOString());
      time = formatUTCTime(d.toISOString());
    }
  }

  let images: string[] = [];
  if (data.image) {
    if (typeof data.image === 'string') {
      try {
        const parsed = JSON.parse(data.image);
        if (Array.isArray(parsed)) {
          images = parsed;
        } else if (parsed) {
          images = [String(parsed)];
        }
      } catch (e) {
        if (data.image.startsWith('[') && data.image.endsWith(']')) {
          images = data.image.slice(1, -1).split(',').map((s: string) => s.trim().replace(/^["']|["']$/g, ''));
        } else {
          images = data.image.split(',').map((s: string) => s.trim());
        }
      }
    } else if (Array.isArray(data.image)) {
      images = data.image;
    }
  }

  // Real API data always carries `image` (possibly "[]"): trust what it lists. Stock placeholders are only for mock data.
  const hasImageField = data.image !== undefined && data.image !== null;
  const hasPhotos = hasImageField ? images.length > 0 : Boolean(data.hasPhotos);
  let finalImages = images.length > 0 ? images.map(img => resolveImageUrl(img)) : [];
  if (!hasImageField && hasPhotos && finalImages.length === 0) {
    finalImages = [
      "https://images.unsplash.com/photo-1557597774-9d273605dfa9?auto=format&fit=crop&w=600&q=80",
      "https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=600&q=80",
      "https://images.unsplash.com/photo-1563986768609-322da13575f3?auto=format&fit=crop&w=600&q=80"
    ];
  }

  let guardDetails = null;
  if (data.guard && typeof data.guard === 'object') {
    const firstName = data.guard.firstName || "";
    const lastName = data.guard.lastName || "";
    guardDetails = {
      id: String(data.guard.id || ""),
      name: `${firstName} ${lastName}`.trim() || data.guard.email || "Unknown Guard",
      profilePhoto: data.guard.profilePhoto || null,
    };
  }

  return {
    id: String(data.id || data._id || `INC${String(index + 1).padStart(3, "0")}`),
    title: String(data.incidentType || data.title || "General Incident"),
    type: String(data.incidentType || data.type || "Security"),
    site: String(data.site || "Unknown Site"),
    guard: String(data.guardId || data.guard || "Unknown Guard"),
    guardDetails,
    priority: (data.priority === "high" || data.priority === "medium" || data.priority === "low" || data.priority === "critical") ? data.priority : "medium",
    // Use the 'solved' string field as the source of truth for status
    status: (data.solved === "resolved" || data.solved === "in-progress" || data.solved === "open")
      ? data.solved
      : (data.status || "open"),
    date,
    time,
    description: String(data.description || "No description provided."),
    hasPhotos,
    images: finalImages,
    imageItems: (Array.isArray(data.imageItems) ? data.imageItems : []).map((it: any) => ({ id: it.id, url: resolveImageUrl(it.url) })),
    pdfUrl: data.pdfUrl || null,
    isRefinedByAdmin: Boolean(data.isRefinedByAdmin),
  };
};

const aiSummaries: Record<string, string> = {
  INC001: "An unauthorized individual attempted entry at the east entrance of Downtown Office Complex at 08:30 AM. The guard on duty (James Wilson) intercepted and denied access. Photos were captured. The individual did not have valid credentials. Recommended follow-up: review access protocols and enhance east entrance monitoring.",
  INC002: "Fire alarm triggered on the 3rd floor of Tech Park Campus at 07:15 AM. Maria Santos initiated evacuation procedures. Fire department responded and confirmed a false alarm caused by a malfunctioning smoke detector. No injuries or damage. Sensor has been flagged for maintenance.",
  INC003: "A vehicle parked in Lot B of Mall Central was found with a broken window at 11:45 PM. Sarah Johnson documented the damage with photos and notified the vehicle owner. No suspects identified. Surveillance footage from Lot B cameras has been preserved for review.",
  INC004: "An unattended package was discovered near the loading dock of Harbor Warehouse at 09:20 PM. Lisa Patel cordoned off the area per protocol. Package was inspected and found to be a misplaced delivery. Area cleared at 10:15 PM. Recommended: improve dock delivery tracking.",
  INC005: "A visitor slipped on a wet floor in the Residential Tower A lobby at 03:00 PM. Emily Davis administered first aid (minor bruise). Wet floor signs were not visible. Maintenance has been notified. Incident report filed with building management.",
  INC006: "Two individuals gained access through a secure door at Downtown Office Complex by following an authorized employee at 01:30 PM. Michael Brown identified and escorted them out. Both were visiting the wrong floor. Tailgating prevention training recommended.",
  INC007: "CCTV Camera 14 in Tech Park Campus Sector C went offline at 10:00 AM. David Kim reported the issue. Preliminary check suggests a power supply failure. Maintenance ticket created. Temporary mobile camera deployed as backup.",
};

const FieldBox = ({ label, value, className = "" }: { label: string; value: string; className?: string }) => (
  <div className={`bg-[#f4f7f9] border border-[#c8d7e6] rounded p-1.5 flex flex-col justify-between ${className}`}>
    <span className="text-[8px] font-bold text-[#184c78] tracking-wider uppercase leading-none">{label}</span>
    <span className="text-[10px] text-foreground font-medium mt-1 truncate leading-tight">{value || "Select..."}</span>
  </div>
);

const CheckboxItem = ({ label, checked }: { label: string; checked: boolean }) => (
  <div className="flex items-center gap-1.5">
    <div className={`w-3.5 h-3.5 border border-[#184c78] rounded-sm flex items-center justify-center bg-white shrink-0`}>
      {checked && <span className="text-[10px] font-bold text-[#184c78] leading-none">✓</span>}
    </div>
    <span className="text-[10px] text-foreground font-medium leading-none">{label}</span>
  </div>
);

const IncidentManagement = () => {
  const userStr = localStorage.getItem("user");
  const user = userStr ? JSON.parse(userStr) : null;
  const permissions = user?.permissions || [];
  const isAdmin = user?.role === "admin";

  const hasViewPermission = isAdmin || permissions.includes("view_incident") || permissions.includes("incident");
  const hasCreatePermission = isAdmin || permissions.includes("create_incident") || permissions.includes("incident");
  const hasEditPermission = isAdmin || permissions.includes("edit_incident") || permissions.includes("incident");
  // Same rule as the API: role permission "delete_incident" (never for managers); applies to deleting a report and a photo
  const hasDeletePermission = canDeleteIncident(user);

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const limit = 10;

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [siteFilter, setSiteFilter] = useState("all");
  const [guardFilter, setGuardFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("all");
  const [sort, setSort] = useState<SortState | null>(null);
  const [aiIncidentId, setAiIncidentId] = useState<string | null>(null);
  const [aiActiveTab, setAiActiveTab] = useState<"refined" | "original">("refined");
  const [deletingIncident, setDeletingIncident] = useState<Incident | null>(null);
  const [isPdfGenerating, setIsPdfGenerating] = useState(false);
  const [isExportingList, setIsExportingList] = useState(false);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  // Incident photo shown enlarged in a modal (instead of opening a new tab)
  const [activeImageUrl, setActiveImageUrl] = useState<string | null>(null);
  const [deletingImage, setDeletingImage] = useState<{ incidentId: string; imageId: string } | null>(null);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, priorityFilter, siteFilter, guardFilter, dateFilter, sort]);

  const { data: refinedData, isLoading: isRefining, isError: isRefineError } = useQuery({
    queryKey: ["incidents", aiIncidentId, "refine"],
    queryFn: async () => {
      if (!aiIncidentId) return null;
      const response = await api.incidents.refine(aiIncidentId);
      return response.data; // expects { success: true, original: string, refined: string }
    },
    enabled: !!aiIncidentId,
    retry: 1
  });

  const applyRefinedDescriptionMutation = useMutation({
    mutationFn: (data: { id: string; description: string }) =>
      api.incidents.update(data.id, { description: data.description }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["incidents"] }),
        queryClient.invalidateQueries({ queryKey: ["incidents", selectedIncidentId] })
      ]);
      setAiIncidentId(null);
      toast({ title: "AI Refinement Saved", description: "Incident description has been updated with the refined report." });
    },
    onError: (err: any) => {
      toast({
        title: "Error saving report",
        description: err.response?.data?.message || "Failed to update incident.",
        variant: "destructive"
      });
    }
  });

  const { data: guardList = [] } = useQuery({
    queryKey: ["guards"],
    queryFn: async () => {
      const response = await api.guards.list();
      // Simple normalization for guard name mapping
      const raw = response.data?.data || response.data?.guards || response.data?.items || (Array.isArray(response.data) ? response.data : []);
      return (Array.isArray(raw) ? raw : []).map(g => ({
        id: String(g.id || g._id),
        name: String(g.name || g.fullName || "Unknown Guard"),
        profilePhoto: g.profilePhoto || null
      }));
    }
  });

  const { data: siteList = [] } = useQuery({
    queryKey: ["sites"],
    queryFn: async () => {
      const response = await api.sites.list();
      const raw = response.data as any;
      let list: any[] = [];
      if (Array.isArray(raw)) list = raw;
      else if (Array.isArray(raw?.data)) list = raw.data;
      else if (raw?.data && typeof raw.data === 'object') {
        list = raw.data.site || raw.data.sites || raw.data.items || raw.data.results || [];
      } else {
        list = raw?.site || raw?.sites || raw?.items || raw?.results || [];
      }
      return (Array.isArray(list) ? list : []).map(s => ({
        id: String(s.id || s._id),
        name: String(s.name || "Unknown Site")
      }));
    }
  });

  const { data: incidentData = { incidents: [], pagination: { totalItems: 0, totalPages: 1, currentPage: 1, pageSize: limit } }, isLoading, isError, error } = useQuery({
    ...LIST_QUERY_OPTIONS,
    queryKey: ["incidents", debouncedSearch, priorityFilter, siteFilter, guardFilter, dateFilter, sort, page],
    queryFn: async () => {
      const params: any = {
        page,
        limit,
      };
      if (debouncedSearch.trim()) params.search = debouncedSearch.trim();
      if (priorityFilter !== "all") params.priority = priorityFilter;
      if (siteFilter !== "all") {
        const selectedSite = siteList.find(s => s.name === siteFilter);
        params.siteId = selectedSite ? selectedSite.id : siteFilter;
      }
      if (guardFilter !== "all") {
        params.guardId = guardFilter;
      }
      if (dateFilter !== "all") params.date = dateFilter;
      if (sort && INCIDENT_SORT_FIELDS[sort.key]) {
        params.sortBy = INCIDENT_SORT_FIELDS[sort.key];
        params.sortOrder = sort.direction;
      }

      const response = await api.incidents.list(params);
      const rawData = response.data?.data || response.data || {};
      const normalizedList = normalizeIncidentsResponse(rawData);
      const incidents = normalizedList.map((inc, index) => normalizeIncident(inc, index));
      const paginationObj = rawData.pagination || {
        totalItems: incidents.length,
        totalPages: Math.max(1, Math.ceil(incidents.length / limit)),
        currentPage: page,
        pageSize: limit
      };
      return { incidents, pagination: paginationObj };
    },
    enabled: hasViewPermission,
  });

  const incidentList = incidentData.incidents;
  const pagination = incidentData.pagination;



  const guardMap = useMemo(() => {
    return guardList.reduce((acc, g) => {
      acc[g.id] = g;
      return acc;
    }, {} as Record<string, { id: string; name: string; profilePhoto: string | null }>);
  }, [guardList]);

  const { data: selectedIncident, isLoading: isDetailsLoading } = useQuery({
    queryKey: ["incidents", selectedIncidentId],
    queryFn: async () => {
      if (!selectedIncidentId) return null;
      try {
        const response = await api.incidents.getById(selectedIncidentId);
        const item = response.data?.data || response.data?.incident || response.data?.item || response.data;
        if (!item || typeof item !== 'object') return null;
        return normalizeIncident(item, 0);
      } catch (err) {
        console.error("Failed to fetch incident detail:", err);
        throw err;
      }
    },
    enabled: !!selectedIncidentId,
    retry: 1
  });

  const textData = useMemo(() => {
    if (!selectedIncident) return {
      reportedBy: "N/A",
      dateOfReport: "N/A",
      timeOfReport: "N/A",
      titleRole: "N/A",
      incidentNo: "N/A",
      incidentType: "N/A",
      dateOfIncident: "N/A",
      city: "N/A",
      state: "N/A",
      zipCode: "N/A",
      specificArea: "N/A",
      streetAddress: "N/A",
      incidentDesc: "N/A",
      startShift: "N/A",
      endShift: "N/A",
      bodyCam: "N",
      weather: "N/A",
      witnesses: "N/A",
      narrative: "",
      severity: "Select...",
      priority: "Select...",
      incidentTime: "N/A",
      siteName: "N/A",
      policeReport: "N",
      emsCalled: "N",
    };
    const parsed = parseRefinedReport(selectedIncident.description);
    // Fallbacks if not refined yet
    if (!parsed.narrative || parsed.narrative.trim() === "") {
      parsed.narrative = selectedIncident.description;
    }
    if (!parsed.incidentNo || parsed.incidentNo === 'N/A') {
      parsed.incidentNo = String(selectedIncident.id).slice(-4).toUpperCase();
    }
    if (!parsed.incidentType || parsed.incidentType === 'N/A') {
      parsed.incidentType = selectedIncident.type;
    }
    if (!parsed.priority || parsed.priority === 'Select...') {
      parsed.priority = selectedIncident.priority.toUpperCase();
    }
    if (!parsed.severity || parsed.severity === 'Select...') {
      parsed.severity = selectedIncident.priority.toUpperCase();
    }
    if (!parsed.dateOfIncident || parsed.dateOfIncident === 'N/A') {
      parsed.dateOfIncident = selectedIncident.date;
    }
    if (!parsed.incidentTime || parsed.incidentTime === 'N/A') {
      parsed.incidentTime = selectedIncident.time;
    }
    if (!parsed.siteName || parsed.siteName === 'N/A') {
      parsed.siteName = selectedIncident.site;
    }
    if (!parsed.reportedBy || parsed.reportedBy === 'N/A') {
      const guardObj = selectedIncident.guardDetails || guardMap[selectedIncident.guard];
      parsed.reportedBy = guardObj ? guardObj.name : selectedIncident.guard;
    }
    return parsed;
  }, [selectedIncident, guardMap]);

  const flags = useMemo(() => {
    if (!selectedIncident) return {
      bodyCam: false, cctv: false, police: false, ems: false, fire: false, weapon: false, useOfForce: false, arrest: false
    };
    const checkKeyword = (regexes: RegExp[]) => regexes.some(r => r.test(textData.narrative) || r.test(textData.incidentType) || r.test(textData.incidentDesc));
    return {
      bodyCam: textData.bodyCam === 'Y' || checkKeyword([/body\s*cam|body\s*camera/i]),
      cctv: checkKeyword([/cctv|surveillance|security\s*camera|camera\s*footage/i]),
      police: textData.policeReport === 'Y' || (checkKeyword([/police|cop|sheriff|officer|911|precinct/i]) && !checkKeyword([/security\s*officer|guard/i])),
      ems: textData.emsCalled === 'Y' || checkKeyword([/ems|ambulance|paramedic|hospital|medical/i]),
      fire: checkKeyword([/fire\s*dept|fire\s*department|fireman|firemen|smoke\s*detector|fire\s*alarm/i]),
      weapon: checkKeyword([/weapon|gun|knife|firearm|pistol|revolver/i]),
      useOfForce: checkKeyword([/use of force|taser|baton|handcuff|restrained|tackled|physical|force/i]),
      arrest: checkKeyword([/arrest|detain|detained|handcuffed|custody/i]),
    };
  }, [textData, selectedIncident]);

  const witnesses = useMemo(() => {
    const list: { name: string; role: string; contact: string; notes: string }[] = [];
    if (!textData.witnesses || textData.witnesses.toLowerCase() === 'n/a') {
      while (list.length < 4) {
        list.push({ name: "", role: "Select...", contact: "", notes: "" });
      }
      return list;
    }
    const lines = textData.witnesses.split(/[;\n]+/).map(s => s.trim()).filter(s => s.length > 0);
    for (const line of lines) {
      if (list.length >= 4) break;
      const roleMatch = line.match(/(.*?)\((.*?)\)(.*)/);
      if (roleMatch) {
        list.push({
          name: roleMatch[1].trim(),
          role: roleMatch[2].trim(),
          contact: "N/A",
          notes: roleMatch[3].replace(/^[-\s:]+/, '').trim() || "Cooperating"
        });
      } else {
        list.push({
          name: line,
          role: "Witness",
          contact: "N/A",
          notes: "Cooperating"
        });
      }
    }
    while (list.length < 4) {
      list.push({ name: "", role: "Select...", contact: "", notes: "" });
    }
    return list;
  }, [textData.witnesses]);

  const updateStatusMutation = useMutation({
    mutationFn: (data: { id: string; status: string }) =>
      api.incidents.update(data.id, {
        solved: data.status
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["incidents"] }),
        queryClient.invalidateQueries({ queryKey: ["incidents", selectedIncidentId] })
      ]);
      toast({ title: "Status Updated", description: "Incident status has been successfully updated." });
    },
    onError: (err: any) => {
      toast({
        title: "Error",
        description: err.response?.data?.message || "Failed to update incident status.",
        variant: "destructive"
      });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.incidents.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["incidents"] });
      if (selectedIncidentId === deletingIncident?.id) setSelectedIncidentId(null);
      setDeletingIncident(null);
      toast({ title: "Incident Deleted", description: "The incident and its images were deleted." });
    },
    onError: (err: any) => {
      toast({
        title: "Delete Failed",
        description: err.response?.data?.message || "Failed to delete the incident.",
        variant: "destructive"
      });
    }
  });

  const deleteImageMutation = useMutation({
    mutationFn: ({ incidentId, imageId }: { incidentId: string; imageId: string }) => api.incidents.deleteImage(incidentId, imageId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["incidents"] });
      setDeletingImage(null);
      toast({ title: "Image Deleted", description: "The image was removed. The incident and its other images are unchanged." });
    },
    onError: (err: any) => {
      toast({
        title: "Delete Failed",
        description: err.response?.data?.message || "Failed to delete the image.",
        variant: "destructive"
      });
    }
  });

  const filtered = incidentList;

  const isNotFound = isError && ((error as any)?.response?.status === 404 || (error as any)?.message?.includes("404"));
  const showLoader = isLoading;
  const showEmpty = !isLoading && (filtered.length === 0 || isNotFound);
  const showError = isError && !isNotFound;

  const aiSelected = aiIncidentId ? incidentList.find((i) => i.id === aiIncidentId) : null;

  const activeFilters = [priorityFilter, siteFilter, guardFilter, dateFilter].filter((f) => f !== "all").length;

  // Export every incident matching the selected filters (not just the current page)
  const handleExportListPdf = async () => {
    if (isExportingList) return;
    setIsExportingList(true);
    try {
      const params: any = {};
      if (debouncedSearch.trim()) params.search = debouncedSearch.trim();
      if (priorityFilter !== "all") params.priority = priorityFilter;
      if (siteFilter !== "all") {
        const selectedSite = siteList.find((s) => s.name === siteFilter);
        params.siteId = selectedSite ? selectedSite.id : siteFilter;
      }
      if (guardFilter !== "all") params.guardId = guardFilter;
      if (dateFilter !== "all") params.date = dateFilter;
      if (sort && INCIDENT_SORT_FIELDS[sort.key]) {
        params.sortBy = INCIDENT_SORT_FIELDS[sort.key];
        params.sortOrder = sort.direction;
      }

      const response = await api.incidents.list(params);
      const rawData = response.data?.data || response.data || {};
      const all = normalizeIncidentsResponse(rawData).map((inc, index) => normalizeIncident(inc, index));

      const guardName = (inc: Incident) => inc.guardDetails?.name || guardMap[inc.guard]?.name || "Unknown Guard";
      const filterLines = [
        debouncedSearch.trim() && `Search: "${debouncedSearch.trim()}"`,
        priorityFilter !== "all" && `Priority: ${priorityFilter}`,
        dateFilter !== "all" && `Date: ${dateFilter}`,
        siteFilter !== "all" && `Site: ${siteFilter}`,
        guardFilter !== "all" && `Guard: ${guardMap[guardFilter]?.name || guardFilter}`,
      ].filter(Boolean) as string[];

      downloadIncidentListPDF(
        all.map((inc) => ({
          type: inc.type,
          site: inc.site,
          guard: guardName(inc),
          priority: inc.priority,
          status: inc.status,
          date: inc.date,
          time: inc.time,
        })),
        filterLines,
      );
    } catch (err) {
      console.error("Failed to export incident list PDF:", err);
      toast({
        title: "PDF Error",
        description: "Failed to export incidents. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsExportingList(false);
    }
  };

  if (!hasViewPermission) {
    return (
      <div className="p-4 sm:p-6">
        <StateMessage
          type="error"
          title="Access Denied"
          message="You do not have permission to view Incident Management."
        />
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div className="module-page-header">
        <div>
          <h1 className="module-page-title">Incident Management</h1>
          <p className="text-sm text-muted-foreground">{incidentList.length} total incidents · {filtered.length} shown</p>
        </div>
        <Button variant="secondary" onClick={handleExportListPdf} disabled={isExportingList || isLoading}>
          <Download className="w-4 h-4" />{isExportingList ? "Exporting..." : "Export PDF"}
        </Button>
      </div>

      {/* Search, Filters and Sort Toolbar */}
      <TableToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search incidents..."
        hasActiveFilters={activeFilters > 0}
        onResetFilters={() => {
          setPriorityFilter("all");
          setSiteFilter("all");
          setGuardFilter("all");
          setDateFilter("all");
        }}
      >
        <SelectDropdown
          value={priorityFilter}
          onChange={setPriorityFilter}
          options={[
            { value: "all", label: "All Priorities" },
            { value: "high", label: "High" },
            { value: "medium", label: "Medium" },
            { value: "low", label: "Low" },
            { value: "critical", label: "Critical" }
          ]}
          placeholder="Priority"
          className="w-full sm:w-[130px]"
        />
        <div className="w-full sm:w-[150px]">
          <DateSelect
            value={dateFilter === "all" ? "" : dateFilter}
            onChange={(val) => setDateFilter(val || "all")}
            placeholder="All Dates"
            className="mb-1"
            isFilter={true}
          />
        </div>
        <SelectDropdown
          value={siteFilter}
          onChange={setSiteFilter}
          options={[{ value: "all", label: "All Sites" }, ...siteList.map((s) => ({ value: s.name, label: s.name }))]}
          placeholder="Site"
          searchable
          searchPlaceholder="Search sites..."
          className="w-full sm:w-[140px]"
        />
        <SelectDropdown
          value={guardFilter}
          onChange={setGuardFilter}
          options={[{ value: "all", label: "All Guards" }, ...guardList.map((g) => ({ value: g.id, label: g.name }))]}
          placeholder="Guard"
          className="w-full sm:w-[140px]"
        />
      </TableToolbar>

      <div className="flex gap-6">
        {/* Incident List */}
        <div className={`${selectedIncident ? "w-1/2" : "w-full"} transition-all`}>
          <DataTable
            sort={sort}
            onSortChange={setSort}
            columns={[
              { key: "incident", label: "Incident", sortable: true },
              { key: "site", label: "Site", sortable: true },
              { key: "guard", label: "Guard", sortable: true },
              { key: "priority", label: "Priority", sortable: true },
              { key: "status", label: "Status", sortable: true },
              { key: "date", label: "Date", sortable: true },
              { key: "actions", label: "Actions", align: "right" },
            ]}
            data={filtered}
            isLoading={showLoader}
            isError={showError}
            isEmpty={showEmpty}
            loadingMessage="Loading incidents..."
            emptyTitle="Incident not found"
            emptyMessage="Create a new incident to get started."
            emptyIcon={FileWarning}
            renderRow={(inc) => (
              <tr
                key={inc.id}
                className={`cursor-pointer ${selectedIncidentId === inc.id ? "bg-accent/60" : ""}`}
                onClick={() => setSelectedIncidentId(inc.id)}
              >
                <td>
                  <p className="font-medium text-foreground">{inc.title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{inc.type}</p>
                </td>
                <td className="text-muted-foreground">{inc.site}</td>
                <td>
                  {(() => {
                    const guardObj = inc.guardDetails || guardMap[inc.guard];
                    const guardName = guardObj ? guardObj.name : inc.guard;
                    const guardPhoto = guardObj ? guardObj.profilePhoto : null;
                    return (
                      <div className="flex items-center gap-2">
                        <UserAvatar src={guardPhoto} name={guardName} size="sm" />
                        <span>{guardName}</span>
                      </div>
                    );
                  })()}
                </td>
                <td><span className={`priority-${inc.priority}`}>{inc.priority.toUpperCase()}</span></td>
                <td>
                  <Badge variant={inc.status === "resolved" ? "success" : inc.status === "open" ? "danger" : "warning"} showDot>
                    {inc.status}
                  </Badge>
                </td>
                <td className="text-muted-foreground whitespace-nowrap">
                  {inc.date}<br /><span className="text-xs">{inc.time}</span>
                </td>
                <td className="text-right">
                  {hasEditPermission ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                        <Button variant="ghost" size="icon" className="h-8 w-8" disabled={updateStatusMutation.isPending}>
                          <MoreVertical className="w-4 h-4 text-muted-foreground" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-44">
                        <DropdownMenuItem onClick={(e) => { e.stopPropagation(); updateStatusMutation.mutate({ id: inc.id, status: 'open' }); }}>
                          <AlertTriangle className="w-4 h-4 mr-2 text-destructive" /> Mark Open
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={(e) => { e.stopPropagation(); updateStatusMutation.mutate({ id: inc.id, status: 'in-progress' }); }}>
                          <Clock className="w-4 h-4 mr-2 text-warning" /> In Progress
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={(e) => { e.stopPropagation(); updateStatusMutation.mutate({ id: inc.id, status: 'resolved' }); }}>
                          <CheckCircle2 className="w-4 h-4 mr-2 text-success" /> Resolved
                        </DropdownMenuItem>
                        {hasDeletePermission && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onClick={(e) => { e.stopPropagation(); setDeletingIncident(inc); }}
                              className="text-destructive focus:text-destructive focus:bg-destructive/10"
                            >
                              <Trash2 className="w-4 h-4 mr-2" /> Delete
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </td>
              </tr>
            )}
          />
          <TablePagination
            page={page}
            totalPages={pagination.totalPages}
            totalItems={pagination.totalItems}
            limit={limit}
            onPageChange={setPage}
            itemLabel="incidents"
            className="mt-4 rounded-xl border border-border bg-card"
          />
        </div>

        {/* Detail Panel */}
        {selectedIncidentId && (
          <div className="w-1/2 bg-card rounded-xl border border-border p-6 min-h-[400px] flex flex-col">
            {isDetailsLoading ? (
              <StateMessage type="loading" message="Loading details..." inline className="m-auto" />
            ) : selectedIncident ? (
              <>
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-semibold text-foreground">{selectedIncident.title}</h3>
                  <Button variant="ghost" size="icon" onClick={() => setSelectedIncidentId(null)} className="text-muted-foreground hover:text-foreground h-8 w-8"><X className="w-5 h-5" /></Button>
                </div>
                <div className="space-y-4 flex-1 flex flex-col">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className={`priority-${selectedIncident.priority}`}>{selectedIncident.priority.toUpperCase()}</span>
                    {selectedIncident.pdfUrl && (
                      <div className="flex items-center gap-1.5 text-xs font-semibold py-1 px-2.5 rounded-full bg-primary/10 text-primary">
                        <Sparkles className="w-3 h-3 text-primary animate-pulse" />
                        Refined
                      </div>
                    )}
                    <div className="relative w-32">
                      <SelectDropdown
                        value={selectedIncident.status}
                        onChange={(val) => updateStatusMutation.mutate({ id: selectedIncident.id, status: val })}
                        options={[
                          { value: "open", label: "Open" },
                          { value: "in-progress", label: "In-Progress" },
                          { value: "resolved", label: "Resolved" },
                        ]}
                        disabled={!hasEditPermission || updateStatusMutation.isPending}
                        variant={selectedIncident.status === 'resolved' ? 'success' : selectedIncident.status === 'open' ? 'destructive' : 'warning'}
                        className="h-[28px] py-0 mb-0 font-semibold"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div><span className="text-muted-foreground">Type:</span> <span className="text-foreground font-medium">{selectedIncident.type}</span></div>
                    <div>
                      {(() => {
                        const guardObj = selectedIncident.guardDetails || guardMap[selectedIncident.guard];
                        const guardName = guardObj ? guardObj.name : selectedIncident.guard;
                        const guardPhoto = guardObj ? guardObj.profilePhoto : null;
                        return (
                          <div className="flex items-center gap-2">
                            <span className="text-muted-foreground">Guard:</span>
                            <UserAvatar src={guardPhoto} name={guardName} size="sm" />
                            <span className="text-foreground font-medium">{guardName}</span>
                          </div>
                        );
                      })()}
                    </div>
                    <div><span className="text-muted-foreground">Site:</span> <span className="text-foreground font-medium">{selectedIncident.site}</span></div>
                    <div><span className="text-muted-foreground">Date:</span> <span className="text-foreground font-medium">{selectedIncident.date} {selectedIncident.time}</span></div>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-foreground mb-1">Description</p>
                    <p className="text-xs text-muted-foreground whitespace-pre-wrap max-h-[150px] overflow-y-auto bg-muted/40 p-2.5 rounded-lg border border-border">{selectedIncident.description}</p>
                  </div>
                  {selectedIncident.hasPhotos && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        <Camera className="w-3.5 h-3.5 text-primary" />
                        Photos attached ({selectedIncident.images?.length || 0})
                      </div>
                      {selectedIncident.images && selectedIncident.images.length > 0 ? (
                        <div className="grid grid-cols-3 gap-2">
                          {selectedIncident.images.map((url, idx) => {
                            // Match each photo to its registry id by URL (signature stripped), then by position
                            const strip = (u: string) => u.split("?")[0];
                            const items = selectedIncident.imageItems || [];
                            const matched =
                              items.find((it) => strip(it.url) === strip(url)) ||
                              (items.length === selectedIncident.images!.length ? items[idx] : undefined);
                            return { id: matched?.id || "", url };
                          }).map((item, idx) => (
                            <div key={item.id || idx} className="relative group">
                              <button
                                type="button"
                                onClick={() => setActiveImageUrl(item.url)}
                                className="relative block w-full aspect-video rounded-lg overflow-hidden border border-border bg-muted hover:opacity-90 transition-opacity cursor-zoom-in"
                              >
                                <img
                                  src={item.url}
                                  alt={`Incident attachment ${idx + 1}`}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                />
                              </button>
                              {hasDeletePermission && item.id && (
                                <button
                                  type="button"
                                  onClick={() => setDeletingImage({ incidentId: selectedIncident.id, imageId: item.id })}
                                  className="absolute top-1 right-1 p-1.5 rounded-full bg-white/95 text-destructive shadow-md hover:bg-white transition-colors"
                                  title="Delete image"
                                  aria-label="Delete image"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="text-xs text-muted-foreground italic">
                          Photos are referenced but path is unavailable.
                        </div>
                      )}
                    </div>
                  )}
                  <div className="pt-4 border-t border-border flex flex-wrap gap-2 mt-auto">
                    {hasEditPermission && !selectedIncident.isRefinedByAdmin && (
                      <Button onClick={() => setAiIncidentId(selectedIncident.id)} size="sm">
                        <Sparkles className="w-4 h-4" />AI Refine
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => window.open(`/incident-report/${selectedIncident.id}`, '_blank')}
                    >
                      <Printer className="w-4 h-4" />View/Print Report
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={async () => {
                        {
                          // Always build the PDF fresh (logo + wrapped text) rather than opening an old stored copy
                          setIsPdfGenerating(true);
                          try {
                            await downloadIncidentReportPDF(selectedIncident.description, selectedIncident.title, selectedIncident);
                          } catch (err) {
                            toast({
                              title: "PDF Error",
                              description: "Failed to generate PDF. Please try again.",
                              variant: "destructive",
                            });
                          } finally {
                            setIsPdfGenerating(false);
                          }
                        }
                      }}
                      disabled={isPdfGenerating}
                    >
                      {isPdfGenerating ? (
                        <span className="animate-spin w-4 h-4 border-2 border-current border-t-transparent rounded-full inline-block" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                      Export PDF
                    </Button>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground">
                <AlertCircle className="w-6 h-6 mb-2" />
                <p className="text-sm">Failed to load incident details.</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* AI Summary Dialog */}
      <Dialog open={!!aiIncidentId} onOpenChange={(open) => !open && setAiIncidentId(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-primary" />AI Report Refiner
            </DialogTitle>
          </DialogHeader>
          {aiSelected && (
            <DialogBody>
              <div>
                <p className="text-sm font-semibold text-foreground">{aiSelected.title}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{aiSelected.site} · {aiSelected.date} {aiSelected.time}</p>
              </div>

              {isRefining ? (
                <StateMessage type="loading" message="OpenAI GPT is refining your report..." className="py-6" />
              ) : isRefineError ? (
                <div className="bg-destructive/10 text-destructive p-4 rounded-lg text-sm flex items-center gap-2">
                  <AlertCircle className="w-4 h-4" />
                  <span>Failed to refine report with AI.</span>
                </div>
              ) : (
                <>
                  {/* Tab Selector */}
                  <div className="flex gap-2">
                    <Button
                      onClick={() => setAiActiveTab("refined")}
                      variant={aiActiveTab === "refined" ? "default" : "secondary"}
                      size="sm"
                      className="rounded-full"
                    >
                      AI Refined
                    </Button>
                    <Button
                      onClick={() => setAiActiveTab("original")}
                      variant={aiActiveTab === "original" ? "default" : "secondary"}
                      size="sm"
                      className="rounded-full"
                    >
                      Original Notes
                    </Button>
                  </div>

                  <div className="bg-muted/50 rounded-lg p-4 font-mono text-xs whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto">
                    {aiActiveTab === "refined" ? refinedData?.refined : refinedData?.original}
                  </div>

                  <div className="flex gap-2">
                    <span className={`priority-${aiSelected.priority}`}>{aiSelected.priority.toUpperCase()}</span>
                    <Badge variant={aiSelected.status === "resolved" ? "success" : "danger"} showDot>{aiSelected.status}</Badge>
                  </div>
                </>
              )}
            </DialogBody>
          )}
          {aiSelected && aiActiveTab === "refined" && refinedData?.refined && !isRefining && !isRefineError && (
            <DialogFooter>
              <Button
                variant="secondary"
                size="sm"
                disabled={isPdfGenerating}
                onClick={async () => {
                  setIsPdfGenerating(true);
                  try {
                    await downloadIncidentReportPDF(refinedData.refined, aiSelected.title, aiSelected);
                  } catch (err) {
                    toast({
                      title: "PDF Error",
                      description: "Failed to generate PDF. Please try again.",
                      variant: "destructive",
                    });
                  } finally {
                    setIsPdfGenerating(false);
                  }
                }}
                className="gap-2"
              >
                {isPdfGenerating ? (
                  <span className="animate-spin w-4 h-4 border-2 border-current border-t-transparent rounded-full inline-block" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                Download PDF
              </Button>
              <Button
                onClick={() =>
                  applyRefinedDescriptionMutation.mutate({
                    id: aiSelected.id,
                    description: refinedData.refined,
                  })
                }
                loading={applyRefinedDescriptionMutation.isPending}
                className="gap-2"
              >
                {!applyRefinedDescriptionMutation.isPending && <CheckCircle2 className="w-4 h-4" />}
                Approve & Update Description
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={!!activeImageUrl} onOpenChange={(open) => { if (!open) setActiveImageUrl(null); }}>
        {activeImageUrl && (
          <DialogContent className="max-w-3xl bg-card border border-border/80 flex flex-col max-h-[90vh] p-0">
            <DialogHeader className="px-5 py-4 border-b border-border/80">
              <DialogTitle className="font-bold text-sm text-foreground">Incident Photo</DialogTitle>
            </DialogHeader>
            <DialogBody className="flex-1 bg-slate-950 overflow-hidden flex items-center justify-center p-2 min-h-0">
              <img src={activeImageUrl} alt="Incident attachment enlarged" className="max-h-[70vh] max-w-full object-contain" />
            </DialogBody>
          </DialogContent>
        )}
      </Dialog>

      <ConfirmDeleteDialog
        open={!!deletingImage}
        title="Delete Image?"
        description="Are you sure you want to delete this image? The report and its other images will remain unchanged."
        confirmLabel="Delete Image"
        loading={deleteImageMutation.isPending}
        onConfirm={() => deletingImage && deleteImageMutation.mutate(deletingImage)}
        onCancel={() => setDeletingImage(null)}
      />

      <AlertDialog open={!!deletingIncident} onOpenChange={(open) => !open && setDeletingIncident(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 rounded-full bg-destructive/10 flex items-center justify-center shrink-0">
                <AlertCircle className="w-6 h-6 text-destructive" />
              </div>
              <AlertDialogTitle>Delete Report?</AlertDialogTitle>
            </div>
            <AlertDialogDescription>
              Are you sure you want to delete this entire report? All associated images will also be deleted. This action cannot be undone.
              <span className="block mt-2 text-foreground">
                <strong>{deletingIncident?.title}</strong>
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel asChild>
              <Button variant="outline" disabled={deleteMutation.isPending}>Cancel</Button>
            </AlertDialogCancel>
            <AlertDialogAction asChild>
              <Button
                variant="destructive"
                onClick={() => deletingIncident && deleteMutation.mutate(deletingIncident.id)}
                loading={deleteMutation.isPending}
              >
                Delete Incident
              </Button>
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default IncidentManagement;
