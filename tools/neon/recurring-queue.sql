-- Isolated Neon review only, after canonical schema and identity reconciliation.
-- Grant EXECUTE on the two functions explicitly to a dedicated worker login.
-- No client grants. Never apply to production before recurring manual posting is migrated.
create schema if not exists khataflow_jobs;
revoke all on schema khataflow_jobs from public, authenticated, anonymous;

create table khataflow_jobs.recurring_jobs (
  id uuid primary key default gen_random_uuid(),
  rule_id uuid not null,
  due_on date not null,
  state text not null default 'pending' check (state in ('pending','posted','skipped','failed')),
  attempts integer not null default 0 check (attempts between 0 and 5),
  available_at timestamptz not null default now(),
  transaction_id uuid,
  created_at timestamptz not null default now(),
  unique (rule_id,due_on)
);
alter table khataflow_jobs.recurring_jobs enable row level security;
revoke all on khataflow_jobs.recurring_jobs from public, authenticated, anonymous;
create index recurring_jobs_ready on khataflow_jobs.recurring_jobs(available_at,id) where state='pending';

-- Bound work per invocation. Nepal business day; no client-supplied timestamps.
create function khataflow_jobs.enqueue_due(_limit integer default 50)
returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
  if _limit is null or _limit not between 1 and 100 then raise exception 'Invalid batch size'; end if;
  insert into khataflow_jobs.recurring_jobs(rule_id,due_on)
  select r.id,r.next_due_date from public.recurring_transactions r
  where r.auto_create and not r.is_paused
    and r.next_due_date >= r.start_date
    and r.next_due_date <= (now() at time zone 'Asia/Kathmandu')::date
    and (r.end_date is null or r.next_due_date <= r.end_date)
    and not exists (select 1 from khataflow_jobs.recurring_jobs j where j.rule_id=r.id and j.due_on=r.next_due_date)
  order by r.next_due_date,r.id limit _limit
  on conflict (rule_id,due_on) do nothing;
  get diagnostics n=row_count;
  return n;
end $$;

-- A worker owns the row until commit. Posting, schedule advancement and acknowledgement
-- are atomic. Exceptions rollback those effects before scheduling a bounded retry.
create function khataflow_jobs.process_one()
returns text language plpgsql security definer set search_path='' as $$
declare j khataflow_jobs.recurring_jobs%rowtype;
  r public.recurring_transactions%rowtype;
  next_due date;
  tx uuid;
begin
  select * into j from khataflow_jobs.recurring_jobs
    where state='pending' and available_at<=now() order by available_at,id
    limit 1 for update skip locked;
  if not found then return 'empty'; end if;
  begin
    select * into r from public.recurring_transactions where id=j.rule_id for update;
    if not found or r.is_paused or not r.auto_create or r.next_due_date<>j.due_on
      or j.due_on<r.start_date or (r.end_date is not null and j.due_on>r.end_date)
      or j.due_on>(now() at time zone 'Asia/Kathmandu')::date then
      update khataflow_jobs.recurring_jobs set state='skipped' where id=j.id;
      return 'skipped';
    end if;
    -- Deliberately limited to same-currency personal income/expenses. FX and transfers
    -- require the canonical financial service and are not silently approximated.
    if r.kind not in ('income','expense') or r.to_account_id is not null
      or not exists(select 1 from public.profiles p where p.user_id=r.user_id and p.base_currency=r.currency)
      or not exists(select 1 from public.accounts a where a.id=r.account_id and a.user_id=r.user_id
        and a.currency=r.currency and not a.is_archived)
      or (r.category_id is not null and not exists(select 1 from public.categories c where c.id=r.category_id
        and c.user_id=r.user_id and not c.is_archived and c.kind::text=r.kind::text))
      then raise exception 'Schedule needs financial review'; end if;
    next_due := case r.frequency::text
      when 'daily' then j.due_on+1
      when 'weekly' then j.due_on+7
      when 'biweekly' then j.due_on+14
      when 'monthly' then (j.due_on+interval '1 month')::date
      when 'quarterly' then (j.due_on+interval '3 months')::date
      when 'yearly' then (j.due_on+interval '1 year')::date
      when 'custom' then j.due_on+r.interval_days
      else null end;
    if next_due is null or next_due<=j.due_on then raise exception 'Invalid recurrence'; end if;
    insert into public.transactions(user_id,kind,account_id,category_id,amount_minor,currency,
      fx_rate,base_amount_minor,occurred_at,description)
    values(r.user_id,r.kind,r.account_id,r.category_id,r.amount_minor,r.currency,1,r.amount_minor,
      now(),coalesce(r.description,r.name)) returning id into tx;
    update public.recurring_transactions set next_due_date=next_due,last_executed_at=now() where id=r.id;
    update khataflow_jobs.recurring_jobs set state='posted',transaction_id=tx where id=j.id;
    return 'posted';
  exception when others then
    update khataflow_jobs.recurring_jobs set attempts=j.attempts+1,
      state=case when j.attempts+1>=5 then 'failed' else 'pending' end,
      available_at=now()+interval '1 minute' * power(2,j.attempts)
      where id=j.id;
    return 'deferred';
  end;
end $$;
revoke all on function khataflow_jobs.enqueue_due(integer) from public, authenticated, anonymous;
revoke all on function khataflow_jobs.process_one() from public, authenticated, anonymous;
