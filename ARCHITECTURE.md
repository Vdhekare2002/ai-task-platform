# Architecture & System Design Document
## AI Task Processing Platform

---

### Executive Summary
The **AI Task Processing Platform** is a distributed, resilient, multi-tenant system designed for asynchronous long-running task processing. The architecture decouples synchronous API request handling from asynchronous background processing using a high-throughput **Redis Queue producer-consumer pattern**, persistent state storage in **MongoDB**, worker processing services in **Python**, containerized with **Docker**, orchestrated via **Kubernetes (k3s)**, and continuously deployed using **Argo CD (GitOps)** and **GitHub Actions CI/CD**.

---

## 1. System Architecture Diagram

```
+-----------------------------------------------------------------------------------+
|                                 CLIENT LAYER                                      |
|            +---------------------------------------------------------+            |
|            |  React / Next.js SPA Dashboard (User / Auth / Tasks)    |            |
|            +----------------------------+----------------------------+            |
+-----------------------------------------|-----------------------------------------+
                                          | HTTP / HTTPS (JSON JWT)
                                          v
+-----------------------------------------------------------------------------------+
|                             INGRESS & BACKEND LAYER                               |
|            +---------------------------------------------------------+            |
|            |                 NGINX / KUBERNETES INGRESS              |            |
|            +----------------------------+----------------------------+            |
|                                         |                                         |
|                                         v                                         |
|            +---------------------------------------------------------+            |
|            |   Node.js / Express API Cluster (Stateless Web Pods)    |            |
|            |   - JWT Auth & Password Hashing (bcrypt)                 |            |
|            |   - Rate Limiting & Helmet Security                     |            |
|            |   - Task Creator & State Polling API                    |            |
|            +---------------+----------------------------+------------+            |
+----------------------------|----------------------------|-------------------------+
                             | Enqueue Job                | Write Initial 'pending'
                             v                            v
+-----------------------------------------+  +--------------------------------------+
|             MESSAGING QUEUE             |  |           PERSISTENT STORE           |
|  +-----------------------------------+  |  |  +--------------------------------+  |
|  |     Redis 7 Queue (`ai_task_queue`)|  |  |  |    MongoDB 7 Replica Set       |  |
|  |     (List LPUSH / BRPOP)          |  |  |  |    (User & Task Collections)   |  |
|  +-----------------+-----------------+  |  |  +---------------+----------------+  |
+--------------------|--------------------+  +------------------|-------------------+
                     |                                          |
                     | BRPOP (Blocking Dequeue)                 | State Updates & Logs
                     v                                          v
+-----------------------------------------------------------------------------------+
|                                WORKER CLUSTER                                     |
|  +-----------------------------------------------------------------------------+  |
|  |    Python Worker Pod 1  |  Python Worker Pod 2  |  Python Worker Pod N    |  |
|  |    - Text operations (`uppercase`, `lowercase`, `reverse`, `word_count`)     |  |
|  |    - Execution log streamer & MongoDB status writer (`running` -> `success`) |  |
|  +-----------------------------------------------------------------------------+  |
+-----------------------------------------------------------------------------------+
```

---

## 2. Worker Scaling Strategy

### 2.1 Horizontal Pod Autoscaler (HPA) Based on Queue Depth
Standard CPU/Memory metrics are insufficient for asynchronous worker scaling because a worker waiting on I/O or downstream APIs may consume low CPU while a massive backlog accumulates in Redis.

We implement **KEDA (Kubernetes Event-driven Autoscaling)** or custom HPA metrics derived from Prometheus Redis Exporter:

```yaml
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
metadata:
  name: worker-scaler
  namespace: ai-task-platform
spec:
  scaleTargetRef:
    name: worker-deployment
  minReplicaCount: 2
  maxReplicaCount: 50
  triggers:
  - type: redis
    metadata:
      address: redis-service:6379
      listName: ai_task_queue
      listLength: "10" # Scale 1 new worker pod for every 10 pending jobs
```

### 2.2 Internal Worker Concurrency vs Pod Scaling
- **Python Worker Concurrency**: Each worker process uses a process pool / `gevent` / `asyncio` worker thread executor to handle multiple concurrent jobs per pod.
- **Graceful Shutdown (SIGTERM Handling)**: When K8s downsizes worker pods during scale-down, Python traps `SIGTERM`, completes currently processing jobs in-flight, stops issuing `BRPOP`, and exits within the 30-second `gracePeriodSeconds`.

---

## 3. Handling High Task Volume (100,000 Tasks / Day)

### 3.1 Throughput Math
$$100,000\text{ tasks/day} = \frac{100,000}{86,400\text{ seconds}} \approx 1.16\text{ tasks/sec average}$$
During peak traffic hours (5x multiplier), peak volume reaches **$\approx 6\text{ to }10\text{ tasks/second}$**.

### 3.2 Architectural Bottleneck Prevention
1. **Stateless Express API**: Node.js handles incoming HTTP connections non-blockingly. Submitting a task is an $O(1)$ Mongo `insert` + $O(1)$ Redis `LPUSH` taking $< 5\text{ms}$.
2. **MongoDB Connection Pooling**: Node.js and Python workers maintain a tuned connection pool (`maxPoolSize: 50`) to prevent handshake latency on every request.
3. **Write Batching & Bulk Ops**: High-volume execution logs generated by Python workers are buffered in memory and bulk-written via `bulk_write()` every 500ms or 50 log entries to minimize database write IOPS.
4. **Read Preference & Replica Sets**: Task status polling reads are directed to MongoDB Secondary nodes using `readPreference=secondaryPreferred`, freeing Primary node for write transactions.

---

## 4. Database Indexing Strategy

### 4.1 Index Definitions
Without indexing, querying task state across millions of historical documents forces a full collection scan ($O(N)$), degrading API performance.

We enforce compound and single-field B-Tree indexes:

```javascript
// 1. Fast User Dashboard Task List (Sorted by newest first)
db.tasks.createIndex({ userId: 1, createdAt: -1 });

// 2. Filtered User Tasks by Status (e.g. pending/failed filter tab)
db.tasks.createIndex({ userId: 1, status: 1 });

// 3. User Authentication Lookups
db.users.createIndex({ email: 1 }, { unique: true });
db.users.createIndex({ username: 1 }, { unique: true });

// 4. Automatic TTL Index for Old Task Cleanup (Retention: 30 days)
db.tasks.createIndex({ createdAt: 1 }, { expireAfterSeconds: 2592000 });
```

### 4.2 Query Execution Verification
Running `explain("executionStats")` confirms `IXSCAN` (Index Scan) usage:

```json
{
  "stage": "FETCH",
  "inputStage": {
    "stage": "IXSCAN",
    "keyPattern": { "userId": 1, "createdAt": -1 },
    "indexName": "userId_1_createdAt_-1"
  },
  "totalDocsExamined": 20,
  "nReturned": 20
}
```

---

## 5. Handling Redis Failures

### 5.1 Failure Scenarios & High Availability Setup
Redis serves as the critical job queue. A single-node Redis outage would block new task execution.

- **Production Topology**: Deploy **Redis Sentinel** (1 Primary + 2 Replicas + 3 Sentinel nodes) or **Redis Cluster** with automatic master failover.
- **Persistence Settings**: Enable both **AOF (Append Only File)** with `appendfsync everysec` and **RDB snapshots** to guarantee near-zero data loss on node crashes.

### 5.2 Resilient Fallback Pattern (Database Queue Polling)
If Redis becomes temporarily unreachable, the Node.js API gracefully falls back to direct MongoDB persistence, and a secondary background scheduler sweeps for unqueued tasks:

```
[Express API] ---> Redis Down? ---> Save task with status 'pending_unqueued' to MongoDB
                                                   |
[Recovery Sweeper (Cron)] <--- Poll Mongo every 30s for 'pending_unqueued' & re-enqueue to Redis
```

---

## 6. Staging and Production Deployment Workflow

### 6.1 GitOps Architecture (Argo CD)
We use a **Two-Repository GitOps Strategy**:
1. **Application Repo (`ai-task-platform`)**: Source code, Dockerfiles, unit tests, CI workflows.
2. **Infrastructure Repo (`ai-task-platform-infra`)**: Kubernetes manifests (`/k8s/staging`, `/k8s/production`), Argo CD Application CRDs.

```
Developer Push ---> App Repo (main) ---> GitHub Actions (Build & Push Docker Image)
                                                     |
                                                     v
                                         Update Infra Repo Manifest Tags
                                                     |
                                                     v
                                         Argo CD Detects Change ---> Syncs K8s Cluster
```

### 6.2 Environment Promotion Flow
- **Staging (`/k8s/staging`)**: Automatic deployment upon merged Pull Requests to `main`.
- **Production (`/k8s/production`)**: Triggered via Git release tags (e.g. `v1.2.0`) with manual approval gate in Argo CD dashboard or automated automated health check validation.
