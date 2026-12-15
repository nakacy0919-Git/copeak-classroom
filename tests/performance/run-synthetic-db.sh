#!/usr/bin/env bash
set -euo pipefail
export PGDATABASE=classroom_perf_synthetic
if [[ "${PGHOST:-}" != "127.0.0.1" ]]; then echo 'Local PostgreSQL only' >&2; exit 1; fi
psql -v ON_ERROR_STOP=1 -f tests/performance/synthetic-fixture.sql
psql -v ON_ERROR_STOP=1 -f supabase/reading-student-delta-v1.sql -f supabase/picspeak-student-delta-v1.sql
# Verify the actual shipped functions against synthetic student RLS before any benchmark.
psql -v ON_ERROR_STOP=1 <<'SQL'
begin;
select set_config('request.jwt.claim.sub',md5('student1')::uuid::text,true);
set local role authenticated;
do $$
declare r jsonb; p jsonb; known jsonb;
begin
 r:=public.reading_student_delta_v1(md5('class1')::uuid,'{}');
 if jsonb_array_length(r->'changed')<>16 then raise exception 'Unexpected reading rows'; end if;
 select jsonb_object_agg(x->>'key',x->>'hash') into known from jsonb_array_elements(r->'changed') x;
 if public.reading_student_delta_v1(md5('class1')::uuid,known)<>'{"changed":[],"removed":[]}'::jsonb then raise exception 'Reading delta mismatch'; end if;
 p:=public.picspeak_student_delta_v1('{}',false);
 if jsonb_array_length(p->'changed')<>3 then raise exception 'Unexpected PicSpeak rows'; end if;
 select jsonb_object_agg(x->>'key',x->>'hash') into known from jsonb_array_elements(p->'changed') x;
 if public.picspeak_student_delta_v1(known,false)<>'{"changed":[],"removed":[]}'::jsonb then raise exception 'PicSpeak delta mismatch'; end if;
 begin
   perform public.reading_student_delta_v1(md5('class2')::uuid,'{}');
   raise exception 'Unauthorized class allowed';
 exception when insufficient_privilege then null;
 end;
end $$;
rollback;
SQL
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
cat >"$work/reading.sql" <<'SQL'
\set student random(1,100000)
begin;
select set_config('request.jwt.claim.sub',md5('student'|| :student)::uuid::text,true);
set local role authenticated;
select public.reading_student_delta_v1(md5('class'||((:student-1)/40+1))::uuid,'{}');
commit;
SQL
cat >"$work/picspeak.sql" <<'SQL'
\set student random(1,100000)
begin;
select set_config('request.jwt.claim.sub',md5('student'|| :student)::uuid::text,true);
set local role authenticated;
select public.picspeak_student_delta_v1('{}',false);
commit;
SQL
run_bench(){
  local label="$1" type="$2" clients="$3"
  echo "=== $label ==="
  pgbench -n -c "$clients" -j 4 -t 10 -l --log-prefix="$work/$label" -f "$work/$type.sql"
  awk '{print $3/1000}' "$work/$label".* | sort -n | awk -v label="$label" '{a[NR]=$1} END{if(NR==0)exit 1; p=int(NR*.95+.999999); printf "BENCH %s transactions=%d p95_ms=%.3f max_ms=%.3f\n",label,NR,a[p],a[NR]}'
}
run_bench baseline_reading reading 20
run_bench baseline_pic picspeak 20
# Candidate indexes only in the isolated database. Do not change production.
psql -v ON_ERROR_STOP=1 <<'SQL'
create index class_members_student_perf on public.class_members(student_id,class_id);
create index manual_scores_student_perf on public.manual_scores(student_id,assignment_id);
create index preserved_passes_student_perf on public.assignment_preserved_passes(student_id,assignment_id);
analyze;
SQL
run_bench indexed_reading reading 20
run_bench indexed_pic picspeak 20
run_bench indexed_reading_50 reading 50
run_bench indexed_pic_50 picspeak 50
