import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const genderEnum = pgEnum("gender", ["male", "female"]);
export const roleEnum = pgEnum("user_role", ["user", "admin"]);
export const messageTypeEnum = pgEnum("message_type", ["text", "voice", "image"]);
export const subscriptionStatusEnum = pgEnum("subscription_status", [
  "pending",
  "active",
  "failed",
  "cancelled",
]);

/** Comptes vérifiés. Le genre est saisi à l'inscription puis n'est plus modifiable. */
export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull().default(""),
  username: text("username").notNull().default(""),
  gender: genderEnum("gender").notNull(),
  birthDate: date("birth_date").notNull(),
  countryCode: text("country_code").notNull(),
  city: text("city").notNull().default(""),
  neighborhood: text("neighborhood").notNull().default(""), // Quartier (ex: Somgandé, Ouaga 2000, Cocody...)
  contactInfo: text("contact_info").notNull().default(""), // Coordonnées
  profession: text("profession").notNull().default(""), // "Ce qu'il/elle fait dans la vie"
  bio: text("bio").notNull().default(""),
  avatarUrl: text("avatar_url"),
  role: roleEnum("role").notNull().default("user"),
  themePreference: text("theme_preference").notNull().default("dark"), // "dark" | "light"
  storyNote: text("story_note").default(""), // Bulle d'humeur style Instagram ("Par curiosité...")
  profileViews: integer("profile_views").notNull().default(142), // Vues 30 jours
  boostedUntil: timestamp("boosted_until", { withTimezone: true }), // Boost payant
  isVerified: boolean("is_verified").notNull().default(false),
  isOnline: boolean("is_online").notNull().default(false),
  profileCompleted: boolean("profile_completed").notNull().default(false),
  ambassadorId: uuid("ambassador_id"),
  // Modération : active | restricted | banned
  moderationStatus: text("moderation_status").notNull().default("active"),
  restrictionCount: integer("restriction_count").notNull().default(0),
  reportsBaseline: integer("reports_baseline").notNull().default(0),
  restrictionReason: text("restriction_reason").notNull().default(""),
  appealMessage: text("appeal_message").notNull().default(""),
  appealStatus: text("appeal_status").notNull().default("none"),
  lastActiveAt: timestamp("last_active_at", { withTimezone: true }).defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const otpCodes = pgTable("otp_codes", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  codeHash: text("code_hash").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  tokenHash: text("token_hash").notNull().unique(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const photos = pgTable("photos", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  caption: text("caption").default(""),
  position: integer("position").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const stories = pgTable("stories", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  mediaUrl: text("media_url").notNull(),
  caption: text("caption").default(""),
  countryCode: text("country_code").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const likes = pgTable(
  "likes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    fromUserId: uuid("from_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    toUserId: uuid("to_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    isLike: boolean("is_like").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [uniqueIndex("likes_pair_unique").on(table.fromUserId, table.toUserId)],
);

/** Abonnements entre profils (bouton "S'abonner" façon Instagram). */
export const follows = pgTable(
  "follows",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    followerId: uuid("follower_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    followingId: uuid("following_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [uniqueIndex("follows_pair_unique").on(table.followerId, table.followingId)],
);

export const matches = pgTable(
  "matches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userOneId: uuid("user_one_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    userTwoId: uuid("user_two_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [uniqueIndex("matches_pair_unique").on(table.userOneId, table.userTwoId)],
);

export const messages = pgTable("messages", {
  id: uuid("id").defaultRandom().primaryKey(),
  senderId: uuid("sender_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  receiverId: uuid("receiver_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: messageTypeEnum("type").notNull().default("text"),
  content: text("content").notNull().default(""),
  mediaUrl: text("media_url"),
  duration: integer("duration"),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const subscriptions = pgTable("subscriptions", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  plan: text("plan").notNull(), // "access-monthly" | "profile-boost"
  amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
  currency: text("currency").notNull(),
  status: subscriptionStatusEnum("status").notNull().default("pending"),
  provider: text("provider").notNull(),
  providerRef: text("provider_ref").notNull().unique(),
  /** Message de confirmation copié-collé par le membre après le dépôt Wave / Orange Money. */
  paymentMessage: text("payment_message"),
  reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
  startedAt: timestamp("started_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const comments = pgTable("comments", {
  id: uuid("id").defaultRandom().primaryKey(),
  authorId: uuid("author_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  targetUserId: uuid("target_user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export const ambassadors = pgTable(
  "ambassadors",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    email: text("email"),
    phone: text("phone"),
    visits: integer("visits").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    // Lien d'invitation principal (un seul), affiché en tête de l'espace administrateur.
    isPrimary: boolean("is_primary").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [
    uniqueIndex("ambassadors_primary_unique")
      .on(table.isPrimary)
      .where(sql`${table.isPrimary} = true`),
  ],
);

export const paymentEvents = pgTable("payment_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  provider: text("provider").notNull(),
  eventId: text("event_id").notNull().unique(),
  payload: jsonb("payload").notNull(),
  processedAt: timestamp("processed_at", { withTimezone: true }).defaultNow(),
});

export const calls = pgTable("calls", {
  id: uuid("id").defaultRandom().primaryKey(),
  callerId: uuid("caller_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  calleeId: uuid("callee_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("ringing"),
  offer: text("offer"),
  answer: text("answer"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
});

export const supportTickets = pgTable("support_tickets", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  email: text("email").notNull(),
  category: text("category").notNull(),
  subject: text("subject").notNull(),
  message: text("message").notNull(),
  status: text("status").notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export type User = typeof users.$inferSelect;
export type Story = typeof stories.$inferSelect;
export type Comment = typeof comments.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type Subscription = typeof subscriptions.$inferSelect;
export type Ambassador = typeof ambassadors.$inferSelect;
export type SupportTicket = typeof supportTickets.$inferSelect;

export const reportReasonEnum = pgEnum("report_reason", [
  "fake",
  "scam",
  "disrespect",
  "forbidden",
  "harassment",
]);

/** Signalements de comptes (modération). */
export const reports = pgTable("reports", {
  id: uuid("id").defaultRandom().primaryKey(),
  reporterId: uuid("reporter_id").references(() => users.id, { onDelete: "set null" }),
  reportedUserId: uuid("reported_user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  reason: reportReasonEnum("reason").notNull(),
  details: text("details").default(""),
  handled: boolean("handled").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

/** Profils masqués / archivés par un utilisateur (ne plus voir la personne). */
export const hiddenProfiles = pgTable(
  "hidden_profiles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    hiddenUserId: uuid("hidden_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  },
  (table) => [uniqueIndex("hidden_pair_unique").on(table.userId, table.hiddenUserId)],
);

export type Follow = typeof follows.$inferSelect;
export type Report = typeof reports.$inferSelect;
export type HiddenProfile = typeof hiddenProfiles.$inferSelect;
