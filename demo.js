export const demoAccount = { id: 1, username: 'demo' };
export const demoPassword = 'DemoBlog2026';
const sessionKey = 'volkov-blog-demo-session';
const articlesKey = 'volkov-blog-demo-articles-v1';
const profileKey = 'volkov-blog-demo-profile';
const reactionsKey = 'volkov-blog-demo-reactions';
const followingKey = 'volkov-blog-demo-following';
const pinnedKey = 'volkov-blog-demo-pin';
const exampleAuthor = { id: 2, username: 'mlevina', display_name: 'Мария Левина',
  bio: 'Пишу об интерфейсах и доступности.', avatar: 1, avatar_image: null };
const exampleArticle = { id: 4, title: 'Как проверить доступность формы',
  content: 'Проверь, что у каждого поля есть подпись. Затем пройди по полям клавишей Tab и убедись, что фокус отчётливо виден.',
  author: exampleAuthor.username, author_id: exampleAuthor.id, created_at: '2026-11-27T09:00:00Z' };

function demoProfile() {
  const defaults = { ...demoAccount, display_name: demoAccount.username, bio: '', avatar: 0,
    avatar_image: null, follower_count: 0, following_count: 0, likes_received: 0, following: false };
  try {
    const saved = JSON.parse(localStorage.getItem(profileKey));
    if (typeof saved?.display_name === 'string') {
      return { ...defaults, display_name: saved.display_name, bio: saved.bio || '', avatar: saved.avatar || 0,
        avatar_image: saved.avatar_image || null };
    }
  } catch {}
  return defaults;
}

function addAuthorProfile(article, profile) {
  return article.author_id === profile.id
    ? { ...article, author_name: profile.display_name, author_avatar: profile.avatar }
    : article;
}

function readIds(key) {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(saved)) return new Set(saved);
  } catch {}
  return new Set();
}

function pinnedArticleId() {
  try { return Number(localStorage.getItem(pinnedKey)) || null; }
  catch { return null; }
}

async function profileStats(profile, signal) {
  const reactions = readIds(reactionsKey);
  const pinned = profile.id === demoAccount.id ? pinnedArticleId() : null;
  const articles = reactions.size || pinned ? await getArticles(signal) : [];
  return {
    ...profile,
    following_count: profile.id === demoAccount.id ? readIds(followingKey).size : 0,
    likes_received: articles.filter(article => article.author_id === profile.id && reactions.has(article.id)).length,
    pinned_article_id: articles.some(article => article.id === pinned && article.author_id === profile.id) ? pinned : null,
  };
}

export function getDemoUser() {
  try { return sessionStorage.getItem(sessionKey) === 'signed-in' ? demoAccount : null; }
  catch { return null; }
}

export function setDemoSession(signedIn) {
  try {
    if (signedIn) sessionStorage.setItem(sessionKey, 'signed-in');
    else sessionStorage.removeItem(sessionKey);
  } catch {
    if (signedIn) throw new Error('Включите хранилище браузера для учебного входа.');
  }
}

function saveArticles(articles) {
  try { localStorage.setItem(articlesKey, JSON.stringify(articles)); }
  catch { throw new Error('Не удалось сохранить статьи. Проверьте настройки хранилища браузера.'); }
}

async function getArticles(signal) {
  let saved;
  try { saved = JSON.parse(localStorage.getItem(articlesKey)); }
  catch { /* The examples can still be displayed if storage is unavailable. */ }
  if (Array.isArray(saved)) return saved.some(article => article.id === exampleArticle.id)
    ? saved : [...saved, exampleArticle];
  const response = await fetch(new URL('./demo.json', import.meta.url), { signal });
  if (!response.ok) throw new Error(`Не удалось загрузить примеры (${response.status}).`);
  const examples = await response.json();
  if (!Array.isArray(examples)) throw new Error('Примеры статей пришли в неизвестном формате.');
  return [...examples, exampleArticle];
}

export async function demoRequest(path, { method, body, signal, user }) {
  const [route, query] = path.split('?');
  if (route === '/api/notifications' && method === 'GET') {
    if (!user) throw new Error('Войдите под учебным аккаунтом.');
    return { items: [], total: 0, unread: 0 };
  }
  if (route === '/api/users/me/profile' && method === 'PUT') {
    if (!user) throw new Error('Войдите под учебным аккаунтом.');
    try { localStorage.setItem(profileKey, JSON.stringify({ avatar_image: demoProfile().avatar_image, ...body })); }
    catch { throw new Error('Не удалось сохранить профиль. Проверьте настройки хранилища браузера.'); }
    return demoProfile();
  }
  if (route === '/api/users/me/pin' && method === 'PUT') {
    if (!user) throw new Error('Войдите под учебным аккаунтом.');
    const id = body.article_id;
    if (id !== null) {
      const article = (await getArticles(signal)).find(item => item.id === id);
      if (!article) throw new Error('Статья не найдена.');
      if (article.author_id !== user.id) throw new Error('Закрепить можно только свою статью.');
    }
    try {
      if (id === null) localStorage.removeItem(pinnedKey);
      else localStorage.setItem(pinnedKey, String(id));
    } catch { throw new Error('Не удалось сохранить закрепление. Проверьте настройки браузера.'); }
    return { article_id: id };
  }
  const [, profileId, follow] = /^\/api\/profiles\/(\d+)(\/follow)?$/.exec(route) || [];
  const following = readIds(followingKey);
  if (profileId) {
    const authorId = Number(profileId);
    if (method === 'GET' && !follow && authorId === demoAccount.id) return profileStats(demoProfile(), signal);
    if (follow && !user) throw new Error('Войдите под учебным аккаунтом.');
    if (follow && authorId === user.id) throw new Error('Нельзя подписаться на себя.');
    if (authorId !== exampleAuthor.id) throw Object.assign(new Error('Профиль не найден.'), { status: 404 });
    if (method === 'GET' && !follow) {
      return profileStats({ ...exampleAuthor, follower_count: Number(following.has(authorId)),
        following: Boolean(user && following.has(authorId)) }, signal);
    }
    if (method === 'PUT' && follow) {
      if (body.active) following.add(authorId);
      else following.delete(authorId);
      try { localStorage.setItem(followingKey, JSON.stringify([...following])); }
      catch { throw new Error('Не удалось сохранить подписку. Проверьте настройки хранилища браузера.'); }
      return { active: Boolean(body.active), count: Number(following.has(authorId)) };
    }
  }
  const [, id, reaction] = /^\/api\/articles\/(\d+)(\/reaction)?$/.exec(route) || [];
  const list = route === '/api/articles';
  if (!list && !id) throw new Error('Маршрут недоступен в учебном режиме.');
  if (method !== 'GET' && !user) throw new Error('Войдите под учебным аккаунтом.');
  const articles = await getArticles(signal);
  const profile = demoProfile();
  const reactions = readIds(reactionsKey);
  const publicArticle = item => ({
    ...addAuthorProfile(item, item.author_id === exampleAuthor.id ? exampleAuthor : profile),
    reaction_count: Number(reactions.has(item.id)),
    liked: Boolean(user && reactions.has(item.id)),
  });
  signal?.throwIfAborted();
  if (list && method === 'GET') {
    const params = new URLSearchParams(query);
    const q = (params.get('q') || '').toLowerCase();
    const offset = Number(params.get('offset')) || 0;
    const limit = Number(params.get('limit')) || 9;
    const authorId = params.get('author_id');
    const pinned = authorId && params.get('pinned_first') === 'true' ? pinnedArticleId() : null;
    const followedOnly = params.get('following') === 'true';
    if (followedOnly && !user) throw new Error('Войдите под учебным аккаунтом.');
    const matches = articles.filter(article => article.title.toLowerCase().includes(q)
      && (!authorId || article.author_id === Number(authorId))
      && (!followedOnly || following.has(article.author_id)))
      .sort((a, b) => Number(b.id === pinned) - Number(a.id === pinned)
        || b.created_at.localeCompare(a.created_at) || b.id - a.id);
    return { items: matches.slice(offset, offset + limit).map(publicArticle), total: matches.length };
  }
  if (list && method === 'POST') {
    const now = new Date().toISOString();
    const article = { ...body, id: Date.now() * 1000 + Math.floor(Math.random() * 1000), author: user.username,
      author_id: user.id, created_at: now, updated_at: now };
    saveArticles([article, ...articles]);
    return article;
  }
  const article = articles.find(item => item.id === Number(id));
  if (!article) throw Object.assign(new Error('Статья не найдена.'), { status: 404 });
  if (reaction && method === 'PUT') {
    if (body.active) reactions.add(article.id);
    else reactions.delete(article.id);
    try { localStorage.setItem(reactionsKey, JSON.stringify([...reactions])); }
    catch { throw new Error('Не удалось сохранить лайк. Проверьте настройки хранилища браузера.'); }
    return { active: Boolean(body.active), count: Number(reactions.has(article.id)) };
  }
  if (method === 'GET') return publicArticle(article);
  if (article.author_id !== user.id) throw new Error('Изменять статью может только автор.');
  if (method === 'PUT') {
    const updated = { ...article, ...body, updated_at: new Date().toISOString() };
    saveArticles(articles.map(item => item.id === article.id ? updated : item));
    return updated;
  }
  if (method === 'DELETE') {
    saveArticles(articles.filter(item => item.id !== article.id));
    return null;
  }
  throw new Error('Операция недоступна в учебном режиме.');
}
