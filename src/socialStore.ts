import fs from 'node:fs';
import path from 'node:path';

export interface UserRecord {
  id: string;
  nick: string;
  username: string;
  phone: string;
  bio: string;
  verified: boolean;
  role: string;
  starsBalance: number;
  starsReceived: number;
  avatarCustomUrl: string;
  notificationsEnabled: boolean;
  hidePhone: boolean;
}

export interface ChatMessage {
  id: string;
  senderId?: string;
  from: 'in' | 'out';
  text: string;
  time: string;
  edited?: boolean;
}

export interface ChatRecord {
  id: string;
  type: 'direct' | 'saved' | 'channel';
  ownerId?: string;
  participantIds?: string[];
  peerUserId?: string;
  name: string;
  username?: string;
  initials: string;
  isSaved?: boolean;
  online: boolean;
  status: string;
  unread: number;
  replies: string[];
  messages: ChatMessage[];
}

export interface PostComment {
  id: string;
  authorId: string;
  authorNick: string;
  authorUsername: string;
  text: string;
  time: string;
}

export interface PostRecord {
  id: string;
  authorId: string;
  authorNick: string;
  authorUsername: string;
  authorVerified: boolean;
  text: string;
  imageUrl?: string;
  time: string;
  reactions: Record<string, string[]>;
  stars: number;
  comments: PostComment[];
}

export interface SocialDatabase {
  currentUserId: string;
  users: UserRecord[];
  chats: ChatRecord[];
  posts: PostRecord[];
}

export function nowTimeString(): string {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function createSeedDatabase(): SocialDatabase {
  return {
    currentUserId: 'user-metel',
    users: [
      {
        id: 'user-metel',
        nick: 'метель',
        username: 'metel',
        phone: '+888 8800',
        bio: 'Создатель KoshmarGram · Приватная связь.',
        verified: true,
        role: 'Создатель',
        starsBalance: 120,
        starsReceived: 24,
        avatarCustomUrl: '',
        notificationsEnabled: true,
        hidePhone: true
      }
    ],
    chats: [
      {
        id: 'saved-user-metel',
        type: 'saved',
        ownerId: 'user-metel',
        participantIds: ['user-metel'],
        name: 'Избранное',
        initials: '★',
        isSaved: true,
        online: false,
        status: 'личные заметки',
        unread: 0,
        replies: [],
        messages: []
      }
    ],
    posts: [
      {
        id: 'post-1',
        authorId: 'user-metel',
        authorNick: 'метель',
        authorUsername: 'metel',
        authorVerified: true,
        text: 'Добро пожаловать в KoshmarGram: чистый тёмный интерфейс на весь экран, живые чаты, лента постов, комментарии, реакции и донаты звёздами.',
        time: '14:18',
        reactions: {
          '🔥': [],
          '❤️': [],
          '⚡': []
        },
        stars: 0,
        comments: []
      }
    ]
  };
}

export function getChatsForUser(db: SocialDatabase, userId: string): ChatRecord[] {
  return db.chats.filter((chat) => {
    if (chat.type === 'saved') {
      return chat.ownerId === userId || (!chat.ownerId && userId === 'user-metel');
    }
    if (chat.type === 'channel') {
      return true;
    }
    if (Array.isArray(chat.participantIds) && chat.participantIds.length > 0) {
      return chat.participantIds.includes(userId);
    }
    return true;
  });
}

export function serializeChatForUser(db: SocialDatabase, chat: ChatRecord, userId: string): ChatRecord {
  const peerId =
    chat.type === 'direct' && Array.isArray(chat.participantIds)
      ? chat.participantIds.find((id) => id !== userId)
      : chat.peerUserId;
  const peerUser = peerId ? db.users.find((u) => u.id === peerId) : undefined;

  const displayName = peerUser ? peerUser.nick : chat.name;
  const displayUsername = peerUser ? peerUser.username : chat.username;
  const displayInitials = peerUser ? (peerUser.nick || '?').slice(0, 1).toUpperCase() : chat.initials;

  return {
    ...chat,
    peerUserId: peerId,
    name: displayName,
    username: displayUsername,
    initials: displayInitials,
    messages: chat.messages.map((m) => ({
      ...m,
      from: m.senderId ? (m.senderId === userId ? 'out' : 'in') : m.from
    }))
  };
}

export function findOrRegisterUserByPhone(
  db: SocialDatabase,
  rawPhone: string
): UserRecord {
  const cleanPhone = rawPhone.trim() || '+888 8800';
  const existing = db.users.find((u) => u.phone === cleanPhone);
  if (existing) {
    ensureSavedChatForUser(db, existing.id);
    return existing;
  }

  const digits = cleanPhone.replace(/\D/g, '') || String(Date.now());
  const id = digits === '8888800' ? 'user-metel' : `user-${digits}`;
  const existingById = db.users.find((u) => u.id === id);
  if (existingById) {
    ensureSavedChatForUser(db, existingById.id);
    return existingById;
  }

  const shortSuffix = digits.slice(-4);
  const newUser: UserRecord = {
    id,
    nick: `Участник ${shortSuffix}`,
    username: `user_${shortSuffix}`,
    phone: cleanPhone,
    bio: 'Пользователь KoshmarGram',
    verified: false,
    role: 'Пользователь',
    starsBalance: 50,
    starsReceived: 0,
    avatarCustomUrl: '',
    notificationsEnabled: true,
    hidePhone: true
  };
  db.users.push(newUser);
  ensureSavedChatForUser(db, newUser.id);
  return newUser;
}

export function ensureSavedChatForUser(db: SocialDatabase, userId: string): ChatRecord {
  const existing = db.chats.find((c) => c.type === 'saved' && c.ownerId === userId);
  if (existing) return existing;
  const saved: ChatRecord = {
    id: `saved-${userId}`,
    type: 'saved',
    ownerId: userId,
    participantIds: [userId],
    name: 'Избранное',
    initials: '★',
    isSaved: true,
    online: false,
    status: 'личные заметки',
    unread: 0,
    replies: [],
    messages: []
  };
  db.chats.unshift(saved);
  return saved;
}

export function createOrOpenDirectChatInDb(
  db: SocialDatabase,
  currentUserId: string,
  targetUserId: string
): ChatRecord {
  if (currentUserId === targetUserId) {
    return ensureSavedChatForUser(db, currentUserId);
  }
  const targetUser = db.users.find((u) => u.id === targetUserId);
  if (!targetUser) {
    throw new Error('Пользователь не найден');
  }

  const existing = db.chats.find(
    (c) =>
      c.type === 'direct' &&
      Array.isArray(c.participantIds) &&
      c.participantIds.includes(currentUserId) &&
      c.participantIds.includes(targetUserId)
  );
  if (existing) return existing;

  const chat: ChatRecord = {
    id: `dm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: 'direct',
    ownerId: currentUserId,
    participantIds: [currentUserId, targetUserId],
    peerUserId: targetUser.id,
    name: targetUser.nick,
    username: targetUser.username,
    initials: (targetUser.nick || '?').slice(0, 1).toUpperCase(),
    online: true,
    status: '@' + targetUser.username,
    unread: 0,
    replies: [],
    messages: []
  };
  db.chats.push(chat);
  return chat;
}

export function createChannelInDb(
  db: SocialDatabase,
  ownerId: string,
  rawName: string,
  rawUsername?: string
): ChatRecord {
  const name = rawName.trim().slice(0, 48);
  if (!name) {
    throw new Error('Укажите название канала');
  }
  const username = (rawUsername || name)
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_а-яё]+/gi, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 28);

  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('') || 'CH';

  const channel: ChatRecord = {
    id: `channel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: 'channel',
    ownerId,
    name,
    username: username || undefined,
    initials,
    online: false,
    status: 'канал',
    unread: 0,
    replies: [],
    messages: []
  };
  db.chats.push(channel);
  return channel;
}

export function sendChatMessageInDb(
  db: SocialDatabase,
  chatId: string,
  senderId: string,
  rawText: string
): ChatMessage {
  const chat = db.chats.find((c) => c.id === chatId);
  if (!chat) {
    throw new Error('Чат не найден');
  }
  const text = rawText.trim().slice(0, 2000);
  if (!text) {
    throw new Error('Пустое сообщение');
  }
  const msg: ChatMessage = {
    id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    senderId,
    from: 'out',
    text,
    time: nowTimeString()
  };
  chat.messages.push(msg);
  chat.unread = 0;
  return msg;
}

export function editChatMessageInDb(
  db: SocialDatabase,
  chatId: string,
  messageId: string,
  userId: string,
  rawText: string
): ChatMessage {
  const chat = db.chats.find((c) => c.id === chatId);
  if (!chat) {
    throw new Error('Чат не найден');
  }
  const msg = chat.messages.find((m) => m.id === messageId);
  if (!msg) {
    throw new Error('Сообщение не найдено');
  }
  const isOwn = msg.senderId ? msg.senderId === userId : msg.from === 'out';
  if (!isOwn) {
    throw new Error('Можно изменять только свои сообщения');
  }
  const text = rawText.trim().slice(0, 2000);
  if (!text) {
    throw new Error('Сообщение не может быть пустым');
  }
  msg.text = text;
  msg.edited = true;
  return msg;
}

export function deleteChatMessageInDb(
  db: SocialDatabase,
  chatId: string,
  messageId: string,
  userId: string
): boolean {
  const chat = db.chats.find((c) => c.id === chatId);
  if (!chat) {
    throw new Error('Чат не найден');
  }
  const idx = chat.messages.findIndex((m) => m.id === messageId);
  if (idx === -1) {
    throw new Error('Сообщение не найдено');
  }
  const msg = chat.messages[idx];
  const isOwn = msg.senderId ? msg.senderId === userId : msg.from === 'out';
  if (!isOwn) {
    throw new Error('Можно удалять только свои сообщения');
  }
  chat.messages.splice(idx, 1);
  return true;
}

export function searchEntities(db: SocialDatabase, rawQuery: string, userId?: string) {
  const q = rawQuery.trim().toLowerCase().replace(/^@+/, '');
  const visibleChats = userId ? getChatsForUser(db, userId) : db.chats;
  const serializedChats = userId
    ? visibleChats.map((c) => serializeChatForUser(db, c, userId))
    : visibleChats;

  if (!q) {
    return {
      users: db.users,
      chats: serializedChats.filter((c) => c.type !== 'channel'),
      channels: serializedChats.filter((c) => c.type === 'channel')
    };
  }

  const users = db.users.filter(
    (u) =>
      u.nick.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q)
  );

  const chats = serializedChats.filter(
    (c) =>
      c.type !== 'channel' &&
      (c.name.toLowerCase().includes(q) || (c.username || '').toLowerCase().includes(q))
  );

  const channels = serializedChats.filter(
    (c) =>
      c.type === 'channel' &&
      (c.name.toLowerCase().includes(q) || (c.username || '').toLowerCase().includes(q))
  );

  return { users, chats, channels };
}

export function createPostInDb(
  db: SocialDatabase,
  authorId: string,
  text: string,
  imageUrl?: string
): PostRecord {
  const cleanText = text.trim();
  if (!cleanText && !imageUrl) {
    throw new Error('Текст поста не может быть пустым');
  }
  const author = db.users.find((u) => u.id === authorId) || db.users[0];
  const post: PostRecord = {
    id: `post-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    authorId: author.id,
    authorNick: author.nick,
    authorUsername: author.username,
    authorVerified: author.verified,
    text: cleanText,
    imageUrl: imageUrl || undefined,
    time: nowTimeString(),
    reactions: {
      '🔥': [],
      '❤️': [],
      '⚡': []
    },
    stars: 0,
    comments: []
  };
  db.posts.unshift(post);
  return post;
}

export function addCommentToPostInDb(
  db: SocialDatabase,
  postId: string,
  authorId: string,
  text: string
): PostComment {
  const cleanText = text.trim();
  if (!cleanText) {
    throw new Error('Комментарий не может быть пустым');
  }
  const post = db.posts.find((p) => p.id === postId);
  if (!post) {
    throw new Error('Пост не найден');
  }
  const author = db.users.find((u) => u.id === authorId) || db.users[0];
  const comment: PostComment = {
    id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    authorId: author.id,
    authorNick: author.nick,
    authorUsername: author.username,
    text: cleanText,
    time: nowTimeString()
  };
  post.comments.push(comment);
  return comment;
}

export function toggleReactionInDb(
  db: SocialDatabase,
  postId: string,
  userId: string,
  emoji: string
): PostRecord {
  const post = db.posts.find((p) => p.id === postId);
  if (!post) {
    throw new Error('Пост не найден');
  }
  if (!post.reactions[emoji]) {
    post.reactions[emoji] = [];
  }
  const list = post.reactions[emoji];
  const idx = list.indexOf(userId);
  if (idx === -1) {
    list.push(userId);
  } else {
    list.splice(idx, 1);
  }
  return post;
}

export function donateStarInDb(
  db: SocialDatabase,
  postId: string,
  senderId: string
): { post: PostRecord; senderStars: number; authorStarsReceived: number; donated: number } {
  const post = db.posts.find((p) => p.id === postId);
  if (!post) {
    throw new Error('Пост не найден');
  }
  const sender = db.users.find((u) => u.id === senderId) || db.users[0];
  const author = db.users.find((u) => u.id === post.authorId);

  if (sender.starsBalance < 1) {
    throw new Error('Недостаточно звёзд на балансе');
  }

  sender.starsBalance -= 1;
  post.stars += 1;
  if (author) {
    author.starsReceived += 1;
    if (author.id !== sender.id) {
      author.starsBalance += 1;
    }
  }

  return {
    post,
    senderStars: sender.starsBalance,
    authorStarsReceived: author ? author.starsReceived : post.stars,
    donated: 1
  };
}

export class JsonSocialStore {
  private filePath: string;
  private db: SocialDatabase;

  constructor(filePath: string) {
    this.filePath = filePath;
    this.db = this.loadOrSeed();
  }

  private loadOrSeed(): SocialDatabase {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    if (fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw) as SocialDatabase;
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.chats) && Array.isArray(parsed.posts)) {
          return parsed;
        }
      } catch {
        // Fallback to seed if corrupted
      }
    }
    const seed = createSeedDatabase();
    this.save(seed);
    return seed;
  }

  save(nextDb?: SocialDatabase): void {
    if (nextDb) {
      this.db = nextDb;
    }
    fs.writeFileSync(this.filePath, JSON.stringify(this.db, null, 2), 'utf8');
  }

  getSnapshot(): SocialDatabase {
    return this.db;
  }
}
