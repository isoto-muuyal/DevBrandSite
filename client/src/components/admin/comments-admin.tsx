import { useEffect, useState } from "react";
import { Eye, EyeOff, Lock, Mail, Trash2 } from "lucide-react";
import { REPLY_MAX_LENGTH, type CommentUpdate, type VisitorComment } from "@shared/comments";
import { apiRequest, queryClient } from "@/lib/queryClient";

function statusOf(comment: VisitorComment): { label: string; className: string } {
  if (!comment.isPublic) return { label: "Private", className: "bg-gray-100 text-gray-700" };
  if (comment.hidden) return { label: "Hidden", className: "bg-amber-100 text-amber-800" };
  return { label: "Public", className: "bg-green-100 text-green-700" };
}

function CommentCard({
  comment,
  onChange,
  onDelete,
}: {
  comment: VisitorComment;
  onChange: (id: string, update: CommentUpdate) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [reply, setReply] = useState(comment.reply || "");
  const [busy, setBusy] = useState(false);
  const status = statusOf(comment);
  const replyChanged = reply.trim() !== (comment.reply || "");

  useEffect(() => setReply(comment.reply || ""), [comment.reply]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="rounded-lg border border-gray-300 p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-gray-500">
        <span className={`rounded px-1.5 py-0.5 font-medium ${status.className}`}>{status.label}</span>
        <span>{new Date(comment.createdAt).toLocaleString()}</span>
        {comment.email ? (
          <a className="inline-flex items-center gap-1 text-blue-600 hover:underline" href={`mailto:${comment.email}`}>
            <Mail className="h-3 w-3" /> {comment.email}
          </a>
        ) : (
          <span>Anonymous</span>
        )}
      </div>
      <p className="whitespace-pre-line break-words text-sm">{comment.message}</p>

      <div className="mt-3 space-y-2">
        <textarea
          className="w-full rounded border border-gray-300 px-2 py-1.5 text-sm"
          rows={2}
          maxLength={REPLY_MAX_LENGTH}
          placeholder={comment.isPublic ? "Public reply (optional)" : "Reply note (not shown, question is private)"}
          value={reply}
          onChange={(e) => setReply(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <button
            className="rounded bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            onClick={() => void run(() => onChange(comment.id, { reply: reply.trim() }))}
            disabled={busy || !replyChanged}
            type="button"
          >
            {reply.trim() ? "Save reply" : "Remove reply"}
          </button>
          {comment.isPublic ? (
            <button
              className="inline-flex items-center gap-1 rounded border border-gray-300 px-3 py-1.5 text-xs hover:bg-gray-100 disabled:opacity-50"
              onClick={() => void run(() => onChange(comment.id, { hidden: !comment.hidden }))}
              disabled={busy}
              type="button"
            >
              {comment.hidden ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              {comment.hidden ? "Show on site" : "Hide from site"}
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 px-1 text-xs text-gray-500">
              <Lock className="h-3 w-3" /> Visitor asked to keep this private
            </span>
          )}
          <button
            className="ml-auto inline-flex items-center gap-1 rounded border border-red-200 px-3 py-1.5 text-xs text-red-600 hover:bg-red-50 disabled:opacity-50"
            onClick={() => {
              if (window.confirm("Delete this comment permanently?")) {
                void run(() => onDelete(comment.id));
              }
            }}
            disabled={busy}
            type="button"
          >
            <Trash2 className="h-3 w-3" /> Delete
          </button>
        </div>
      </div>
    </li>
  );
}

export default function CommentsAdmin({ refreshKey }: { refreshKey: number }) {
  const [comments, setComments] = useState<VisitorComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const res = await fetch("/api/admin/comments", { credentials: "include" });
        if (!res.ok) throw new Error((await res.text()) || "Failed to load comments");
        const data = (await res.json()) as VisitorComment[];
        if (!cancelled) setComments(data);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Failed to load comments");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const onChange = async (id: string, update: CommentUpdate) => {
    setError("");
    try {
      const res = await apiRequest("PATCH", `/api/admin/comments/${id}`, update);
      const updated = (await res.json()) as VisitorComment;
      setComments((current) => current.map((comment) => (comment.id === id ? updated : comment)));
      void queryClient.invalidateQueries({ queryKey: ["/api/comments"] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update comment");
    }
  };

  const onDelete = async (id: string) => {
    setError("");
    try {
      await apiRequest("DELETE", `/api/admin/comments/${id}`);
      setComments((current) => current.filter((comment) => comment.id !== id));
      void queryClient.invalidateQueries({ queryKey: ["/api/comments"] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete comment");
    }
  };

  const publicCount = comments.filter((comment) => comment.isPublic && !comment.hidden).length;

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-xl font-semibold">Visitor comments</h2>
        <p className="text-xs text-gray-500">
          {comments.length} total · {publicCount} shown on site. Consented questions publish immediately; hide or delete
          anything you don&apos;t want public. Emails are never shown on the site.
        </p>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      {loading && comments.length === 0 ? (
        <p className="text-sm text-gray-500">Loading comments...</p>
      ) : comments.length === 0 ? (
        <p className="text-sm text-gray-500">No questions yet.</p>
      ) : (
        <ul className="space-y-3">
          {comments.map((comment) => (
            <CommentCard key={comment.id} comment={comment} onChange={onChange} onDelete={onDelete} />
          ))}
        </ul>
      )}
    </section>
  );
}
