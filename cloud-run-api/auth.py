import os
import firebase_admin
from firebase_admin import auth, credentials
from fastapi import Header, HTTPException

# Initialize Firebase Admin once at import time
_cred_path = os.getenv("GOOGLE_APPLICATION_CREDENTIALS")
if _cred_path:
    cred = credentials.Certificate(_cred_path)
else:
    cred = credentials.ApplicationDefault()

if not firebase_admin._apps:
    firebase_admin.initialize_app(cred)


def verify_token(authorization: str = Header(...)) -> dict:
    """Verify Firebase ID token and return decoded claims."""
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authorization header must be 'Bearer <token>'")
    token = authorization[len("Bearer "):]
    try:
        decoded = auth.verify_id_token(token)
        return decoded
    except Exception as e:
        raise HTTPException(status_code=401, detail=f"Token inválido: {str(e)}")
