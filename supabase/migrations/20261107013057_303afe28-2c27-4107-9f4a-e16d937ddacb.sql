ALTER TABLE public.deposit_requests ADD COLUMN proof_path text;
CREATE UNIQUE INDEX deposit_proof_once ON public.deposit_requests(proof_path) WHERE proof_path IS NOT NULL;
CREATE TABLE public.notifications (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES auth.users(id), event_key text NOT NULL, title text NOT NULL, body text NOT NULL, destination text NOT NULL DEFAULT 'overview', read_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,event_key));
GRANT SELECT ON public.notifications TO authenticated;
GRANT UPDATE(read_at) ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "recipient reads notifications" ON public.notifications FOR SELECT TO authenticated USING (user_id=auth.uid());
CREATE POLICY "recipient marks read" ON public.notifications FOR UPDATE TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
CREATE FUNCTION public.notify_state_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE recipient uuid; heading text; detail text; dest text; event text;
BEGIN
 IF TG_TABLE_NAME='profiles' THEN recipient:=NEW.id; heading:='Welcome to KeyVault'; detail:='Your account is ready.'; dest:='overview'; event:='signup:'||NEW.id;
 ELSIF TG_TABLE_NAME='orders' THEN
  IF TG_OP='UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  IF NEW.status NOT IN ('paid','refunded') THEN RETURN NEW; END IF;
  recipient:=NEW.user_id; heading:=CASE WHEN NEW.status='paid' THEN 'Purchase complete — keys ready' ELSE 'Order refunded' END; detail:=CASE WHEN NEW.status='paid' THEN 'Your keys are available in My purchases.' ELSE 'Your refund has been added to your wallet. Refunded keys are unavailable.' END; dest:='purchases'; event:='order:'||NEW.id||':'||NEW.status;
 ELSIF TG_TABLE_NAME='deposit_requests' THEN
  IF TG_OP='UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  recipient:=NEW.user_id; heading:='Deposit '||NEW.status; detail:=CASE WHEN NEW.status='approved' THEN 'Your deposit was verified and credited to your wallet.' WHEN NEW.status='rejected' THEN coalesce(nullif(NEW.admin_note,''),'Your deposit was rejected. Contact support for details.') ELSE 'Your deposit is waiting for review.' END; dest:='wallet'; event:='deposit:'||NEW.id||':'||NEW.status;
 ELSIF TG_TABLE_NAME='reseller_memberships' THEN
  IF TG_OP='UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.expires_at IS NOT DISTINCT FROM OLD.expires_at THEN RETURN NEW; END IF;
  recipient:=NEW.user_id; heading:='Membership '||NEW.status; detail:=CASE WHEN NEW.status='active' THEN 'Your reseller membership is active until '||NEW.expires_at::text WHEN NEW.status='expired' THEN 'Your membership expired. Renew to restore wholesale access.' ELSE coalesce(nullif(NEW.review_note,''),'Your membership status has been updated.') END; dest:='membership'; event:='membership:'||NEW.id||':'||NEW.status||':'||coalesce(NEW.expires_at::text,'none');
 ELSIF TG_TABLE_NAME='support_messages' THEN
  SELECT user_id INTO recipient FROM public.support_tickets WHERE id=NEW.ticket_id;
  IF recipient=NEW.author_id THEN RETURN NEW; END IF;
  heading:='Support replied'; detail:='A new reply is available on your support ticket.'; dest:='support'; event:='support:'||NEW.id;
 ELSIF TG_TABLE_NAME='payments' THEN
  IF NEW.status NOT IN ('succeeded','failed') OR NEW.status IS NOT DISTINCT FROM OLD.status THEN RETURN NEW; END IF;
  recipient:=NEW.user_id; heading:='Online payment '||NEW.status; detail:=CASE WHEN NEW.status='succeeded' THEN 'Your verified payment has been credited to your wallet.' ELSE 'Your payment was not confirmed. Check payment history before retrying.' END; dest:='wallet'; event:='payment:'||NEW.id||':'||NEW.status;
 END IF;
 IF recipient IS NOT NULL THEN INSERT INTO public.notifications(user_id,event_key,title,body,destination) VALUES(recipient,event,heading,detail,dest) ON CONFLICT(user_id,event_key) DO NOTHING; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.notify_state_change() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER notify_signup AFTER INSERT ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.notify_state_change();
CREATE TRIGGER notify_order AFTER INSERT OR UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.notify_state_change();
CREATE TRIGGER notify_deposit AFTER INSERT OR UPDATE ON public.deposit_requests FOR EACH ROW EXECUTE FUNCTION public.notify_state_change();
CREATE TRIGGER notify_membership AFTER INSERT OR UPDATE ON public.reseller_memberships FOR EACH ROW EXECUTE FUNCTION public.notify_state_change();
CREATE TRIGGER notify_support AFTER INSERT ON public.support_messages FOR EACH ROW EXECUTE FUNCTION public.notify_state_change();
CREATE TRIGGER notify_payment AFTER UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.notify_state_change();