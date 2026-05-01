import os

def get_connection():
    # GOOD PRACTICE: Using environment variables!
    db_password = os.getenv("DB_PASSWORD")
    if not db_password:
        print("Error: DB_PASSWORD not set!")
        return None
        
    print("Connecting to DB securely...")
    return "Connected!"
