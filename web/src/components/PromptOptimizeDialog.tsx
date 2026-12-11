import { useEffect, useState } from "react";
import { Loader2, Send, Sparkles, Wand2, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api";

export interface OptimizePromptResult {
  optimized_prompt: string;
  clarifying_questions: string[];
  rationale: string;
  model_used: string;
  est_tokens_before: number;
  est_tokens_after: number;
}

interface PromptOptimizeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  apiKey: string;
  draft: string;
  targetModel: string;
  attachedLabels: string[];
  onApply: (optimized: string) => void;
  onConfirmSend: (optimized: string) => void;
}

export function PromptOptimizeDialog({
  open,
  onOpenChange,
  apiKey,
  draft,
  targetModel,
  attachedLabels,
  onApply,
  onConfirmSend,
}: PromptOptimizeDialogProps) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<OptimizePromptResult | null>(null);
  const [editedPrompt, setEditedPrompt] = useState("");
  const [answers, setAnswers] = useState<Record<number, string>>({});

  async function runOptimize(userAnswers?: Array<{ question: string; answer: string }>) {
    if (!apiKey || !draft.trim()) return;
    setLoading(true);
    try {
      const res = await apiFetch<OptimizePromptResult>("/api/chat/optimize-prompt", apiKey, {
        method: "POST",
        body: JSON.stringify({
          draft,
          target_model: targetModel,
          attached_labels: attachedLabels,
          user_answers: userAnswers ?? [],
        }),
      });
      setResult(res);
      setEditedPrompt(res.optimized_prompt);
      setAnswers({});
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!open || !apiKey || !draft.trim()) return;
    let active = true;
    void (async () => {
      setLoading(true);
      try {
        const res = await apiFetch<OptimizePromptResult>("/api/chat/optimize-prompt", apiKey, {
          method: "POST",
          body: JSON.stringify({
            draft,
            target_model: targetModel,
            attached_labels: attachedLabels,
            user_answers: [],
          }),
        });
        if (!active) return;
        setResult(res);
        setEditedPrompt(res.optimized_prompt);
        setAnswers({});
      } catch (err) {
        if (active) toast.error((err as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [open, apiKey, draft, targetModel, attachedLabels]);

  function handleRefine() {
    if (!result) return;
    const filled = result.clarifying_questions
      .map((q, idx) => ({ question: q, answer: (answers[idx] || "").trim() }))
      .filter((item) => item.answer.length > 0);
    if (filled.length === 0) {
      toast.info("Answer at least one question or edit the prompt directly.");
      return;
    }
    void runOptimize(filled);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        aria-label="Optimize prompt review"
        className="top-12 max-h-[86vh] max-w-2xl overflow-y-auto p-0"
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Wand2 className="h-4 w-4 text-emerald-500" />
              <h2 className="text-base font-semibold tracking-tight">Optimize Prompt</h2>
              <Badge variant="success" className="gap-1 font-mono text-[10px]">
                <Sparkles className="h-3 w-3" /> $0 Free Model
              </Badge>
              {result && (
                <Badge variant="outline" className="font-mono text-[10px]">
                  {result.model_used}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Review, edit, or clarify before sending to{" "}
              <span className="font-mono text-foreground">{targetModel}</span>.
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close prompt optimizer"
            onClick={() => onOpenChange(false)}
            className="h-8 w-8"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="space-y-4 p-5 text-xs">
          {loading && !result ? (
            <div className="flex items-center justify-center gap-2 py-10 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
              Optimizing your draft with a $0 free model...
            </div>
          ) : (
            <>
              {result && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
                  <span className="text-muted-foreground">
                    {result.rationale || "Structured for clarity and minimal token waste."}
                  </span>
                  <Badge variant="secondary" className="font-mono text-[10px]">
                    ~{result.est_tokens_before} → ~{result.est_tokens_after} tokens
                  </Badge>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    Optimized Prompt (Editable)
                  </span>
                  {loading && (
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                      <Loader2 className="h-3 w-3 animate-spin" /> Refining...
                    </span>
                  )}
                </div>
                <Textarea
                  value={editedPrompt}
                  onChange={(e) => setEditedPrompt(e.target.value)}
                  rows={6}
                  className="font-mono text-xs leading-relaxed"
                />
              </div>

              {result && result.clarifying_questions.length > 0 && (
                <div className="space-y-2.5 rounded-lg border border-border p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                      Optional Clarifications
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={loading}
                      onClick={handleRefine}
                    >
                      Refine with Answers
                    </Button>
                  </div>
                  <div className="space-y-2">
                    {result.clarifying_questions.map((q, idx) => (
                      <div key={q} className="space-y-1">
                        <div className="text-[11px] font-medium">{q}</div>
                        <Input
                          value={answers[idx] || ""}
                          onChange={(e) =>
                            setAnswers((prev) => ({ ...prev, [idx]: e.target.value }))
                          }
                          placeholder="Optional answer or constraint..."
                          className="h-8 text-xs"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-lg border border-border/60 bg-muted/20 p-2.5">
                <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  Original Draft
                </div>
                <p className="line-clamp-3 whitespace-pre-wrap font-mono text-[11px] text-muted-foreground">
                  {draft}
                </p>
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/20 px-5 py-3">
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={loading || !editedPrompt.trim()}
              onClick={() => {
                onApply(editedPrompt);
                onOpenChange(false);
              }}
            >
              Apply to Composer
            </Button>
            <Button
              size="sm"
              disabled={loading || !editedPrompt.trim()}
              onClick={() => {
                onOpenChange(false);
                onConfirmSend(editedPrompt);
              }}
            >
              <Send className="h-3.5 w-3.5" />
              Confirm &amp; Send
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
