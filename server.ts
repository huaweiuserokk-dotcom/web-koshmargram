import 'dotenv/config';
import express, { type Request } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  JsonSocialStore,
  addCommentToPostInDb,
  createChannelInDb,
  createOrOpenDirectChatInDb,
  createPostInDb,
  deleteChatMessageInDb,
  donateStarInDb,
  editChatMessageInDb,
  findOrRegisterUserByPhone,
  getChatsForUser,
  searchEntities,
  sendChatMessageInDb,
  serializeChatForUser,
  toggleReactionInDb
} from './src/socialStore.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const DB_PATH = path.resolve(__dirname, 'data', 'db.json');
const store = new JsonSocialStore(DB_PATH);

const app = express();
app.use(express.json({ limit: '6mb' }));

function getRequestUser(req: Request) {
  const db = store.getSnapshot();
  const headerUserId = typeof req.headers['x-user-id'] === 'string' ? req.headers['x-user-id'].trim() : '';
  if (headerUserId) {
    const matched = db.users.find((u) => u.id === headerUserId);
    if (matched) return matched;
  }
  return db.users.find((u) => u.id === db.currentUserId) || db.users[0];
}

function buildBootstrapPayload(userId: string) {
  const db = store.getSnapshot();
  const currentUser = db.users.find((u) => u.id === userId) || db.users[0];
  const visibleChats = getChatsForUser(db, currentUser.id).map((c) => serializeChatForUser(db, c, currentUser.id));
  return {
    currentUser,
    users: db.users,
    chats: visibleChats,
    posts: db.posts
  };
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'koshmargram-server' });
});

app.get('/api/bootstrap', (req, res) => {
  const user = getRequestUser(req);
  res.json(buildBootstrapPayload(user.id));
});

app.post('/api/auth/login', (req, res) => {
  const db = store.getSnapshot();
  const phone = typeof req.body?.phone === 'string' ? req.body.phone : '+888 8800';
  const user = findOrRegisterUserByPhone(db, phone);
  store.save();
  res.json(buildBootstrapPayload(user.id));
});

app.get('/api/search', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const db = store.getSnapshot();
  const user = getRequestUser(req);
  res.json(searchEntities(db, q, user.id));
});

app.post('/api/profile', (req, res) => {
  const db = store.getSnapshot();
  const user = getRequestUser(req);
  const body = req.body || {};

  if (typeof body.nick === 'string') {
    const cleanNick = body.nick.trim().slice(0, 32);
    if (cleanNick) user.nick = cleanNick;
  }
  if (typeof body.username === 'string') {
    const cleanUser = body.username.trim().replace(/^@+/, '').slice(0, 24);
    if (cleanUser) user.username = cleanUser;
  }
  if (typeof body.bio === 'string') {
    user.bio = body.bio.trim().slice(0, 140);
  }
  if (typeof body.phone === 'string' && body.phone.trim()) {
    user.phone = body.phone.trim().slice(0, 24);
  }
  if (typeof body.avatarCustomUrl === 'string') {
    user.avatarCustomUrl = body.avatarCustomUrl;
  }
  if (typeof body.notificationsEnabled === 'boolean') {
    user.notificationsEnabled = body.notificationsEnabled;
  }
  if (typeof body.hidePhone === 'boolean') {
    user.hidePhone = body.hidePhone;
  }

  db.posts.forEach((post) => {
    if (post.authorId === user.id) {
      post.authorNick = user.nick;
      post.authorUsername = user.username;
    }
    post.comments.forEach((comment) => {
      if (comment.authorId === user.id) {
        comment.authorNick = user.nick;
        comment.authorUsername = user.username;
      }
    });
  });

  store.save();
  res.json({ currentUser: user, posts: db.posts });
});

app.post('/api/chats', (req, res) => {
  try {
    const db = store.getSnapshot();
    const user = getRequestUser(req);
    const body = req.body || {};
    const type = body.type === 'channel' ? 'channel' : 'direct';

    if (type === 'channel') {
      const channel = createChannelInDb(db, user.id, String(body.name || ''), typeof body.username === 'string' ? body.username : undefined);
      store.save();
      res.status(201).json({ chat: serializeChatForUser(db, channel, user.id) });
      return;
    }

    let targetUserId = typeof body.targetUserId === 'string' ? body.targetUserId.trim() : '';
    if (!targetUserId && typeof body.targetUsername === 'string') {
      const uname = body.targetUsername.trim().toLowerCase().replace(/^@+/, '');
      const found = db.users.find(
        (u) => u.username.toLowerCase() === uname || u.nick.toLowerCase() === uname
      );
      if (found) targetUserId = found.id;
    }
    if (!targetUserId) {
      res.status(404).json({ error: 'Пользователь с таким @ником не найден' });
      return;
    }

    const chat = createOrOpenDirectChatInDb(db, user.id, targetUserId);
    store.save();
    res.status(201).json({ chat: serializeChatForUser(db, chat, user.id) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Ошибка создания чата' });
  }
});

app.post('/api/chats/:id/messages', (req, res) => {
  try {
    const db = store.getSnapshot();
    const user = getRequestUser(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    const outMsg = sendChatMessageInDb(db, req.params.id, user.id, text);
    const chat = db.chats.find((c) => c.id === req.params.id)!;
    store.save();
    res.status(201).json({ chat: serializeChatForUser(db, chat, user.id), outMsg });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Ошибка отправки сообщения';
    res.status(msg === 'Чат не найден' ? 404 : 400).json({ error: msg });
  }
});

app.patch('/api/chats/:id/messages/:messageId', (req, res) => {
  try {
    const db = store.getSnapshot();
    const user = getRequestUser(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    const updated = editChatMessageInDb(db, req.params.id, req.params.messageId, user.id, text);
    const chat = db.chats.find((c) => c.id === req.params.id)!;
    store.save();
    res.json({ chat: serializeChatForUser(db, chat, user.id), message: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Ошибка редактирования сообщения';
    res.status(msg.includes('не найден') ? 404 : 400).json({ error: msg });
  }
});

app.delete('/api/chats/:id/messages/:messageId', (req, res) => {
  try {
    const db = store.getSnapshot();
    const user = getRequestUser(req);
    deleteChatMessageInDb(db, req.params.id, req.params.messageId, user.id);
    const chat = db.chats.find((c) => c.id === req.params.id)!;
    store.save();
    res.json({ chat: serializeChatForUser(db, chat, user.id) });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Ошибка удаления сообщения';
    res.status(msg.includes('не найден') ? 404 : 400).json({ error: msg });
  }
});

app.post('/api/posts', (req, res) => {
  try {
    const db = store.getSnapshot();
    const user = getRequestUser(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    const imageUrl = typeof req.body?.imageUrl === 'string' ? req.body.imageUrl : undefined;
    const post = createPostInDb(db, user.id, text, imageUrl);
    store.save();
    res.status(201).json({ post });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Ошибка публикации поста' });
  }
});

app.post('/api/posts/:id/comments', (req, res) => {
  try {
    const db = store.getSnapshot();
    const user = getRequestUser(req);
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    const comment = addCommentToPostInDb(db, req.params.id, user.id, text);
    store.save();
    res.status(201).json({ comment });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Ошибка комментария' });
  }
});

app.post('/api/posts/:id/react', (req, res) => {
  try {
    const db = store.getSnapshot();
    const user = getRequestUser(req);
    const emoji = typeof req.body?.emoji === 'string' ? req.body.emoji : '';
    if (!emoji) {
      res.status(400).json({ error: 'Не указана реакция' });
      return;
    }
    const post = toggleReactionInDb(db, req.params.id, user.id, emoji);
    store.save();
    res.json({ post });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Ошибка реакции' });
  }
});

app.post('/api/posts/:id/donate', (req, res) => {
  try {
    const db = store.getSnapshot();
    const user = getRequestUser(req);
    const result = donateStarInDb(db, req.params.id, user.id);
    store.save();
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Ошибка перевода звезды' });
  }
});

async function startServer() {
  const distDir = path.resolve(__dirname, 'dist');
  const distIndex = path.resolve(distDir, 'index.html');
  const isProd =
    process.env.NODE_ENV === 'production' ||
    (process.env.npm_lifecycle_event === 'start' && fs.existsSync(distIndex));

  if (isProd && fs.existsSync(distIndex)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(distIndex);
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KoshmarGram Server listening on http://localhost:${PORT}`);
  });
}

startServer();
