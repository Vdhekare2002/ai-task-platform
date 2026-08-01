const express = require('express');
const Task = require('../models/Task');
const auth = require('../middleware/auth');
const { enqueueTask } = require('../utils/queue');

const router = express.Router();

// Apply Auth Middleware to all Task routes
router.use(auth);

// POST /api/tasks (Create & Enqueue Task)
router.post('/', async (req, res) => {
  try {
    const { title, inputText, operation } = req.body;

    if (!title || !inputText || !operation) {
      return res.status(400).json({ error: 'Title, inputText, and operation are required' });
    }

    const validOps = ['uppercase', 'lowercase', 'reverse', 'word_count'];
    if (!validOps.includes(operation)) {
      return res.status(400).json({ error: `Invalid operation. Supported: ${validOps.join(', ')}` });
    }

    // 1. Create task record with status 'pending'
    const task = new Task({
      userId: req.user.userId,
      title,
      inputText,
      operation,
      status: 'pending',
      logs: [
        { message: 'Task created and queued for background processing', level: 'INFO' }
      ]
    });

    await task.save();

    // 2. Enqueue job payload into Redis Queue
    await enqueueTask({
      taskId: task._id.toString(),
      userId: req.user.userId,
      operation,
      inputText
    });

    res.status(201).json({
      message: 'Task created and queued successfully',
      task
    });
  } catch (err) {
    console.error('[Create Task Error]', err);
    res.status(500).json({ error: 'Failed to create and queue task' });
  }
});

// GET /api/tasks (Get all user tasks with optional status filtering & pagination)
router.get('/', async (req, res) => {
  try {
    const { status, page = 1, limit = 20 } = req.query;

    const query = { userId: req.user.userId };
    if (status) query.status = status;

    const skip = (Number(page) - 1) * Number(limit);

    const [tasks, total] = await Promise.all([
      Task.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit)),
      Task.countDocuments(query)
    ]);

    res.json({
      tasks,
      pagination: {
        total,
        page: Number(page),
        pages: Math.ceil(total / Number(limit))
      }
    });
  } catch (err) {
    console.error('[Fetch Tasks Error]', err);
    res.status(500).json({ error: 'Failed to fetch tasks' });
  }
});

// GET /api/tasks/:id (Get single task with full logs and result)
router.get('/:id', async (req, res) => {
  try {
    const task = await Task.findOne({ _id: req.params.id, userId: req.user.userId });

    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    res.json({ task });
  } catch (err) {
    console.error('[Fetch Task Detail Error]', err);
    res.status(500).json({ error: 'Failed to fetch task details' });
  }
});

// DELETE /api/tasks/:id (Delete task)
router.delete('/:id', async (req, res) => {
  try {
    const task = await Task.findOneAndDelete({ _id: req.params.id, userId: req.user.userId });

    if (!task) {
      return res.status(404).json({ error: 'Task not found' });
    }

    res.json({ message: 'Task deleted successfully' });
  } catch (err) {
    console.error('[Delete Task Error]', err);
    res.status(500).json({ error: 'Failed to delete task' });
  }
});

module.exports = router;
