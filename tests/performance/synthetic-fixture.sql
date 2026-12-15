-- Isolated synthetic load fixture ONLY. Never run on Supabase or a real Classroom DB.
\set ON_ERROR_STOP on
do $$ begin
 if current_database() <> 'classroom_perf_synthetic' then raise exception 'Synthetic database only'; end if;
end $$;
create schema auth;
create role anon nologin;
create role authenticated nologin;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
grant usage on schema auth,public to authenticated;
create table public.class_members(class_id uuid,student_id uuid,primary key(class_id,student_id));
create table public.assignments(id uuid primary key,class_id uuid,title text,week_no int,is_published boolean,lesson_text text,due_at timestamptz);
create table public.assignment_classes(assignment_id uuid,class_id uuid,display_order int,class_assignment_no int,primary key(assignment_id,class_id));
create index ac_class on public.assignment_classes(class_id,assignment_id);
create table public.submissions(id uuid primary key,assignment_id uuid,student_id uuid,submitted_at timestamptz,accuracy numeric,wpm numeric,comprehension numeric);
create index submissions_student on public.submissions(student_id);
create table public.manual_scores(assignment_id uuid,student_id uuid,score numeric,wpm numeric,comprehension numeric,score_version text,updated_at timestamptz,primary key(assignment_id,student_id));
create table public.assignment_preserved_passes(assignment_id uuid,student_id uuid,primary key(assignment_id,student_id));
create table public.picspeak_assignments(id uuid primary key,class_id uuid,title text,mode text,theme_id text,level text,time_limit int,due_at timestamptz,pass_percent numeric,pass_seconds numeric,pass_correct int,pass_reading_percent numeric,pass_picture_percent numeric,pass_qa_rating int,is_published boolean);
create index picspeak_assignment_class on public.picspeak_assignments(class_id);
create table public.picspeak_attempts(id uuid primary key,assignment_id uuid,student_id uuid,score_raw numeric,score_percent numeric,completion_percent numeric,word_count int,wpm numeric,duration_seconds numeric,metrics jsonb,recorded_at timestamptz);
create index picspeak_attempt_student on public.picspeak_attempts(student_id);
insert into class_members select md5('class'||((n-1)/40+1))::uuid,md5('student'||n)::uuid from generate_series(1,100000)n;
insert into assignments select md5('a'||c||':'||n)::uuid,md5('class'||c)::uuid,'Synthetic lesson '||n,n,true,repeat('Public synthetic lesson text. ',40),'2027-01-01'::timestamptz from generate_series(1,2500)c cross join generate_series(1,4)n;
insert into assignment_classes select id,class_id,week_no,week_no from assignments;
insert into submissions select md5('r'||n||':'||a)::uuid,md5('a'||((n-1)/40+1)||':'||((a-1)%4+1))::uuid,md5('student'||n)::uuid,'2026-12-01'::timestamptz+a*interval '1 hour',90,120,80 from generate_series(1,100000)n cross join generate_series(1,10)a;
insert into assignment_preserved_passes select md5('a'||((n-1)/40+1)||':1')::uuid,md5('student'||n)::uuid from generate_series(1,100000)n;
insert into manual_scores select md5('a'||((n-1)/40+1)||':2')::uuid,md5('student'||n)::uuid,95,120,80,'v1','2026-12-01' from generate_series(1,100000,10)n;
insert into picspeak_assignments select md5('pa'||c)::uuid,md5('class'||c)::uuid,'Synthetic photo','snapshot','301','elementary',30,'2027-01-01',70,null,null,null,null,null,true from generate_series(1,2500)c;
insert into picspeak_attempts select md5('pr'||n||':'||a)::uuid,md5('pa'||((n-1)/40+1))::uuid,md5('student'||n)::uuid,80,80,80,30,60,30,'{}','2026-12-01'::timestamptz+a*interval '1 hour' from generate_series(1,100000)n cross join generate_series(1,2)a;
-- Synthetic student-only RLS. Production policies may differ in complexity.
alter table class_members enable row level security;
create policy own_members on class_members for select to authenticated using(student_id=(select auth.uid()));
alter table assignments enable row level security;
create policy own_assignments on assignments for select to authenticated using(is_published and exists(select 1 from class_members cm where cm.class_id=assignments.class_id and cm.student_id=(select auth.uid())));
alter table assignment_classes enable row level security;
create policy own_links on assignment_classes for select to authenticated using(exists(select 1 from class_members cm where cm.class_id=assignment_classes.class_id and cm.student_id=(select auth.uid())));
alter table submissions enable row level security;
create policy own_submissions on submissions for select to authenticated using(student_id=(select auth.uid()));
alter table manual_scores enable row level security;
create policy own_scores on manual_scores for select to authenticated using(student_id=(select auth.uid()));
alter table assignment_preserved_passes enable row level security;
create policy own_passes on assignment_preserved_passes for select to authenticated using(student_id=(select auth.uid()));
alter table picspeak_assignments enable row level security;
create policy own_pic_assignments on picspeak_assignments for select to authenticated using(is_published and exists(select 1 from class_members cm where cm.class_id=picspeak_assignments.class_id and cm.student_id=(select auth.uid())));
alter table picspeak_attempts enable row level security;
create policy own_pic_attempts on picspeak_attempts for select to authenticated using(student_id=(select auth.uid()));
grant select on all tables in schema public to authenticated;
analyze;
