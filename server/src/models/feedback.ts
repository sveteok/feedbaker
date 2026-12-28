import { currentSiteOwnerOrAdmin } from "./permissions";
import { executeQuery, QueryBuilder } from "./db";
import {
  FeedbackUpdateFormData,
  FeedbackAddFormData,
  FeedbackSearchQueryProps,
  FeedbackDeleteFormData,
  SummarizeFeedbackProps,
  FeedbackSummarizeUpdateData,
} from "../validations/feedback";
import {
  Feedback,
  FeedbackOwnerDetail,
  FeedbackSummarize,
  PaginatedFeedback,
} from "../types/feedback";

export const getFeedbackPaginated = async (
  data: FeedbackSearchQueryProps,
  includeAccess = false
): Promise<PaginatedFeedback> => {
  const { site_id, is_admin, search, limit = 10, offset = 0, owner_id } = data;

  const qb = new QueryBuilder();
  qb.query = `SELECT 
                  f.feedback_id, 
                  f.author,
                  f.body, 
                  f.created_on,
                  f.updated_on,
                  f.comment,
                  f.public,
                  f.site_id,
                  s.owner_id as site_owner_id,
                  COUNT(*) OVER() AS total_count
                FROM feedback f
                JOIN sites s ON s.site_id = f.site_id `;

  const conditions: string[] = [];
  if (site_id) {
    conditions.push(`f.site_id = ${qb.addParam(site_id)}`);
  }

  conditions.push(
    ` (f.public IS TRUE OR (s.owner_id = ${qb.addParam(owner_id)} OR ${qb.addParam(is_admin)})) `
  );

  conditions.push(
    `f.body ILIKE '%' || ${qb.addParam(search || "")}::text || '%'`
  );

  if (conditions.length > 0) {
    qb.query += ` WHERE ${conditions.join(" AND ")} `;
  }

  qb.query += `
    ORDER BY f.created_on DESC, f.feedback_id 
    LIMIT ${qb.addParam(limit)}::int OFFSET ${qb.addParam(offset)}::int
  `;

  if (includeAccess && site_id) {
    // Preserve the access result even if the requested page contains no feedback.
    qb.query = `SELECT page.*, access.can_manage
      FROM (SELECT EXISTS (
        SELECT 1 FROM sites
        WHERE site_id = ${qb.addParam(site_id)}::uuid
          AND (owner_id = ${qb.addParam(owner_id)}::uuid OR ${qb.addParam(is_admin ?? false)}::boolean)
      ) AS can_manage) access
      LEFT JOIN LATERAL (${qb.query}) page ON true
      ORDER BY page.created_on DESC, page.feedback_id`;
  }

  const result = await executeQuery(qb.query, qb.params);
  const feedback: Feedback[] = result.rows
    .filter((row) => row.feedback_id !== null)
    .map(({ can_manage: _access, ...row }) => row as Feedback);

  const totalCount =
    feedback.length > 0 ? Number(result.rows[0].total_count) : 0;

  return {
    feedback,
    totalCount,
    ...(includeAccess && site_id ? { canManage: result.rows[0].can_manage === true } : {}),
  };
};

export const findFeedbackById = async (
  feedback_id: string
): Promise<Feedback | null> => {
  const query = `SELECT 
                  feedback.feedback_id, 
                  feedback.site_id,
                  feedback.author,
                  feedback.body, 
                  feedback.created_on,
                  feedback.updated_on,
                  feedback.comment,
                  feedback.public,
                  sites.owner_id as site_owner_id,
                  sites.name as site_name,
                  sites.url as site_url
                  FROM feedback 
                  JOIN sites ON sites.site_id = feedback.site_id
                  WHERE feedback.feedback_id=$1::uuid`;
  const parameters = [feedback_id];
  const result = await executeQuery(query, parameters);

  if (result.rows.length === 0) return null;
  return result.rows[0] as Feedback;
};

export const findFeedbackOwnerId = async (
  feedback_id: string
): Promise<FeedbackOwnerDetail | null> => {
  const query = `SELECT 
                  sites.owner_id, feedback.feedback_id, feedback.site_id  
                  FROM feedback 
                  JOIN sites ON sites.site_id = feedback.site_id
                  WHERE feedback_id=$1::uuid`;
  const parameters = [feedback_id];
  const result = await executeQuery(query, parameters);

  return result.rows.length > 0
    ? (result.rows[0] as FeedbackOwnerDetail)
    : null;
};

export const createFeedback = async ({
  site_id,
  author,
  body,
}: FeedbackAddFormData): Promise<Feedback> => {
  const query = `INSERT INTO feedback (site_id, author, body) 
                VALUES ($1::uuid, $2::text, $3::text) 
                RETURNING *`;
  const parameters = [site_id, author, body];
  const result = await executeQuery(query, parameters);
  return result.rows[0] as Feedback;
};

export const updateFeedback = async (
  data: FeedbackUpdateFormData,
  actorId: string
): Promise<Feedback | null> => {
  const query = `UPDATE feedback SET comment=$1::text, updated_on=now(), public=$2::boolean
                  WHERE feedback_id=$3::uuid AND ${currentSiteOwnerOrAdmin("$4", "feedback.site_id")}
                  RETURNING *`;
  const result = await executeQuery(query, [data.comment, data.public, data.feedback_id, actorId]);
  return (result.rows[0] as Feedback | undefined) ?? null;
};

export const deleteFeedback = async ({
  feedback_id,
  site_id,
}: FeedbackDeleteFormData, actorId: string): Promise<Feedback | null> => {
  const query = `DELETE FROM feedback 
                    WHERE feedback_id=$1::uuid AND site_id=$2::uuid
                      AND ${currentSiteOwnerOrAdmin("$3", "feedback.site_id")}
                    RETURNING *`;
  const result = await executeQuery(query, [feedback_id, site_id, actorId]);

  return result.rows.length > 0 ? (result.rows[0] as Feedback) : null;
};

export const getFeedbackSummarizeInProgress = async (
  site_id: string
): Promise<FeedbackSummarize | null> => {
  const query = `SELECT id, site_id, started_on, updated_on
                  FROM feedback_summary
                  WHERE site_id = $1
                    AND started_on > now() - interval '4 minutes';`;

  const parameters = [site_id];
  const result = await executeQuery(query, parameters);

  return result.rows.length > 0 ? (result.rows[0] as FeedbackSummarize) : null;
};

export const getFeedbackBody = async (
  data: SummarizeFeedbackProps
): Promise<{ body: string; feedback_id: string; site_id: string }[]> => {
  const { site_id, is_admin, owner_id } = data;

  const qb = new QueryBuilder();
  qb.query = `SELECT 
                  f.body,
                  f.feedback_id,
                  s.site_id
                FROM feedback f
                JOIN sites s ON s.site_id = f.site_id `;

  const conditions: string[] = [];
  if (site_id) {
    conditions.push(`f.site_id = ${qb.addParam(site_id)}`);
  }

  conditions.push(` f.public IS TRUE  `);

  if (!is_admin && owner_id) {
    conditions.push(`s.owner_id = ${qb.addParam(owner_id)}`);
  }

  if (conditions.length > 0) {
    qb.query += ` WHERE ${conditions.join(" AND ")} ;`;
  }

  const result = await executeQuery(qb.query, qb.params);

  return result.rows as {
    body: string;
    feedback_id: string;
    site_id: string;
  }[];
};

export const createFeedbackSummarize = async (
  site_id: string,
  actorId: string
): Promise<FeedbackSummarize | null> => {
  const query = `INSERT INTO feedback_summary (site_id, started_on, public_source_ids)
                  SELECT $1::uuid, now(), ARRAY[]::uuid[]
                  WHERE ${currentSiteOwnerOrAdmin("$2", "$1::uuid")}
                  ON CONFLICT (site_id)
                    DO UPDATE SET id = gen_random_uuid(), started_on = now(),
                      summary = NULL, updated_on = NULL, error = NULL,
                      public_source_ids = ARRAY[]::uuid[]
                  RETURNING id, site_id, started_on, updated_on;`;
  const result = await executeQuery(query, [site_id, actorId]);
  return (result.rows[0] as FeedbackSummarize | undefined) ?? null;
};

export const updateFeedbackSummarize = async (
  { site_id, summary, error }: FeedbackSummarizeUpdateData,
  generationId: string,
  sourceIds: string[]
) => {
  const query = `UPDATE feedback_summary
                  SET summary = $1::text, error = $2::text, updated_on = now(),
                      public_source_ids = $5::uuid[]
                  WHERE site_id = $3::uuid AND id = $4::uuid
                  RETURNING id, site_id, summary, error, started_on, updated_on;`;
  const result = await executeQuery(query, [summary, error, site_id, generationId, sourceIds]);
  return (result.rows[0] as FeedbackSummarize | undefined) ?? null;
};
