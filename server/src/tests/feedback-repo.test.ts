import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { createSite, findSiteById } from "../models/sites";
import { createTables, executeQuery } from "../models/db";
import {
  createFeedback,
  createFeedbackSummarize,
  getFeedbackBody,
  updateFeedbackSummarize,
  deleteFeedback,
  findFeedbackById,
  updateFeedback,
} from "../models/feedback";

const insertTestUser = async () => {
  const userRes = await executeQuery(
    `INSERT INTO users (provider, provider_id, email, name)
     VALUES ('google', gen_random_uuid()::text, 'owner@google.com', 'Google Test')
     RETURNING user_id;`
  );
  return userRes.rows[0].user_id as string;
};

describe("Feedback Repository", () => {
  let userId: string;
  let siteId: string;
  let feedbackId: string;

  beforeAll(async () => {
    await createTables();
  });

  beforeEach(async () => {
    await executeQuery(
      "TRUNCATE feedback, sites, users RESTART IDENTITY CASCADE;"
    );
    userId = await insertTestUser();

    const newSite = await createSite({
      name: "Feedback Site",
      url: "https://feedback.dev",
      owner_id: userId,
      description: "For feedback tests",
    });
    siteId = newSite.site_id;
  });

  it("creates and retrieves feedback", async () => {
    const newFeedback = await createFeedback({
      author: "Svetlana",
      site_id: siteId,
      body: "Great site!",
    });
    feedbackId = newFeedback.feedback_id;

    const found = await findFeedbackById(feedbackId);
    expect(found?.author).toBe("Svetlana");
    expect(found?.body).toBe("Great site!");
  });

  it("updates feedback comment and visibility", async () => {
    const fb = await createFeedback({
      author: "Anna",
      site_id: siteId,
      body: "Not bad",
    });

    const updated = await updateFeedback({
      feedback_id: fb.feedback_id,
      comment: "Thanks for your opinion!",
      public: false,
    }, userId);

    expect(updated?.comment).toBe("Thanks for your opinion!");
    expect(updated?.public).toBe(false);
  });

  it("hides legacy summaries and checks that every verified source is still public", async () => {
    const source = await createFeedback({
      site_id: siteId,
      author: "Visitor",
      body: "Public source",
    });
    const details = { site_id: siteId, is_admin: false, owner_id: userId };

    await executeQuery(
      "INSERT INTO feedback_summary (site_id, summary) VALUES ($1, 'Legacy text')",
      [siteId]
    );
    expect((await findSiteById(siteId))?.summary).toBeNull();

    const generation = await createFeedbackSummarize(siteId, userId);
    expect(await getFeedbackBody(details)).toHaveLength(1);
    await updateFeedbackSummarize(
      { site_id: siteId, summary: "Source summary" },
      generation!.id,
      [source.feedback_id]
    );
    expect((await findSiteById(siteId))?.summary).toBe("Source summary");

    await updateFeedback({ feedback_id: source.feedback_id, comment: "", public: false }, userId);
    expect(await getFeedbackBody(details)).toEqual([]);
    expect((await findSiteById(siteId))?.summary).toBeNull();

    await updateFeedback({ feedback_id: source.feedback_id, comment: "", public: true }, userId);
    expect((await findSiteById(siteId))?.summary).toBe("Source summary");
    await deleteFeedback({ site_id: siteId, feedback_id: source.feedback_id }, userId);
    expect((await findSiteById(siteId))?.summary).toBeNull();
  });

  it("ignores an older AI response after a newer generation starts", async () => {
    const older = await createFeedbackSummarize(siteId, userId);
    const latest = await createFeedbackSummarize(siteId, userId);
    expect(await updateFeedbackSummarize(
      { site_id: siteId, summary: "Old response" },
      older!.id,
      []
    )).toBeNull();
    await updateFeedbackSummarize({ site_id: siteId, summary: "New response" }, latest!.id, []);
    expect((await findSiteById(siteId))?.summary).toBe("New response");
  });

  it("deletes feedback", async () => {
    const fb = await createFeedback({
      author: "User",
      site_id: siteId,
      body: "Delete me",
    });

    feedbackId = fb.feedback_id;
    const deleted = await deleteFeedback({
      feedback_id: fb.feedback_id,
      site_id: siteId,
    }, userId);
    expect(deleted?.body).toBe("Delete me");

    const found = await findFeedbackById(feedbackId);
    expect(found).toBeNull();
  });
});
