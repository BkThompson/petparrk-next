-- Undo part 2: signed-in accounts can read every price directly again.
create policy "Authenticated can view vet_prices"
  on public.vet_prices for select to authenticated
  using (true);
