# NimbusLab — Mini IaaS Console

## 1. Project Overview
- **Project Name:** NimbusLab
- **Student Name:** Chitransh Saxena
- **University Roll Number:** 2500320100412
- **Problem Chosen:** Problem 1 — NimbusLab (Mini IaaS Console)
- **Summary:** Multi-tenant mini IaaS console managing simulated hosts, VM lifecycles, migrations, and event-based billing.

*(All VMs, physical hosts, and INR bills are simulated as persistent database records. No real money is charged.)*

---

## 2. System Parameters

Every compulsory parameter lives in **one single configuration file**: [`backend/src/config/systemConfig.js`](backend/src/config/systemConfig.js). Changing a value there automatically updates the placement engine, billing calculator, host capacity sync, API responses, and frontend UI.

| Parameter | Value | Config Constant (`systemConfig.js`) |
| --- | --- | --- |
| Physical hosts | `4` (`host-01` to `host-04`) | `PHYSICAL_HOSTS` |
| Each host (physical) | `16` physical CPU cores, `32 GB` RAM | `PHYSICAL_CPU_CORES_PER_HOST`, `RAM_GB_PER_HOST` |
| CPU overcommit | `1.5` (`24` vCPU per host) | `CPU_OVERCOMMIT_RATIO`, `VCPU_PER_HOST` |
| RAM overcommit | `1.0` (`32 GB` per host — never overcommitted) | `RAM_OVERCOMMIT_RATIO`, `EFFECTIVE_RAM_GB_PER_HOST` |
| Default placement | `best-fit` (admin can switch to `first-fit`) | `DEFAULT_PLACEMENT_POLICY`, `PLACEMENT_POLICIES` |
| Billing rates | `₹3` per vCPU-hour and `₹0.50` per GB-hour of RAM | `BILLING_RATES` |
| OS image catalogue | `5` images (exceeds minimum of 4) | `OS_IMAGES` |

---

## 3. Technical Architecture

![NimbusLab Architecture Diagram](docs/architecture-diagram.svg)

*(PNG export for the submission form: `docs/architecture-diagram.png`)*

| Layer | Technology & Hosting | Service Model | Why Chosen |
| --- | --- | --- | --- |
| **Frontend (UI)** | React 18, Vite, Tailwind CSS, Recharts on **Vercel Hobby** | **PaaS** (Managed Static Edge Hosting) | Zero-cost global CDN, instant Git-driven builds, zero server maintenance, automatic HTTPS |
| **Backend (API)** | Node.js, Express.js, JWT, bcrypt on **Render Free Web Service** | **PaaS** | Runs a stateless REST API container straight from GitHub with free TLS and a built-in `/health` check |
| **Database** | MongoDB + Mongoose on **MongoDB Atlas M0** | **DBaaS / PaaS** | Free-forever 512 MB cloud database that persists hosts, VMs, settings, utilization snapshots, and the append-only `EventLog` across redeploys |
| **Object Storage** | Not required | N/A | All application state is structured JSON/documents |
| **Source Control** | **GitHub** (public repository) | **SaaS** | Commit history verification and automated Vercel/Render deployments |
| **Optional AI Sizing** | **Hugging Face Inference API** (card-free) with local deterministic fallback | **SaaS / API** | Converts plain-English lab requests into VM specs without requiring a paid key |

### Cloud Concepts Demonstrated
- **Virtualization & Hypervisor:** Simulated KVM hosts expose `24 vCPU` from `16` physical cores (`1.5×` overcommit) while strictly capping RAM at `32 GB`.
- **Resource Pooling:** Shared pool of 4 hosts dynamically allocated and reclaimed on VM lifecycle transitions.
- **Multi-Tenancy:** JWT + bcrypt authentication isolates each tenant's VMs, events, and billing statements (`403 Forbidden` on cross-tenant access).
- **Measured Service:** Strictly event-based billing parsed from `EventLog` Running intervals (`VM_CREATED`/`VM_STARTED` → `VM_STOPPED`/`VM_TERMINATED`).
- **On-Demand Self-Service & Elasticity:** Instant VM launch with exact capacity rejection messages, plus Bonus Auto-Scaling Groups, VM Consolidation (FFD bin packing), and Utilization Heatmap.
- **Stateless Design:** Nothing authoritative lives in server memory or local disk; every restart reconciles host utilization straight from MongoDB.

---

## 4. Proof of Zero Cost

| Service | Plan Used | Card Required? | Paid Plan Started? |
| --- | --- | --- | --- |
| Vercel | Hobby (Personal, Free) | No | No |
| Render | Free Web Service (750 hrs/month) | No | No |
| MongoDB Atlas | M0 Shared Cluster (512 MB, Free Forever) | No | No |
| GitHub | Free Public Repository | No | No |
| Hugging Face (optional) | Free Inference API Tier | No | No |

> **Zero-cost confirmation:** No credit or debit card was entered on any platform, and no paid or pay-as-you-go plan was started.

---

## 5. Scaling to 800 Users

If all **800 students** opened and used NimbusLab simultaneously:

1. **What fails first?**
   - **Render Free Web Service (single 0.1 vCPU / 512 MB RAM instance):** Cold-start latency (~30–60s if sleeping) followed by CPU/event-loop saturation and request queuing on bcrypt hashing and polling requests.
   - **MongoDB Atlas M0 connection & IOPS cap:** Concurrent bursts of `GET /api/hosts`, `GET /api/events`, and `syncHostAllocations()` `bulkWrite` calls will exhaust the M0 connection pool (max 500 concurrent connections) and slow queries.
   - **Simulated 4-host resource pool:** Physically capped at `96 vCPU` / `128 GB RAM` total, so new VM placements will quickly start returning `409 Conflict` rejections with exact reasons.
2. **How elasticity handles it:**
   - **Horizontal scaling (stateless API):** Because all state lives in MongoDB (no sticky sessions or in-memory caches), a load balancer can scale the Express backend from 1 to N instances automatically on CPU/latency metrics.
   - **Serverless / Edge caching:** The React frontend on Vercel scales automatically across the edge CDN. Adding a short-TTL cache (e.g., Redis) for `GET /api/config` and `GET /api/hosts` absorbs read spikes.
   - **Database scaling:** Upgrade MongoDB Atlas to a dedicated replica set with higher connection limits and read replicas, plus atomic MongoDB transactions/optimistic locking on VM placement to prevent race conditions.
   - **Async queue & backpressure:** Offload utilization snapshots and auto-scale evaluations to a background worker queue and replace 30-second client polling with WebSockets/SSE or exponential backoff.
   - **Rate limiting & cluster pooling:** Add per-tenant API rate limits and expand `PHYSICAL_HOSTS` in `systemConfig.js` (or dynamically provision real worker nodes).

---

## 6. Setup and API

### Project Structure
```text
NIMBULAB/
├── backend/
│   ├── src/
│   │   ├── config/
│   │   │   ├── db.js                  # MongoDB Atlas connection helper
│   │   │   └── systemConfig.js        # SINGLE source of truth for all system parameters
│   │   ├── middleware/
│   │   │   ├── auth.js                # JWT verification & RBAC middleware
│   │   │   └── errorHandler.js        # Consistent JSON error responses
│   │   ├── models/                    # Mongoose schemas (User, Host, VM, EventLog, etc.)
│   │   ├── routes/                    # Express REST API routers
│   │   ├── services/                  # Placement, billing, consolidation, sync, AI, seed
│   │   ├── scripts/seed.js            # Idempotent standalone DB seed script
│   │   ├── app.js                     # Express app wiring & /health endpoint
│   │   └── server.js                  # Startup entrypoint
│   ├── tests/core.test.js             # Automated unit tests (node --test)
│   ├── .env.example                   # Environment variable names only (no secrets)
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── components/                # Layout, Modals, Heatmap, StatCard, Badges
│   │   ├── context/AuthContext.jsx    # JWT auth + config provider
│   │   ├── lib/                       # API wrapper & formatting helpers
│   │   ├── pages/                     # Login, Overview, Hosts, VMs, Billing, AutoScale, Events, Tenants
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── .env.example
│   ├── vercel.json                    # SPA routing & security headers for Vercel
│   └── package.json
├── docs/
│   ├── architecture-diagram.svg
│   └── architecture-diagram.png
├── render.yaml                        # Render free-tier service blueprint
├── package.json                       # Convenience root scripts
└── README.md
```

### Run Locally

1. **Install dependencies:**
   ```bash
   npm run install:all
   ```
2. **Configure environment variables:**
   - Copy `backend/.env.example` → `backend/.env` and fill in your MongoDB Atlas `MONGODB_URI`, a strong `JWT_SECRET`, and optional demo seed passwords.
   - Copy `frontend/.env.example` → `frontend/.env` (default `VITE_API_URL=http://localhost:5000`).
3. **Run backend tests (no DB required):**
   ```bash
   npm test
   ```
4. **Start backend API (auto-seeds 4 hosts & settings idempotently):**
   ```bash
   npm run dev:backend
   ```
5. **Start frontend UI (in a second terminal):**
   ```bash
   npm run dev:frontend
   ```
6. **Verify health endpoint:**
   ```bash
   curl http://localhost:5000/health
   ```

### Environment Variable Names (from `.env.example`)

**Backend (`backend/.env.example`):**
- `PORT`, `NODE_ENV`
- `MONGODB_URI`
- `JWT_SECRET`, `JWT_EXPIRES_IN`
- `CLIENT_URL`
- `ROLL_NO`, `GIT_COMMIT`
- `DEMO_ADMIN_EMAIL`, `DEMO_ADMIN_PASSWORD`
- `DEMO_TENANT1_EMAIL`, `DEMO_TENANT1_PASSWORD`
- `DEMO_TENANT2_EMAIL`, `DEMO_TENANT2_PASSWORD`
- `HF_API_TOKEN`, `HF_MODEL` *(optional free AI bonus)*

**Frontend (`frontend/.env.example`):**
- `VITE_API_URL`

### Complete REST API Reference

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | Mandatory check: returns `{ roll_no, problem: 1, commit, status, database, timestamp }` |
| `GET` | `/api/config` | Public | Returns system parameters from `systemConfig.js` & OS images |
| `POST` | `/api/auth/register` | Public | Self-service tenant signup (bcrypt + JWT) |
| `POST` | `/api/auth/login` | Public | Authenticate admin or tenant |
| `GET` | `/api/auth/me` | JWT | Current authenticated user profile |
| `GET` | `/api/hosts` | JWT | All 4 hosts with physical, virtual, used, free capacity & watts |
| `GET` | `/api/hosts/utilization-history` | JWT | Time-series snapshots for utilization heatmap |
| `POST` | `/api/hosts/snapshot` | Admin | Capture live utilization snapshot in MongoDB |
| `PATCH` | `/api/hosts/:hostId/power` | Admin | Power on/off an empty host |
| `POST` | `/api/hosts/consolidate` | Admin | **Bonus:** Pack VMs onto fewest hosts, power off empty hosts, return energy saved |
| `GET` | `/api/settings` | JWT | Active placement policy (`best-fit` / `first-fit`) |
| `PATCH` | `/api/settings/placement` | Admin | Switch placement policy (`best-fit` ↔ `first-fit`) |
| `GET` | `/api/vms` | JWT | List VMs (isolated by tenant; admin sees all) |
| `GET` | `/api/vms/:id` | JWT | VM detail + event history (isolated) |
| `POST` | `/api/vms` | JWT | Create & place VM; rejects with exact reason (`409`) if no host fits |
| `PATCH` | `/api/vms/:id` | JWT | `{ action: "start" \| "stop" \| "terminate" \| "migrate", targetHostId?, autoMigrate? }` |
| `DELETE` | `/api/vms/:id` | JWT | Terminate VM permanently |
| `GET` | `/api/tenants` | Admin | Tenant directory with live VM counts & bills |
| `GET` | `/api/tenants/:id/bill` | JWT | Event-based invoice & Running interval audit (isolated) |
| `GET` | `/api/billing/summary` | Admin | Global revenue & per-tenant billing summary |
| `GET` | `/api/events` | JWT | Audit & lifecycle event log (isolated) |
| `GET` | `/api/autoscale` | JWT | **Bonus:** List auto-scaling groups |
| `POST` | `/api/autoscale` | JWT | **Bonus:** Create auto-scaling group from VM template |
| `POST` | `/api/autoscale/:id/evaluate` | JWT | **Bonus:** Evaluate avg CPU against threshold & scale out real VM |
| `DELETE` | `/api/autoscale/:id` | JWT | **Bonus:** Delete auto-scaling group |
| `POST` | `/api/ai/recommend` | JWT | **Optional Bonus:** Plain-English request → VM size & OS image |

---

## 7. Important Links

- **Live Deployed Frontend:** `<REPLACE_WITH_VERCEL_URL>`
- **Backend `/health` URL:** `<REPLACE_WITH_RENDER_URL>/health`
- **Public GitHub Repository:** `<REPLACE_WITH_PUBLIC_GITHUB_REPO_URL>`
- **Demo Video (2–3 min):** `<REPLACE_WITH_UNLISTED_YOUTUBE_OR_DRIVE_LINK>`
- **Architecture Diagram:** `docs/architecture-diagram.png` (and `docs/architecture-diagram.svg`)

---

## 8. Declaration

This project is my own individual work created for Cloud Hackathon 2026 (Problem 1 — NimbusLab). I understand every file and can explain the architecture, algorithms, and make live changes during the viva.

- **AI Tools Used:** `<STATE_EXACT_AI_TOOLS_USED_AND_FOR_WHAT_OR_NONE>`
=======
# ☁️ NimbusLab – Mini IaaS Cloud Console


## 📌 1. Project Overview

**NimbusLab** is a Mini Infrastructure-as-a-Service (IaaS) Cloud Console developed for **Cloud Hackathon 2026 – Problem 1**.

It simulates the core functionality of a cloud infrastructure management platform, allowing administrators and tenants to create and manage virtual machines, allocate resources, monitor physical hosts, perform VM migrations and calculate usage-based billing.

Unlike traditional cloud platforms, NimbusLab does not provision actual virtual machines. Instead, it provides a resource-aware simulation environment that demonstrates the fundamental concepts of cloud computing and infrastructure management.

### 🎯 Project Objectives

- Simulate a cloud infrastructure consisting of multiple physical hosts.
- Provide intelligent virtual machine placement.
- Manage VM lifecycle operations.
- Monitor CPU and RAM utilization.
- Implement tenant isolation and role-based access.
- Support live VM migration.
- Calculate resource-based billing.
- Maintain persistent application data using a cloud database.

### ✨ Key Highlights

| Feature             | Description                           |
| ------------------- | ------------------------------------- |
| 🖥️ Host Management | Manage 4 simulated physical hosts     |
| 💻 VM Management    | Create, start, stop and terminate VMs |
| ⚙️ Smart Placement  | Best-Fit and First-Fit algorithms     |
| 🔄 VM Migration     | Migrate VMs between eligible hosts    |
| 📊 Monitoring       | Track CPU and RAM utilization         |
| 👥 Tenant Isolation | Separate admin and tenant access      |
| 💰 Billing          | Automatic usage-based billing         |
| ☁️ Cloud Database   | Persistent MongoDB Atlas storage      |

---

## ⚙️ 2. System Parameters

NimbusLab follows the infrastructure specifications provided in the hackathon problem statement.

### 🏢 Physical Infrastructure

| Parameter                     | Configuration |
| ----------------------------- | ------------: |
| Number of Physical Hosts      |             4 |
| Physical CPU Cores per Host   |            16 |
| CPU Overcommit Ratio          |           1.5 |
| Virtual CPU Capacity per Host |       24 vCPU |
| RAM per Host                  |         32 GB |
| RAM Overcommit Ratio          |           1.0 |
| Total Physical CPU Cores      |            64 |
| Total Virtual CPU Capacity    |       96 vCPU |
| Total Physical RAM            |        128 GB |

### 💰 Billing Configuration

| Resource |      Billing Rate |
| -------- | ----------------: |
| CPU      |  ₹3 per vCPU-hour |
| RAM      | ₹0.50 per GB-hour |

Billing is calculated using actual VM running periods recorded through system events. Stopped VMs do not accumulate running-resource charges.

### 🧠 VM Placement Algorithms

**1. Best-Fit (Default)**

Selects the suitable host that leaves the least remaining available capacity after VM placement.

**2. First-Fit**

Selects the first host in the configured host order that has sufficient resources.

---

## 🏗️ 3. Technical Architecture

NimbusLab uses a three-layer architecture.

### 🔹 Frontend Layer

- React.js
- Vite
- Tailwind CSS
- Recharts
- Lucide Icons

### 🔹 Backend Layer

- Node.js
- Express.js
- REST APIs
- JWT Authentication
- Role-based authorization

### 🔹 Database Layer

- MongoDB Atlas
- Mongoose ODM
- Persistent storage for users, hosts, VMs, events and billing records.

### 🔄 Architecture Flow

```text
             👤 USER
                |
                ▼
       ┌─────────────────┐
       │  React Frontend │
       │   Vite + UI     │
       └────────┬────────┘
                |
                ▼
       ┌─────────────────┐
       │  Express.js API │
       │ Authentication  │
       │ Business Logic  │
       └────────┬────────┘
                |
       ┌────────┼───────────┐
       ▼        ▼           ▼
   VM Service  Host       Billing
               Service    Service
       |        |           |
       └────────┼───────────┘
                |
                ▼
       ┌─────────────────┐
       │  MongoDB Atlas  │
       │ Persistent Data │
       └─────────────────┘
```

---

## 🚀 4. Features and Functional Modules

### 👨‍💻 Admin Dashboard

The administrator has access to the complete simulated cloud infrastructure.

- View and manage all physical hosts.
- Monitor CPU and RAM capacity.
- View all tenants and their VMs.
- Create and manage virtual machines.
- Perform VM migration.
- Switch placement algorithms.
- Monitor resource utilization.
- View tenant billing information.

### 👥 Tenant Dashboard

Each tenant has access only to their own resources.

- View personal virtual machines.
- Create and manage permitted VMs.
- Start and stop VMs.
- View personal resource usage.
- View individual billing information.

### 💻 Virtual Machine Management

Each VM supports:

- VM name
- Tenant assignment
- vCPU allocation
- RAM allocation
- Operating system image selection
- Host assignment
- Lifecycle status

Supported lifecycle states:

- 🟢 Running
- 🟡 Stopped
- 🔴 Terminated

### 🔄 VM Migration

NimbusLab supports simulated live migration between physical hosts.

Migration checks:

- Target host availability.
- Available CPU capacity.
- Available RAM capacity.
- Resource allocation constraints.

Migration events are recorded for auditing.

### 📊 Resource Monitoring

The dashboard provides visibility into:

- Physical CPU capacity.
- Virtual CPU capacity.
- Allocated CPU resources.
- Available CPU resources.
- Total RAM.
- Used RAM.
- Free RAM.
- Host utilization.

### 💰 Automated Billing

Billing is calculated from VM running events.

**CPU Cost:**

`Allocated vCPU × Running Hours × ₹3`

**RAM Cost:**

`Allocated RAM (GB) × Running Hours × ₹0.50`

**Total Bill:**

`CPU Cost + RAM Cost`

Stopped periods are excluded from running-resource billing.

---

## 🛠️ 5. Technology Stack

| Layer               | Technology     |
| ------------------- | -------------- |
| Frontend            | React.js       |
| Build Tool          | Vite           |
| Styling             | Tailwind CSS   |
| Charts              | Recharts       |
| Icons               | Lucide React   |
| Backend             | Node.js        |
| API Framework       | Express.js     |
| Authentication      | JWT            |
| Password Security   | bcrypt         |
| Database            | MongoDB Atlas  |
| ODM                 | Mongoose       |
| Version Control     | Git and GitHub |
| Frontend Deployment | Vercel         |
| Backend Deployment  | Render         |

---

## 📁 6. Project Structure

```text
NIMBULAB/
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── services/
│   │   ├── hooks/
│   │   ├── assets/
│   │   └── ...
│   ├── package.json
│   └── ...
│
├── backend/
│   ├── src/
│   │   ├── config/
│   │   │   ├── db.js
│   │   │   └── systemConfig.js
│   │   │
│   │   ├── middleware/
│   │   │   ├── auth.js
│   │   │   └── errorHandler.js
│   │   │
│   │   ├── models/
│   │   │   ├── AutoScaleGroup.js
│   │   │   ├── EventLog.js
│   │   │   ├── Host.js
│   │   │   ├── SystemSetting.js
│   │   │   ├── User.js
│   │   │   ├── UtilizationSample.js
│   │   │   └── VM.js
│   │   │
│   │   ├── routes/
│   │   │   ├── authRoutes.js
│   │   │   ├── hostRoutes.js
│   │   │   ├── systemRoutes.js
│   │   │   ├── tenantRoutes.js
│   │   │   └── vmRoutes.js
│   │   │
│   │   ├── services/
│   │   │   ├── aiRecommendService.js
│   │   │   ├── billingService.js
│   │   │   ├── consolidationService.js
│   │   │   ├── hostSyncService.js
│   │   │   ├── placementService.js
│   │   │   └── seedService.js
│   │   │
│   │   ├── app.js
│   │   └── server.js
│   │
│   ├── tests/
│   │   └── core.test.js
│   │
│   ├── .env.example
│   └── package.json
│
└── README.md
```

---

## 🔌 7. REST API Documentation

NimbusLab exposes REST APIs for managing infrastructure resources.

| Method | Endpoint                | Purpose                          |
| ------ | ----------------------- | -------------------------------- |
| GET    | `/health`               | Health check                     |
| POST   | `/api/auth/login`       | User login                       |
| POST   | `/api/vms`              | Create virtual machine           |
| PATCH  | `/api/vms/:id`          | Update VM lifecycle or migration |
| GET    | `/api/hosts`            | Retrieve host information        |
| GET    | `/api/tenants/:id/bill` | Retrieve tenant billing          |

Additional system and authentication endpoints are implemented through the backend route modules.

### Health Endpoint

```http
GET /health
```

Expected response format:

```json
{
  "roll_no": "YOUR_ROLL_NUMBER",
  "problem": 1,
  "commit": "YOUR_COMMIT_HASH"
}
```

The deployed endpoint should return valid JSON with these required fields.

---

## 💻 8. Local Installation and Setup

### Prerequisites

Install the following:

- Node.js
- npm
- Git
- MongoDB Atlas account
- Visual Studio Code

### Step 1: Clone Repository

```bash
git clone YOUR_PUBLIC_GITHUB_REPOSITORY_URL
cd NIMBULAB
```

### Step 2: Install Frontend Dependencies

```bash
cd frontend
npm install
```

### Step 3: Configure Backend

Open another terminal:

```bash
cd backend
npm install
```

Create your environment file:

```bash
copy .env.example .env
```

Configure the following variables in `backend/.env`:

```env
PORT=5000
NODE_ENV=development

MONGODB_URI=YOUR_MONGODB_ATLAS_CONNECTION_STRING

JWT_SECRET=YOUR_SECURE_RANDOM_SECRET
JWT_EXPIRES_IN=7d

CLIENT_URL=http://localhost:5173,http://localhost:5174

ROLL_NO=YOUR_UNIVERSITY_ROLL_NUMBER
GIT_COMMIT=
```

Add your demo account credentials and optional AI settings as required by the application.

**Never commit your actual `.env` file or database credentials to GitHub.**

### Step 4: Start Backend

From the backend directory:

```bash
node src/server.js
```

Expected output:

```text
MongoDB connected successfully
NimbusLab cluster initialized
NimbusLab API running on port 5000
Health: http://localhost:5000/health
```

### Step 5: Start Frontend

From the frontend directory:

```bash
npm run dev
```

Open the local frontend URL displayed by Vite.

Usually:

```text
http://localhost:5173
```

---

## ☁️ 9. Cloud Deployment

NimbusLab is designed around free-tier cloud services.

| Layer           | Cloud Service    | Purpose                               |
| --------------- | ---------------- | ------------------------------------- |
| Frontend        | Vercel           | Hosting React application             |
| Backend         | Render           | Hosting Express API                   |
| Database        | MongoDB Atlas M0 | Persistent database                   |
| Version Control | GitHub           | Public source code                    |
| Object Storage  | Not required     | No external object storage dependency |

### Deployment Links

| Resource                 | URL                          |
| ------------------------ | ---------------------------- |
| 🌐 Live Frontend         | ADD_FRONTEND_URL             |
| ⚙️ Backend API           | ADD_BACKEND_URL              |
| ❤️ Health Check          | ADD_BACKEND_URL/health       |
| 💻 GitHub Repository     | ADD_GITHUB_REPOSITORY_URL    |
| 🎥 Demo Video            | ADD_DEMO_VIDEO_URL           |
| 🏗️ Architecture Diagram | ADD_ARCHITECTURE_DIAGRAM_URL |

---

## 💸 10. Proof of Zero Cost

NimbusLab uses free-tier cloud infrastructure for the hackathon demonstration.

| Service       | Plan                   |
| ------------- | ---------------------- |
| Vercel        | Free Hobby Tier        |
| Render        | Free Tier              |
| MongoDB Atlas | M0 Free Cluster        |
| GitHub        | Free Public Repository |

### Cost Optimization

- No actual cloud VM provisioning.
- No paid compute instances.
- No paid object storage requirement.
- MongoDB Atlas free database tier.
- Free frontend and backend hosting options.

**Note:** Free-tier quotas and availability depend on provider policies. This project is designed to operate without requiring paid cloud resources.

---

## 📈 11. Scaling to 800 Users

NimbusLab can be extended to support approximately 800 concurrent users through a scalable cloud architecture.

Potential improvements include:

1. Deploy multiple backend instances behind a load balancer.
2. Use stateless JWT authentication.
3. Add database indexing and optimized queries.
4. Introduce caching for frequently accessed host information.
5. Implement request rate limiting.
6. Use background workers for billing and utilization processing.
7. Monitor database connections and application performance.

The 800-user target is a proposed scaling architecture, not a claim of completed load testing.

---

## 🧪 12. Testing and Validation

The project includes a backend test directory.

Important testing scenarios:

- User authentication.
- VM creation and validation.
- Host resource allocation.
- CPU overcommit restrictions.
- RAM capacity restrictions.
- Best-Fit and First-Fit placement.
- VM lifecycle operations.
- Migration validation.
- Tenant isolation.
- Billing calculations.
- API health verification.

Run the configured backend tests using the test script in `backend/package.json`.

---

## 🔐 13. Security and Access Control

NimbusLab uses authentication and authorization mechanisms to protect infrastructure resources.

- JWT-based authentication.
- Password hashing.
- Role-based access control.
- Tenant-level resource isolation.
- Environment variables for sensitive configuration.
- Secure API error handling.
- CORS configuration.

Admin users can access the complete infrastructure, while tenants are restricted to their own resources.

---

## 🎥 14. Demo Video

A short demonstration video will showcase:

1. NimbusLab introduction.
2. Admin login.
3. Host dashboard and resource monitoring.
4. Virtual machine creation.
5. VM lifecycle management.
6. VM migration.
7. Tenant dashboard.
8. Billing calculation.

🎬 **Demo Video:** ADD_YOUTUBE_OR_GOOGLE_DRIVE_LINK

---

## 🏗️ 15. Architecture Diagram

The architecture diagram illustrates the interaction between the React frontend, Express backend, cloud database and infrastructure simulation services.

📌 **Architecture Diagram:** ADD_ARCHITECTURE_DIAGRAM_LINK

---

## 👨‍🎓 16. Project Information

| Detail                 | Information                     |
| ---------------------- | ------------------------------- |
| Project Name           | NimbusLab                       |
| Hackathon              | Cloud Hackathon 2026            |
| Problem Statement      | Problem 1 – Mini IaaS Console   |
| Project Type           | Cloud Infrastructure Simulation |
| Developer Name         | Chitransh Saxena                |
| University Roll Number | 2500320100412                   |

---

## 📜 17. Declaration

NimbusLab has been developed as an educational cloud infrastructure simulation project for Cloud Hackathon 2026.

The platform demonstrates Infrastructure-as-a-Service concepts, resource allocation, virtual machine management, tenant isolation, cloud monitoring and usage-based billing.

All virtual machines and physical hosts represented in the application are simulated. No actual cloud virtual machines are provisioned by the application.

The project is intended to demonstrate cloud architecture concepts using a cost-efficient and scalable software design.

---

NimbusLab – Simplifying Cloud Infrastructure Management

Built with ❤️ for Cloud Hackathon 2026 
⭐ If you find this project interesting, consider giving the repository a star
