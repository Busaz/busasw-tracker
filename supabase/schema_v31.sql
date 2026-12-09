-- v31: Anche i circuiti endurance restano privati/pending finché il Coach non li approva globalmente
drop policy if exists "combos_insert" on public.combos_circuits;
create policy "combos_insert" on public.combos_circuits
  for insert with check (
    public.is_coach()
    or (created_by = auth.uid() and kind in ('combo', 'circuit') and is_global = false and status = 'pending')
  );
