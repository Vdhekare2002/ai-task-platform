import os
import json
import time
from datetime import datetime
import redis
from pymongo import MongoClient
from bson.objectid import ObjectId

# Environment Configuration
REDIS_HOST = os.getenv('REDIS_HOST', 'localhost')
REDIS_PORT = int(os.getenv('REDIS_PORT', 6379))
QUEUE_NAME = os.getenv('QUEUE_NAME', 'ai_task_queue')
MONGO_URI = os.getenv('MONGO_URI', 'mongodb://localhost:27017/ai_task_db')

print(f"[Worker Starting] Connecting to Redis ({REDIS_HOST}:{REDIS_PORT}) & MongoDB...")

# Initialize Redis Client
r = redis.Redis(host=REDIS_HOST, port=REDIS_PORT, decode_responses=True)

# Initialize MongoDB Client
mongo_client = MongoClient(MONGO_URI)
db_name = MONGO_URI.split('/')[-1].split('?')[0] or 'ai_task_db'
db = mongo_client[db_name]
tasks_collection = db['tasks']


def process_operation(operation: str, text: str) -> str:
    """Executes the requested text processing operation."""
    if operation == 'uppercase':
        return text.upper()
    elif operation == 'lowercase':
        return text.lower()
    elif operation == 'reverse':
        return text[::-1]
    elif operation == 'word_count':
        count = len(text.strip().split())
        return f"Total Word Count: {count} words"
    else:
        raise ValueError(f"Unsupported operation: {operation}")


def append_log(task_id: str, message: str, level: str = 'INFO'):
    """Appends an execution log message to the MongoDB task document."""
    log_entry = {
        'timestamp': datetime.utcnow(),
        'message': message,
        'level': level
    }
    tasks_collection.update_one(
        {'_id': ObjectId(task_id)},
        {'$push': {'logs': log_entry}}
    )


def process_job(job_data: dict):
    task_id = job_data.get('taskId')
    operation = job_data.get('operation')
    input_text = job_data.get('inputText')

    print(f"\n[Job Received] Processing Task ID: {task_id} | Operation: {operation}")

    try:
        # 1. Update status to 'running' and set startedAt
        now = datetime.utcnow()
        tasks_collection.update_one(
            {'_id': ObjectId(task_id)},
            {
                '$set': {
                    'status': 'running',
                    'startedAt': now
                }
            }
        )
        append_log(task_id, f"Worker picked up job. Starting operation: '{operation}'", 'INFO')

        # Simulate background processing computation time
        time.sleep(2)

        # 2. Execute operation
        result = process_operation(operation, input_text)
        append_log(task_id, f"Operation execution complete. Output length: {len(str(result))} chars", 'INFO')

        # 3. Update status to 'success' and save result
        completed_now = datetime.utcnow()
        tasks_collection.update_one(
            {'_id': ObjectId(task_id)},
            {
                '$set': {
                    'status': 'success',
                    'result': result,
                    'completedAt': completed_now
                }
            }
        )
        append_log(task_id, "Task status set to SUCCESS", 'INFO')
        print(f"[Task Success] Task ID: {task_id} finished successfully.")

    except Exception as e:
        error_msg = str(e)
        print(f"[Task Failed] Task ID: {task_id} Error: {error_msg}")
        completed_now = datetime.utcnow()
        append_log(task_id, f"Error processing task: {error_msg}", 'ERROR')
        tasks_collection.update_one(
            {'_id': ObjectId(task_id)},
            {
                '$set': {
                    'status': 'failed',
                    'completedAt': completed_now
                }
            }
        )


def main():
    print(f"[Worker Active] Listening for jobs on Redis queue '{QUEUE_NAME}'...")
    while True:
        try:
            # Blocking pop (timeout=5s)
            item = r.brpop(QUEUE_NAME, timeout=5)
            if item:
                queue_name, job_raw = item
                job_data = json.loads(job_raw)
                process_job(job_data)
        except redis.ConnectionError:
            print("[Redis Connection Error] Reconnecting in 3 seconds...")
            time.sleep(3)
        except Exception as e:
            print(f"[Worker Exception] Unexpected error: {e}")
            time.sleep(1)


if __name__ == '__main__':
    main()
