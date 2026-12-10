import { z } from "zod";

/**
 * Visitor questions from the contact form. They are emailed to the owner and, when
 * the visitor consents, published as "Visitor comments" right away. The owner can
 * hide, delete, or reply to them from the admin portal. Emails are never public.
 */

export const QUESTION_MAX_LENGTH = 2000;
export const REPLY_MAX_LENGTH = 2000;

export const contactQuestionSchema = z.object({
  message: z.string().trim().min(3).max(QUESTION_MAX_LENGTH),
  /** Empty string means anonymous. */
  email: z.union([z.literal(""), z.string().trim().email().max(200)]).default(""),
  isPublic: z.boolean().default(true),
  /** Honeypot: real users never fill this hidden field. */
  website: z.string().max(200).optional(),
  analyticsSessionId: z.string().max(64).optional(),
});

export type ContactQuestionInput = z.input<typeof contactQuestionSchema>;
export type ContactQuestion = z.output<typeof contactQuestionSchema>;

export type VisitorComment = {
  id: string;
  message: string;
  email?: string;
  isPublic: boolean;
  hidden: boolean;
  reply?: string;
  createdAt: string;
  repliedAt?: string;
};

export type PublicComment = Pick<VisitorComment, "id" | "message" | "reply" | "createdAt" | "repliedAt">;

export const commentUpdateSchema = z
  .object({
    hidden: z.boolean().optional(),
    reply: z.string().trim().max(REPLY_MAX_LENGTH).optional(),
  })
  .refine((value) => value.hidden !== undefined || value.reply !== undefined, "Nothing to update");

export type CommentUpdate = z.infer<typeof commentUpdateSchema>;

export const PUBLIC_COMMENTS_LIMIT = 50;

/** Visible, consented comments, newest first, with private fields removed. */
export function toPublicComments(comments: VisitorComment[], limit = PUBLIC_COMMENTS_LIMIT): PublicComment[] {
  return comments
    .filter((comment) => comment.isPublic && !comment.hidden)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit)
    .map(({ id, message, reply, createdAt, repliedAt }) => {
      const result: PublicComment = { id, message, createdAt };
      if (reply) {
        result.reply = reply;
        if (repliedAt) result.repliedAt = repliedAt;
      }
      return result;
    });
}

/** Apply an admin update; an empty reply removes it. */
export function applyCommentUpdate(comment: VisitorComment, update: CommentUpdate, now = new Date()): VisitorComment {
  const next: VisitorComment = { ...comment };
  if (update.hidden !== undefined) next.hidden = update.hidden;
  if (update.reply !== undefined) {
    if (update.reply) {
      next.reply = update.reply;
      next.repliedAt = now.toISOString();
    } else {
      delete next.reply;
      delete next.repliedAt;
    }
  }
  return next;
}
