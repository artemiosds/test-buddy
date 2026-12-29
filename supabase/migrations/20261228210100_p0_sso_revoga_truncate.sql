-- P0 28/12/2026 (complemento): TRUNCATE ignora RLS; cliente nunca precisa
-- de TRUNCATE/REFERENCES/TRIGGER em sistemas_externos.
revoke truncate, references, trigger on public.sistemas_externos from anon;
revoke truncate, references, trigger on public.sistemas_externos from authenticated;
