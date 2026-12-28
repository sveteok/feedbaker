export type Feedback = {
  feedback_id: string;
  site_id: string;
  site_owner_id?: string;
  author: string;
  body: string;
  public?: boolean;
  created_on?: string;
  updated_on: string;
  comment?: string;
};

export type FeedbackOwnerDetail = {
  feedback_id: string;
  site_id: string;
  owner_id: string;
};

export interface PaginatedFeedback {
  feedback: Feedback[];
  totalCount: number;
  canManage?: boolean;
}

export type FeedbackSummarize = {
  id: string;
  site_id: string;
  summary?: string | null;
  error?: string | null;
  started_on?: Date;
  updated_on?: Date;
};

export type FeedbackSummarizeResult = {
  site_id: string;
  summary?: string | null;
  error?: string | null;
};
