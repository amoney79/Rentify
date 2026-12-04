# Rentify Backend API Contract

This document maps the current Rentify screens and flows to a REST API that can be implemented independently of the frontend. The browser app is currently static HTML/JavaScript with demo data; most screens do not call a backend yet.

## Conventions

- Base URL: `https://<api-host>/api/v1`
- Authentication: `Authorization: Bearer <accessToken>` on protected endpoints. Public listing reads and payment-provider webhooks are exceptions.
- JSON request/response bodies unless marked `multipart/form-data`.
- Use integer KES amounts (for example, `45000`), ISO-8601 UTC timestamps, and opaque string IDs.
- Paginated list responses: `{ "items": [], "nextCursor": null }`.
- Errors: `{ "code": "VALIDATION_ERROR", "message": "Readable explanation", "details": [] }`. Use appropriate HTTP status codes; never return a successful payment/booking response until it is actually confirmed.
- Roles: `TENANT`, `LANDLORD`, `AGENT`, `ADMIN`. Enforce role and ownership checks on the server.

## 1. Authentication and accounts

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `POST` | `/auth/register` | Public | Create tenant, landlord, or agent account. |
| `POST` | `/auth/login` | Public | Sign in and return access token plus user. |
| `POST` | `/auth/refresh` | Refresh cookie/token | Issue a new access token if refresh tokens are used. |
| `POST` | `/auth/logout` | User | Revoke refresh token/session. |
| `GET` | `/auth/me` | User | Return the signed-in user and verification/role state. |
| `PATCH` | `/users/me` | User | Update profile fields (name, phone, avatar). |
| `POST` | `/auth/password/forgot` | Public | Request a password-reset link/code (the UI link is currently a placeholder). |
| `POST` | `/auth/password/reset` | Public | Reset password using a single-use token/code. |
| `PATCH` | `/users/me/password` | User | Change password using current password and new password. |

`POST /auth/register` request:

```json
{
  "fullName": "Jane Doe",
  "email": "jane@example.com",
  "phone": "+254712345678",
  "password": "user-supplied-password",
  "role": "TENANT"
}
```

`POST /auth/login` response:

```json
{
  "accessToken": "<short-lived-token>",
  "user": {
    "id": "usr_123",
    "fullName": "Jane Doe",
    "email": "jane@example.com",
    "role": "TENANT",
    "accountStatus": "ACTIVE",
    "identityStatus": "NOT_SUBMITTED",
    "agentStatus": null,
    "avatarUrl": null
  }
}
```

Landlord/agent registration uses the same registration endpoint with `role: LANDLORD` or `AGENT`. Do not trust a role supplied by the browser to grant admin permissions or verification.

## 2. Property marketplace

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `GET` | `/properties` | Public | Browse/search/filter listings. |
| `GET` | `/properties/{propertyId}` | Public | Listing detail, images, amenities, agent/landlord summary and review summary. |
| `POST` | `/landlord/properties` | Verified landlord/agent | Create a listing. |
| `PATCH` | `/landlord/properties/{propertyId}` | Owner | Edit listing details or availability. |
| `DELETE` | `/landlord/properties/{propertyId}` | Owner/admin | Archive/remove a listing. |
| `POST` | `/uploads/property-images` | Verified landlord/agent | Upload listing image(s), multipart form field `files`. |
| `GET` | `/landlord/properties` | Landlord/agent | Their properties and unit-management data. |
| `PUT` | `/landlord/properties/{propertyId}/availability` | Owner | Set `AVAILABLE` or `OCCUPIED`. |
| `POST` | `/landlord/properties/{propertyId}/promotion` | Owner | Start a featured-listing promotion (payment may be required). |

Example browse query:

`GET /properties?q=Kilimani&county=Nairobi&minRent=20000&maxRent=80000&type=APARTMENT&bedrooms=2&amenities=POOL,GYM&sort=recent&limit=20&cursor=...`

Each property should expose at least: `id`, `title`, `description`, `monthlyRent`, `currency`, `county`, `location`, `type`, `bedrooms`, `bathrooms`, `areaSqFt`, `amenities`, `images`, `availability`, `featuredUntil`, `landlord/agent`, and `reviewSummary`.

Optional until the UI is connected to persistence:

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `GET` | `/users/me/favorites` | User | List saved properties. |
| `PUT` | `/users/me/favorites/{propertyId}` | User | Save a property (idempotent). |
| `DELETE` | `/users/me/favorites/{propertyId}` | User | Remove a saved property. |
| `GET` | `/properties/{propertyId}/reviews` | Public | Read property reviews. |
| `POST` | `/properties/{propertyId}/reviews` | User | Submit a review, subject to eligibility rules. |

## 3. Viewings and bookings

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `GET` | `/properties/{propertyId}/viewing-slots?from=...&to=...` | Public | Return available viewing dates/times. |
| `POST` | `/viewings` | User | Reserve a selected property/time and create a pending booking. |
| `GET` | `/viewings/me` | User | List the signed-in user's bookings. |
| `GET` | `/viewings/{viewingId}` | Participant/owner | Read booking and payment status. |
| `PATCH` | `/landlord/viewings/{viewingId}` | Property owner/agent | Accept, decline, or reschedule a request. |
| `POST` | `/landlord/viewings/{viewingId}/check-in` | Assigned agent/landlord | Record attendance; can trigger an eligible deposit refund. |
| `POST` | `/viewings/{viewingId}/cancel` | Participant | Cancel according to booking policy. |

`POST /viewings` request:

```json
{
  "propertyId": "prp_123",
  "scheduledAt": "2026-12-05T06:00:00Z"
}
```

The server must validate slot availability and calculate the viewing commitment amount from the authoritative monthly rent (the current UI calculates 10%, but the API must not trust a client-provided amount). Return `viewingId`, `status`, `scheduledAt`, and `amountDue`. Use a temporary slot hold or database transaction to prevent double bookings.

## 4. Payments and receipts

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `POST` | `/payments` | User | Start payment for a pending viewing (M-Pesa or hosted card checkout). |
| `GET` | `/payments/{paymentId}` | Payment owner | Read payment status and receipt reference. |
| `GET` | `/viewings/{viewingId}/receipt` | Booking participant | Fetch the confirmed booking/payment receipt. |
| `POST` | `/payments/{paymentId}/refund` | Admin/system | Issue an allowed refund; enforce refund policy. |
| `POST` | `/webhooks/payments/{provider}` | Provider signature | Receive and verify asynchronous provider callbacks. |

`POST /payments` request:

```json
{
  "viewingId": "vw_123",
  "method": "MPESA",
  "phoneNumber": "254712345678"
}
```

For M-Pesa, return `{ "paymentId": "pay_123", "status": "PENDING", "providerReference": "..." }`; process the signed provider callback and expose final states `PENDING`, `COMPLETED`, `FAILED`, or `CANCELLED`. The UI can poll `GET /payments/{paymentId}` while waiting. Use idempotency keys to prevent duplicate charges. For cards, return a provider-hosted checkout URL/token; never accept or store raw PAN/CVV in this API. Only mark a viewing confirmed after verified payment success.

The current frontend calls `POST /api/payments/pay` with `{amount, phoneNumber}` and polls `/api/payments/status/{reference}`. Prefer the booking-linked API above; if keeping the current client unchanged temporarily, implement those two legacy routes as adapters and still compute/validate the amount server-side.

## 5. Landlord/agent identity verification (KYC)

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `POST` | `/kyc/identity` | User | Submit ID number and front/back ID images as multipart fields `documentNumber`, `frontImage`, `backImage`. |
| `POST` | `/kyc/identity/{verificationId}/liveness` | User | Submit liveness capture or a provider session result. |
| `GET` | `/kyc/identity/{verificationId}` | Owner/admin | Read review status and next action. |
| `GET` | `/users/me/verification` | User | Read identity and landlord/agent verification state. |

Return a `verificationId` from the identity upload. Statuses should include `PENDING`, `IN_REVIEW`, `VERIFIED`, and `REJECTED`, with a safe user-facing reason when rejected. Store sensitive identity material privately, restrict access to authorized reviewers, and never return document numbers or image URLs in ordinary user/profile responses.

The current upload script targets `/api/kyc/identity`; normalize its API base URL before connecting it. The liveness screen is visual-only right now and needs browser capture/provider integration before the liveness endpoint can be exercised.

## 6. Chat and real-time messaging

Recommended REST endpoints:

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `GET` | `/conversations?search=...&unreadOnly=false&participantRole=...&cursor=...` | User | Sidebar list, participant, property context, last message, unread count. |
| `POST` | `/conversations` | User | Start/find a conversation for a property and participant. |
| `GET` | `/conversations/{conversationId}` | Participant | Read conversation header/context. |
| `GET` | `/conversations/{conversationId}/messages?before=...&limit=50` | Participant | Load messages in chronological order. |
| `POST` | `/conversations/{conversationId}/messages` | Participant | Send text or attachment message. |
| `POST` | `/conversations/{conversationId}/read` | Participant | Mark messages through a message ID as read. |
| `POST` | `/uploads/chat-attachments` | User | Upload image/PDF as multipart field `file`; returns an attachment ID and safe URL. |
| `POST` | `/conversations/{conversationId}/typing` | Participant | Optional typing indicator (prefer transient WebSocket event). |

Send-message request:

```json
{
  "type": "TEXT",
  "content": "Is the unit available this weekend?",
  "attachmentId": null,
  "clientMessageId": "client-generated-uuid"
}
```

Support message types `TEXT`, `IMAGE`, and `DOCUMENT`. A message response should include `id`, `conversationId`, `senderId`, `type`, `content`, optional attachment metadata, `createdAt`, and delivery/read state. Validate conversation membership and attachment ownership server-side.

Recommended real-time contract (the page already loads SockJS and STOMP libraries):

- SockJS handshake: `GET /ws` (authenticated).
- Client subscribes to `/user/queue/conversations` for conversation/message/read updates and `/topic/conversations/{conversationId}` for active-thread events.
- Client publishes to `/app/conversations/{conversationId}/typing` for typing events.
- On send, use the REST `POST .../messages` endpoint as the durable operation; broadcast the saved message to participants over WebSocket. REST polling can be a temporary fallback.
- Update online state and unread counts from authenticated server events, not client-supplied identities.

If retaining the current `partnerId`-based browser flow, `POST /conversations` should resolve (or create) the conversation for `{ "participantId": "...", "propertyId": "..." }`; never accept a sender ID from the message body.

## 7. Landlord dashboard

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `GET` | `/landlord/dashboard` | Landlord/agent | Summary counts: total/vacant/featured units and pending viewings. |
| `GET` | `/landlord/viewings?status=PENDING&cursor=...` | Landlord/agent | Viewing requests for owned/managed properties. |
| `GET` | `/landlord/properties` | Landlord/agent | Owned/managed listings and their metrics. |
| `POST` | `/landlord/properties` | Verified landlord/agent | Publish a property; include image IDs returned by upload. |
| `PATCH` | `/landlord/properties/{propertyId}` | Owner | Change listing details/status. |
| `POST` | `/landlord/properties/{propertyId}/promotion` | Owner | Purchase homepage priority for selected days. |

Publishing a unit and buying promotion are separate operations unless the backend intentionally supports an atomic checkout. Do not mark a paid promotion active until payment is confirmed.

## 8. Admin and verification review

All routes below require `ADMIN`; validate authorization on every request.

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/admin/dashboard` | Pending role/KYC counts, verified users, and restricted accounts. |
| `GET` | `/admin/verifications?status=PENDING&type=IDENTITY|PARTNER` | Queue of identity and landlord/agent applications. |
| `GET` | `/admin/verifications/{verificationId}` | Review verification metadata/documents through short-lived, access-controlled URLs. |
| `POST` | `/admin/verifications/{verificationId}/decision` | Approve/reject with `{ "decision": "APPROVE|REJECT", "reason": "..." }`. |
| `GET` | `/admin/users?q=...&role=...&status=...&cursor=...` | Search and filter users. |
| `PATCH` | `/admin/users/{userId}` | Change role or active/revoked access, with audit logging. |
| `POST` | `/admin/users/{userId}/badge` | Grant/revoke a verified badge, with audit logging. |

## 9. Integration notes for this repository

- Existing auth calls already expect `/api/auth/login`, `/api/auth/register`, and `/api/auth/me`. The landlord login/register script calls the same routes but uses a different token storage key; standardize both clients on one auth helper/token key.
- The payment page currently only submits M-Pesa. Its card form is UI-only and explicitly reports that card payments are unavailable.
- Scheduling currently stores selections in `localStorage`; it does not reserve a real slot or create a booking. Connect slot availability and booking creation before checkout.
- Marketplace and landlord/admin dashboards currently render hard-coded/demo data. Replace those data sources with the corresponding endpoints above.
- `chat-service.js` calls a global `RentifyAPI` that is not defined in this repository and queries IDs such as `chat-messages-container`/`chat-message-input`, while `chat.html` uses `messages-container`/`message-input`. The current chat page also does not initialize its included STOMP client. Wire a chat API client to the REST/WebSocket contract above and align the selectors before expecting chat to work.
- `success.html` includes `rentify-api.js`, but that file is not present in the repository. Receipts and confirmation screens should load the confirmed booking/payment from the API rather than generate fallback transaction IDs or trust query-string amounts.
- Endpoints for automated lease creation, recurring rent collection, and regional rollouts are roadmap items, not currently required by the implemented screens.
