# ⚡ AI Task Processing Platform (MERN + Python + Redis + K8s + Argo CD)

Production-ready distributed AI task processing platform built with **Node.js/Express**, **React (Vite)**, **Python Worker**, **Redis Queue**, **MongoDB**, **Docker**, **Kubernetes**, **Argo CD**, and **GitHub Actions CI/CD**.

---

## 📁 Repository Structure

```
ai-task-platform/
├── backend/                  # Node.js + Express API Service (Auth & Task Enqueue)
│   ├── middleware/           # JWT Auth middleware
│   ├── models/               # MongoDB Mongoose models (User, Task)
│   ├── routes/               # Express API routes (/api/auth, /api/tasks)
│   ├── utils/                # ioredis queue producer
│   ├── Dockerfile            # Multi-stage, non-root Node.js Dockerfile
│   └── server.js             # Main server entrypoint
│
├── worker/                   # Python Background Worker Service
│   ├── requirements.txt      # Python dependencies (redis, pymongo)
│   ├── worker.py             # Blocking queue listener & task executor
│   └── Dockerfile            # Multi-stage, non-root Python Dockerfile
│
├── frontend/                 # React + Vite Glassmorphic Dashboard
│   ├── src/                  # React components & styling
│   ├── nginx.conf            # Production Nginx reverse proxy configuration
│   └── Dockerfile            # Multi-stage Nginx build Dockerfile
│
├── k8s/                      # Kubernetes Manifests & GitOps Specs
│   ├── namespace.yaml        # K8s Namespace
│   ├── configmap.yaml        # Shared environment ConfigMap
│   ├── secret.yaml           # Secrets (MongoDB URI, JWT secret)
│   ├── mongo-deployment.yaml # MongoDB deployment & service
│   ├── redis-deployment.yaml # Redis deployment & service
│   ├── backend-deployment.yaml# Express API deployment & service
│   ├── worker-deployment.yaml # Python Worker deployment (scaled replicas)
│   ├── frontend-deployment.yaml# React Nginx frontend deployment
│   ├── ingress.yaml          # Ingress routing rules
│   └── argocd-app.yaml       # Argo CD GitOps Application manifest
│
├── .github/workflows/        # CI/CD Pipeline
│   └── ci-cd.yml             # Lint, Docker build & push, GitOps trigger
│
├── docker-compose.yml        # Unified local multi-container composition
├── ARCHITECTURE.md           # Detailed Architecture & System Design Document
└── README.md                 # Setup & Usage Guide
```

---

## 🚀 Quick Start (Local Development with Docker Compose)

### 1. Prerequisites
- [Docker](https://www.docker.com/) & Docker Compose installed.

### 2. Run Entire Platform
Clone the repository and run:

```bash
docker-compose up --build
```

This will launch 5 containers:
- **MongoDB**: `http://localhost:27017`
- **Redis Queue**: `http://localhost:6379`
- **Backend Express API**: `http://localhost:5000`
- **Python Background Worker**: Listening for jobs on Redis
- **Frontend Dashboard**: `http://localhost:8080`

### 3. Access Dashboard
Open your browser to: **`http://localhost:8080`**

1. **Register** a new account (e.g. `alex@example.com` / `password123`).
2. **Login** to enter the task dashboard.
3. **Queue an AI Task**:
   - Title: `Process User Biography`
   - Operation: `Uppercase Text` / `Reverse String` / `Count Words`
   - Payload: `Hello world, welcome to asynchronous job processing!`
4. **Watch Live Status**: Watch status transition in real-time (`pending` ➔ `running` ➔ `success`).
5. **View Logs & Results**: Click **Logs & Result** to see timestamped worker execution logs!

---

## ⚙️ Kubernetes Deployment (k3s / minikube)

### 1. Apply Manifests
```bash
kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/configmap.yaml
kubectl apply -f k8s/secret.yaml
kubectl apply -f k8s/
```

### 2. Verify Pod Health & Scaling
```bash
kubectl get pods -n ai-task-platform
kubectl get services -n ai-task-platform
```

To scale worker pods manually:
```bash
kubectl scale deployment worker-deployment --replicas=5 -n ai-task-platform
```

---

## 🔄 GitOps with Argo CD

1. Install Argo CD on your cluster:
   ```bash
   kubectl create namespace argocd
   kubectl apply -n argocd -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
   ```
2. Apply the Argo CD Application manifest:
   ```bash
   kubectl apply -f k8s/argocd-app.yaml
   ```
3. Argo CD will automatically sync repository changes from `infra` and deploy them to the cluster!

---

## 📖 Architecture & Design Documentation
For full technical details on **Worker Scaling**, **100k tasks/day Handling**, **MongoDB Indexing**, and **Redis Failover**, please refer to [ARCHITECTURE.md](file:///C:/Users/abc/.gemini/antigravity/scratch/ai-task-platform/ARCHITECTURE.md).
