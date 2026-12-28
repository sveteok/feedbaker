## Feedback

| Method | Endpoint                 | Description                  | Auth Required   |
| :----- | :----------------------- | :--------------------------- | :-------------- |
| GET    | `/`                      | Get paginated feedback list  | Optional        |
| GET    | `/:feedback_id`          | Get feedback by ID           | no              |
| POST   | `/`                      | Create new feedback entry    | no              |
| PUT    | `/:feedback_id`          | Update (comment/public flag) | yes Owner/Admin |
| DELETE | `/:feedback_id`          | Delete feedback              | yes Owner/Admin |
| POST   | `/summarize`             | Start or check an AI summary | yes Owner/Admin |

##### `GET /api/feedback` Retrieve a paginated list of feedback entries for a given site.

Query parameters

| Name | Type | Required | Description |
| --- | --- | --- | --- |
| `site_id` | UUID | yes | Site ID |
| `limit` | integer | no | Default 10 |
| `offset` | integer | no | Default 0 |
| `searchText` | string | no | Filter feedback text |
| `include_access` | boolean | no | Include current site management permission |

With `include_access=true`, the paginated response includes the boolean field `canManage`, even for an empty page. It is true for the current site owner or an administrator. A response with `canManage: false` includes only public feedback. Requests that omit `include_access=true` omit the field.

Response (200 OK)

```
{
  "feedback": [
    {
      "feedback_id": "8b60c4b3-2d23-45ab-8a21-dcd76d23d7a0",
      "site_id": "9f1d5f2e-927a-4e31-b26a-19c5c1ad92f4",
      "author": "Jane Doe",
      "body": "I love the new design!",
      "public": true,
      "created_on": "2025-11-10T12:30:00Z",
      "updated_on": "2025-11-10T12:30:00Z"
    }
  ],
  "totalCount": 1,
  "canManage": false
}
```

##### `GET /api/feedback/:feedback_id` Fetch a specific feedback by its ID.

Request Body

| Name          | Type | Required |
| ------------- | ---- | -------- |
| `feedback_id` | UUID | yes      |

Response (200 OK)

```
{
  "feedback_id": "8b60c4b3-2d23-45ab-8a21-dcd76d23d7a0",
  "site_id": "9f1d5f2e-927a-4e31-b26a-19c5c1ad92f4",
  "author": "Jane Doe",
  "body": "Love the dark mode option!",
  "public": true,
  "created_on": "2025-11-10T12:30:00Z",
  "updated_on": "2025-11-10T12:31:00Z"
}
```

Error Responses

| Code | Example                                | Meaning                |
| ---- | -------------------------------------- | ---------------------- |
| 404  | `{ "error": "FeedbackNotFoundError" }` | Feedback doesn’t exist |

##### `POST /api/feedback` Create a new feedback entry. This endpoint is public — no authentication required.

Request Body

| Field     | Type   | Required | Description      |
| --------- | ------ | -------- | ---------------- |
| `site_id` | UUID   | yes      | Target site      |
| `author`  | String | yes      | Name of the user |
| `body`    | String | yes      | Feedback message |

Validation (via Zod):
author: 1–255 chars
body: 1–1000 chars

Example Request

```
{
  "site_id": "9f1d5f2e-927a-4e31-b26a-19c5c1ad92f4",
  "author": "John Doe",
  "body": "The feedback form was very intuitive!"
}
```

Response (201 Created)

```
{
  "feedback_id": "b132a872-4d2c-4d77-b6a0-d11ffb9ebae1",
  "site_id": "9f1d5f2e-927a-4e31-b26a-19c5c1ad92f4",
  "author": "John Doe",
  "body": "The feedback form was very intuitive!",
  "public": false,
  "created_on": "2025-11-10T10:22:00Z",
  "updated_on": "2025-11-10T10:22:00Z"
}
```

##### `PUT /api/feedback/:feedback_id` Update a feedback entry (comment and/or visibility).

Only the **site owner or admin** may update.

Path Parameters

| Name          | Type | Required |
| ------------- | ---- | -------- |
| `feedback_id` | UUID | yes      |

Request Body

| Field             | Type          | Required | Description              |
| ----------------- | ------------- | -------- | ------------------------ |
| `comment`         | String / null | no       | Owner reply visible wherever the feedback is visible   |
| `feedback_public` | Boolean       | yes      | Public visibility toggle |

Response (200 OK)

```
{
  "feedback_id": "b132a872-4d2c-4d77-b6a0-d11ffb9ebae1",
  "comment": "Thanks for the suggestion. We added a keyboard shortcut.",
  "public": true,
  "updated_on": "2025-11-10T12:40:00Z"
}
```

Error Responses

| Code | Example                                | Meaning            |
| ---- | -------------------------------------- | ------------------ |
| 403  | `{ "error": "ForbiddenError" }`        | Not owner/admin    |
| 404  | `{ "error": "FeedbackNotFoundError" }` | Feedback not found |

##### `DELETE /api/feedback/:feedback_id` Delete a feedback entry by ID.

Only **owner/admin** may delete.

Path Parameters

| Name          | Type | Required |
| ------------- | ---- | -------- |
| `feedback_id` | UUID | yes      |

Response (200 OK)

```
{
  "feedback_id": "8b60c4b3-2d23-45ab-8a21-dcd76d23d7a0",
  "site_id": "9f1d5f2e-927a-4e31-b26a-19c5c1ad92f4",
  "author": "Jane Doe",
  "body": "Love the dark mode option!",
  "public": true,
  "created_on": "2025-11-10T12:30:00Z",
  "updated_on": "2025-11-10T12:31:00Z"
}
```

Error Responses

| Code | Example                                | Meaning               |
| ---- | -------------------------------------- | --------------------- |
| 403  | `{ "error": "ForbiddenError" }`        | Unauthorized deletion |
| 404  | `{ "error": "FeedbackNotFoundError" }` | Feedback not found    |

`POST /api/feedback/summarize` Trigger or retrieve an **AI-generated summary** of feedback for a site.

If a summarization process is already in progress, it returns the existing status instead of starting a new one.

Send `site_id` in the request body and include the session cookie and CSRF header. The API checks whether the caller is the current site owner or an administrator.

The response contains the summary job ID, site ID, and start and update timestamps. The update timestamp is null when a job has just started. Read the finished summary from the site details endpoint.

The summarizer sends only public feedback to the AI provider. A generated summary is publicly available only while every recorded source entry still exists and is public.

Error Reference

| HTTP Code | Error                     | Cause                      |
| --------- | ------------------------- | -------------------------- |
| 400       | `ZodError`                | Validation failed          |
| 403       | `ForbiddenError`          | Unauthorized access        |
| 404       | `SiteNotFoundError`       | Site not found             |
| 429       | `Too many summarize requests. Try again later.` | Rate limit exceeded |
| 500       | `ServerError`             | Unexpected exception       |

### Example Workflow

User submits feedback via widget => POST /api/feedback
Owner views feedback => GET /api/feedback?site_id=...
Owner updates visibility/comment => PUT /api/feedback/:id
Owner deletes spam => DELETE /api/feedback/:id
Owner generates summary => POST /api/feedback/summarize
