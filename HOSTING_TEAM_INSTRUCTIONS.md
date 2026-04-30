# FlowInsights - Hosting Team Instructions

## Overview
Deploy this FlowInsights application to your server so we can link it from osflows.com's "Try Now" button.

---

## Quick Steps

### 1. Install Dependencies
```bash
npm install
npm install --prefix backend
```

### 2. Build Frontend
```bash
npm run build
```
This creates a `dist` folder with the production-ready frontend.

### 3. Configure Backend
Create `backend/.env` file with these variables:
```env
PORT=8080
JWT_SECRET=your-secure-random-string
FIREBASE_PROJECT_ID=your-firebase-project-id
FIREBASE_CLIENT_EMAIL=your-firebase-email@project.iam.gserviceaccount.com
FIREBASE_PRIVATE_KEY=-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----
GOOGLE_APPLICATION_CREDENTIALS=./flowinsights-firebase-key.json
OPENAI_API_KEY=sk-your-openai-key
OPENAI_MODEL=gpt-4o-mini
FRONTEND_ORIGIN=https://osflows.com
```

### 4. Deploy Backend
```bash
cd backend
node src/server.js
```

**For production, use PM2:**
```bash
pm2 start backend/src/server.js --name flowinsights-api
```

### 5. Deploy Frontend
Serve the `dist` folder with nginx, apache, or any static file server.

**Example nginx configuration:**
```nginx
server {
    listen 80;
    server_name app.osflows.com;  # or your domain

    # Serve frontend
    location / {
        root /path/to/flowinsights/dist;
        try_files $uri $uri/ /index.html;
    }

    # Proxy API requests to backend
    location /api {
        proxy_pass http://localhost:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

---

## After Deployment

### What You Need to Send Back:
1. The deployed URL (e.g., `https://app.osflows.com`)
2. Confirm backend API is working at: `https://app.osflows.com/api/health`

---

## For osflows.com Website Team

Once deployed, update the "Try Now" button on osflows.com:

```html
<a href="https://app.osflows.com" target="_blank">
    Try Now
</a>
```

Replace `https://app.osflows.com` with the actual deployed URL.

---

## Test Locally First

Before deploying, test everything works:

```bash
npm run dev:all
```

- Frontend: http://localhost:3000
- Backend: http://localhost:8080

---

## Files You Need

- ✅ Entire project folder
- ✅ Firebase service account JSON file (for `backend/` folder)
- ✅ All environment variables configured

---

## Questions?

Contact the development team if you need:
- Firebase credentials
- OpenAI API key
- Any other configuration help
