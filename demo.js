export const demoAccount = { id: 1, username: 'demo' };
export const demoPassword = 'DemoBlog2026';
const sessionKey = 'volkov-blog-demo-session';
const articlesKey = 'volkov-blog-demo-articles-v1';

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
  if (Array.isArray(saved)) return saved;
  const response = await fetch(new URL('./demo.json', import.meta.url), { signal });
  if (!response.ok) throw new Error(`Не удалось загрузить примеры (${response.status}).`);
  const examples = await response.json();
  if (!Array.isArray(examples)) throw new Error('Примеры статей пришли в неизвестном формате.');
  return examples;
}

export async function demoRequest(path, { method, body, signal, user }) {
  const [route, query] = path.split('?');
  const id = /^\/api\/articles\/(\d+)$/.exec(route)?.[1];
  const list = route === '/api/articles';
  if (!list && !id) throw new Error('Маршрут недоступен в учебном режиме.');
  if (method !== 'GET' && !user) throw new Error('Войдите под учебным аккаунтом.');
  const articles = await getArticles(signal);
  signal?.throwIfAborted();
  if (list && method === 'GET') {
    const params = new URLSearchParams(query);
    const q = (params.get('q') || '').toLowerCase();
    const offset = Number(params.get('offset')) || 0;
    const limit = Number(params.get('limit')) || 9;
    const matches = articles.filter(article => article.title.toLowerCase().includes(q))
      .sort((a, b) => b.created_at.localeCompare(a.created_at) || b.id - a.id);
    return { items: matches.slice(offset, offset + limit), total: matches.length };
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
  if (method === 'GET') return article;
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
