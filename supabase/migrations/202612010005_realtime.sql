begin;
create table public.hb_changes(hostel_id text primary key references private.hostels,revision bigint not null default 0);
alter table public.hb_changes enable row level security;
revoke all on public.hb_changes from public,anon,authenticated;
grant select on public.hb_changes to authenticated;
create function public.hb_can_watch_hostel(hid text) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from private.profiles where id=auth.uid() and hostel_id=hid and deleted_at is null)
$$;
revoke all on function public.hb_can_watch_hostel(text) from public,anon;
grant execute on function public.hb_can_watch_hostel(text) to authenticated;
create policy hb_changes_read on public.hb_changes for select to authenticated using(public.hb_can_watch_hostel(hostel_id));
create function private.signal_change() returns trigger language plpgsql security definer set search_path='' as $$
declare hid text; target_user uuid; begin
  if tg_table_name in ('orders','listings','profiles') then hid:=coalesce(new.hostel_id,old.hostel_id);
  elsif tg_table_name='hostels' then hid:=new.id;
  elsif tg_table_name='messages' then select hostel_id into hid from private.orders where id=new.order_id;
  elsif tg_table_name='notifications' then select hostel_id into hid from private.profiles where id=new.user_id;
  elsif tg_table_name='reviews' then select hostel_id into hid from private.profiles where id=new.seller_id;
  end if;
  if hid is not null then insert into public.hb_changes(hostel_id,revision) values(hid,1) on conflict(hostel_id) do update set revision=public.hb_changes.revision+1; end if;
  if tg_table_name='profiles' then
    if old.hostel_id is distinct from new.hostel_id and old.hostel_id is not null then
      insert into public.hb_changes(hostel_id,revision) values(old.hostel_id,1) on conflict(hostel_id) do update set revision=public.hb_changes.revision+1;
    end if;
  end if;
  return new;
end $$;
revoke all on function private.signal_change() from public,anon,authenticated;
create trigger hb_hostel_change after insert or update on private.hostels for each row execute function private.signal_change();
create trigger hb_profile_change after insert or update on private.profiles for each row execute function private.signal_change();
create trigger hb_listing_change after insert or update on private.listings for each row execute function private.signal_change();
create trigger hb_order_change after insert or update on private.orders for each row execute function private.signal_change();
create trigger hb_message_change after insert on private.messages for each row execute function private.signal_change();
create trigger hb_notification_change after insert on private.notifications for each row execute function private.signal_change();
create trigger hb_review_change after insert or update on private.reviews for each row execute function private.signal_change();
alter publication supabase_realtime add table public.hb_changes;
commit;
