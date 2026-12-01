-- Read-only: every Razorpay subscription linked to these clients, newest first
select c.name, s.razorpay_subscription_id, s.status, s.payment_method, s.amount_minor / 100 as amount, s.currency,
       s.current_period_start, s.current_period_end, s.charge_at at time zone 'Asia/Kolkata' as next_charge_ist,
       s.created_at at time zone 'Asia/Kolkata' as created_ist, s.purpose, c.paid_till, c.subscription_status
from public.subscriptions s join public.clients c on c.id = s.client_id
where c.name in ('Somashekar', 'Yuktika Hota', 'Anish Chacko', 'Atharva Chandhere')
order by c.name, s.created_at desc;
