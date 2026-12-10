-- Family Tapes: run this once in the Supabase SQL editor.

create table if not exists tapes (
  id uuid primary key default gen_random_uuid(),
  family_code text not null,
  number int not null,
  released_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists questions (
  id uuid primary key default gen_random_uuid(),
  family_code text not null,
  tape_id uuid not null references tapes(id) on delete cascade,
  asked_by text not null,
  text text not null,
  photo_path text,
  created_at timestamptz not null default now()
);

create table if not exists answers (
  id uuid primary key default gen_random_uuid(),
  family_code text not null,
  tape_id uuid not null references tapes(id) on delete cascade,
  question_id uuid not null references questions(id) on delete cascade,
  name text not null,
  audio_path text not null,
  seconds int,
  created_at timestamptz not null default now()
);

create index if not exists tapes_family on tapes(family_code);
create index if not exists questions_tape on questions(tape_id);
create index if not exists answers_tape on answers(tape_id);

grant select, insert, update on tapes, questions, answers to anon;

-- Hackathon demo: open access for the anon key, scoped in the app by family code.
alter table tapes enable row level security;
alter table questions enable row level security;
alter table answers enable row level security;

create policy "anon all tapes" on tapes for all to anon using (true) with check (true);
create policy "anon all questions" on questions for all to anon using (true) with check (true);
create policy "anon all answers" on answers for all to anon using (true) with check (true);

-- Audio storage
insert into storage.buckets (id, name, public) values ('answers', 'answers', true)
on conflict (id) do nothing;

create policy "anon upload answers" on storage.objects for insert to anon with check (bucket_id = 'answers');
create policy "anon read answers" on storage.objects for select to anon using (bucket_id = 'answers');

-- Realtime: live updates when someone asks, answers or releases
alter publication supabase_realtime add table tapes, questions, answers;
