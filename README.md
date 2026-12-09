<img src="frontend/src/assets/Logo.png" alt="DormDrop logo" width="140" />

# DormDrop

DormDrop is a marketplace for Augustana College students. Verify your `@augustana.edu` email to join. Buy or sell items on campus. You can also trade or give items away. Arrange the exchange in the app and meet in person.

## Screenshots

![DormDrop marketplace with campus banner, filters, and listings](docs/screenshots/01-marketplace.png)

<details>
<summary>More screenshots</summary>

![Search and filters](docs/screenshots/02-search-and-filters.png)
![Listing details](docs/screenshots/03-item-details.png)
![Messages with an earlier version of the pickup screen](docs/screenshots/04-messages-ui-preview.png)

</details>

## Features

- Search and filter listings. Save items or share a listing link.
- Post listings with photos. Edit them, mark items as sold, or relist them.
- Message a seller in real time. Make or counter an offer. Propose a pickup time and place on campus.
- For an accepted offer, confirm receipt after the agreed pickup time. Handle payment directly with the other student.
- Read seller reviews or update your own profile. Reset your password by email.
- Block another user or report a listing or message. Staff review reports. Admins manage accounts and view marketplace stats.

## How it runs

- [`frontend/`](frontend/) uses React, Vite, and Tailwind CSS.
- [`backend/`](backend/) uses Java 17, Spring Boot, and MongoDB. The REST API serves chat history. STOMP over WebSocket delivers new messages and notifications.
- Spring Security checks JSON Web Tokens (JWTs) on protected requests. Gmail SMTP sends verification and password reset emails. The backend stores uploads on disk.

## Run locally

Install Java 17, Maven, and Node.js 24. Use a MongoDB replica set or sharded cluster for offers, pickup proposals, and moderation.

1. Create `backend/.env` with the settings below. Replace the sample values. Generate the JWT secret with `openssl rand -base64 32`. Keep credentials out of Git.

   ```dotenv
   MONGODB_URI=mongodb://localhost:27017/?replicaSet=rs0
   JWT_SECRET=replace-with-generated-key
   MAIL_USERNAME=your-account@gmail.com
   MAIL_PASSWORD=your-gmail-app-password
   ```

2. Start the backend from the repository root.

   ```sh
   cd backend
   mvn spring-boot:run
   ```

   Check the [API health endpoint](http://localhost:8080/api/v1/healthCheck).

3. Open a second terminal at the repository root. Start the frontend.

   ```sh
   cd frontend
   npm ci
   npm run dev -- --port 5173 --strictPort
   ```

4. Open [DormDrop](http://localhost:5173).

For first-time admin setup, see the [backend guide](backend/README.md#environment-variables).

## Deployment and tests

The [backend Dockerfile](backend/Dockerfile) supports Render. Mount persistent storage at `/app/uploads` to keep uploaded images.

Set `APP_FRONTEND_URL` to the public frontend URL. Set `APP_BACKEND_URL` to the public backend URL without `/api/v1`. For the frontend build, set `VITE_API_URL` to the public backend URL with `/api/v1`. Serve `index.html` for frontend routes.

GitHub Actions runs Maven tests and Playwright tests. Run `mvn test` from `backend/`. From `frontend/`, run `npm run lint` or `npm run build`. To run the browser tests, install Chromium with `npx playwright install chromium`. Then run `npm test -- --project=chromium`.

## Team

Four students built DormDrop for CSC 305 at Augustana College. Girishya Fiat Bruno worked on the React UI and real-time messaging and maintained the repository. [Contributors](https://github.com/fiatbruno/dormdrop/graphs/contributors) · [Contributing guide](CONTRIBUTING.md)
