# DormDrop architecture

DormDrop is a campus marketplace for Augustana College students. A seller lists an item, a buyer negotiates an offer, and both arrange pickup in chat. The buyer confirms receipt and can review the seller. Staff handle reports and account actions.

## Code map

- **Browser** — `frontend/src/` uses React, Vite and Tailwind. `main.jsx` mounts `App.jsx`, which defines routes and wraps the router in `auth/AuthProvider.jsx`. Start with `pages/<Feature>/<Feature>.jsx`, then follow imports into `components/`, `hooks/` and `api/`.
- **HTTP** — `api/client.js` sends Axios requests to `VITE_API_URL` (default `http://localhost:8080/api/v1`). It attaches the localStorage `token` as a Bearer JWT. AuthProvider tracks the session profile. ProtectedRoute and AdminProtectedRoute guard navigation. Spring Security and service checks enforce access.
- **Server** — Java 17 and Spring Boot in `backend/src/main/java/edu/augustana/csc305/project/`. Paths below are relative to this package. Follow `controller/` → `service/` → `repository/` or MongoTemplate. Check `dto/` for wire formats and `model/` for MongoDB documents. REST paths below omit `/api/v1`.

## Feature map

| UI and API module | Backend entry points |
| --- | --- |
| Login, Signup, VerifyEmail, ResetPassword | `/auth` → AuthController, AuthService, EmailService. Gmail SMTP sends verification and reset links. See `security/SecurityConfig.java` and JwtService. |
| Home, ItemDetails, ListItem, EditListing · marketplaceApi | `/home` → ListingController, ListingService, ListingVisibilityPolicy. Search, details, similar items, edits and visibility. ImageStorageService handles uploads. |
| SavedItems, Profile · profileApi | SavedListingController, FavoriteController, MyListingsController, RelistController. Check UserSettingsService, ProfilePictureService, UserBlockService and AccountDeletionService for account changes. |
| OfferDetails · offersApi | `/home/{listingId}/offers` and `/offers/{offerId}` → OfferController, OfferService, OfferNegotiation. |
| Messages · messagingApi | `/conversations` → ConversationController, ConversationService, MessageService. PickupProposalController handles proposals within a conversation. |
| Notifications · notificationsApi | `/me/notifications` → PrivateNotificationController, PrivateNotificationService. See useUnreadNotificationCount and useNotificationClient. |
| MyReports, StaffReports · reportsApi | ReportSubmissionService, StaffCaseService, ModerationDecisionService. ListingEvidenceService and DecisionEvidenceService handle snapshots. |
| Admin pages · adminUsersApi, adminStatisticsApi | AdminDirectoryService, TeamRoleService, AdminStatisticsService. MessageReportService and MessageReportReviewService handle chat reports. |

## Sale and delivery

1. **Offer** — OfferService checks listing availability, participants and whose turn it is. Decisions and counteroffers use separate endpoints under `/offers/{offerId}`. Acceptance conditionally changes the listing from `AVAILABLE` to `RESERVED`.
2. **Pickup** — PickupProposalService validates the place and future time. Only the recipient can accept or reject a pending proposal.
3. **Receipt** — TransactionCompletionService requires the buyer, an accepted offer and the latest pickup proposal accepted with its scheduled time reached. Posting to `/offers/{offerId}/transaction/confirm-receipt` marks the listing `SOLD` and records a CompletedTransaction. The same transaction route group serves status and reviews.

Use a MongoDB replica set or sharded cluster for transactional writes. When changing a transition, check conditional updates, conflict responses and notification events together.

## Live updates

Chat history, sending and read state use REST. `messagingApi.js` derives the STOMP WebSocket URL by appending `/ws` to the API base and switching to WS or WSS. Check `hooks/useMessageSocket.js` and `hooks/useNotificationClient.js` for subscriptions.

- `/user/queue/messages` delivers conversation events. `/topic/listings` signals that listings changed.
- `/user/queue/notifications` delivers private updates. For missed events, inspect the REST inbox and scheduled delivery paths. Offer events use NotificationOutboxEvent, NotificationInboxService and NotificationDeliveryWorker. Also check PrivateNotificationWorker and ModerationOutboxConsumer.

## Run and verify

- **Backend** — Java 17, Maven, MongoDB. See [setup](../README.md) for `backend/.env`. Run `mvn spring-boot:run` or `mvn test` in `backend/`. Health check at `/api/v1/healthCheck`.
- **Frontend** — Node 24. In `frontend/` run `npm ci` then `npm run dev` (port 5173). Check with `npm run lint`, `npm run build` and `npm test -- --project=chromium` (Playwright).
- **Deployment** — Render uses `backend/Dockerfile` with persistent storage at `/app/uploads`. Set `APP_FRONTEND_URL` and `APP_BACKEND_URL` to public origins. Build with `VITE_API_URL` including `/api/v1`. Serve `index.html` for SPA routes.

Read on demand [Offer API](../backend/docs/OFFER_API_CONTRACT.md) · [Decisions](offer-decisions.md) · [Counteroffers](offer-counteroffers.md) · [Similar listings](../backend/docs/SIMILAR_LISTINGS.md) · [Admin directory](../backend/docs/ADMIN_USER_DIRECTORY.md)
