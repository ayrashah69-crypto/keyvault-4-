DROP POLICY IF EXISTS "public products" ON public.products;
CREATE POLICY "anon active products" ON public.products FOR SELECT TO anon USING (active);
CREATE POLICY "auth products" ON public.products FOR SELECT TO authenticated USING (active OR public.has_role(auth.uid(), 'admin'::public.app_role));
DROP POLICY IF EXISTS "public plans" ON public.membership_plans;
CREATE POLICY "anon active plans" ON public.membership_plans FOR SELECT TO anon USING (active);
CREATE POLICY "auth plans" ON public.membership_plans FOR SELECT TO authenticated USING (active OR public.has_role(auth.uid(), 'admin'::public.app_role));