export type Gender = "male" | "female";

export type ProfileComment = {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorAvatarUrl: string | null;
  content: string;
  createdAt: string;
};

export type Profile = {
  id: string;
  name: string;
  username: string;
  age: number;
  gender: Gender;
  countryCode: string;
  city: string;
  neighborhood: string; // Quartier (ex: Somgandé, Ouaga 2000, Cocody...)
  contactInfo: string; // Coordonnées
  profession: string; // "Ce qu'il/elle fait dans la vie"
  bio: string;
  avatarUrl: string | null;
  photos: string[];
  storyNote?: string | null;
  profileViews?: number;
  isBoosted?: boolean;
  boostedUntil?: string | null;
  isVerified: boolean;
  isOnline: boolean;
  lastActiveText?: string;
  isLiked?: boolean;
  matchId?: string;
  likesCount?: number;
  followersCount?: number;
  publicationsCount?: number;
  isFollowing?: boolean;
  /** Le profil visité s'abonne déjà à moi → bouton « Suivre en retour ». */
  isFollowedBy?: boolean;
  comments?: ProfileComment[];
};

export type CurrentUser = Profile & {
  email: string;
  role: "user" | "admin";
  profileCompleted: boolean;
  birthDate: string;
  themePreference: "dark" | "light";
  ambassadorCode?: string | null;
  hasSubscription: boolean;
  subscriptionExpiresAt?: string | null;
  subscriptionPlan?: string | null;
  renewalAlert?: boolean; // alerte 3 jours avant expiration
  moderationStatus: "active" | "restricted" | "banned";
  restrictionReason: string;
  appealStatus: "none" | "pending" | "approved" | "rejected";
};

export type StoryItem = {
  id: string;
  userId: string;
  name: string;
  username: string;
  avatarUrl: string | null;
  neighborhood: string;
  mediaUrl: string;
  caption: string;
  isBoosted?: boolean;
  createdAt: string;
  isSelf?: boolean;
};

export type ChatMessage = {
  id: string;
  senderId: string;
  receiverId: string;
  type: "text" | "voice" | "image";
  content: string;
  mediaUrl?: string | null;
  duration?: number | null;
  createdAt: string;
};

export type Conversation = {
  profile: Profile;
  lastMessage: string;
  lastMessageType: "text" | "voice" | "image";
  lastMessageAt: string;
  unread: number;
  matchId: string;
};

export type AmbassadorStats = {
  id: string;
  name: string;
  slug: string;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  referralUrl: string;
  visits: number;
  signups: number;
  payingSubscribers: number;
  createdAt: string;
};

export type FeedResponse = {
  profiles: Profile[];
  stories: StoryItem[];
  hasMore: boolean;
  total: number;
};
