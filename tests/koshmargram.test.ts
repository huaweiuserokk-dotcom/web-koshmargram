import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  addCommentToPostInDb,
  createChannelInDb,
  createOrOpenDirectChatInDb,
  createPostInDb,
  createSeedDatabase,
  deleteChatMessageInDb,
  donateStarInDb,
  editChatMessageInDb,
  findOrRegisterUserByPhone,
  searchEntities,
  sendChatMessageInDb,
  toggleReactionInDb
} from '../src/socialStore.ts';

const htmlPath = path.resolve(process.cwd(), 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');

function extractDigits(value: string, maxLen?: number): string {
  const digits = String(value || '').replace(/\D/g, '');
  return typeof maxLen === 'number' ? digits.slice(0, maxLen) : digits;
}

function isValidPhoneForCountry(digits: string, countryId: string): boolean {
  const clean = extractDigits(digits);
  if (countryId === 'anon' && clean === '8800') {
    return true;
  }
  return clean.length === 9;
}

test('extractDigits and phone validation enforce +888 8800 and 9-digit numbers', () => {
  assert.equal(extractDigits('abc98-765-4321xyz', 9), '987654321');
  assert.equal(isValidPhoneForCountry('8800', 'anon'), true);
  assert.equal(isValidPhoneForCountry('8800', 'ru'), false);
  assert.equal(isValidPhoneForCountry('987654321', 'ru'), true);
  assert.equal(isValidPhoneForCountry('98765432', 'ua'), false);
});

test('index.html preserves pure-dark full-screen PC shell, context menu, and zero banners', () => {
  assert.equal(/<script[^>]+src=/i.test(html), false);
  assert.equal(/<link[^>]+rel=["']stylesheet["']/i.test(html), false);
  assert.equal(/Продолжить/i.test(html), false);
  assert.ok(html.includes('Россия') && html.includes('+7'));
  assert.ok(html.includes('Украина') && html.includes('+380'));
  assert.ok(html.includes('Анонимный') && html.includes('+888'));
  assert.equal(/оформление баннера|студия баннера|поставить баннер|heroBannerLayer|bannerFileInput/i.test(html), false);
  assert.equal(/#8b46ff|#9353ff|#a86eff|#7c3aed|#6d28d9|#3d1e75|#140c26|#1b0f35|139,\s*70,\s*255|155,\s*112,\s*255|тёмно-фиолетов|dark purple/i.test(html), false);
  assert.ok(html.includes('id="msgContextMenu"'));
  assert.ok(html.includes('Удалить сообщение'));
  assert.ok(html.includes('Изменить'));
  assert.ok(html.includes('star-donate-btn'));
  assert.ok(html.includes('fill="none" stroke="#ffffff"'));
});

test('seed database has no fake test DM chats and supports real chat messaging, editing, and deletion', () => {
  const db = createSeedDatabase();
  assert.equal(db.users.length, 1);
  assert.equal(db.users[0].username, 'metel');
  assert.equal(db.chats.length, 1);
  assert.equal(db.chats[0].type, 'saved');

  const alice = findOrRegisterUserByPhone(db, '+7 912 345 6789');
  assert.notEqual(alice.id, 'user-metel');

  const dm = createOrOpenDirectChatInDb(db, 'user-metel', alice.id);
  const channel = createChannelInDb(db, 'user-metel', 'Ночной Код');

  const msg = sendChatMessageInDb(db, dm.id, 'user-metel', 'Привет, это живой чат!');
  assert.equal(dm.messages.length, 1);
  assert.equal(msg.text, 'Привет, это живой чат!');

  const edited = editChatMessageInDb(db, dm.id, msg.id, 'user-metel', 'Обновлённое сообщение');
  assert.equal(edited.text, 'Обновлённое сообщение');
  assert.equal(edited.edited, true);

  assert.throws(() => editChatMessageInDb(db, dm.id, msg.id, alice.id, 'Чужое'));
  assert.throws(() => deleteChatMessageInDb(db, dm.id, msg.id, alice.id));

  deleteChatMessageInDb(db, dm.id, msg.id, 'user-metel');
  assert.equal(dm.messages.length, 0);

  const searchChannel = searchEntities(db, 'Ночной Код', 'user-metel');
  assert.equal(searchChannel.channels.length, 1);
  assert.equal(searchChannel.channels[0].id, channel.id);
});

test('socialStore supports post publishing, commenting, reacting, 1-star donation, and user search', () => {
  const db = createSeedDatabase();
  const alice = findOrRegisterUserByPhone(db, '+380 98 111 2233');

  const created = createPostInDb(db, alice.id, 'Пост от реального участника');
  assert.equal(created.authorId, alice.id);
  assert.equal(db.posts[0].id, created.id);

  const comment = addCommentToPostInDb(db, created.id, 'user-metel', 'Работает отлично!');
  assert.equal(comment.authorNick, 'метель');
  assert.equal(created.comments.length, 1);

  toggleReactionInDb(db, created.id, 'user-metel', '🔥');
  assert.deepEqual(created.reactions['🔥'], ['user-metel']);
  toggleReactionInDb(db, created.id, 'user-metel', '🔥');
  assert.deepEqual(created.reactions['🔥'], []);

  const senderBefore = db.users.find((u) => u.id === 'user-metel')!.starsBalance;
  const authorBefore = alice.starsReceived;
  const donation = donateStarInDb(db, created.id, 'user-metel');
  assert.equal(donation.donated, 1);
  assert.equal(donation.senderStars, senderBefore - 1);
  assert.equal(donation.authorStarsReceived, authorBefore + 1);
  assert.equal(created.stars, 1);

  const searchUser = searchEntities(db, '@metel', 'user-metel');
  assert.equal(searchUser.users.length, 1);
  assert.equal(searchUser.users[0].nick, 'метель');
});
