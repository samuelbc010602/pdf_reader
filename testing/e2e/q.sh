#!/bin/bash
# read-only query against schema e2e_test
export PGPASSWORD=$(grep '^DB_PASSWORD' /Users/samuelcadell/Desktop/pdf_reader/backend/.env | cut -d= -f2- | tr -d '"'"'")
psql -h localhost -p 5433 -U samuel_cadell -d pdf_reader -v ON_ERROR_STOP=1 -c "SET search_path=e2e_test; $1"
