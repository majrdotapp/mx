/*
 * User
 */
ALTER TABLE "User" RENAME TO app_user;

ALTER TABLE app_user RENAME COLUMN "createdAt" TO created_at;
ALTER TABLE app_user RENAME COLUMN "updatedAt" TO updated_at;
ALTER TABLE app_user RENAME COLUMN "deletedAt" TO deleted_at;
ALTER TABLE app_user RENAME COLUMN "lastLoginAt" TO last_login_at;
ALTER TABLE app_user RENAME COLUMN "activeCampaignId" TO active_campaign_id;
ALTER TABLE app_user RENAME COLUMN "cognitoUserId" TO cognito_user_id;
ALTER TABLE app_user RENAME COLUMN "firstName" TO first_name;
ALTER TABLE app_user RENAME COLUMN "lastName" TO last_name;
ALTER TABLE app_user RENAME COLUMN "imageMediaId" TO image_media_id;
ALTER TABLE app_user RENAME COLUMN "isAdmin" TO is_admin;


/*
 * Artist
 */
ALTER TABLE "Artist" RENAME TO artist;

ALTER TABLE artist RENAME COLUMN "createdAt" TO created_at;
ALTER TABLE artist RENAME COLUMN "updatedAt" TO updated_at;
ALTER TABLE artist RENAME COLUMN "deletedAt" TO deleted_at;
ALTER TABLE artist RENAME COLUMN "alternativeName" TO alternative_name;
ALTER TABLE artist RENAME COLUMN "imageMediaId" TO image_media_id;


/*
 * ArtistFollow
 */
ALTER TABLE "ArtistFollow" RENAME TO artist_follow;

ALTER TABLE artist_follow RENAME COLUMN "userId" TO user_id;
ALTER TABLE artist_follow RENAME COLUMN "artistId" TO artist_id;
ALTER TABLE artist_follow RENAME COLUMN "assignedAt" TO assigned_at;


/*
 * ArtistMember
 */
ALTER TABLE "ArtistMember" RENAME TO artist_member;

ALTER TABLE artist_member RENAME COLUMN "userId" TO user_id;
ALTER TABLE artist_member RENAME COLUMN "artistId" TO artist_id;
ALTER TABLE artist_member RENAME COLUMN "isHidden" TO is_hidden;
ALTER TABLE artist_member RENAME COLUMN "assignedAt" TO assigned_at;


/*
 * Song
 */
ALTER TABLE "Song" RENAME TO song;

ALTER TABLE song RENAME COLUMN "createdAt" TO created_at;
ALTER TABLE song RENAME COLUMN "updatedAt" TO updated_at;
ALTER TABLE song RENAME COLUMN "deletedAt" TO deleted_at;
ALTER TABLE song RENAME COLUMN "updatedById" TO updated_by_id;
ALTER TABLE song RENAME COLUMN "isShared" TO is_shared;
ALTER TABLE song RENAME COLUMN "targetReleaseDate" TO target_release_date;
ALTER TABLE song RENAME COLUMN "artistId" TO artist_id;
ALTER TABLE song RENAME COLUMN "isReleased" TO is_released;


/*
 * SongStatus
 */
ALTER TYPE "SongStatus" RENAME TO song_status;


/*
 * Asset
 */
ALTER TABLE "Asset" RENAME TO asset;

ALTER TABLE asset RENAME COLUMN "createdAt" TO created_at;
ALTER TABLE asset RENAME COLUMN "updatedAt" TO updated_at;
ALTER TABLE asset RENAME COLUMN "deletedAt" TO deleted_at;
ALTER TABLE asset RENAME COLUMN "createdById" TO created_by_id;
ALTER TABLE asset RENAME COLUMN "updatedById" TO updated_by_id;
ALTER TABLE asset RENAME COLUMN "songId" TO song_id;


/*
 * AssetType
 */
ALTER TYPE "AssetType" RENAME TO asset_type;


/*
 * AssetVersion
 */
ALTER TABLE "AssetVersion" RENAME TO asset_version;

ALTER TABLE asset_version RENAME COLUMN "createdAt" TO created_at;
ALTER TABLE asset_version RENAME COLUMN "updatedAt" TO updated_at;
ALTER TABLE asset_version RENAME COLUMN "deletedAt" TO deleted_at;
ALTER TABLE asset_version RENAME COLUMN "assetId" TO asset_id;


/*
 * AssetVersionMedia
 */
ALTER TABLE "AssetVersionMedia" RENAME TO asset_version_media;

ALTER TABLE asset_version_media RENAME COLUMN "assetVersionId" TO asset_version_id;
ALTER TABLE asset_version_media RENAME COLUMN "mediaId" TO media_id;


/*
 * Media
 */
ALTER TABLE "Media" RENAME TO media;

ALTER TABLE media RENAME COLUMN "createdAt" TO created_at;
ALTER TABLE media RENAME COLUMN "updatedAt" TO updated_at;
ALTER TABLE media RENAME COLUMN "deletedAt" TO deleted_at;
ALTER TABLE media RENAME COLUMN "createdById" TO created_by_id;
ALTER TABLE media RENAME COLUMN "updatedById" TO updated_by_id;


/*
 * Lyrics
 */
ALTER TABLE "Lyrics" RENAME TO lyrics;

ALTER TABLE lyrics RENAME COLUMN "songId" TO song_id;
ALTER TABLE lyrics RENAME COLUMN "currentVersionId" TO current_version_id;


/*
 * LyricsVersion
 */
ALTER TABLE "LyricsVersion" RENAME TO lyrics_version;

ALTER TABLE lyrics_version RENAME COLUMN "createdAt" TO created_at;
ALTER TABLE lyrics_version RENAME COLUMN "updatedAt" TO updated_at;
ALTER TABLE lyrics_version RENAME COLUMN "deletedAt" TO deleted_at;
ALTER TABLE lyrics_version RENAME COLUMN "createdById" TO created_by_id;
ALTER TABLE lyrics_version RENAME COLUMN "updatedById" TO updated_by_id;
ALTER TABLE lyrics_version RENAME COLUMN "lyricsId" TO lyrics_id;
ALTER TABLE lyrics_version RENAME COLUMN "isLocked" TO is_locked;


/*
 * InviteCode
 */
ALTER TABLE "InviteCode" RENAME TO invite_code;
ALTER TABLE invite_code RENAME COLUMN "createdAt" TO created_at;
ALTER TABLE invite_code RENAME COLUMN "updatedAt" TO updated_at;
ALTER TABLE invite_code RENAME COLUMN "deletedAt" TO deleted_at;
ALTER TABLE invite_code RENAME COLUMN "isClaimed" TO is_claimed;
ALTER TABLE invite_code RENAME COLUMN "claimedAt" TO claimed_at;
ALTER TABLE invite_code RENAME COLUMN "claimedByUserId" TO claimed_by_user_id;


/*
 * Constraints
 */

-- AlterTable
ALTER TABLE "app_user" RENAME CONSTRAINT "User_pkey" TO "app_user_pkey";

-- AlterTable
ALTER TABLE "artist" RENAME CONSTRAINT "Artist_pkey" TO "artist_pkey";

-- AlterTable
ALTER TABLE "artist_follow" RENAME CONSTRAINT "ArtistFollow_pkey" TO "artist_follow_pkey";

-- AlterTable
ALTER TABLE "artist_member" RENAME CONSTRAINT "ArtistMember_pkey" TO "artist_member_pkey";

-- AlterTable
ALTER TABLE "asset" RENAME CONSTRAINT "Asset_pkey" TO "asset_pkey";

-- AlterTable
ALTER TABLE "asset_version" RENAME CONSTRAINT "AssetVersion_pkey" TO "asset_version_pkey";

-- AlterTable
ALTER TABLE "asset_version_media" RENAME CONSTRAINT "AssetVersionMedia_pkey" TO "asset_version_media_pkey";

-- AlterTable
ALTER TABLE "invite_code" RENAME CONSTRAINT "InviteCode_pkey" TO "invite_code_pkey";

-- AlterTable
ALTER TABLE "lyrics" RENAME CONSTRAINT "Lyrics_pkey" TO "lyrics_pkey";

-- AlterTable
ALTER TABLE "lyrics_version" RENAME CONSTRAINT "LyricsVersion_pkey" TO "lyrics_version_pkey";

-- AlterTable
ALTER TABLE "media" RENAME CONSTRAINT "Media_pkey" TO "media_pkey";

-- AlterTable
ALTER TABLE "song" RENAME CONSTRAINT "Song_pkey" TO "song_pkey";

-- RenameForeignKey
ALTER TABLE "app_user" RENAME CONSTRAINT "User_imageMediaId_fkey" TO "app_user_image_media_id_fkey";

-- RenameForeignKey
ALTER TABLE "artist" RENAME CONSTRAINT "Artist_imageMediaId_fkey" TO "artist_image_media_id_fkey";

-- RenameForeignKey
ALTER TABLE "artist_follow" RENAME CONSTRAINT "ArtistFollow_artistId_fkey" TO "artist_follow_artist_id_fkey";

-- RenameForeignKey
ALTER TABLE "artist_follow" RENAME CONSTRAINT "ArtistFollow_userId_fkey" TO "artist_follow_user_id_fkey";

-- RenameForeignKey
ALTER TABLE "artist_member" RENAME CONSTRAINT "ArtistMember_artistId_fkey" TO "artist_member_artist_id_fkey";

-- RenameForeignKey
ALTER TABLE "artist_member" RENAME CONSTRAINT "ArtistMember_userId_fkey" TO "artist_member_user_id_fkey";

-- RenameForeignKey
ALTER TABLE "asset" RENAME CONSTRAINT "Asset_createdById_fkey" TO "asset_created_by_id_fkey";

-- RenameForeignKey
ALTER TABLE "asset" RENAME CONSTRAINT "Asset_songId_fkey" TO "asset_song_id_fkey";

-- RenameForeignKey
ALTER TABLE "asset" RENAME CONSTRAINT "Asset_updatedById_fkey" TO "asset_updated_by_id_fkey";

-- RenameForeignKey
ALTER TABLE "asset_version" RENAME CONSTRAINT "AssetVersion_assetId_fkey" TO "asset_version_asset_id_fkey";

-- RenameForeignKey
ALTER TABLE "asset_version_media" RENAME CONSTRAINT "AssetVersionMedia_assetVersionId_fkey" TO "asset_version_media_asset_version_id_fkey";

-- RenameForeignKey
ALTER TABLE "asset_version_media" RENAME CONSTRAINT "AssetVersionMedia_mediaId_fkey" TO "asset_version_media_media_id_fkey";

-- RenameForeignKey
ALTER TABLE "invite_code" RENAME CONSTRAINT "InviteCode_claimedByUserId_fkey" TO "invite_code_claimed_by_user_id_fkey";

-- RenameForeignKey
ALTER TABLE "lyrics" RENAME CONSTRAINT "Lyrics_currentVersionId_fkey" TO "lyrics_current_version_id_fkey";

-- RenameForeignKey
ALTER TABLE "lyrics" RENAME CONSTRAINT "Lyrics_songId_fkey" TO "lyrics_song_id_fkey";

-- RenameForeignKey
ALTER TABLE "lyrics_version" RENAME CONSTRAINT "LyricsVersion_createdById_fkey" TO "lyrics_version_created_by_id_fkey";

-- RenameForeignKey
ALTER TABLE "lyrics_version" RENAME CONSTRAINT "LyricsVersion_lyricsId_fkey" TO "lyrics_version_lyrics_id_fkey";

-- RenameForeignKey
ALTER TABLE "lyrics_version" RENAME CONSTRAINT "LyricsVersion_updatedById_fkey" TO "lyrics_version_updated_by_id_fkey";

-- RenameForeignKey
ALTER TABLE "media" RENAME CONSTRAINT "Media_createdById_fkey" TO "media_created_by_id_fkey";

-- RenameForeignKey
ALTER TABLE "media" RENAME CONSTRAINT "Media_updatedById_fkey" TO "media_updated_by_id_fkey";

-- RenameForeignKey
ALTER TABLE "song" RENAME CONSTRAINT "Song_artistId_fkey" TO "song_artist_id_fkey";

-- RenameForeignKey
ALTER TABLE "song" RENAME CONSTRAINT "Song_updatedById_fkey" TO "song_updated_by_id_fkey";

-- RenameIndex
ALTER INDEX "User_cognitoUserId_key" RENAME TO "app_user_cognito_user_id_key";

-- RenameIndex
ALTER INDEX "User_email_key" RENAME TO "app_user_email_key";

-- RenameIndex
ALTER INDEX "User_phone_key" RENAME TO "app_user_phone_key";

-- RenameIndex
ALTER INDEX "User_username_key" RENAME TO "app_user_username_key";

-- RenameIndex
ALTER INDEX "Artist_slug_key" RENAME TO "artist_slug_key";

-- RenameIndex
ALTER INDEX "Lyrics_songId_key" RENAME TO "lyrics_song_id_key";

