import { demoAccount, demoPassword, getDemoUser, setDemoSession, demoRequest } from './demo.js?v=pins-folders-1';
import { bindThemeChoices } from './theme.js?v=2';

const $ = (selector, root = document) => root.querySelector(selector);
const screen = $('#screen');
const pageActions = $('#page-actions');
const newArticleLink = $('#new-link');
const announcement = $('#announcement');
const demoNotice = $('#demo');
const readingProgress = $('.read-progress');
const notificationLink = $('#notifications-link');
const notificationCount = $('.notification-count', notificationLink);
const demoRequested = new URLSearchParams(location.search).has('demo');
const demo = location.hostname.endsWith('.github.io') || demoRequested;
if (demoRequested) $('#project-link').href = './about.html?demo';
const bookmarkKey = 'blog-platform-bookmarks-' + (demo ? 'demo' : 'server');
const bookmarkStateKey = bookmarkKey + '-collections-v1';
const sessionKey = 'volkov-blog-access-token';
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

function icon(name, className = 'nav-icon') {
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('width', '17');
  svg.setAttribute('height', '17');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  const shape = document.createElementNS(namespace, 'use');
  shape.setAttribute('href', new URL(`./navigation.svg?v=likes-1#${name}`, import.meta.url).href);
  svg.append(shape);
  return svg;
}

function storeToken(value) {
  token = value;
  try {
    if (value) sessionStorage.setItem(sessionKey, value);
    else sessionStorage.removeItem(sessionKey);
  } catch {}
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

function readBookmarkState() {
  try {
    const stored = JSON.parse(localStorage.getItem(bookmarkStateKey));
    const idSource = Array.isArray(stored?.ids) ? stored.ids : JSON.parse(localStorage.getItem(bookmarkKey));
    const ids = Array.isArray(idSource) ? [...new Set(idSource.filter(id => Number.isSafeInteger(id) && id > 0))] : [];
    const folders = Array.isArray(stored?.folders) ? stored.folders.filter(folder =>
      typeof folder?.id === 'string' && typeof folder.name === 'string' && folder.name.trim()) : [];
    const validFolders = new Set(folders.map(folder => folder.id));
    const placement = Object.fromEntries(ids
      .filter(id => validFolders.has(stored?.placement?.[id]))
      .map(id => [id, stored.placement[id]]));
    return { ids, folders, placement };
  } catch {}
  return { ids: [], folders: [], placement: {} };
}

function readBookmarks() {
  return new Set(readBookmarkState().ids);
}

function saveBookmarkState(state) {
  try { localStorage.setItem(bookmarkStateKey, JSON.stringify(state)); }
  catch { throw new Error('Не удалось сохранить закладки. Проверьте настройки браузера.'); }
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
    const state = readBookmarkState();
    const next = new Set(state.ids);
    const removing = next.has(id);
    if (removing) {
      next.delete(id);
      delete state.placement[id];
    }
    else next.add(id);
    state.ids = [...next];
    try { saveBookmarkState(state); }
    catch (error) {
      announce(error.message);
      return;
    }
    bookmarks = next;
    if (saved && removing) {
      const currentFolder = new URLSearchParams(location.hash.split('?')[1]).get('folder') || '';
      go(listUrl('', 0, 'saved', currentFolder), 'Статья убрана из закладок.');
      return;
    }
    button.setAttribute('aria-pressed', String(!removing));
    const count = $('.bookmarks-count', screen);
    if (count) count.textContent = bookmarks.size;
    announce(removing ? 'Статья убрана из закладок.' : 'Статья добавлена в закладки.');
  });
  return button;
}

function reactionButton(article, signal) {
  const button = node('button', '', 'quiet reaction-button');
  button.type = 'button';
  button.setAttribute('aria-label', `Нравится «${article.title}»`);
  const counter = node('span');
  button.append(icon('heart'), counter);
  const update = (active, count) => {
    button.setAttribute('aria-pressed', String(active));
    button.setAttribute('aria-description', `Лайков: ${count}`);
    counter.textContent = count;
  };
  update(Boolean(article.liked), article.reaction_count || 0);
  button.addEventListener('click', async () => {
    if (!user) {
      const current = location.hash.slice(1).split('?')[0] || 'list';
      go(`#login?next=${encodeURIComponent(current)}`, 'Войдите, чтобы поставить лайк.');
      return;
    }
    const active = button.getAttribute('aria-pressed') !== 'true';
    button.disabled = true;
    try {
      const updated = await request(`/api/articles/${article.id}/reaction`, {
        method: 'PUT', body: { active }, signal,
      });
      if (!signal.aborted) update(updated.active, updated.count);
    } catch (error) {
      if (!signal.aborted) announce(error.message);
    } finally { button.disabled = false; }
  });
  return button;
}

function showUnread(count) {
  notificationCount.hidden = count === 0;
  notificationCount.textContent = count > 99 ? '99+' : count;
  if (count) notificationLink.setAttribute('aria-label', `Уведомления, непрочитанных: ${count}`);
  else notificationLink.removeAttribute('aria-label');
}

async function refreshUnread(signal) {
  if (!user) return;
  const account = user;
  try {
    const { unread } = await request('/api/notifications?limit=1', { signal });
    if (!signal?.aborted && user === account) showUnread(unread);
  } catch {
    // The full notification view shows request errors and offers retry.
  }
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
      storeToken('');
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

function listUrl(q = '', offset = 0, route = 'list', folder = '') {
  const query = new URLSearchParams({ q, offset });
  if (folder && route === 'saved') query.set('folder', folder);
  return `#${route}?${query}`;
}

function followButton(authorId, active, signal, followerCount) {
  const button = node('button');
  button.type = 'button';
  const update = () => {
    button.textContent = active ? 'Отписаться' : 'Подписаться';
    button.classList.toggle('quiet', active);
  };
  update();
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const result = await request(`/api/profiles/${authorId}/follow`, {
        method: 'PUT', body: { active: !active }, signal,
      });
      if (!signal.aborted) {
        active = result.active;
        update();
        if (followerCount) followerCount.textContent = result.count;
      }
    } catch (error) {
      if (!signal.aborted) announce(error.message);
    } finally { button.disabled = false; }
  });
  return button;
}

function articleMeta(article) {
  const date = new Date(article.created_at);
  const meta = node('p', '', 'meta article-meta');
  const byline = node('span', '', 'article-byline');
  byline.append(link(article.author_name || article.author, `#profile/${article.author_id}`, 'author-link'));
  if (!Number.isNaN(date.valueOf())) byline.append(` · ${date.toLocaleDateString('ru-RU')}`);
  const words = article.content.match(/[\p{L}\p{N}]+/gu)?.length || 0;
  const minutes = Math.max(1, Math.ceil(words / 200));
  meta.append(byline, node('span', `${minutes} мин чтения`, 'reading-time'));
  return meta;
}

async function savedArticles(offset, limit, signal, state, folder) {
  const selected = state.ids.filter(id => !folder || (state.placement[id] || 'unfiled') === folder);
  const ids = selected.reverse().slice(offset, offset + limit);
  const items = await Promise.all(ids.map(async id => {
    try { return await request(`/api/articles/${id}`, { signal }); }
    catch (error) {
      if (error.status !== 404) throw error;
      return { id, unavailable: true };
    }
  }));
  return { items, total: selected.length };
}

function folderOption(label, value) {
  const option = node('option', label);
  option.value = value;
  return option;
}

function setupBookmarkFolders(state, selectedId, signal) {
  const section = $('.bookmark-folders', screen);
  section.hidden = false;
  const picker = $('#bookmark-folder', section);
  const create = $('[data-folder-action="create"]', section);
  const rename = $('[data-folder-action="rename"]', section);
  const remove = $('[data-folder-action="remove"]', section);
  const form = $('.bookmark-folder-editor', section);
  const folderName = form.elements.name;
  const selectedFolder = state.folders.find(folder => folder.id === selectedId);
  let editedFolder = null;
  let editorTrigger = create;

  picker.append(folderOption('Все закладки', ''), folderOption('Без папки', 'unfiled'));
  for (const folder of state.folders) picker.append(folderOption(folder.name, folder.id));
  picker.value = selectedId;
  picker.addEventListener('change', () => go(listUrl('', 0, 'saved', picker.value)));
  rename.hidden = remove.hidden = !selectedFolder;

  const openEditor = (folder, trigger) => {
    editedFolder = folder;
    editorTrigger = trigger;
    folderName.value = folder?.name || '';
    $('.form-error', form).hidden = true;
    form.hidden = false;
    folderName.focus();
    folderName.select();
  };
  create.addEventListener('click', () => openEditor(null, create));
  rename.addEventListener('click', () => openEditor(selectedFolder, rename));
  $('[data-folder-action="cancel"]', form).addEventListener('click', () => {
    form.hidden = true;
    editorTrigger.focus();
  });

  onSubmit(form, 'Сохраняем…', ({ name }) => {
    const updated = readBookmarkState();
    name = name.trim();
    if (!name) throw new Error('Введи название папки.');
    const existing = updated.folders.find(folder => folder.id === editedFolder?.id);
    if (editedFolder && !existing) throw new Error('Эта папка больше недоступна.');
    const normalized = name.toLocaleLowerCase('ru-RU');
    if (updated.folders.some(folder => folder !== existing && folder.name.toLocaleLowerCase('ru-RU') === normalized)) {
      throw new Error('Папка с таким названием уже есть.');
    }
    const folder = existing || { id: crypto.randomUUID(), name };
    folder.name = name;
    if (!existing) updated.folders.push(folder);
    saveBookmarkState(updated);
    go(listUrl('', 0, 'saved', folder.id), existing ? 'Папка переименована.' : 'Папка создана.');
  }, signal);
  remove.addEventListener('click', () => {
    if (!confirm(`Удалить папку «${selectedFolder.name}»? Статьи в ней останутся в закладках.`)) return;
    const updated = readBookmarkState();
    updated.folders = updated.folders.filter(folder => folder.id !== selectedId);
    for (const id of updated.ids) {
      if (updated.placement[id] === selectedId) delete updated.placement[id];
    }
    try {
      saveBookmarkState(updated);
      go('#saved', 'Папка удалена. Закладки сохранены.');
    } catch (error) { announce(error.message); }
  });
}

function bookmarkFolderControl(article, state, selectedId) {
  const label = node('label', 'Папка', 'bookmark-folder-control');
  const picker = node('select');
  picker.setAttribute('aria-label', `Папка для статьи «${article.title}»`);
  picker.append(folderOption('Без папки', ''));
  for (const folder of state.folders) picker.append(folderOption(folder.name, folder.id));
  picker.value = state.placement[article.id] || '';
  picker.addEventListener('change', () => {
    const updated = readBookmarkState();
    if (!updated.ids.includes(article.id) || picker.value && !updated.folders.some(folder => folder.id === picker.value)) {
      go(listUrl('', 0, 'saved', selectedId), 'Список закладок изменился.');
      return;
    }
    const previous = updated.placement[article.id] || '';
    if (picker.value) updated.placement[article.id] = picker.value;
    else delete updated.placement[article.id];
    try {
      saveBookmarkState(updated);
      if (selectedId) go(listUrl('', 0, 'saved', selectedId), 'Закладка перенесена.');
      else announce('Папка закладки обновлена.');
    } catch (error) {
      picker.value = previous;
      announce(error.message);
    }
  });
  label.append(picker);
  return label;
}

function renderList(params, signal, route = 'list') {
  const target = show('list');
  const saved = route === 'saved';
  const following = route === 'following';
  const folderState = saved ? readBookmarkState() : null;
  const requestedFolder = params.get('folder');
  const folder = requestedFolder === 'unfiled' || folderState?.folders.some(item => item.id === requestedFolder)
    ? requestedFolder : '';
  const q = saved ? '' : params.get('q') || '';
  const offset = Math.max(0, Number.parseInt(params.get('offset'), 10) || 0);
  const limit = 9;
  const feed = $('.feed', screen);
  const count = $('.feed-count', feed);
  const bookmarksLink = $('.bookmarks-link', feed);
  const search = $('.search', screen);
  const tabs = $('.feed-tabs', screen);
  tabs.hidden = saved;
  if (!saved) $(`a[href="#${route}"]`, tabs).setAttribute('aria-current', 'page');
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
    setupBookmarkFolders(folderState, folder, signal);
  }
  if (following && !user) {
    search.hidden = true;
    $('.feed-toolbar', feed).hidden = true;
    status(target, 'Войдите, чтобы читать статьи по подпискам.');
    target.append(link('Войти', '#login?next=following'));
    return;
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
    go(listUrl($('#search').value.trim(), 0, route));
  });
  load(target, async () => {
    const query = new URLSearchParams({ q, offset, limit });
    if (following) query.set('following', 'true');
    const data = saved ? await savedArticles(offset, limit, signal, folderState, folder)
      : await request(`/api/articles?${query}`, { signal });
    if (!signal.aborted) count.textContent = `${saved ? 'Закладок' : q || offset ? 'Найдено статей' : 'Всего статей'}: ${data.total}`;
    const content = document.createDocumentFragment();
    if (!data.items.length) {
      const empty = saved ? (folder ? 'В этой папке пока нет закладок.' : 'В закладках пока ничего нет.') : following
        ? 'Здесь появятся статьи авторов, на которых вы подписаны.' : 'На этой странице пока нет статей.';
      content.append(node('p', q ? 'По этому запросу ничего не найдено.' : empty, 'state'));
      if (q || offset) content.append(link('Вернуться к началу', listUrl('', 0, route, folder)));
      else if (following) content.append(link('Посмотреть все статьи', '#list'));
      else if (saved && folder && folderState.ids.length) content.append(link('Все закладки', '#saved'));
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
      actions.append(read, reactionButton(article, signal), bookmarkButton(article.id, article.title, saved));
      body.append(articleMeta(article), node('h2', article.title),
        node('p', summary + (article.content.length > summary.length ? '…' : ''), 'card__summary'), actions);
      if (folderState?.folders.length) body.append(bookmarkFolderControl(article, folderState, folder));
      card.append(body);
      cards.append(card);
    }
    content.append(cards);
    if (offset > 0 || offset + limit < data.total) {
      const pages = node('div', '', 'pagination');
      if (offset > 0) pages.append(link('Предыдущие', listUrl(q, Math.max(0, offset - limit), route, folder)));
      if (offset + limit < data.total) pages.append(link('Следующие', listUrl(q, offset + limit, route, folder)));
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
    const meta = articleMeta(data);
    if (!user) {
      meta.append(link('Подписаться', `#login?next=article/${id}`, 'article-follow'));
    } else if (user.id !== data.author_id) {
      const author = link('Профиль автора', `#profile/${data.author_id}`, 'article-follow');
      meta.append(author);
      request(`/api/profiles/${data.author_id}`, { signal }).then(profile => {
        if (signal.aborted) return;
        const follow = followButton(data.author_id, profile.following, signal);
        follow.classList.add('article-follow');
        const focused = document.activeElement === author;
        author.replaceWith(follow);
        if (focused) follow.focus();
      }).catch(() => {
        // The author link remains available if their subscription state could not be loaded.
      });
    }
    article.append(heading, meta, node('p', data.content, 'article__text'));
    const actions = node('div', '', 'actions');
    actions.append(reactionButton(data, signal), bookmarkButton(data.id, data.title));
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

function renderNotifications(params, signal) {
  const target = show('notifications');
  if (!user) {
    status(target, 'Войдите, чтобы прочитать свои уведомления.');
    target.append(link('Войти', '#login?next=notifications'));
    return;
  }
  const markAll = $('#read-all-notifications', screen);
  const limit = 20;
  const offset = Math.max(0, Number.parseInt(params.get('offset'), 10) || 0);
  markAll.addEventListener('click', async () => {
    markAll.disabled = true;
    try {
      await request('/api/notifications/read', { method: 'PUT', body: {}, signal });
      if (!signal.aborted) go(location.hash, 'Уведомления отмечены прочитанными.');
    } catch (error) {
      if (!signal.aborted) announce(error.message);
    } finally { markAll.disabled = false; }
  });
  load(target, async () => {
    const data = await request(`/api/notifications?limit=${limit}&offset=${offset}`, { signal });
    if (!signal.aborted) {
      showUnread(data.unread);
      markAll.hidden = data.unread === 0;
    }
    const content = document.createDocumentFragment();
    const entries = node('ul', '', 'notifications');
    for (const entry of data.items) {
      const row = node('li');
      const item = link('', `#article/${entry.article_id}`, 'notification');
      const badge = node('span', '', 'notification__icon');
      badge.append(icon('heart'));
      const details = node('span', '', 'notification__details');
      details.append(
        node('strong', entry.article_title),
        node('span', `Лайк от пользователя ${entry.actor_name}`, 'notification__description'),
      );
      if (!entry.is_read) {
        item.classList.add('notification--unread');
        details.append(node('span', 'Новое', 'notification__unread-label'));
        item.addEventListener('click', async event => {
          if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          try {
            await request('/api/notifications/read', { method: 'PUT', body: { id: entry.id }, signal });
            if (!signal.aborted) go(`#article/${entry.article_id}`);
          } catch (error) {
            if (!signal.aborted) announce(error.message);
          }
        });
      }
      const date = node('time', new Date(entry.created_at).toLocaleDateString('ru-RU'), 'meta');
      date.dateTime = entry.created_at;
      item.append(badge, details, date);
      row.append(item);
      entries.append(row);
    }
    if (entries.childElementCount) content.append(entries);
    else content.append(node('p', offset ? 'На этой странице нет уведомлений.' : 'Уведомлений пока нет.', 'state'));
    const pages = node('div', '', 'pagination');
    if (offset > 0) pages.append(link('Предыдущие', `#notifications?offset=${Math.max(0, offset - limit)}`));
    if (offset + limit < data.total) pages.append(link('Следующие', `#notifications?offset=${offset + limit}`));
    if (pages.childElementCount) content.append(pages);
    return content;
  }, signal, 'Загружаем уведомления…');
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

function profileInitials(name) {
  return name.trim().split(/\s+/u).slice(0, 2).map(word => Array.from(word)[0] || '').join('').toLocaleUpperCase('ru-RU');
}

function showProfileAvatar(target, name, photo) {
  const initials = profileInitials(name);
  if (!photo?.startsWith('data:image/png;base64,')) {
    target.textContent = initials;
    return;
  }
  if ($('img', target)?.getAttribute('src') === photo) return;
  const image = node('img');
  image.alt = '';
  image.addEventListener('error', () => {
    if (image.parentElement === target) target.textContent = initials;
  });
  image.src = photo;
  target.replaceChildren(image);
}

async function resizeProfilePhoto(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Выбери фото в формате JPG, PNG или WebP.');
  }
  if (file.size > 8 * 1024 * 1024) throw new Error('Фото должно быть меньше 8 МБ.');
  let photo;
  try { photo = await createImageBitmap(file); }
  catch { throw new Error('Не удалось открыть фото. Попробуй другой файл.'); }
  try {
    const side = Math.min(photo.width, photo.height);
    const canvas = node('canvas');
    canvas.width = canvas.height = Math.min(side, 240);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Браузер не смог подготовить фото.');
    context.drawImage(photo, (photo.width - side) / 2, (photo.height - side) / 2, side, side,
      0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } finally { photo.close(); }
}

function renderProfile(authorId, params, signal) {
  const target = show('profile');
  const id = authorId || user?.id;
  if (!id) {
    status(target, 'Войдите, чтобы открыть свой профиль.');
    target.append(link('Войти', '#login?next=profile'));
    return;
  }
  const own = Number(id) === user?.id;
  const offset = Math.max(0, Number.parseInt(params.get('offset'), 10) || 0);
  const limit = 9;
  load(target, async () => {
    const [profile, articles] = await Promise.all([
      request(`/api/profiles/${id}`, { signal }),
      request(`/api/articles?${new URLSearchParams({ author_id: id, limit, offset, pinned_first: true })}`, { signal }),
    ]);
    const content = document.createDocumentFragment();
    const header = node('section', '', 'profile-header');
    const identity = node('div', '', 'profile-identity');
    const avatar = node('span', '', 'profile-avatar profile-avatar--large');
    avatar.dataset.avatar = profile.avatar;
    avatar.setAttribute('aria-hidden', 'true');
    showProfileAvatar(avatar, profile.display_name, profile.avatar_image);
    const info = node('div', '', 'profile-info');
    info.append(node('h2', profile.display_name), node('p', `@${profile.username}`, 'meta'));
    if (profile.created_at) {
      const date = new Date(profile.created_at);
      if (!Number.isNaN(date.valueOf())) {
        const joined = date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
        info.append(node('p', `В блоге с ${joined}`, 'meta'));
      }
    }

    const stats = node('dl', '', 'profile-stats');
    const followerCount = node('dd', profile.follower_count ?? 0);
    followerCount.setAttribute('aria-live', 'polite');
    for (const [label, value] of [
      ['Статьи', node('dd', articles.total)],
      ['Подписчики', followerCount],
      ['Лайки на статьях', node('dd', profile.likes_received ?? 0)],
    ]) {
      const item = node('div');
      item.append(node('dt', label), value);
      stats.append(item);
    }

    identity.append(avatar, info);
    if (own) identity.append(link('Редактировать профиль', '#profile-edit', 'profile-edit-link'));
    else if (!user) identity.append(link('Подписаться', `#login?next=profile/${id}`, 'profile-edit-link'));
    else identity.append(followButton(id, profile.following, signal, followerCount));
    header.append(identity, stats);
    content.append(header);

    const layout = node('div', '', 'profile-layout');
    const posts = node('section', '', 'profile-posts');
    const title = node('div', '', 'profile-posts__heading');
    title.append(node('h2', own ? 'Мои статьи' : 'Статьи автора'));
    if (own && articles.total > 0) title.append(link('Написать статью', '#new', 'profile-edit-link'));
    posts.append(title);
    const list = node('ul', '', 'profile-posts__list');
    for (const article of articles.items) {
      const row = node('li');
      const pinned = profile.pinned_article_id === article.id;
      const copy = node('div', '', 'profile-post-copy');
      const actions = node('div', '', 'profile-post-actions');
      const date = new Date(article.created_at);
      copy.append(link(article.title, `#article/${article.id}`, 'profile-post-link'));
      if (pinned) {
        row.classList.add('profile-post--pinned');
        copy.append(node('span', 'Закреплено', 'profile-pin-label'));
      }
      if (!Number.isNaN(date.valueOf())) actions.append(node('time', date.toLocaleDateString('ru-RU'), 'meta'));
      if (own) {
        const caption = pinned ? 'Открепить' : 'Закрепить';
        const pin = node('button', caption, 'quiet profile-pin-control');
        pin.type = 'button';
        pin.setAttribute('aria-label', `${caption} «${article.title}»`);
        pin.addEventListener('click', async () => {
          pin.disabled = true;
          try {
            await request('/api/users/me/pin', {
              method: 'PUT', body: { article_id: pinned ? null : article.id }, signal,
            });
            if (!signal.aborted) go('#profile', pinned ? 'Статья откреплена.' : 'Статья закреплена в профиле.');
          } catch (error) {
            if (!signal.aborted) announce(error.message);
          } finally { pin.disabled = false; }
        });
        actions.append(pin);
      }
      row.append(copy, actions);
      list.append(row);
    }
    if (articles.items.length) posts.append(list);
    else {
      const empty = node('div', '', 'profile-empty');
      empty.append(node('p', offset ? 'На этой странице пока нет статей.' : 'Статей пока нет.'));
      if (own && articles.total === 0) empty.append(link('Написать первую статью', '#new', 'profile-write'));
      posts.append(empty);
    }
    const href = own && !authorId ? '#profile' : `#profile/${id}`;
    const pages = node('div', '', 'pagination');
    if (offset > 0) pages.append(link('Предыдущие', `${href}?offset=${Math.max(0, offset - limit)}`));
    if (offset + limit < articles.total) pages.append(link('Следующие', `${href}?offset=${offset + limit}`));
    if (pages.childElementCount) posts.append(pages);
    layout.append(posts);
    if (own || profile.bio) {
      const sidebar = node('aside', '', 'profile-details');
      sidebar.setAttribute('aria-label', 'О профиле');
      const about = node('section', '', 'profile-panel');
      about.append(node('h2', 'О себе'));
      if (profile.bio) about.append(node('p', profile.bio, 'profile-bio'));
      else about.append(link('Добавить описание', '#profile-edit', 'back'));
      sidebar.append(about);
      if (own) {
        const shortcuts = node('nav', '', 'profile-panel profile-shortcuts');
        shortcuts.setAttribute('aria-label', 'Быстрые ссылки');
        for (const [label, href, glyph, count] of [
          ['Подписки', '#following', 'layers', profile.following_count ?? 0],
          ['Закладки', '#saved', 'bookmark', bookmarks.size],
        ]) {
          const item = link('', href, 'profile-shortcut');
          item.append(icon(glyph), node('span', label), node('strong', count, 'bookmarks-count'));
          shortcuts.append(item);
        }
        sidebar.append(shortcuts);
      }
      layout.classList.add('profile-layout--with-details');
      layout.append(sidebar);
    }
    content.append(layout);
    return content;
  }, signal, 'Загружаем профиль…');
}

function renderProfileEditor(signal) {
  const target = show('profile-edit');
  if (!user) {
    status(target, 'Войдите, чтобы настроить свой профиль.');
    target.append(link('Войти', '#login?next=profile-edit'));
    return;
  }
  const form = $('form', screen);
  const name = form.elements.display_name;
  const file = $('#profile-photo', form);
  const preview = $('.profile-photo__preview', form);
  const remove = $('.profile-photo__remove', form);
  const photoError = $('.profile-photo__error', form);
  const save = $('button[type=submit]', form);
  const initialsAvatars = form.querySelectorAll('.profile-choices .profile-avatar');
  let avatarPhoto = null;
  let photoSelection = 0;
  const refreshPreview = () => {
    const displayName = name.value || user.username;
    const initials = profileInitials(displayName);
    for (const avatar of initialsAvatars) avatar.textContent = initials;
    preview.dataset.avatar = form.elements.avatar.value;
    showProfileAvatar(preview, displayName, avatarPhoto);
    remove.hidden = !avatarPhoto;
  };
  name.addEventListener('input', refreshPreview);
  $('.profile-choices', form).addEventListener('change', refreshPreview);
  file.addEventListener('change', async () => {
    const selected = file.files[0];
    if (!selected) return;
    const selection = ++photoSelection;
    photoError.hidden = true;
    save.disabled = true;
    try {
      const photo = await resizeProfilePhoto(selected);
      if (selection !== photoSelection || signal.aborted) return;
      avatarPhoto = photo;
      refreshPreview();
    } catch (error) {
      if (selection !== photoSelection || signal.aborted) return;
      photoError.textContent = error.message;
      photoError.hidden = false;
    } finally {
      if (selection === photoSelection) {
        file.value = '';
        save.disabled = false;
      }
    }
  });
  remove.addEventListener('click', () => {
    photoSelection++;
    avatarPhoto = null;
    file.value = '';
    save.disabled = form.getAttribute('aria-busy') === 'true';
    photoError.hidden = true;
    refreshPreview();
    file.focus();
  });
  load(target, async () => {
    const profile = await request(`/api/profiles/${user.id}`, { signal });
    if (signal.aborted) return document.createDocumentFragment();
    name.value = profile.display_name.slice(0, name.maxLength);
    form.elements.bio.value = profile.bio;
    form.elements.avatar.value = String(profile.avatar);
    avatarPhoto = profile.avatar_image || null;
    refreshPreview();
    form.hidden = false;
    return document.createDocumentFragment();
  }, signal, 'Загружаем настройки…');
  onSubmit(form, 'Сохраняем…', async body => {
    body.display_name = body.display_name.trim();
    body.bio = body.bio.trim();
    body.avatar = Number(body.avatar);
    body.avatar_image = avatarPhoto;
    if (!body.display_name) throw new Error('Введи отображаемое имя.');
    await request('/api/users/me/profile', { method: 'PUT', body, signal });
    if (!signal.aborted) go('#profile', 'Профиль сохранён.');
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
  change.href = `${register ? '#login' : '#register'}${next !== '#list' ? `?next=${encodeURIComponent(next.slice(1))}` : ''}`;
  form.elements.password.autocomplete = register ? 'new-password' : 'current-password';
  onSubmit(form, register ? 'Регистрируем…' : 'Входим…', async body => {
    if (register) await request('/api/auth/register', { method: 'POST', body, signal });
    const login = await request('/api/auth/login', { method: 'POST', body, signal });
    if (signal.aborted) return;
    storeToken(login.access_token);
    try { user = await request('/api/users/me', { signal }); }
    catch (error) { storeToken(''); throw error; }
    if (!signal.aborted) go(next, 'Вход выполнен.');
  }, signal);
}

function updateNav(route = location.hash.slice(1).split(/[/?]/)[0] || 'list') {
  demoNotice.hidden = !demo || !user;
  newArticleLink.hidden = ['saved', 'profile', 'profile-edit'].includes(route) || (!user && (route === 'following' || !demo));
  $('#login-link').hidden = Boolean(user);
  $('#logout').hidden = !user;
  $('#profile-link').hidden = !user;
  notificationLink.hidden = !user;
  if (!user) showUnread(0);
  const viewedAuthor = location.hash.split('?')[0].split('/')[1];
  for (const [id, active] of [
    ['list-link', ['list', 'article', 'following']],
    ['saved-link', ['saved']],
    ['profile-link', !viewedAuthor || Number(viewedAuthor) === user?.id ? ['profile', 'profile-edit'] : []],
    ['notifications-link', ['notifications']],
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
  const next = /^(list|following|saved|article\/\d+|new|edit\/\d+|profile(?:\/\d+)?|profile-edit|notifications)$/.test(requestedNext)
    ? `#${requestedNext}` : '#list';
  bookmarks = readBookmarks();
  updateNav(route);
  if (route !== 'notifications') refreshUnread(signal);
  announce(flash);
  flash = '';
  if (route === 'article' && /^\d+$/.test(id)) renderArticle(id, signal);
  else if (route === 'edit' && /^\d+$/.test(id)) renderEditor(id, signal);
  else if (route === 'new') renderEditor(null, signal);
  else if (route === 'profile' && (!id || /^\d+$/.test(id))) renderProfile(id, params, signal);
  else if (route === 'profile-edit') renderProfileEditor(signal);
  else if (route === 'notifications') renderNotifications(params, signal);
  else if (route === 'login' || route === 'register') renderLogin(route === 'register', signal, next);
  else if (route === 'api') {
    show('api');
    $('.swagger', screen).hidden = demo;
  }
  else renderList(params, signal, ['saved', 'following'].includes(route) ? route : 'list');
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
  else storeToken('');
  user = null;
  go('#list', 'Вы вышли из аккаунта.');
});
window.addEventListener('hashchange', () => render());
window.addEventListener('scroll', updateReadingProgress, { passive: true });
window.addEventListener('resize', updateReadingProgress);
window.addEventListener('focus', () => refreshUnread(navigation?.signal));
setInterval(() => {
  if (!document.hidden) refreshUnread(navigation?.signal);
}, 30_000);
const readingObserver = new ResizeObserver(updateReadingProgress);
readingObserver.observe(screen);
if (!demo) {
  try {
    token = sessionStorage.getItem(sessionKey) || '';
    if (token) user = await request('/api/users/me');
  } catch { storeToken(''); }
}
render(false);
