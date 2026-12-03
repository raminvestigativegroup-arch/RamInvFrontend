import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/config/api";
import { ArrowLeft, MapPin, Calendar, Clock, Mail, ClipboardList, Maximize2, Trash2, Loader2, Download, Navigation } from "lucide-react";
import StateMessage from "@/components/common/StateMessage";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogBody } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { getCurrentUser } from "@/lib/currentUser";
import { getInitials, formatSubmitted } from "@/pages/PatrolReports";
import { downloadStampedPdf, formatGps } from "@/lib/patrolPhoto";

const PatrolReportDetail = () => {
  const { reportId } = useParams<{ reportId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [activeImage, setActiveImage] = useState<any | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{ type: "report" } | { type: "image"; id: string } | null>(null);

  // Only admins (delete_patrol) can remove reports/photos; managers have read-only access
  const user = getCurrentUser();
  const canDelete = user?.userType === "admin";

  const { data: report, isLoading, isError, error } = useQuery({
    queryKey: ["patrol-report", reportId],
    enabled: !!reportId,
    queryFn: async () => (await api.patrolReports.getById(reportId as string)).data?.data,
  });

  const deleteMutation = useMutation({
    mutationFn: async (target: { type: "report" } | { type: "image"; id: string }) => {
      if (target.type === "report") return api.patrolReports.delete(reportId as string);
      return api.patrolReports.deleteImage(reportId as string, target.id);
    },
    onSuccess: (_res, target) => {
      queryClient.invalidateQueries({ queryKey: ["patrol-reports"] });
      queryClient.invalidateQueries({ queryKey: ["patrol-report", reportId] });
      toast({ title: target.type === "report" ? "Report deleted" : "Photo deleted" });
      if (target.type === "report") navigate("/dashboard/patrol-reports");
      setConfirmDelete(null);
    },
    onError: (err: any) => {
      toast({
        title: "Delete failed",
        description: err?.response?.data?.message || err?.message || "Could not delete.",
        variant: "destructive",
      });
      setConfirmDelete(null);
    },
  });

  const handleDownload = async () => {
    if (!activeImage || !report) return;
    setIsDownloading(true);
    try {
      const when = formatSubmitted(report.submittedAt);
      const mode = await downloadStampedPdf(activeImage.url, {
        guardName: report.guard?.name || "N/A",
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

  const gpsText = report ? formatGps(report.latitude, report.longitude) : "N/A";
  const submitted = report ? formatSubmitted(report.submittedAt) : null;
  const guardName = report?.guard?.name || "Unknown Guard";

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
            <h1 className="module-page-title">Patrol Report Details</h1>
            <p className="text-xs text-muted-foreground mt-0.5">Photos and notes submitted by the guard.</p>
          </div>
        </div>
        {canDelete && report && (
          <Button variant="outline" size="sm" className="text-destructive gap-1.5" onClick={() => setConfirmDelete({ type: "report" })}>
            <Trash2 className="w-3.5 h-3.5" /> Delete Report
          </Button>
        )}
      </div>

      {isLoading && <StateMessage type="loading" message="Loading patrol report..." />}
      {isError && (
        <StateMessage
          type="error"
          title="Failed to load patrol report"
          message={(error as any)?.response?.data?.message || (error instanceof Error ? error.message : "Error connecting to the API.")}
        />
      )}

      {report && submitted && (
        <>
          <div className="bg-card border border-border rounded-xl p-5 shadow-xs grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            <div className="flex items-center gap-4 min-w-0">
              <Avatar className="w-14 h-14 border border-border shrink-0">
                <AvatarImage src={report.guard?.profilePhoto || undefined} alt={guardName} className="object-cover" />
                <AvatarFallback className="bg-primary/5 text-primary text-base font-bold flex items-center justify-center h-full w-full">
                  {getInitials(guardName)}
                </AvatarFallback>
              </Avatar>
              <div className="space-y-1 min-w-0">
                <h2 className="text-base font-bold text-foreground leading-snug truncate">{guardName}</h2>
                {report.guard?.email && (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground min-w-0">
                    <Mail className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{report.guard.email}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-1.5 text-sm min-w-0">
              <div className="flex items-center gap-2 font-semibold text-foreground">
                <MapPin className="w-4 h-4 text-primary shrink-0" />
                <span className="truncate">{report.site?.name || "-"}</span>
              </div>
              {report.site?.address && <p className="text-xs text-muted-foreground pl-6">{report.site.address}</p>}
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Navigation className="w-4 h-4 shrink-0" />
                <span>GPS: {gpsText}</span>
              </div>
            </div>

            <div className="space-y-1.5 text-sm">
              <div className="flex items-center gap-2 font-semibold text-foreground">
                <Calendar className="w-4 h-4 text-primary shrink-0" />
                <span>{submitted.date}</span>
              </div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Clock className="w-4 h-4 shrink-0" />
                <span>{submitted.time}</span>
              </div>
            </div>
          </div>

          <div className="bg-card border border-border rounded-xl p-5 shadow-xs space-y-2">
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-primary" /> Description
            </h3>
            {report.description ? (
              <p className="text-sm text-foreground whitespace-pre-wrap break-words">{report.description}</p>
            ) : (
              <p className="text-sm text-muted-foreground italic">The guard did not add a description.</p>
            )}
          </div>

          <div className="bg-card border border-border rounded-xl p-5 shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-foreground">Photos ({report.imageCount})</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
              {report.images.map((img: any) => (
                <div key={img.id} className="group relative aspect-[4/3] rounded-lg overflow-hidden border border-border bg-secondary/40">
                  <img src={img.url} alt="Patrol" className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105" loading="lazy" />
                  <div
                    onClick={() => setActiveImage(img)}
                    className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity cursor-pointer"
                  >
                    <div className="flex items-center gap-1 bg-white/95 text-slate-800 text-xs font-bold px-3 py-1.5 rounded-full shadow-md">
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span>Enlarge</span>
                    </div>
                  </div>
                  {canDelete && report.imageCount > 1 && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDelete({ type: "image", id: img.id });
                      }}
                      className="absolute top-1.5 right-1.5 p-1.5 rounded-full bg-white/95 text-destructive shadow-md opacity-0 group-hover:opacity-100 transition-opacity"
                      title="Delete photo"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      <Dialog open={!!activeImage} onOpenChange={(open) => { if (!open) setActiveImage(null); }}>
        {activeImage && report && (
          <DialogContent className="max-w-3xl bg-card border border-border/80 flex flex-col max-h-[90vh] p-0">
            <DialogHeader className="px-5 py-4 border-b border-border/80 flex flex-row items-center justify-between gap-3">
              <div className="min-w-0">
                <DialogTitle className="font-bold text-sm text-foreground">Patrol Photo</DialogTitle>
                <DialogDescription className="text-[11px] text-muted-foreground mt-0.5">
                  {report.site?.name} • {submitted?.date} at {submitted?.time}
                </DialogDescription>
              </div>
              <Button onClick={handleDownload} disabled={isDownloading} variant="outline" size="sm" className="h-8 text-xs gap-1.5 mr-8 shrink-0">
                {isDownloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">Download PDF</span>
              </Button>
            </DialogHeader>
            <DialogBody className="flex-1 bg-slate-950 overflow-hidden flex items-center justify-center p-2 min-h-0">
              <img src={activeImage.url} alt="Patrol enlarged" className="max-h-[70vh] max-w-full object-contain" />
            </DialogBody>
            <div className="bg-slate-50 dark:bg-slate-900 px-5 py-3 border-t border-border/80 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground shrink-0">
              <span className="font-medium text-foreground">{guardName}</span>
              <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{report.site?.name || "-"}</span>
              <span>GPS: {gpsText}</span>
            </div>
          </DialogContent>
        )}
      </Dialog>

      <AlertDialog open={!!confirmDelete} onOpenChange={(open) => { if (!open) setConfirmDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirmDelete?.type === "report" ? "Delete this patrol report?" : "Delete this photo?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmDelete?.type === "report"
                ? "The report and all of its photos will be permanently removed. This cannot be undone."
                : "The photo will be permanently removed. This cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleteMutation.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (confirmDelete) deleteMutation.mutate(confirmDelete);
              }}
            >
              {deleteMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default PatrolReportDetail;
