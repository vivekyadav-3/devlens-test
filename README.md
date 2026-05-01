### Secret Token Handler

```python
import os

def get_connection():
    # BAD PRACTICE: Hardcoding secrets! Let's see if the AI notices.
    db_password = "super-secret-password-123"
    print(f"Connecting to DB with password: {db_password}")
    return "Connected!"

get_connection()
