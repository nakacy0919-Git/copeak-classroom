alter table public.picspeak_assignments add column class_assignment_no integer;
with numbered as (select id,row_number() over(partition by class_id order by created_at,id)::integer as n from public.picspeak_assignments)
update public.picspeak_assignments a set class_assignment_no=n.n from numbered n where a.id=n.id;
alter table public.picspeak_assignments alter column class_assignment_no set not null, add constraint picspeak_class_assignment_no_positive check(class_assignment_no>0);
create unique index picspeak_class_assignment_no_unique on public.picspeak_assignments(class_id,class_assignment_no);
create function public.picspeak_assign_class_number() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' then
   if old.class_id=new.class_id then new.class_assignment_no:=old.class_assignment_no; return new; end if;
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('picspeak-number:'||new.class_id::text,0));
 select coalesce(max(a.class_assignment_no),0)+1 into new.class_assignment_no from public.picspeak_assignments a where a.class_id=new.class_id;
 return new;
end; $$;
revoke execute on function public.picspeak_assign_class_number() from public,anon,authenticated;
create trigger picspeak_class_assignment_number before insert or update of class_id,class_assignment_no on public.picspeak_assignments for each row execute function public.picspeak_assign_class_number();
