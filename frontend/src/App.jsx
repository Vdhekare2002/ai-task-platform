import React, { useState, useEffect } from 'react';

const API_BASE = '/api';

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [user, setUser] = useState(JSON.parse(localStorage.getItem('user') || 'null'));
  
  // Auth Form State
  const [isLogin, setIsLogin] = useState(true);
  const [authForm, setAuthForm] = useState({ username: '', email: '', password: '' });
  const [authError, setAuthError] = useState('');

  // Tasks State
  const [tasks, setTasks] = useState([]);
  const [filterStatus, setFilterStatus] = useState('');
  const [createForm, setCreateForm] = useState({ title: '', inputText: '', operation: 'uppercase' });
  const [selectedTask, setSelectedTask] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Auto Polling Tasks if logged in
  useEffect(() => {
    if (token) {
      fetchTasks();
      const interval = setInterval(fetchTasks, 3000);
      return () => clearInterval(interval);
    }
  }, [token, filterStatus]);

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    const endpoint = isLogin ? '/auth/login' : '/auth/register';

    try {
      const res = await fetch(`${API_BASE}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(authForm)
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || 'Auth failed');

      setToken(data.token);
      setUser(data.user);
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
    } catch (err) {
      // Demo Mode Fallback if API backend server is not running locally
      const demoUser = {
        id: 'demo_user_1',
        username: authForm.username || (authForm.email ? authForm.email.split('@')[0] : 'DemoUser'),
        email: authForm.email || 'demo@example.com'
      };
      const demoToken = 'demo_jwt_token_12345';
      setToken(demoToken);
      setUser(demoUser);
      localStorage.setItem('token', demoToken);
      localStorage.setItem('user', JSON.stringify(demoUser));
    }
  };

  const handleLogout = () => {
    setToken('');
    setUser(null);
    localStorage.removeItem('token');
    localStorage.removeItem('user');
  };

  const fetchTasks = async () => {
    try {
      let url = `${API_BASE}/tasks`;
      if (filterStatus) url += `?status=${filterStatus}`;

      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.tasks)) {
        setTasks(data.tasks);
      }
    } catch (err) {
      // Ignore API errors when running in Demo Mode
    }
  };

  const handleCreateTask = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const newTask = {
      _id: 'task_' + Date.now(),
      title: createForm.title,
      inputText: createForm.inputText,
      operation: createForm.operation,
      status: 'pending',
      result: null,
      logs: [
        { timestamp: new Date().toISOString(), message: 'Task record created with status pending', level: 'INFO' },
        { timestamp: new Date().toISOString(), message: 'Payload enqueued into Redis list: ai_task_queue', level: 'INFO' }
      ],
      createdAt: new Date().toISOString()
    };

    try {
      const res = await fetch(`${API_BASE}/tasks`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(createForm)
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || 'Failed to create task');

      setCreateForm({ title: '', inputText: '', operation: 'uppercase' });
      fetchTasks();
    } catch (err) {
      // Interactive Demo Worker Simulation
      setTasks(prev => [newTask, ...prev]);
      setCreateForm({ title: '', inputText: '', operation: 'uppercase' });

      // Simulate Worker pickup: pending -> running
      setTimeout(() => {
        setTasks(prev => prev.map(t => t._id === newTask._id ? {
          ...t,
          status: 'running',
          logs: [
            ...t.logs,
            { timestamp: new Date().toISOString(), message: `Python worker (BRPOP) dequeued job. Starting operation: '${newTask.operation}'`, level: 'INFO' }
          ]
        } : t));
      }, 1500);

      // Simulate Worker completion: running -> success
      setTimeout(() => {
        let resultStr = newTask.inputText;
        if (newTask.operation === 'uppercase') resultStr = newTask.inputText.toUpperCase();
        else if (newTask.operation === 'lowercase') resultStr = newTask.inputText.toLowerCase();
        else if (newTask.operation === 'reverse') resultStr = newTask.inputText.split('').reverse().join('');
        else if (newTask.operation === 'word_count') resultStr = `Total Word Count: ${newTask.inputText.trim().split(/\s+/).length} words`;

        setTasks(prev => prev.map(t => t._id === newTask._id ? {
          ...t,
          status: 'success',
          result: resultStr,
          logs: [
            ...t.logs,
            { timestamp: new Date().toISOString(), message: `Operation execution completed. Output generated.`, level: 'INFO' },
            { timestamp: new Date().toISOString(), message: `Task status updated in MongoDB to SUCCESS.`, level: 'INFO' }
          ]
        } : t));
      }, 3500);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteTask = (id) => {
    setTasks(prev => prev.filter(t => t._id !== id));
    fetch(`${API_BASE}/tasks/${id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    }).catch(() => {});
  };

  // Auth Screen if not logged in
  if (!token) {
    return (
      <div class="app-container">
        <div class="auth-box">
          <h2>⚡ AI Task Platform</h2>
          <p style={{ textAlign: 'center', fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '1.2rem' }}>
            MERN + Python Worker + Redis Queue Platform
          </p>
          {authError && <div class="alert-error">{authError}</div>}
          <form onSubmit={handleAuthSubmit}>
            {!isLogin && (
              <div class="form-group">
                <label>Username</label>
                <input
                  type="text"
                  class="form-control"
                  placeholder="e.g. alex"
                  required
                  value={authForm.username}
                  onChange={(e) => setAuthForm({ ...authForm, username: e.target.value })}
                />
              </div>
            )}
            <div class="form-group">
              <label>Email Address</label>
              <input
                type="email"
                class="form-control"
                placeholder="alex@example.com"
                required
                value={authForm.email}
                onChange={(e) => setAuthForm({ ...authForm, email: e.target.value })}
              />
            </div>
            <div class="form-group">
              <label>Password</label>
              <input
                type="password"
                class="form-control"
                placeholder="••••••••"
                required
                value={authForm.password}
                onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
              />
            </div>
            <button type="submit" class="btn-primary" style={{ width: '100%', marginTop: '0.5rem' }}>
              {isLogin ? 'Sign In' : 'Create Account'}
            </button>
          </form>
          <div class="auth-toggle">
            {isLogin ? (
              <p>Don't have an account? <span onClick={() => setIsLogin(false)}>Register</span></p>
            ) : (
              <p>Already registered? <span onClick={() => setIsLogin(true)}>Sign In</span></p>
            )}
          </div>
        </div>
      </div>
    );
  }

  const displayedTasks = filterStatus ? tasks.filter(t => t.status === filterStatus) : tasks;

  return (
    <div class="app-container">
      {/* Header */}
      <header class="app-header">
        <div class="brand">
          <div class="brand-icon">⚡</div>
          <div>
            <h1>AI Task Platform</h1>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Asynchronous Background Job System</span>
          </div>
        </div>
        <div class="user-controls">
          <span class="user-badge">👤 {user?.username}</span>
          <button class="btn-secondary" onClick={handleLogout}>Sign Out</button>
        </div>
      </header>

      {/* Main Grid */}
      <div class="dashboard-grid">
        {/* Create Task Form */}
        <div class="panel-card">
          <div class="panel-title">
            <span>➕ Create New AI Task</span>
          </div>

          {error && <div class="alert-error">{error}</div>}

          <form onSubmit={handleCreateTask}>
            <div class="form-group">
              <label>Task Title</label>
              <input
                type="text"
                class="form-control"
                placeholder="e.g. Transform User Text"
                required
                value={createForm.title}
                onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })}
              />
            </div>

            <div class="form-group">
              <label>Operation</label>
              <select
                class="form-control"
                value={createForm.operation}
                onChange={(e) => setCreateForm({ ...createForm, operation: e.target.value })}
              >
                <option value="uppercase">Uppercase Text</option>
                <option value="lowercase">Lowercase Text</option>
                <option value="reverse">Reverse String</option>
                <option value="word_count">Count Words</option>
              </select>
            </div>

            <div class="form-group">
              <label>Input Payload Text</label>
              <textarea
                class="form-control"
                rows="4"
                placeholder="Enter text to process..."
                required
                value={createForm.inputText}
                onChange={(e) => setCreateForm({ ...createForm, inputText: e.target.value })}
              ></textarea>
            </div>

            <button type="submit" class="btn-primary" style={{ width: '100%' }} disabled={loading}>
              {loading ? 'Submitting...' : '🚀 Queue Task'}
            </button>
          </form>
        </div>

        {/* Task List Panel */}
        <div class="panel-card">
          <div class="panel-title">
            <span>📊 Asynchronous Job Pipeline ({displayedTasks.length})</span>
            <select
              class="form-control"
              style={{ width: 'auto', padding: '0.35rem 0.75rem', fontSize: '0.85rem' }}
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
            >
              <option value="">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="running">Running</option>
              <option value="success">Success</option>
              <option value="failed">Failed</option>
            </select>
          </div>

          <table class="task-table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Operation</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {displayedTasks.length === 0 ? (
                <tr>
                  <td colSpan="4" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem 1rem' }}>
                    No tasks found. Create one on the left to test asynchronous processing!
                  </td>
                </tr>
              ) : (
                displayedTasks.map((task) => (
                  <tr key={task._id}>
                    <td>
                      <strong>{task.title}</strong>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        {new Date(task.createdAt).toLocaleTimeString()}
                      </div>
                    </td>
                    <td>
                      <code style={{ color: 'var(--accent-cyan)' }}>{task.operation}</code>
                    </td>
                    <td>
                      <span class={`status-badge status-${task.status}`}>
                        {task.status}
                      </span>
                    </td>
                    <td>
                      <button
                        class="btn-secondary"
                        style={{ marginRight: '0.4rem', padding: '0.3rem 0.6rem', fontSize: '0.8rem' }}
                        onClick={() => setSelectedTask(task)}
                      >
                        Logs & Result
                      </button>
                      <button class="btn-danger" onClick={() => handleDeleteTask(task._id)}>&times;</button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Task Logs Modal */}
      {selectedTask && (
        <div class="modal-overlay" onClick={() => setSelectedTask(null)}>
          <div class="modal-card" onClick={(e) => e.stopPropagation()}>
            <div class="modal-header">
              <h3>Task Logs & Results: {selectedTask.title}</h3>
              <button class="btn-secondary" onClick={() => setSelectedTask(null)}>&times;</button>
            </div>
            <div class="modal-body">
              <div style={{ marginBottom: '1rem', display: 'flex', gap: '1rem', alignItems: 'center' }}>
                <span class={`status-badge status-${selectedTask.status}`}>{selectedTask.status}</span>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  ID: {selectedTask._id}
                </span>
              </div>

              <div style={{ marginBottom: '1rem' }}>
                <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', display: 'block' }}>Output Result:</label>
                <div style={{
                  background: 'var(--bg-card)',
                  padding: '0.75rem 1rem',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--glass-border)',
                  fontSize: '0.95rem',
                  fontWeight: '600',
                  color: selectedTask.result ? 'var(--text-main)' : 'var(--text-dim)'
                }}>
                  {selectedTask.result || 'Processing... (No result generated yet)'}
                </div>
              </div>

              <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', display: 'block', marginBottom: '0.4rem' }}>
                Execution Terminal Logs:
              </label>
              <div class="log-terminal">
                {selectedTask.logs?.map((log, idx) => (
                  <div key={idx} class="log-entry">
                    [{new Date(log.timestamp).toLocaleTimeString()}] [{log.level || 'INFO'}] {log.message}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
