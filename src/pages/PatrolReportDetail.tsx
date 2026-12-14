import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/config/api";
import { LIST_QUERY_OPTIONS } from "@/config/queryCache";
import DateSelect from "@/components/common/DateSelect";
import { TooltipText } from "@/components/common/TooltipText";
import { Badge } from "@/components/ui/badge";
import { MoreVertical, Trash2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import ConfirmDeleteDialog from "@/components/common/ConfirmDeleteDialog";
import { canDeletePatrol } from "@/lib/currentUser";
import { ArrowLeft, MapPin, Calendar, Mail, ClipboardList, Maximize2, MessageSquare, Loader2, Download, Images } from "lucide-react";
import StateMessage from "@/components/common/StateMessage";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogBody } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { getInitials, formatSubmitted } from "@/pages/PatrolReports";
import { downloadStampedPdf, formatGps } from "@/lib/patrolPhoto";

const pad = (n: number) => String(n).padStart(2, "0");
const toDateStr = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const shiftDay = (dateStr: string, days: number) => {
  const [y, m, d] = dateStr.split("-").map(Number);
  return toDateStr(new Date(y, m - 1, d + days));
};
const formatDayHeading = (dateStr: string) => {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
};
const formatTimeWithSeconds = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

type DeleteTarget = { type: "report"; reportId: string } | { type: "image"; reportId: string; imageId: string };

const PatrolReportDetail = () => {
  const { reportId } = useParams<{ reportId: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const canDelete = canDeletePatrol();
  const [confirmDelete, setConfirmDelete] = useState<DeleteTarget | null>(null);
  const [selectedDate, setSelectedDate] = useState(toDateStr(new Date()));
  const [activeImage, setActiveImage] = useState<{ img: any; report: any } | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);

  // The report that was opened tells us which guard and which day to show
  const { data: anchor, isLoading: anchorLoading, isError: anchorError, error: anchorErr } = useQuery({
    queryKey: ["patrol-report", reportId],
    enabled: !!reportId,
    queryFn: async () => (await api.patrolReports.getById(reportId as string)).data?.data,
  });

  const guardId = anchor?.guardId;
  const guard = anchor?.guard;

  // Backend date filters are UTC days: fetch a +-1 day window, then keep the guard's local day
  const { data: dayReports = [], isLoading: dayLoading, isError: dayError, error: dayErr } = useQuery({
    ...LIST_QUERY_OPTIONS,
    queryKey: ["patrol-reports-day", guardId, selectedDate],
    enabled: !!guardId && !!selectedDate,
    queryFn: async () => {
      const response = await api.patrolReports.list({
        guardId,
        startDate: shiftDay(selectedDate, -1),
        endDate: shiftDay(selectedDate, 1),
        sortBy: "submittedAt",
        sortOrder: "asc",
        limit: 100,
      });
      const all: any[] = response.data?.data?.reports || [];
      return all
        .filter((r) => toDateStr(new Date(r.submittedAt)) === selectedDate)
        .sort((a, b) => new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime());
    },
  });

  // Days of the month shown in the date picker on which this guard submitted a patrol report (shown as dots).
  // Same list API, one request per visited month (cached), +-1 day window because the backend filters by UTC day.
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => new Date());
  useEffect(() => {
    if (selectedDate) setCalendarMonth(new Date(`${selectedDate}T00:00:00`));
  }, [selectedDate]);
  const monthKey = `${calendarMonth.getFullYear()}-${String(calendarMonth.getMonth() + 1).padStart(2, "0")}`;
  const { data: markedDates = [] } = useQuery({
    queryKey: ["patrol-reports-month", guardId, monthKey],
    enabled: !!guardId,
    queryFn: async () => {
      const lastDay = new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 0).getDate();
      const response = await api.patrolReports.list({
        guardId,
        startDate: shiftDay(`${monthKey}-01`, -1),
        endDate: shiftDay(`${monthKey}-${String(lastDay).padStart(2, "0")}`, 1),
        sortBy: "submittedAt",
        sortOrder: "asc",
        limit: 100,
      });
      const days = new Set<string>();
      ((response.data?.data?.reports || []) as any[]).forEach((r) => days.add(toDateStr(new Date(r.submittedAt))));
      return Array.from(days);
    },
  });

  const totalPhotos = dayReports.reduce((n: number, r: any) => n + (r.imageCount || 0), 0);
  const siteNames = Array.from(new Set(dayReports.map((r: any) => r.site?.name).filter(Boolean))) as string[];

  const deleteMutation = useMutation({
    mutationFn: async (target: DeleteTarget) =>
      target.type === "report"
        ? api.patrolReports.delete(target.reportId)
        : api.patrolReports.deleteImage(target.reportId, target.imageId),
    onSuccess: (_res, target) => {
      queryClient.invalidateQueries({ queryKey: ["patrol-reports"] });
      queryClient.invalidateQueries({ queryKey: ["patrol-reports-day"] });
      queryClient.invalidateQueries({ queryKey: ["patrol-reports-month"] });
      toast({
        title: target.type === "report" ? "Report deleted" : "Image deleted",
        description: target.type === "report" ? "The report and its images were deleted." : "The report and its other images are unchanged.",
      });
      setConfirmDelete(null);
      if (target.type === "report" && target.reportId === reportId) navigate("/dashboard/patrol-reports");
      else queryClient.invalidateQueries({ queryKey: ["patrol-report"] });
    },
    onError: (err: any) => {
      toast({ title: "Delete failed", description: err?.response?.data?.message || err?.message || "Could not delete.", variant: "destructive" });
    },
  });

  const handleDownload = async () => {
    if (!activeImage) return;
    const { img, report } = activeImage;
    setIsDownloading(true);
    try {
      const when = formatSubmitted(report.submittedAt);
      const mode = await downloadStampedPdf(img.url, {
        guardName: report.guard?.name || guard?.name || "N/A",
        siteName: report.site?.name || "N/A",
        dateTime: `${when.date} ${when.time}`,
        gps: formatGps(report.latitude, report.longitude),
      });
      toast({
        title: "PDF Downloaded",
        description: mode === "image" ? "Patrol photo PDF has been downloaded." : "Photo could not be embedded; details PDF downloaded.",
      });
    } catch (err) {
      console.error("PDF generation failed:", err);
      toast({ title: "Error", description: "Failed to generate PDF. Please try again.", variant: "destructive" });
    } finally {
      setIsDownloading(false);
    }
  };

  const guardName = guard?.name || "Unknown Guard";
  const isLoading = anchorLoading || (!!guardId && !!selectedDate && dayLoading);
  const isError = anchorError || dayError;
  const error = anchorErr || dayErr;
  const activeWhen = activeImage ? formatSubmitted(activeImage.report.submittedAt) : null;

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div className="module-page-header">
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={() => navigate("/dashboard/patrol-reports")}
            className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors focus:outline-none shrink-0"
            title="Back to patrol reports"
          >
            <ArrowLeft className="w-5 h-5 text-slate-500 hover:text-slate-700" />
          </button>
          <div className="min-w-0">
            <h1 className="module-page-title">Patrol Timeline & Photos</h1>
            <p className="text-xs text-muted-foreground mt-0.5">Review each patrol report, its location, time and uploaded photos.</p>
          </div>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 items-center justify-between p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="flex items-center gap-3 w-full sm:w-auto">
          <div className="flex items-center gap-1.5 shrink-0">
            <Calendar className="w-4 h-4 text-slate-400" />
            <span className="text-sm font-semibold text-foreground">Select Date:</span>
          </div>
          <DateSelect
            value={selectedDate}
            onChange={(val) => setSelectedDate(val || toDateStr(new Date()))}
            markedDates={markedDates}
            onMonthChange={setCalendarMonth}
            className="h-[38px] text-xs w-[150px] md:w-[180px]"
          />
        </div>
      </div>

      {guard && (
        <div className="bg-card border border-border rounded-xl p-5 shadow-xs flex items-center gap-4">
          <Avatar className="w-14 h-14 border border-border shrink-0">
            <AvatarImage src={guard.profilePhoto || undefined} alt={guardName} className="object-cover" />
            <AvatarFallback className="bg-primary/5 text-primary text-base font-bold flex items-center justify-center h-full w-full">
              {getInitials(guardName)}
            </AvatarFallback>
          </Avatar>
          <div className="space-y-1 min-w-0">
            <h2 className="text-base font-bold text-foreground leading-snug truncate">{guardName}</h2>
            {guard.email && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground min-w-0">
                <Mail className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{guard.email}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {isLoading && <StateMessage type="loading" message="Loading patrol timeline..." />}
      {isError && (
        <StateMessage
          type="error"
          title="Failed to load patrol reports"
          message={(error as any)?.response?.data?.message || (error instanceof Error ? error.message : "Error connecting to the API.")}
        />
      )}

      {!isLoading && !isError && selectedDate && dayReports.length === 0 && (
        <StateMessage
          type="empty"
          title="No Patrol Reports Found"
          message="This guard has not submitted any patrol report on the selected date."
          icon={ClipboardList}
        />
      )}

      {!isLoading && !isError && dayReports.length > 0 && (
        <div className="bg-card border border-border rounded-xl shadow-xs overflow-hidden">
          <div className="bg-slate-50 dark:bg-slate-900 px-5 py-4 border-b border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0">
                <Calendar className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-foreground">{formatDayHeading(selectedDate)}</h3>
                <div className="flex items-center gap-1 text-[11px] text-muted-foreground mt-0.5 min-w-0">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <TooltipText text={siteNames.join(", ")} className="truncate max-w-[220px] sm:max-w-md" />
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="success">{dayReports.length} {dayReports.length === 1 ? "Report" : "Reports"}</Badge>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-400 bg-secondary/80 px-2 py-1 rounded-md">
                <Images className="w-3.5 h-3.5" />
                <span>{totalPhotos} {totalPhotos === 1 ? "photo" : "photos"}</span>
              </span>
            </div>
          </div>

          <div className="p-5">
            <div className="space-y-6 relative pl-4 border-l border-border/80 ml-2">
              {dayReports.map((report: any, idx: number) => (
                <div key={report.id} className="relative">
                  <div className="absolute -left-[22px] top-1.5 w-3.5 h-3.5 rounded-full border-2 border-card bg-primary border-primary-hover" />
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-xs font-bold text-foreground">Patrol #{idx + 1}</span>
                      <span className="text-[10px] font-semibold text-muted-foreground bg-secondary/50 px-2 py-0.5 rounded">
                        {formatTimeWithSeconds(report.submittedAt)}
                      </span>
                      {siteNames.length > 1 && report.site?.name && (
                        <span className="text-[10px] text-muted-foreground">{report.site.name}</span>
                      )}
                      {canDelete && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button className="ml-auto p-1 rounded hover:bg-secondary text-muted-foreground" aria-label="Report actions">
                              <MoreVertical className="w-4 h-4" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-44">
                            <DropdownMenuItem
                              className="text-destructive focus:text-destructive"
                              onClick={() => setConfirmDelete({ type: "report", reportId: report.id })}
                            >
                              <Trash2 className="w-4 h-4 mr-2" /> Delete Report
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </div>

                    <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      <span>GPS: {formatGps(report.latitude, report.longitude)}</span>
                    </p>

                    {report.description && (
                      <div className="mt-1.5 max-w-sm rounded-lg border border-border bg-secondary/40 px-3 py-2">
                        <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1">
                          <MessageSquare className="w-3 h-3" />
                          Guard's note
                        </p>
                        <p className="mt-0.5 text-xs text-foreground break-words whitespace-pre-wrap">{report.description}</p>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 max-w-4xl pt-1">
                      {report.images.map((img: any) => (
                        <div key={img.id} className="group relative aspect-[4/3] rounded-lg overflow-hidden border border-border bg-secondary/40">
                          <img src={img.url} alt="Patrol" className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105" loading="lazy" />
                          <div
                            onClick={() => setActiveImage({ img, report })}
                            className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                          >
                            <div className="flex items-center gap-1 bg-white/95 text-slate-800 text-xs font-bold px-3 py-1.5 rounded-full shadow-md">
                              <Maximize2 className="w-3.5 h-3.5" />
                              <span>Enlarge Photo</span>
                            </div>
                          </div>
                          {canDelete && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDelete({ type: "image", reportId: report.id, imageId: img.id });
                              }}
                              className="absolute top-1.5 right-1.5 p-1.5 rounded-full bg-white/95 text-destructive shadow-md opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                              title="Delete image"
                              aria-label="Delete image"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <Dialog open={!!activeImage} onOpenChange={(open) => { if (!open) setActiveImage(null); }}>
        {activeImage && activeWhen && (
          <DialogContent className="max-w-3xl bg-card border border-border/80 flex flex-col max-h-[90vh] p-0">
            <DialogHeader className="px-5 py-4 border-b border-border/80 flex flex-row items-center justify-between gap-3">
              <div className="min-w-0">
                <DialogTitle className="font-bold text-sm text-foreground">Patrol Photo</DialogTitle>
                <DialogDescription className="text-[11px] text-muted-foreground mt-0.5">
                  {activeImage.report.site?.name} • {activeWhen.date} at {activeWhen.time}
                </DialogDescription>
              </div>
              <Button onClick={handleDownload} disabled={isDownloading} variant="outline" size="sm" className="h-8 text-xs gap-1.5 mr-8 shrink-0">
                {isDownloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">Download PDF</span>
              </Button>
            </DialogHeader>
            <DialogBody className="flex-1 bg-slate-950 overflow-hidden flex items-center justify-center p-2 min-h-0">
              <img src={activeImage.img.url} alt="Patrol enlarged" className="max-h-[70vh] max-w-full object-contain" />
            </DialogBody>
            <div className="bg-slate-50 dark:bg-slate-900 px-5 py-3 border-t border-border/80 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground shrink-0">
              <span className="font-medium text-foreground">{guardName}</span>
              <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{activeImage.report.site?.name || "-"}</span>
              <span>GPS: {formatGps(activeImage.report.latitude, activeImage.report.longitude)}</span>
            </div>
          </DialogContent>
        )}
      </Dialog>

      <ConfirmDeleteDialog
        open={!!confirmDelete}
        title={confirmDelete?.type === "report" ? "Delete Report?" : "Delete Image?"}
        description={
          confirmDelete?.type === "report"
            ? "Are you sure you want to delete this entire report? All associated images will also be deleted. This action cannot be undone."
            : "Are you sure you want to delete this image? The report and its other images will remain unchanged."
        }
        confirmLabel={confirmDelete?.type === "report" ? "Delete Report" : "Delete Image"}
        loading={deleteMutation.isPending}
        onConfirm={() => confirmDelete && deleteMutation.mutate(confirmDelete)}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
};

export default PatrolReportDetail;
