#!/bin/bash
# Startup script for production deployment
set -e

echo "Starting Smart Panchayat AI System..."

if [ "$SERVICE_TYPE" = "backend" ]; then
    echo "Initializing database (idempotent wards & schemes)..."
    python backend/init_db.py
    echo "Starting Backend API..."
    exec uvicorn backend.app.main:app --host 0.0.0.0 --port "${PORT:-8000}"
elif [ "$SERVICE_TYPE" = "family-portal" ]; then
    echo "Starting Family Portal..."
    exec streamlit run frontend/family_portal.py --server.port "${PORT:-8501}" --server.address 0.0.0.0 --server.headless true
elif [ "$SERVICE_TYPE" = "sarpanch-dashboard" ]; then
    echo "Starting Sarpanch Dashboard..."
    exec streamlit run frontend/sarpanch_dashboard.py --server.port "${PORT:-8502}" --server.address 0.0.0.0 --server.headless true
else
    echo "Unknown SERVICE_TYPE: $SERVICE_TYPE"
    exit 1
fi
