const Redis = require('ioredis');

const REDIS_HOST = process.env.REDIS_HOST || 'localhost';
const REDIS_PORT = process.env.REDIS_PORT || 6379;
const QUEUE_NAME = process.env.QUEUE_NAME || 'ai_task_queue';

const redisClient = new Redis({
  host: REDIS_HOST,
  port: Number(REDIS_PORT),
  retryStrategy(times) {
    const delay = Math.min(times * 100, 3000);
    return delay;
  }
});

redisClient.on('connect', () => {
  console.log(`[Redis Producer] Connected to Redis server at ${REDIS_HOST}:${REDIS_PORT}`);
});

redisClient.on('error', (err) => {
  console.error('[Redis Producer Error]', err.message);
});

/**
 * Enqueue a task to Redis List
 */
async function enqueueTask(taskData) {
  const payload = JSON.stringify(taskData);
  await redisClient.lpush(QUEUE_NAME, payload);
}

module.exports = {
  redisClient,
  enqueueTask,
  QUEUE_NAME
};
