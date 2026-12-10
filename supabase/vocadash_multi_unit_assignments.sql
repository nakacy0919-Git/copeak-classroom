-- One combined assignment; keep unit_id as the original first unit for backwards compatibility.
alter table public.vocadash_assignments add column if not exists unit_ids text[];
alter table public.vocadash_assignments add constraint vocadash_unit_ids_valid check (
 unit_ids is null or (cardinality(unit_ids) between 1 and 100 and array_ndims(unit_ids)=1 and array_lower(unit_ids,1)=1 and array_position(unit_ids,null) is null and unit_ids[1]=unit_id)
);
