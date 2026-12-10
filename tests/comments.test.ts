import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  applyCommentUpdate,
  commentUpdateSchema,
  contactQuestionSchema,
  toPublicComments,
  type VisitorComment,
} from "../shared/comments";

describe("contactQuestionSchema", () => {
  test("anonymous question with defaults", () => {
    const parsed = contactQuestionSchema.parse({ message: "  How do you deploy?  " });
    assert.equal(parsed.message, "How do you deploy?");
    assert.equal(parsed.email, "");
    assert.equal(parsed.isPublic, true);
  });

  test("accepts a valid email, rejects invalid ones and empty questions", () => {
    assert.equal(contactQuestionSchema.parse({ message: "Hello there", email: "a@b.co" }).email, "a@b.co");
    assert.equal(contactQuestionSchema.safeParse({ message: "Hello there", email: "nope" }).success, false);
    assert.equal(contactQuestionSchema.safeParse({ message: "  " }).success, false);
    assert.equal(contactQuestionSchema.safeParse({ message: "x".repeat(2001) }).success, false);
  });

  test("keeps the honeypot value so the route can drop spam", () => {
    assert.equal(contactQuestionSchema.parse({ message: "Buy now!!", website: "spam.example" }).website, "spam.example");
  });
});

describe("toPublicComments", () => {
  const base = { hidden: false, isPublic: true };
  const comments: VisitorComment[] = [
    { ...base, id: "1", message: "old", createdAt: "2026-01-01T00:00:00.000Z", email: "secret@example.com" },
    { ...base, id: "2", message: "private", createdAt: "2026-01-02T00:00:00.000Z", isPublic: false },
    { ...base, id: "3", message: "hidden", createdAt: "2026-01-03T00:00:00.000Z", hidden: true },
    {
      ...base,
      id: "4",
      message: "new",
      createdAt: "2026-01-04T00:00:00.000Z",
      reply: "Thanks!",
      repliedAt: "2026-01-05T00:00:00.000Z",
    },
  ];

  test("only visible consented comments, newest first, without emails", () => {
    const result = toPublicComments(comments);
    assert.deepEqual(
      result.map((comment) => comment.id),
      ["4", "1"],
    );
    assert.ok(!JSON.stringify(result).includes("secret@example.com"));
    assert.deepEqual(result[0], {
      id: "4",
      message: "new",
      createdAt: "2026-01-04T00:00:00.000Z",
      reply: "Thanks!",
      repliedAt: "2026-01-05T00:00:00.000Z",
    });
  });

  test("respects the limit", () => {
    assert.equal(toPublicComments(comments, 1).length, 1);
  });
});

describe("comment updates", () => {
  const comment: VisitorComment = {
    id: "1",
    message: "Question",
    isPublic: true,
    hidden: false,
    createdAt: "2026-01-01T00:00:00.000Z",
  };
  const now = new Date("2026-02-01T00:00:00.000Z");

  test("reply sets repliedAt, empty reply removes it", () => {
    const replied = applyCommentUpdate(comment, { reply: "Answer" }, now);
    assert.equal(replied.reply, "Answer");
    assert.equal(replied.repliedAt, now.toISOString());
    const cleared = applyCommentUpdate(replied, { reply: "" }, now);
    assert.equal("reply" in cleared, false);
    assert.equal("repliedAt" in cleared, false);
  });

  test("hide toggle does not touch other fields", () => {
    assert.deepEqual(applyCommentUpdate(comment, { hidden: true }, now), { ...comment, hidden: true });
  });

  test("schema requires at least one field", () => {
    assert.equal(commentUpdateSchema.safeParse({}).success, false);
    assert.equal(commentUpdateSchema.safeParse({ hidden: true }).success, true);
  });
});
