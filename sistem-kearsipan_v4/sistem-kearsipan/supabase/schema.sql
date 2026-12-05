-- =====================================================================
--  Arsipku v3 — Skema database Supabase
--  Jalankan SEKALI di: Supabase Dashboard → SQL Editor → New query → Run
--  Aman dijalankan ulang (idempotent).
--
--  Model keamanan: setiap akun hanya bisa melihat & mengubah arsipnya
--  sendiri (Row Level Security berdasarkan user_id = auth.uid()).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Profil pengguna (dibuat otomatis saat daftar)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
    id          uuid primary key references auth.users (id) on delete cascade,
    nama        text not null check (char_length(trim(nama)) between 1 and 60),
    created_at  timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.profiles (id, nama)
    values (
        new.id,
        left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'nama'), ''), split_part(new.email, '@', 1)), 60)
    )
    on conflict (id) do nothing;
    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- 2. Surat (masuk & keluar) = arsip
-- ---------------------------------------------------------------------
create table if not exists public.surat (
    id                uuid primary key default gen_random_uuid(),
    user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
    jenis             text not null check (jenis in ('masuk', 'keluar')),
    nomor_agenda      integer,
    tanggal           date not null,
    no_surat          text not null check (char_length(trim(no_surat)) between 1 and 50),
    pihak             text not null check (char_length(trim(pihak)) between 1 and 100),
    perihal           text not null check (char_length(trim(perihal)) between 1 and 300),
    kode_klasifikasi  text check (kode_klasifikasi is null or char_length(kode_klasifikasi) <= 20),
    lokasi            text check (lokasi is null or char_length(lokasi) <= 60),
    file_path         text,
    file_name         text check (file_name is null or char_length(file_name) <= 200),
    created_at        timestamptz not null default now(),
    updated_at        timestamptz not null default now()
);

-- v3.1 — Retensi arsip (Jadwal Retensi Arsip / JRA)
--   retensi_aktif   : lama (tahun) arsip berstatus AKTIF sejak tanggal surat
--   retensi_inaktif : lama (tahun) arsip berstatus INAKTIF setelah masa aktif
--   nasib_akhir     : keputusan setelah masa inaktif berakhir
--   tindakan_akhir  : tindakan yang sudah dilakukan (dimusnahkan / diserahkan ke arsip statis)
alter table public.surat
    add column if not exists retensi_aktif    smallint not null default 2
        check (retensi_aktif between 0 and 50),
    add column if not exists retensi_inaktif  smallint not null default 3
        check (retensi_inaktif between 0 and 50),
    add column if not exists nasib_akhir      text not null default 'Musnah'
        check (nasib_akhir in ('Musnah', 'Permanen', 'Dinilai Kembali')),
    add column if not exists tindakan_akhir   text
        check (tindakan_akhir is null or tindakan_akhir in ('Dimusnahkan', 'Diserahkan')),
    add column if not exists tanggal_tindakan date,
    add column if not exists catatan_tindakan text
        check (catatan_tindakan is null or char_length(catatan_tindakan) <= 200);

-- Nomor surat tidak boleh ganda (tidak peka huruf besar/kecil) per akun & jenis
create unique index if not exists surat_no_unik
    on public.surat (user_id, jenis, lower(no_surat));
create index if not exists surat_user_jenis_tanggal
    on public.surat (user_id, jenis, tanggal desc);

-- Nomor agenda otomatis: urut per akun, per jenis, per tahun
create or replace function public.set_nomor_agenda()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    if new.nomor_agenda is null then
        select coalesce(max(s.nomor_agenda), 0) + 1
          into new.nomor_agenda
          from public.surat s
         where s.user_id = new.user_id
           and s.jenis = new.jenis
           and extract(year from s.tanggal) = extract(year from new.tanggal);
    end if;
    return new;
end;
$$;

drop trigger if exists surat_nomor_agenda on public.surat;
create trigger surat_nomor_agenda
    before insert on public.surat
    for each row execute function public.set_nomor_agenda();

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.updated_at := now();
    return new;
end;
$$;

drop trigger if exists surat_updated_at on public.surat;
create trigger surat_updated_at
    before update on public.surat
    for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- 3. Disposisi (hanya untuk surat masuk)
-- ---------------------------------------------------------------------
create table if not exists public.disposisi (
    id           uuid primary key default gen_random_uuid(),
    user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
    surat_id     uuid not null references public.surat (id) on delete cascade,
    tujuan       text not null check (char_length(trim(tujuan)) between 1 and 100),
    instruksi    text not null check (char_length(trim(instruksi)) between 1 and 300),
    batas_waktu  date,
    status       text not null default 'Baru' check (status in ('Baru', 'Diproses', 'Selesai')),
    created_at   timestamptz not null default now()
);
create index if not exists disposisi_surat on public.disposisi (surat_id);

-- ---------------------------------------------------------------------
-- 4. Peminjaman (terhubung ke satu arsip/surat tertentu)
-- ---------------------------------------------------------------------
create table if not exists public.peminjaman (
    id                    uuid primary key default gen_random_uuid(),
    user_id               uuid not null default auth.uid() references auth.users (id) on delete cascade,
    surat_id              uuid not null references public.surat (id) on delete restrict,
    nama_peminjam         text not null check (char_length(trim(nama_peminjam)) between 1 and 60),
    unit                  text check (unit is null or char_length(unit) <= 60),
    kontak                text check (kontak is null or char_length(kontak) <= 60),
    tanggal_pinjam        date not null,
    tanggal_kembali       date not null,
    tanggal_dikembalikan  date,
    created_at            timestamptz not null default now(),
    constraint batas_setelah_pinjam check (tanggal_kembali >= tanggal_pinjam),
    constraint kembali_setelah_pinjam check (tanggal_dikembalikan is null or tanggal_dikembalikan >= tanggal_pinjam)
);

-- Satu arsip hanya boleh punya SATU peminjaman aktif
create unique index if not exists peminjaman_satu_aktif
    on public.peminjaman (surat_id) where tanggal_dikembalikan is null;
create index if not exists peminjaman_user on public.peminjaman (user_id, tanggal_pinjam desc);

-- ---------------------------------------------------------------------
-- 5. Row Level Security
-- ---------------------------------------------------------------------
alter table public.profiles   enable row level security;
alter table public.surat      enable row level security;
alter table public.disposisi  enable row level security;
alter table public.peminjaman enable row level security;

revoke all on public.profiles, public.surat, public.disposisi, public.peminjaman from anon;
grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.surat, public.disposisi, public.peminjaman to authenticated;

-- Profil: hanya milik sendiri
drop policy if exists "profil milik sendiri - baca" on public.profiles;
create policy "profil milik sendiri - baca" on public.profiles
    for select to authenticated using (id = (select auth.uid()));

drop policy if exists "profil milik sendiri - ubah" on public.profiles;
create policy "profil milik sendiri - ubah" on public.profiles
    for update to authenticated
    using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Surat: hanya milik sendiri
drop policy if exists "surat milik sendiri" on public.surat;
create policy "surat milik sendiri" on public.surat
    for all to authenticated
    using (user_id = (select auth.uid()))
    with check (user_id = (select auth.uid()));

-- Disposisi: milik sendiri DAN suratnya harus surat masuk milik sendiri
drop policy if exists "disposisi milik sendiri" on public.disposisi;
create policy "disposisi milik sendiri" on public.disposisi
    for all to authenticated
    using (user_id = (select auth.uid()))
    with check (
        user_id = (select auth.uid())
        and exists (
            select 1 from public.surat s
             where s.id = surat_id and s.user_id = (select auth.uid()) and s.jenis = 'masuk'
        )
    );

-- Peminjaman: milik sendiri DAN arsipnya harus milik sendiri
drop policy if exists "peminjaman milik sendiri" on public.peminjaman;
create policy "peminjaman milik sendiri" on public.peminjaman
    for all to authenticated
    using (user_id = (select auth.uid()))
    with check (
        user_id = (select auth.uid())
        and exists (select 1 from public.surat s where s.id = surat_id and s.user_id = (select auth.uid()))
    );

-- ---------------------------------------------------------------------
-- 6. Storage: bucket privat untuk scan surat (maks 5 MB; PDF/JPG/PNG/WebP)
--    Struktur path: <user_id>/<surat_id>/<nama-file>
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('scan-surat', 'scan-surat', false, 5242880,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
    set public = excluded.public,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "scan surat - baca milik sendiri" on storage.objects;
create policy "scan surat - baca milik sendiri" on storage.objects
    for select to authenticated
    using (bucket_id = 'scan-surat' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "scan surat - unggah milik sendiri" on storage.objects;
create policy "scan surat - unggah milik sendiri" on storage.objects
    for insert to authenticated
    with check (bucket_id = 'scan-surat' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "scan surat - ubah milik sendiri" on storage.objects;
create policy "scan surat - ubah milik sendiri" on storage.objects
    for update to authenticated
    using (bucket_id = 'scan-surat' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "scan surat - hapus milik sendiri" on storage.objects;
create policy "scan surat - hapus milik sendiri" on storage.objects
    for delete to authenticated
    using (bucket_id = 'scan-surat' and (storage.foldername(name))[1] = (select auth.uid())::text);
