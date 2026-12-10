import "server-only";
import { and, asc, desc, eq, gte, ilike, inArray, lte, ne, or, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  comments,
  follows,
  likes,
  matches,
  messages,
  photos,
  stories,
  subscriptions,
  users,
} from "@/db/schema";
import { calculateAge, getBirthDateRangeForAge } from "./pricing";
import type {
  Conversation,
  CurrentUser,
  FeedResponse,
  Profile,
  ProfileComment,
  StoryItem,
} from "./types";

export function profileFromUser(
  user: typeof users.$inferSelect,
  extra: Partial<
    Pick<
      Profile,
      | "isLiked"
      | "matchId"
      | "likesCount"
      | "followersCount"
      | "publicationsCount"
      | "isFollowing"
      | "isFollowedBy"
      | "comments"
    >
  > = {},
): Profile {
  let lastActiveText = "Hors ligne";
  if (user.isOnline) {
    lastActiveText = "En ligne";
  } else if (user.lastActiveAt) {
    const diffMin = Math.round((Date.now() - new Date(user.lastActiveAt).getTime()) / 60_000);
    if (diffMin < 60) lastActiveText = `Actif il y a ${Math.max(1, diffMin)} min`;
    else if (diffMin < 1440) lastActiveText = `Actif il y a ${Math.round(diffMin / 60)} h`;
    else lastActiveText = "Actif récemment";
  }

  return {
    id: user.id,
    name: user.name,
    username: user.username || user.name.toLowerCase().replace(/[^a-z0-9]/g, "_").slice(0, 30),
    age: calculateAge(user.birthDate),
    gender: user.gender,
    countryCode: user.countryCode,
    city: user.city || "",
    neighborhood: user.neighborhood || "",
    contactInfo: "",
    profession: user.profession || "",
    bio: user.bio || "",
    avatarUrl: user.avatarUrl,
    photos: user.avatarUrl ? [user.avatarUrl] : [],
    storyNote: user.storyNote || "",
    isVerified: user.isVerified,
    isOnline: user.isOnline,
    lastActiveText,
    likesCount: 0,
    followersCount: 0,
    publicationsCount: user.avatarUrl ? 1 : 0,
    isFollowing: false,
    comments: [],
    ...extra,
  };
}

/** Récupère le profil complet d'un utilisateur (façon Instagram : abonnés, publications, galerie). */
export async function getProfileById(
  profileId: string,
  viewerId?: string | null,
): Promise<Profile | null> {
  const [userRow] = await db
    .select()
    .from(users)
    .where(and(eq(users.id, profileId), ne(users.moderationStatus, "banned")))
    .limit(1);

  if (!userRow) return null;

  const [
    photoRows,
    followerCountRow,
    likeCountRow,
    commentRows,
    viewerLike,
    viewerFollow,
    viewerMatch,
    // Le profil visité s'abonne-t-il déjà à moi ? → bouton « Suivre en retour »
    viewerFollowedBy,
  ] = await Promise.all([
      db
        .select()
        .from(photos)
        .where(eq(photos.userId, profileId))
        .orderBy(desc(photos.position), desc(photos.createdAt)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(follows)
        .where(eq(follows.followingId, profileId)),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(likes)
        .where(and(eq(likes.toUserId, profileId), eq(likes.isLike, true))),
      db
        .select({ comment: comments, author: users })
        .from(comments)
        .innerJoin(users, eq(comments.authorId, users.id))
        .where(eq(comments.targetUserId, profileId))
        .orderBy(desc(comments.createdAt))
        .limit(20),
      viewerId
        ? db
            .select({ id: likes.id })
            .from(likes)
            .where(
              and(
                eq(likes.fromUserId, viewerId),
                eq(likes.toUserId, profileId),
                eq(likes.isLike, true),
              ),
            )
            .limit(1)
        : Promise.resolve([]),
      viewerId
        ? db
            .select({ id: follows.id })
            .from(follows)
            .where(and(eq(follows.followerId, viewerId), eq(follows.followingId, profileId)))
            .limit(1)
        : Promise.resolve([]),
      viewerId
        ? db
            .select({ id: matches.id })
            .from(matches)
            .where(
              or(
                and(eq(matches.userOneId, viewerId), eq(matches.userTwoId, profileId)),
                and(eq(matches.userOneId, profileId), eq(matches.userTwoId, viewerId)),
              ),
            )
            .limit(1)
        : Promise.resolve([]),
      viewerId
        ? db
            .select({ id: follows.id })
            .from(follows)
            .where(and(eq(follows.followerId, profileId), eq(follows.followingId, viewerId)))
            .limit(1)
        : Promise.resolve([]),
    ]);

  const gallery = photoRows.map((p) => p.url);
  const allPhotos = gallery.length ? gallery : userRow.avatarUrl ? [userRow.avatarUrl] : [];

  const profileComments: ProfileComment[] = commentRows
    .map(({ comment, author }) => ({
      id: comment.id,
      authorId: author.id,
      authorName: author.name,
      authorUsername:
        author.username || author.name.toLowerCase().replace(/[^a-z0-9]/g, "_").slice(0, 30),
      authorAvatarUrl: author.avatarUrl,
      content: comment.content,
      createdAt: (comment.createdAt ?? new Date()).toISOString(),
    }))
    .reverse();

  return {
    ...profileFromUser(userRow, {
      isLiked: viewerLike.length > 0,
      isFollowing: viewerFollow.length > 0,
      isFollowedBy: viewerFollowedBy.length > 0,
      matchId: viewerMatch[0]?.id,
      likesCount: likeCountRow[0]?.count ?? 0,
      followersCount: followerCountRow[0]?.count ?? 0,
      publicationsCount: allPhotos.length,
      comments: profileComments,
    }),
    photos: allPhotos,
  };
}

export async function getFeedProfiles(options: {
  currentUserId?: string | null;
  countryCode: string;
  search?: string;
  age?: number;
  gender?: "all" | "male" | "female";
  neighborhood?: string;
  offset?: number;
  limit?: number;
}): Promise<FeedResponse> {
  const {
    currentUserId,
    countryCode,
    search,
    age,
    gender = "all",
    neighborhood,
    offset = 0,
    limit = 6,
  } = options;

  // Cloisonnement strict par pays : même pays uniquement
  const conditions = [
    eq(users.countryCode, countryCode),
    eq(users.isVerified, true),
    eq(users.profileCompleted, true),
  ];

  if (currentUserId) {
    conditions.push(ne(users.id, currentUserId));
  }

  if (search?.trim()) {
    const q = `%${search.trim()}%`;
    conditions.push(or(ilike(users.name, q), ilike(users.username, q), ilike(users.neighborhood, q))!);
  }

  if (age && age >= 18 && age <= 99) {
    const range = getBirthDateRangeForAge(age);
    conditions.push(gte(users.birthDate, range.min), lte(users.birthDate, range.max));
  }

  if (gender === "male" || gender === "female") {
    conditions.push(eq(users.gender, gender));
  }

  if (neighborhood?.trim()) {
    conditions.push(ilike(users.neighborhood, `%${neighborhood.trim()}%`));
  }

  // Les comptes bannis disparaissent du fil.
  conditions.push(ne(users.moderationStatus, "banned"));
  // Les profils masqués / archivés par le membre ne s'affichent plus.
  if (currentUserId) {
    conditions.push(
      sql`not exists (select 1 from hidden_profiles hp where hp.user_id = ${currentUserId} and hp.hidden_user_id = ${users.id})`,
    );
  }

  const where = and(...conditions);

  const [rows, countRows, likedRows, followedRows, matchRows, storiesRows] = await Promise.all([
    db
      .select()
      .from(users)
      .where(where)
      .orderBy(desc(users.isOnline), desc(users.lastActiveAt))
      .limit(limit)
      .offset(offset),
    db.select({ count: sql<number>`count(*)::int` }).from(users).where(where),
    currentUserId
      ? db
          .select({ toUserId: likes.toUserId })
          .from(likes)
          .where(and(eq(likes.fromUserId, currentUserId), eq(likes.isLike, true)))
      : Promise.resolve([]),
    currentUserId
      ? db
          .select({ followingId: follows.followingId })
          .from(follows)
          .where(eq(follows.followerId, currentUserId))
      : Promise.resolve([]),
    currentUserId
      ? db
          .select()
          .from(matches)
          .where(or(eq(matches.userOneId, currentUserId), eq(matches.userTwoId, currentUserId)))
      : Promise.resolve([]),
    db
      .select({
        story: stories,
        author: users,
      })
      .from(stories)
      .innerJoin(users, eq(stories.userId, users.id))
      .where(
        and(
          eq(stories.countryCode, countryCode),
          ne(users.moderationStatus, "banned"),
          gte(stories.expiresAt, new Date()),
        ),
      )
      .orderBy(desc(stories.createdAt))
      .limit(20),
  ]);

  const liked = new Set(likedRows.map((row) => row.toUserId));
  const followed = new Set(followedRows.map((row) => row.followingId));
  const matchMap = new Map(
    matchRows.map((row) => [
      row.userOneId === currentUserId ? row.userTwoId : row.userOneId,
      row.id,
    ]),
  );

  const rowIds = rows.map((row) => row.id);
  const [photoRows, likeCountRows, followerCountRows, commentRows] = rowIds.length
    ? await Promise.all([
        db
          .select()
          .from(photos)
          .where(inArray(photos.userId, rowIds))
          .orderBy(asc(photos.position)),
        db
          .select({
            toUserId: likes.toUserId,
            count: sql<number>`count(*)::int`,
          })
          .from(likes)
          .where(and(inArray(likes.toUserId, rowIds), eq(likes.isLike, true)))
          .groupBy(likes.toUserId),
        db
          .select({
            followingId: follows.followingId,
            count: sql<number>`count(*)::int`,
          })
          .from(follows)
          .where(inArray(follows.followingId, rowIds))
          .groupBy(follows.followingId),
        db
          .select({
            comment: comments,
            author: users,
          })
          .from(comments)
          .innerJoin(users, eq(comments.authorId, users.id))
          .where(inArray(comments.targetUserId, rowIds))
          .orderBy(desc(comments.createdAt))
          .limit(60),
      ])
    : [[], [], [], []];

  const likeCountMap = new Map(likeCountRows.map((r) => [r.toUserId, r.count]));
  const followerCountMap = new Map(followerCountRows.map((r) => [r.followingId, r.count]));
  const commentsByTarget = new Map<string, ProfileComment[]>();
  for (const { comment, author } of commentRows) {
    const list = commentsByTarget.get(comment.targetUserId) ?? [];
    if (list.length < 10) {
      list.push({
        id: comment.id,
        authorId: author.id,
        authorName: author.name,
        authorUsername:
          author.username || author.name.toLowerCase().replace(/[^a-z0-9]/g, "_").slice(0, 30),
        authorAvatarUrl: author.avatarUrl,
        content: comment.content,
        createdAt: (comment.createdAt ?? new Date()).toISOString(),
      });
      commentsByTarget.set(comment.targetUserId, list);
    }
  }

  const profiles = rows.map((row) => {
    const gallery = photoRows.filter((photo) => photo.userId === row.id).map((photo) => photo.url);
    const allPhotos = gallery.length ? gallery : row.avatarUrl ? [row.avatarUrl] : [];
    return {
      ...profileFromUser(row, {
        isLiked: liked.has(row.id),
        isFollowing: followed.has(row.id),
        matchId: matchMap.get(row.id),
        likesCount: likeCountMap.get(row.id) ?? 0,
        followersCount: followerCountMap.get(row.id) ?? 0,
        publicationsCount: allPhotos.length,
        comments: (commentsByTarget.get(row.id) ?? []).slice().reverse(),
      }),
      photos: allPhotos,
    };
  });

  const storiesList: StoryItem[] = storiesRows.map(({ story, author }) => ({
    id: story.id,
    userId: author.id,
    name: author.name,
    username:
      author.username || author.name.toLowerCase().replace(/[^a-z0-9]/g, "_").slice(0, 30),
    avatarUrl: author.avatarUrl,
    neighborhood: author.neighborhood || "",
    mediaUrl: story.mediaUrl,
    caption: story.caption || "",
    createdAt: (story.createdAt ?? new Date()).toISOString(),
    isSelf: currentUserId ? author.id === currentUserId : false,
  }));

  return {
    profiles,
    stories: storiesList,
    hasMore: offset + rows.length < (countRows[0]?.count ?? 0),
    total: countRows[0]?.count ?? 0,
  };
}

/**
 * Retourne toutes les conversations de l'utilisateur :
 * matchs réciproques ET personnes avec lesquelles des messages directs ont déjà été échangés.
 */
export async function getConversations(userId: string): Promise<Conversation[]> {
  const [userMatches, userMessages, unread] = await Promise.all([
    db
      .select()
      .from(matches)
      .where(or(eq(matches.userOneId, userId), eq(matches.userTwoId, userId)))
      .orderBy(desc(matches.createdAt)),
    db
      .select()
      .from(messages)
      .where(or(eq(messages.senderId, userId), eq(messages.receiverId, userId)))
      .orderBy(desc(messages.createdAt))
      .limit(400),
    db
      .select()
      .from(messages)
      .where(and(eq(messages.receiverId, userId), sql`${messages.readAt} is null`)),
  ]);

  const matchByPeer = new Map<string, { id: string; createdAt: Date | null }>();
  for (const match of userMatches) {
    const peerId = match.userOneId === userId ? match.userTwoId : match.userOneId;
    matchByPeer.set(peerId, { id: match.id, createdAt: match.createdAt });
  }

  const peerIdSet = new Set<string>(matchByPeer.keys());
  for (const msg of userMessages) {
    const peerId = msg.senderId === userId ? msg.receiverId : msg.senderId;
    if (peerId !== userId) peerIdSet.add(peerId);
  }

  const peerIds = [...peerIdSet];
  if (!peerIds.length) return [];

  const peers = await db
    .select()
    .from(users)
    .where(and(inArray(users.id, peerIds), ne(users.moderationStatus, "banned")));

  const conversations: Conversation[] = peers.map((peer) => {
    const last = userMessages.find(
      (item) =>
        (item.senderId === userId && item.receiverId === peer.id) ||
        (item.receiverId === userId && item.senderId === peer.id),
    );
    const matchInfo = matchByPeer.get(peer.id);
    const lastDate = last?.createdAt ?? matchInfo?.createdAt ?? new Date();

    return {
      profile: profileFromUser(peer),
      lastMessage:
        last?.type === "voice"
          ? "Message vocal"
          : last?.type === "image"
          ? "Photo"
          : last?.content ?? "Dites bonjour !",
      lastMessageType: last?.type ?? "text",
      lastMessageAt: lastDate.toISOString(),
      unread: unread.filter((item) => item.senderId === peer.id).length,
      matchId: matchInfo?.id ?? `direct-${peer.id}`,
    };
  });

  conversations.sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  return conversations;
}

export async function getConversationMessages(userId: string, peerId: string) {
  const rows = await db
    .select()
    .from(messages)
    .where(
      or(
        and(eq(messages.senderId, userId), eq(messages.receiverId, peerId)),
        and(eq(messages.senderId, peerId), eq(messages.receiverId, userId)),
      ),
    )
    .orderBy(asc(messages.createdAt))
    .limit(200);

  await db
    .update(messages)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(messages.receiverId, userId),
        eq(messages.senderId, peerId),
        sql`${messages.readAt} is null`,
      ),
    );

  return rows.map((row) => ({
    ...row,
    createdAt: (row.createdAt ?? new Date()).toISOString(),
  }));
}

export async function getActiveSubscription(userId: string) {
  const [subscription] = await db
    .select()
    .from(subscriptions)
    .where(
      and(
        eq(subscriptions.userId, userId),
        eq(subscriptions.status, "active"),
        gte(subscriptions.expiresAt, new Date()),
      ),
    )
    .orderBy(desc(subscriptions.expiresAt))
    .limit(1);

  return subscription ?? null;
}

export async function hydrateCurrentUser(user: CurrentUser): Promise<CurrentUser> {
  const [subscription, photoRows, followerCountRow] = await Promise.all([
    getActiveSubscription(user.id),
    db
      .select({ url: photos.url })
      .from(photos)
      .where(eq(photos.userId, user.id))
      .orderBy(desc(photos.position), desc(photos.createdAt)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(follows)
      .where(eq(follows.followingId, user.id)),
  ]);

  const expiresAt = subscription?.expiresAt ?? null;
  const gallery = photoRows.map((p) => p.url);
  const allPhotos = gallery.length ? gallery : user.avatarUrl ? [user.avatarUrl] : [];

  let renewalAlert = false;
  if (expiresAt) {
    const daysLeft = (expiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24);
    renewalAlert = daysLeft <= 3 && daysLeft >= 0;
  }

  return {
    ...user,
    photos: allPhotos,
    publicationsCount: allPhotos.length,
    followersCount: followerCountRow[0]?.count ?? 0,
    hasSubscription: Boolean(subscription),
    subscriptionExpiresAt: expiresAt?.toISOString() ?? null,
    subscriptionPlan: subscription?.plan ?? null,
    renewalAlert,
  };
}
