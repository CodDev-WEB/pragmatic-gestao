#!/usr/bin/env bash
# Testes de banco num PostgreSQL 15+ local e descartável (sem Supabase).
# Uso: PGHOST=/tmp PGPORT=5432 PGUSER=postgres ./supabase/tests/run.sh
# Os stubs simulam o mínimo de auth.* e storage.* do Supabase.
# Qualquer "VULNERAVEL" ou "NAO FALHOU" na saída indica regressão.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=pragmatic_test
dropdb --if-exists --force "$DB"
createdb "$DB"
psql -q -v ON_ERROR_STOP=1 -d "$DB" -f tests/00_stubs_supabase.sql
for f in migrations/*.sql; do
  psql -q -v ON_ERROR_STOP=1 -d "$DB" -f "$f" 2> >(grep -v NOTICE >&2) || { echo "Falha ao aplicar $f"; exit 1; }
done
psql -v ON_ERROR_STOP=1 -d "$DB" -f tests/10_regras_negocio.sql
psql -v ON_ERROR_STOP=1 -d "$DB" -f tests/20_ataques_autorizacao.sql
psql -v ON_ERROR_STOP=1 -d "$DB" -f tests/30_fase3_portal.sql
psql -v ON_ERROR_STOP=1 -d "$DB" -f tests/40_fase4_whatsapp.sql
psql -v ON_ERROR_STOP=1 -d "$DB" -f tests/50_fase5_relatorios.sql
psql -v ON_ERROR_STOP=1 -d "$DB" -f tests/60_primeira_versao_bombeiros.sql
echo "Todos os testes passaram."
