-- Additive: a new table for the user's Pocket name and avatar. Existing tables are untouched,
-- so code that does not know about profiles keeps working.

-- CreateTable
CREATE TABLE "UserProfile" (
    "userId" TEXT NOT NULL,
    "displayName" TEXT,
    "avatarEmoji" TEXT,
    "avatarImage" BYTEA,
    "avatarMimeType" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserProfile_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Same as every other app table (see 20261130114800_enable_rls): RLS on, no policies; the API owns the table.
ALTER TABLE "UserProfile" ENABLE ROW LEVEL SECURITY;
