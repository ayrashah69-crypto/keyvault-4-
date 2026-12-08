-- Payment proofs contain customer/payment information. Keep the bucket private.
-- Application server functions use the service-role client after checking the
-- caller's deposit_requests row through the authenticated client and RLS.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'payment-proofs',
  'payment-proofs',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- No client-side storage policies are intentionally created. Only trusted
-- server-side service-role functions may access this private bucket.
