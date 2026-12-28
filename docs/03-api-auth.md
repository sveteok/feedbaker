# API Reference - Auth

## Base Path

`/api/auth`

**CORS**: restrictedCors
**Auth**: Varies by endpoint — some public, some require authentication

These routes handle Google authentication, profile access, logout, and CSRF token generation.

Endpoints Overview

| Method | Endpoint           | Description                        | Auth Required | Access Level |
| :----- | :----------------- | :--------------------------------- | :------------ | :----------- |
| `POST` | `/api/auth/google`    | Authenticate user via Google OAuth | no            | Public       |
| `GET`  | `/api/profile`        | Get authenticated user info        | yes           | Owner/Admin  |
| `POST` | `/api/profile/logout` | Log out user and clear cookie      | yes           | Owner/Admin  |
| `GET`  | `/api/profile/csrf`   | Generate CSRF token                | no            | Public       |

##### `POST /api/auth/google` Verifies Google OAuth credential, creates or fetches the user, sets JWT in HTTP-only cookie.

Auth: None (public)
CORS: restrictedCors

Request Body

| Field        | Type     | Required | Description                         |
| ------------ | -------- | -------- | ----------------------------------- |
| `credential` | `string` | yes      | Google ID token from Google One Tap |

Example Request

```
POST /api/auth/google
Content-Type: application/json

{
  "credential": "<GOOGLE_ID_TOKEN>"
}
```

Example Response

```
{
  "message": "Authenticated",
  "userPayload": {
    "user_id": "cd2d6b3b-8bcd-4d7f-8a5d-6de8cdd66f7d",
    "name": "John Doe",
    "email": "john@example.com",
    "picture": "https://lh3.googleusercontent.com/john123",
    "is_admin": false
  }
}
```

Response Codes

| Code               | Description                                            |
| ------------------ | ------------------------------------------------------ |
| `200 OK`           | Successful authentication; JWT set in HTTP-only cookie |
| `401 Unauthorized` | Invalid Google token                                   |

##### `GET /api/profile` Returns the authenticated user’s info.

Authentication requires an active account. The profile returns the current database role and a required `exp` field containing the JWT expiration in Unix seconds.
CORS: restrictedCors

Example Request

```
GET /api/profile
Cookie: ID_TOKEN_COOKIE=<JWT>
```

Example Response

```
{
  "user_id": "cd2d6b3b-8bcd-4d7f-8a5d-6de8cdd66f7d",
  "name": "John Doe",
  "email": "john@example.com",
  "picture": "https://lh3.googleusercontent.com/john123",
  "is_admin": false,
  "exp": 1893456000
}
```

Response Codes

| Code               | Description                      |
| ------------------ | -------------------------------- |
| `200 OK`           | Authenticated user info returned |
| `401 Unauthorized` | The session is missing, invalid, expired, or belongs to a deleted account |
| `503 Service Unavailable` | The server could not verify current permissions. The client can retry. |

##### `POST /api/profile/logout` Logs out the user by clearing the HTTP-only JWT cookie.

Auth: authenticateOwnerOrAdmin
CORS: restrictedCors

Example Request

```
POST /api/profile/logout
Cookie: ID_TOKEN_COOKIE=<JWT>
X-CSRF-Token: <XSRF-TOKEN>
```

Example Response

```
{
  "success": true
}
```

Response Codes

| Code               | Description             |
| ------------------ | ----------------------- |
| `200 OK`           | Successfully logged out           |
| `401 Unauthorized` | User not authenticated            |
| `403 Forbidden`    | Missing or invalid CSRF token     |

##### `GET /api/profile/csrf` Generates a CSRF token and sets it in a secure cookie (XSRF-TOKEN).

Auth: None (public)
CORS: restrictedCors

Example Request

```
GET /api/profile/csrf
```

Example Response

```
{
  "csrfToken": "b5d1f2e6a7c8d9e0f123456789abcdef1234567890abcdef1234567890abcdef"
}
```

Response Codes

| Code     | Description                       |
| -------- | --------------------------------- |
| `200 OK` | CSRF token generated successfully |

## Notes

POST `/api/auth/google` issues a JWT token in an **HTTP-only cookie**.
Authenticated mutation routes require the `X-CSRF-Token` header to match the `XSRF-TOKEN` cookie.
The profile endpoint requires a valid JWT cookie and an existing account. Logout clears the cookie and checks CSRF when a session cookie is present.
JWT expiration: 10 hours.
New accounts receive administrator permissions only when `ADMIN_USER` is configured and matches a Google-verified email. Reauthentication preserves roles stored in PostgreSQL. If the bootstrap administrator account is deleted, signing in again with that verified email intentionally creates a new administrator account while the setting is present.

Subsequent requests observe committed permission changes using the same JWT. A read already in progress may finish using the account permissions loaded for that request. Sensitive writes recheck permissions and lock the relevant account and ownership rows while the database applies the write. A write that obtains those locks first may finish before a concurrent revocation or transfer commits.

The PostgreSQL certificate verification setting is tracked separately. Review the database provider's certificate requirements before enabling certificate verification (`security(db): enforce PostgreSQL TLS certificate verification`).
