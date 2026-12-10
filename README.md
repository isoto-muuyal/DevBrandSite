# Israel Soto - Portfolio Website

A modern, responsive personal portfolio website showcasing projects, skills, and experience as a full stack developer. Built with React, TypeScript, and Node.js.

## 🚀 Features

- **Responsive Design**: Mobile-first approach with Tailwind CSS
- **Modern Tech Stack**: React 18, TypeScript, Express.js, and Vite
- **Professional Sections**:
  - Hero introduction with call-to-action
  - About section with skills and certifications
  - Featured projects showcase
  - Blog/Articles section
  - Contact form with resume download
- **Dark/Light Theme**: Automatic theme switching
- **Type Safety**: Full-stack TypeScript with shared schemas
- **Fast Development**: Hot module replacement with Vite

## 🛠️ Tech Stack

### Frontend
- **React 18** - Modern React with hooks
- **TypeScript** - Type safety throughout the application
- **Vite** - Fast build tool and development server
- **Tailwind CSS** - Utility-first CSS framework
- **shadcn/ui** - Modern UI component library
- **TanStack Query** - Server state management
- **React Hook Form** - Form handling with validation
- **Wouter** - Lightweight routing library

### Backend
- **Node.js** - JavaScript runtime
- **Express.js** - Web application framework
- **TypeScript** - Type-safe server development
- **Drizzle ORM** - Type-safe database toolkit
- **Zod** - Schema validation library

### Development Tools
- **ESBuild** - Fast bundler for server builds
- **PostCSS** - CSS processing with Tailwind
- **Lucide React** - Modern icon library

## 📋 Prerequisites

Before running this project locally, make sure you have the following installed:

- **Node.js** (version 18 or higher)
- **npm** or **yarn** package manager
- **Git** for version control

## 🚀 Getting Started

Follow these steps to run the portfolio website locally:

### 1. Clone the Repository

```bash
git clone <repository-url>
cd portfolio-website
```

### 2. Install Dependencies

```bash
npm install
```

This will install all the required dependencies for both frontend and backend.

### 3. Environment Setup

The project uses environment variables for configuration. Create a `.env` file in the root directory:

```bash
touch .env
```

Add the following variables (optional for local development):

```env
NODE_ENV=development
PORT=5000
DATABASE_URL=your_database_url_here
MAILERSEND_API_KEY=your_mailersend_api_key
FROM_EMAIL=your_verified_sender@domain.com
TO_EMAIL=where-to-receive-contact-messages@domain.com
FROM_NAME=Your Name or Company
ADMIN_USERNAME=admin
ADMIN_PASSWORD=change-me
# Optional: fixed salt for anonymized visitor IDs (otherwise generated into data/analytics_salt.txt)
ANALYTICS_SALT=
```

**Note**: For local development, the app uses in-memory storage by default, so a database connection is not required.
The contact form email delivery requires the MailerSend variables above.

### 4. Start the Development Server

```bash
npm run dev
```

This command will:
- Start the Express.js backend server on port 5000
- Start the Vite development server for the frontend
- Enable hot module replacement for instant updates
- Serve both frontend and backend on the same port

### 5. Access the Application

Open your web browser and navigate to:

```
http://localhost:5000
```

The portfolio website should now be running locally with all features available.

## 📁 Project Structure

```
portfolio-website/
├── client/                 # Frontend React application
│   ├── src/
│   │   ├── components/     # Reusable UI components
│   │   ├── pages/          # Page components
│   │   ├── hooks/          # Custom React hooks
│   │   ├── lib/            # Utility functions and configuration
│   │   ├── App.tsx         # Main application component
│   │   └── main.tsx        # Application entry point
│   └── index.html          # HTML template
├── server/                 # Backend Express application
│   ├── index.ts            # Server entry point
│   ├── routes.ts           # API route definitions
│   ├── storage.ts          # Data storage interface
│   └── vite.ts             # Vite middleware configuration
├── shared/                 # Shared TypeScript schemas
│   └── schema.ts           # Database and validation schemas
├── package.json            # Project dependencies and scripts
├── tailwind.config.ts      # Tailwind CSS configuration
├── vite.config.ts          # Vite build configuration
└── tsconfig.json           # TypeScript configuration
```

## 🔧 Available Scripts

- `npm run dev` - Start development server with hot reload
- `npm run build` - Build the application for production
- `npm run start` - Start the production server
- `npm run check` - Run TypeScript type checking
- `npm test` - Run unit tests (Node's built-in test runner via `tsx`, files in `tests/`)

## 📊 Development Features

### Hot Module Replacement
The development server supports hot module replacement, so changes to your code will be reflected immediately in the browser without losing application state.

### Type Safety
The project uses TypeScript throughout with shared schemas between frontend and backend, ensuring type safety across the entire application.

### Component Library
Built with shadcn/ui components for consistent, accessible, and customizable UI elements.

### API Integration
The frontend uses TanStack Query for efficient data fetching and caching with the Express.js backend.

## 📈 Analytics

Self-hosted, file-based, no third-party scripts. Code: `server/analytics.ts`, client tracker `client/src/components/visit-tracker.tsx`.

**What is collected** (one JSON line per event in `data/visit_details.log`):

| Event | Trigger | Fields |
|-------|---------|--------|
| `visit` | Every route change (except `/admin`) | page, timestamp, referrer (origin + path only), source, session ID |
| `interaction` | Clicks on links/buttons | target (`data-testid`), href; GitHub and demo links are classified automatically |
| `download` | `GET /api/resume/download` | `resume-download` |
| `contact` | Successful `POST /api/contact` | `contact-submit` |

**Privacy**
- Raw IPs are never stored. Visitors are identified by `visitorId = sha256(salt + ip)` truncated to 16 hex chars. The salt comes from `ANALYTICS_SALT` or is generated once into `data/analytics_salt.txt`. Keep that file with the data volume, because rotating it resets unique-visitor continuity.
- Sessions use a random UUID kept in `sessionStorage` (per tab, no cookies).
- Location is reduced to country (from CDN headers, if present). Referrer query strings are dropped.
- Log lines written before this change (with raw `ip` and city) are rewritten into the anonymized format the first time the server starts.

**Bots**: requests with an empty user agent or a known crawler/tool signature (Googlebot, bingbot, curl, headless browsers, AI crawlers, link-preview bots, and similar) are not recorded. The client also skips tracking when `navigator.webdriver` is set.

**Dashboard**: Admin, then the Analytics tab. Overview with 7/30/90-day ranges covers an activity-over-time chart, visitors, sessions, page views, top pages, top blog articles, traffic sources, resume downloads, GitHub/demo clicks, contact conversions, and recent visit paths (`GET /api/admin/analytics?days=7|30|90`). The raw event explorer (custom date filters, source table, event log, CSV export) is below it.

**Tracking a new link as GitHub/demo**: give it a `data-testid` containing `github`, or `live`/`demo`/`deployed` as a dash-separated token (for example `project-live-0`). Any link to `github.com` is counted as GitHub automatically.

**Tracking LinkedIn (and other) traffic**: the LinkedIn mobile app and many in-app browsers strip the referrer, so those visits show up as `direct`. Tag the links you share with `utm_source`, which always wins over the referrer:

- Profile / Featured link: `https://israelsoto.dev/?utm_source=linkedin`
- A specific post: `https://israelsoto.dev/blog/<slug>?utm_source=linkedin`
- The same works for other channels: `?utm_source=newsletter`, `?utm_source=x`, and so on.

## 💬 Contact & Visitor Comments

The contact form is a single question box. Visitors choose **Stay anonymous** or **Reply to my email**, plus a checkbox (on by default) to show the question publicly.

- Every question is saved to `comments.json` (`CONTENT_DATA_DIR`, or S3 `S3_PREFIX/site/comments.json`) and emailed through MailerSend. If the email fails, the question is still saved and shows up in admin.
- Consented questions appear immediately in the **Visitor comments** section at the bottom of the home page. Emails are never shown publicly.
- Admin, then the **Comments** tab: reply (shown publicly under the question), hide/show, or delete.
- Spam protection: hidden honeypot field, bot user-agent filter, and 5 submissions per client per hour (in memory, IPs not stored).
- The section can be reordered or hidden from the Front Page tab like any other section.

## 🖊️ Front Page Editor

Admin, then the **Front Page** tab:
- **Header images**: upload or replace the banner, profile photo, and side image. Drag the profile photo on a banner replica (or use the arrow keys or sliders) to set its position and size, and adjust the banner's vertical crop. Uploads use the same image store as blog images.
- Reorder or hide home page sections (hero, about, projects, blog, contact). Hidden sections also disappear from the nav menu.
- Edit every English/Spanish string side by side, with search. Edited fields are highlighted and can be reset to the default.
- Live preview renders the real section components with the draft. Click "Edit … text" on a section to jump to its fields.
- **Publish changes** saves to `site-content.json` (in `CONTENT_DATA_DIR`, or S3 under `S3_PREFIX/site/` when `BLOG_STORAGE_BACKEND=s3`).

Only changed strings are stored, as overrides on top of `client/src/locales/*.json`. Code-side locale edits keep working, and new keys show up automatically. Overrides for keys that no longer exist are dropped.

## 🎨 Customization

### Updating Personal Information
1. Edit the seed data in `server/storage.ts` to update projects, articles, and personal information
2. Modify the resume content in `server/routes.ts` for the downloadable resume
3. Update social media links and contact information in the respective components

### Styling and Theming
1. Modify colors and design tokens in `client/src/index.css`
2. Customize Tailwind configuration in `tailwind.config.ts`
3. Add or modify UI components in the `client/src/components/` directory

### Adding New Sections
1. Create new components in `client/src/components/`
2. Add corresponding API routes in `server/routes.ts` if needed
3. Update the storage interface in `server/storage.ts` for new data models

## 🚀 Deployment

### Docker Deployment

#### Prerequisites for Docker
- **Docker** (version 20.10 or higher)
- **Docker Compose** (version 2.0 or higher)

#### Quick Start with Docker
1. **Build and run with Docker Compose:**
   ```bash
   docker-compose up --build
   ```

2. **Or build and run manually:**
   ```bash
   # Build the Docker image
   docker build -t portfolio-website .
   
   # Run the container
   docker run -p 5000:5000 portfolio-website
   ```

3. **Access the application:**
   ```
   http://localhost:5000
   ```

#### Docker Features
- **Multi-stage build** for optimized image size
- **Non-root user** for enhanced security
- **Health checks** to monitor container status
- **Alpine Linux** base image for minimal footprint
- **Production-ready** configuration with proper environment variables

#### Docker Commands

**Build the image:**
```bash
docker build -t portfolio-website .
```

**Run in detached mode:**
```bash
docker run -d -p 5000:5000 --name portfolio portfolio-website
```

**View logs:**
```bash
docker logs portfolio
```

**Stop the container:**
```bash
docker stop portfolio
```

**Remove the container:**
```bash
docker rm portfolio
```

#### Environment Variables for Docker
You can pass environment variables to the Docker container:

```bash
docker run -p 5000:5000 \
  -e NODE_ENV=production \
  -e PORT=5000 \
  -e MAILERSEND_API_KEY=your_mailersend_api_key \
  -e FROM_EMAIL=your_verified_sender@domain.com \
  -e TO_EMAIL=where-to-receive-contact-messages@domain.com \
  -e FROM_NAME=Your Name or Company \
  -e ADMIN_USERNAME=admin \
  -e ADMIN_PASSWORD=change-me \
  -v "$(pwd)/data:/app/data" \
  portfolio-website
```

### Replit Deployment
This project is optimized for deployment on Replit:

1. The `Start application` workflow is pre-configured
2. All dependencies are properly listed in `package.json`
3. The server is configured to bind to `0.0.0.0` for accessibility

### Other Platforms
For deployment on other platforms:

1. Build the application: `npm run build`
2. Set environment variables for production
3. Configure your hosting platform to run: `npm start`
4. Ensure the server can bind to the correct host and port

## 🤝 Contributing

This is a personal portfolio project, but if you'd like to suggest improvements:

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Submit a pull request

## 📄 License

This project is for personal use. Feel free to use it as inspiration for your own portfolio website.

## 📞 Contact

- **Email**: israel.soto@example.com
- **LinkedIn**: [linkedin.com/in/israelsoto](https://linkedin.com/in/israelsoto)
- **GitHub**: [github.com/israelsoto](https://github.com/israelsoto)

---

Built with ❤️ using React, TypeScript, and modern web technologies.
