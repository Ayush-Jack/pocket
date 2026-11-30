-- User folders: list files by folder and count them per folder.
-- Additive only: no table or column changes. Folder and File.folderId already exist.
CREATE INDEX IF NOT EXISTS "File_userId_folderId_idx" ON "File"("userId", "folderId");
