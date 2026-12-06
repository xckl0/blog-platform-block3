import { demoAccount, demoPassword, getDemoUser, setDemoSession, demoRequest } from './demo.js';

const $ = (selector, root = document) => root.querySelector(selector);
const screen = $('#screen');
const demo = location.hostname.endsWith('.github.io') || new URLSearchParams(location.search).has('demo');
let token = '';
let user = demo ? getDemoUser() : null;
let navigation;
let flash = '';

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
    throw new Error(data?.error?.message || `Ошибка запроса (${response.status}).`);
  }
  if (!data) throw new Error('Сервер вернул ответ в неизвестном формате.');
  return data;
}

function show(template) {
  screen.replaceChildren($(`#${template}-template`).content.cloneNode(true));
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
  status(target, message);
  try {
    const result = await job();
    if (!signal.aborted) target.replaceChildren(result);
  } catch (error) {
    if (!signal.aborted) status(target, error.message, 'error', () => load(target, job, signal, message));
  } finally {
    if (!signal.aborted) target.setAttribute('aria-busy', 'false');
  }
}

function listUrl(q = '', offset = 0) {
  return `#list?${new URLSearchParams({ q, offset })}`;
}

function articleMeta(article) {
  const date = new Date(article.created_at);
  return `${article.author} · ${Number.isNaN(date.valueOf()) ? '' : date.toLocaleDateString('ru-RU')}`;
}

function renderList(params, signal) {
  const target = show('list');
  const q = params.get('q') || '';
  const offset = Math.max(0, Number.parseInt(params.get('offset'), 10) || 0);
  const limit = 9;
  $('#search').value = q;
  $('.search', screen).addEventListener('submit', event => {
    event.preventDefault();
    go(listUrl($('#search').value.trim()));
  });
  load(target, async () => {
    const data = await request(`/api/articles?${new URLSearchParams({ q, offset, limit })}`, { signal });
    const content = document.createDocumentFragment();
    if (!data.items.length) {
      content.append(node('p', q ? 'По этому запросу ничего не найдено.' : 'На этой странице пока нет статей.', 'state'));
      if (q || offset) content.append(link('Показать все статьи', '#list'));
      return content;
    }
    content.append(node('p', `Найдено статей: ${data.total}`, 'count'));
    const cards = node('div', '', 'cards');
    for (const article of data.items) {
      const card = node('article', '', 'card');
      const summary = article.content.slice(0, 130);
      const read = link('Читать статью', `#article/${article.id}`, 'back card__more');
      read.setAttribute('aria-label', `Читать статью «${article.title}»`);
      const heading = node('div', '', 'card__heading');
      heading.append(node('h2', article.title), node('p', articleMeta(article), 'meta'));
      card.append(heading, node('p', summary + (article.content.length > summary.length ? '…' : ''), 'card__summary'), read);
      cards.append(card);
    }
    content.append(cards);
    if (offset > 0 || offset + limit < data.total) {
      const pages = node('div', '', 'pagination');
      if (offset > 0) pages.append(link('Предыдущие', listUrl(q, Math.max(0, offset - limit))));
      if (offset + limit < data.total) pages.append(link('Следующие', listUrl(q, offset + limit)));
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
    article.append(heading, node('p', articleMeta(data), 'meta'), node('p', data.content, 'article__text'));
    if (user?.id === data.author_id) {
      const actions = node('div', '', 'actions');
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
      article.append(actions, errorBox);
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
  if (id) {
    $('.cancel', form).href = `#article/${id}`;
    load(target, async () => {
      const data = await request(`/api/articles/${id}`, { signal });
      if (data.author_id !== user?.id) throw new Error('Редактировать статью может только автор.');
      form.elements.title.value = data.title;
      form.elements.content.value = data.content;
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
  register = register && !demo;
  show('login');
  $('h1', screen).textContent = register ? 'Регистрация' : 'Вход в блог';
  const form = $('form', screen);
  if (demo) {
    const hint = node('p', `Учебный аккаунт: ${demoAccount.username}. Пароль: ${demoPassword}.`, 'state login-hint');
    form.before(hint);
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
  $('#new-link').hidden = !user && !demo;
  $('#login-link').hidden = Boolean(user);
  $('#logout').hidden = !user;
  for (const [id, active] of [['list-link', ['list', 'article']], ['new-link', ['new', 'edit']], ['api-link', ['api']], ['login-link', ['login', 'register']]]) {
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
  const params = new URLSearchParams(query);
  const requestedNext = params.get('next') || '';
  const next = /^(new|edit\/\d+)$/.test(requestedNext) ? `#${requestedNext}` : '#list';
  updateNav(route);
  $('#announcement').textContent = flash;
  $('#announcement').classList.toggle('notice', Boolean(flash));
  flash = '';
  if (route === 'article' && /^\d+$/.test(id)) renderArticle(id, signal);
  else if (route === 'edit' && /^\d+$/.test(id)) renderEditor(id, signal);
  else if (route === 'new') renderEditor(null, signal);
  else if (route === 'login' || route === 'register') renderLogin(route === 'register', signal, next);
  else if (route === 'api') {
    show('api');
    $('.swagger', screen).hidden = demo;
  }
  else renderList(params, signal);
  if (focus) ($('h1', screen) || $('#content')).focus();
}

$('#demo').hidden = !demo;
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
render(false);
