-- Enable RLS on public application tables. No FORCE, no policies.
-- The API/worker connect as the table owner, which bypasses RLS unless FORCE is set.
-- anon/authenticated are denied by default. ALTER TABLE ... ENABLE is idempotent.

ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TelegramSession" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Folder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "File" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "UploadJob" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "DownloadJob" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SyncState" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Device" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "_prisma_migrations" ENABLE ROW LEVEL SECURITY;

-- One-off prod snapshot; skip on databases that do not have it.
DO $$
BEGIN
  IF to_regclass('public.file_status_backup_20261130') IS NOT NULL THEN
    EXECUTE 'ALTER TABLE file_status_backup_20261130 ENABLE ROW LEVEL SECURITY';
  END IF;
END $$;
