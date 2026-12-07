import { demoAccount, demoPassword, getDemoUser, setDemoSession, demoRequest } from './demo.js';
import { bindThemeChoices } from './theme.js?v=2';

const $ = (selector, root = document) => root.querySelector(selector);
const screen = $('#screen');
const pageActions = $('#page-actions');
const newArticleLink = $('#new-link');
const announcement = $('#announcement');
const demoNotice = $('#demo');
const readingProgress = $('.read-progress');
const demoRequested = new URLSearchParams(location.search).has('demo');
const demo = location.hostname.endsWith('.github.io') || demoRequested;
if (demoRequested) $('#project-link').href = './about.html?demo';
const bookmarkKey = 'blog-platform-bookmarks-' + (demo ? 'demo' : 'server');
let bookmarks = readBookmarks();
let token = '';
let user = demo ? getDemoUser() : null;
let navigation;
let flash = '';
let announcementTimer;
let feedView = 'cards';
try {
  if (localStorage.getItem('blog-platform-feed-view') === 'rows') feedView = 'rows';
} catch {}

function node(tag, value = '', className = '') {
  const element = document.createElement(tag);
  element.textContent = value;
  if (className) element.className = className;
  return element;
}

function link(text, href, className = 'back') {
  const a = node('a', text, className);
  a.href = href;
  return a;
}

function hideAnnouncement() {
  announcement.classList.remove('notice--visible');
  if (announcement.textContent) {
    announcementTimer = setTimeout(() => { announcement.textContent = ''; }, 300);
  }
}

function announce(message = '') {
  clearTimeout(announcementTimer);
  if (!message) {
    hideAnnouncement();
    return;
  }
  announcement.textContent = message;
  announcement.classList.add('notice--visible');
  announcementTimer = setTimeout(hideAnnouncement, 3000);
}

function readBookmarks() {
  try {
    const ids = JSON.parse(localStorage.getItem(bookmarkKey));
    if (Array.isArray(ids)) return new Set(ids.filter(id => Number.isSafeInteger(id) && id > 0));
  } catch {}
  return new Set();
}

function bookmarkButton(id, title, saved = false) {
  const button = node('button', '', 'quiet bookmark-button');
  button.type = 'button';
  button.setAttribute('aria-label', `Закладка «${title}»`);
  button.setAttribute('aria-pressed', String(bookmarks.has(id)));
  const icon = node('span', '', 'bookmark-icon');
  icon.setAttribute('aria-hidden', 'true');
  button.append(icon);
  button.title = 'Добавить в закладки или убрать из них';
  button.addEventListener('click', () => {
    const next = readBookmarks();
    const removing = next.has(id);
    if (removing) next.delete(id);
    else next.add(id);
    try {
      localStorage.setItem(bookmarkKey, JSON.stringify([...next]));
    } catch {
      announce('Не удалось сохранить закладки. Проверьте настройки браузера.');
      return;
    }
    bookmarks = next;
    if (saved && removing) {
      go('#saved', 'Статья убрана из закладок.');
      return;
    }
    button.setAttribute('aria-pressed', String(!removing));
    const count = $('.bookmarks-count', screen);
    if (count) count.textContent = bookmarks.size;
    announce(removing ? 'Статья убрана из закладок.' : 'Статья добавлена в закладки.');
  });
  return button;
}

async function request(path, { method = 'GET', body, signal } = {}) {
  if (demo) return demoRequest(path, { method, body, signal, user });
  const headers = { Accept: 'application/json' };
  if (body) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(path, { method, headers, body: body && JSON.stringify(body), signal });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Нет связи с сервером. Проверьте подключение и повторите запрос.');
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401 && token) {
      token = '';
      user = null;
      updateNav();
    }
    throw Object.assign(new Error(data?.error?.message || `Ошибка запроса (${response.status}).`), { status: response.status });
  }
  if (!data) throw new Error('Сервер вернул ответ в неизвестном формате.');
  return data;
}

function show(template) {
  const view = $(`#${template}-template`).content.cloneNode(true);
  const actions = $('.list-header__heading', view) || pageActions;
  actions.append(newArticleLink);
  screen.replaceChildren(view);
  return $('.result', screen);
}

function status(target, message, kind = '', retry) {
  const box = node('div', '', `state ${kind ? `state--${kind}` : ''}`);
  box.append(node('p', message));
  box.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  if (retry) {
    const button = node('button', 'Повторить', 'quiet');
    button.addEventListener('click', retry);
    box.append(button);
  }
  target.replaceChildren(box);
}

async function load(target, job, signal, message) {
  target.setAttribute('aria-busy', 'true');
  status(target, message, 'loading');
  try {
    const result = await job();
    if (!signal.aborted) target.replaceChildren(result);
  } catch (error) {
    if (!signal.aborted) status(target, error.message, 'error', () => load(target, job, signal, message));
  } finally {
    if (!signal.aborted) target.setAttribute('aria-busy', 'false');
  }
}

function listUrl(q = '', offset = 0, saved = false) {
  return `#${saved ? 'saved' : 'list'}?${new URLSearchParams({ q, offset })}`;
}

function articleMeta(article) {
  const date = new Date(article.created_at);
  const meta = node('p', '', 'meta article-meta');
  const byline = Number.isNaN(date.valueOf()) ? article.author : `${article.author} · ${date.toLocaleDateString('ru-RU')}`;
  const words = article.content.match(/[\p{L}\p{N}]+/gu)?.length || 0;
  const minutes = Math.max(1, Math.ceil(words / 200));
  meta.append(node('span', byline), node('span', `${minutes} мин чтения`, 'reading-time'));
  return meta;
}

async function savedArticles(offset, limit, signal) {
  const ids = [...bookmarks].reverse().slice(offset, offset + limit);
  const items = await Promise.all(ids.map(async id => {
    try { return await request(`/api/articles/${id}`, { signal }); }
    catch (error) {
      if (error.status !== 404) throw error;
      return { id, unavailable: true };
    }
  }));
  return { items, total: bookmarks.size };
}

function renderList(params, signal, saved = false) {
  const target = show('list');
  const q = saved ? '' : params.get('q') || '';
  const offset = Math.max(0, Number.parseInt(params.get('offset'), 10) || 0);
  const limit = 9;
  const feed = $('.feed', screen);
  const count = $('.feed-count', feed);
  const bookmarksLink = $('.bookmarks-link', feed);
  const search = $('.search', screen);
  $('.bookmarks-count', feed).textContent = bookmarks.size;
  if (saved) {
    const heading = $('h1', screen);
    heading.textContent = 'Закладки';
    heading.after(node('p', 'Сохранённые в этом браузере', 'list-header__subtitle'));
    search.hidden = true;
    bookmarksLink.href = '#list';
    $('.bookmark-icon', bookmarksLink).hidden = true;
    $('.bookmarks-label', feed).textContent = 'Все статьи';
    $('.bookmarks-count', feed).hidden = true;
  }
  const options = feed.querySelectorAll('.view-switch button');
  const updateView = () => {
    feed.dataset.feedView = feedView;
    for (const option of options) {
      option.setAttribute('aria-pressed', String(option.dataset.view === feedView));
    }
  };
  updateView();
  for (const option of options) {
    option.addEventListener('click', () => {
      feedView = option.dataset.view;
      updateView();
      try { localStorage.setItem('blog-platform-feed-view', feedView); } catch {}
    });
  }
  $('#search').value = q;
  search.addEventListener('submit', event => {
    event.preventDefault();
    go(listUrl($('#search').value.trim()));
  });
  load(target, async () => {
    const data = saved ? await savedArticles(offset, limit, signal)
      : await request(`/api/articles?${new URLSearchParams({ q, offset, limit })}`, { signal });
    if (!signal.aborted) count.textContent = `${q || offset ? 'Найдено статей' : 'Всего статей'}: ${data.total}`;
    const content = document.createDocumentFragment();
    if (!data.items.length) {
      const empty = saved ? 'В закладках пока ничего нет.' : 'На этой странице пока нет статей.';
      content.append(node('p', q ? 'По этому запросу ничего не найдено.' : empty, 'state'));
      if (q || offset) content.append(link('Вернуться к началу', saved ? '#saved' : '#list'));
      return content;
    }
    const cards = node('div', '', 'cards');
    for (const [index, article] of data.items.entries()) {
      const featured = !saved && !offset && !q && index === 0;
      const card = node('article', '', featured ? 'card featured' : 'card');
      const body = node('div', '', 'card__body');
      if (article.unavailable) {
        body.append(node('h2', 'Статья больше недоступна'), bookmarkButton(article.id, 'Недоступная статья', true));
        card.append(body);
        cards.append(card);
        continue;
      }
      const summary = article.content.slice(0, featured ? 195 : 130);
      const read = link('Читать статью', `#article/${article.id}`, 'back card__more');
      read.setAttribute('aria-label', `Читать статью «${article.title}»`);
      const arrow = node('span', '→', 'card__arrow');
      arrow.setAttribute('aria-hidden', 'true');
      read.append(arrow);
      const actions = node('div', '', 'actions card__actions');
      actions.append(read, bookmarkButton(article.id, article.title, saved));
      body.append(articleMeta(article), node('h2', article.title),
        node('p', summary + (article.content.length > summary.length ? '…' : ''), 'card__summary'), actions);
      card.append(body);
      cards.append(card);
    }
    content.append(cards);
    if (offset > 0 || offset + limit < data.total) {
      const pages = node('div', '', 'pagination');
      if (offset > 0) pages.append(link('Предыдущие', listUrl(q, Math.max(0, offset - limit), saved)));
      if (offset + limit < data.total) pages.append(link('Следующие', listUrl(q, offset + limit, saved)));
      content.append(pages);
    }
    return content;
  }, signal, 'Загружаем статьи…');
}

function renderArticle(id, signal) {
  const target = show('article');
  load(target, async () => {
    const data = await request(`/api/articles/${id}`, { signal });
    const article = node('article', '', 'article');
    const heading = node('h1', data.title);
    heading.tabIndex = -1;
    article.append(heading, articleMeta(data), node('p', data.content, 'article__text'));
    const actions = node('div', '', 'actions');
    actions.append(bookmarkButton(data.id, data.title));
    article.append(actions);
    if (user?.id === data.author_id) {
      const remove = node('button', 'Удалить', 'danger');
      const errorBox = node('p', '', 'form-error');
      errorBox.setAttribute('role', 'alert');
      remove.addEventListener('click', async () => {
        if (!confirm('Удалить эту статью?')) return;
        remove.disabled = true;
        errorBox.textContent = '';
        try {
          await request(`/api/articles/${id}`, { method: 'DELETE', signal });
          if (!signal.aborted) go('#list', 'Статья удалена.');
        } catch (error) {
          if (!signal.aborted) errorBox.textContent = error.message;
        } finally { remove.disabled = false; }
      });
      actions.append(link('Редактировать', `#edit/${id}`), remove);
      article.append(errorBox);
    }
    return article;
  }, signal, 'Загружаем статью…');
}

function onSubmit(form, busy, action, signal) {
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = $('button[type=submit]', form);
    if (button.disabled) return;
    const caption = button.textContent;
    const errorBox = $('.form-error', form);
    errorBox.hidden = true;
    button.disabled = true;
    button.textContent = busy;
    form.setAttribute('aria-busy', 'true');
    try { await action(Object.fromEntries(new FormData(form))); }
    catch (error) {
      if (!signal.aborted) {
        errorBox.textContent = error.message;
        errorBox.hidden = false;
      }
    } finally {
      button.textContent = caption;
      button.disabled = false;
      form.setAttribute('aria-busy', 'false');
    }
  });
}

function renderEditor(id, signal) {
  const target = show('editor');
  $('h1', screen).textContent = id ? 'Редактирование статьи' : 'Новая статья';
  if (!user) {
    status(target, 'Войдите, чтобы работать со статьями.');
    const login = link('Войти', '#login');
    login.addEventListener('click', event => {
      event.preventDefault();
      go(id ? `#login?next=edit/${id}` : '#login?next=new');
    });
    target.append(login);
    return;
  }
  const form = $('form', screen);
  const count = $('#article-count', form);
  const updateCount = () => {
    count.textContent = `${form.elements.content.value.length} / 20 000 символов`;
  };
  form.elements.content.addEventListener('input', updateCount);
  updateCount();
  if (id) {
    $('button[type=submit]', form).textContent = 'Сохранить';
    $('.cancel', form).href = `#article/${id}`;
    load(target, async () => {
      const data = await request(`/api/articles/${id}`, { signal });
      if (data.author_id !== user?.id) throw new Error('Редактировать статью может только автор.');
      form.elements.title.value = data.title;
      form.elements.content.value = data.content;
      updateCount();
      form.hidden = false;
      return document.createDocumentFragment();
    }, signal, 'Загружаем текст для редактирования…');
  } else form.hidden = false;
  onSubmit(form, 'Сохраняем…', async body => {
    body.title = body.title.trim();
    body.content = body.content.trim();
    if (!body.title || !body.content) throw new Error('Заполните заголовок и текст статьи.');
    const saved = await request(id ? `/api/articles/${id}` : '/api/articles', {
      method: id ? 'PUT' : 'POST', body, signal,
    });
    if (!signal.aborted) go(`#article/${saved.id}`, id ? 'Изменения сохранены.' : 'Статья опубликована.');
  }, signal);
}

function renderLogin(register, signal, next) {
  show('login');
  const heading = $('h1', screen);
  const form = $('form', screen);
  if (demo) {
    heading.textContent = 'Вход в демоверсию';
    $('#demo-username', screen).textContent = demoAccount.username;
    $('#demo-password', screen).textContent = demoPassword;
    $('.login-hint', screen).hidden = false;
    $('.switch', form).hidden = true;
    $('button[type=submit]', form).textContent = 'Войти';
    form.elements.password.autocomplete = 'off';
    onSubmit(form, 'Входим…', async body => {
      if (body.username.trim() !== demoAccount.username || body.password !== demoPassword) {
        throw new Error('Неверные данные учебного аккаунта. Проверьте подсказку над формой.');
      }
      setDemoSession(true);
      user = demoAccount;
      go(next, 'Учебный вход выполнен.');
    }, signal);
    return;
  }
  heading.textContent = register ? 'Регистрация' : 'Вход в блог';
  $('.demo-entry', form).hidden = register;
  $('button[type=submit]', form).textContent = register ? 'Зарегистрироваться' : 'Войти';
  const change = $('.switch', form);
  change.textContent = register ? 'У меня есть аккаунт' : 'Создать аккаунт';
  change.href = register ? '#login' : '#register';
  form.elements.password.autocomplete = register ? 'new-password' : 'current-password';
  onSubmit(form, register ? 'Регистрируем…' : 'Входим…', async body => {
    if (register) await request('/api/auth/register', { method: 'POST', body, signal });
    const login = await request('/api/auth/login', { method: 'POST', body, signal });
    if (signal.aborted) return;
    token = login.access_token;
    try { user = await request('/api/users/me', { signal }); }
    catch (error) { token = ''; throw error; }
    if (!signal.aborted) go(next, 'Вход выполнен.');
  }, signal);
}

function updateNav(route = location.hash.slice(1).split(/[/?]/)[0] || 'list') {
  demoNotice.hidden = !demo || !user;
  newArticleLink.hidden = !user && !demo;
  $('#login-link').hidden = Boolean(user);
  $('#logout').hidden = !user;
  for (const [id, active] of [
    ['list-link', ['list', 'article']],
    ['saved-link', ['saved']],
    ['new-link', ['new', 'edit']],
    ['api-link', ['api']],
    ['login-link', ['login', 'register']],
  ]) {
    const element = $(`#${id}`);
    if (active.includes(route)) element.setAttribute('aria-current', 'page');
    else element.removeAttribute('aria-current');
  }
}

function go(hash, message = '') {
  flash = message;
  if (location.hash === hash) render();
  else location.hash = hash;
}

function render(focus = true) {
  if (location.hash === '#content') return;
  navigation?.abort();
  navigation = new AbortController();
  const signal = navigation.signal;
  const [path, query] = (location.hash.slice(1) || 'list').split('?');
  const [route, id] = path.split('/');
  document.body.dataset.route = route;
  readingProgress.hidden = true;
  const params = new URLSearchParams(query);
  const requestedNext = params.get('next') || '';
  const next = /^(new|edit\/\d+)$/.test(requestedNext) ? `#${requestedNext}` : '#list';
  bookmarks = readBookmarks();
  updateNav(route);
  announce(flash);
  flash = '';
  if (route === 'article' && /^\d+$/.test(id)) renderArticle(id, signal);
  else if (route === 'edit' && /^\d+$/.test(id)) renderEditor(id, signal);
  else if (route === 'new') renderEditor(null, signal);
  else if (route === 'login' || route === 'register') renderLogin(route === 'register', signal, next);
  else if (route === 'api') {
    show('api');
    $('.swagger', screen).hidden = demo;
  }
  else renderList(params, signal, route === 'saved');
  if (focus) ($('h1', screen) || $('#content')).focus();
}

function updateReadingProgress() {
  const article = $('.article', screen);
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  readingProgress.hidden = !article || maxScroll <= 0;
  if (!readingProgress.hidden) {
    readingProgress.style.scale = `${Math.min(1, Math.max(0, window.scrollY / maxScroll))} 1`;
  }
}

bindThemeChoices($('.theme-switch'));
$('.skip').addEventListener('click', event => {
  event.preventDefault();
  $('#content').focus();
});
$('#logout').addEventListener('click', () => {
  if (demo) setDemoSession(false);
  token = '';
  user = null;
  go('#list', 'Вы вышли из аккаунта.');
});
window.addEventListener('hashchange', () => render());
window.addEventListener('scroll', updateReadingProgress, { passive: true });
window.addEventListener('resize', updateReadingProgress);
const readingObserver = new ResizeObserver(updateReadingProgress);
readingObserver.observe(screen);
render(false);
