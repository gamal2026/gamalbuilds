'use strict';

const save = document.querySelector('#save');
const list = document.querySelector('#links');
const status = document.querySelector('#status');

function isWebUrl(value) {
  return typeof value === 'string' && /^https?:\/\//i.test(value);
}

function render(pages) {
  list.replaceChildren();
  for (const page of pages) {
    if (!isWebUrl(page.url)) continue;
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = page.url;
    link.textContent = page.title;
    link.target = '_blank';
    link.rel = 'noopener';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', 'Remove ' + page.title);
    remove.addEventListener('click', async () => {
      remove.disabled = true;
      try {
        const current = (await chrome.storage.local.get('pages')).pages ?? [];
        const next = current.filter(entry => entry.url !== page.url);
        await chrome.storage.local.set({ pages: next });
        render(next);
        status.textContent = 'Page removed.';
      } catch {
        status.textContent = 'Could not remove the page.';
        remove.disabled = false;
      }
    });
    item.append(link, remove);
    list.append(item);
  }
}

async function init() {
  save.disabled = true;
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const { pages = [] } = await chrome.storage.local.get('pages');
    render(pages);
    if (!isWebUrl(tab?.url)) {
      status.textContent = 'Open a regular web page to save it.';
      return;
    }
    const url = tab.url;
    const title = tab.title || url;
    save.disabled = false;
    save.addEventListener('click', async () => {
      save.disabled = true;
      try {
        const current = (await chrome.storage.local.get('pages')).pages ?? [];
        const next = [{ url, title }, ...current.filter(page => page.url !== url)].slice(0, 100);
        await chrome.storage.local.set({ pages: next });
        render(next);
        status.textContent = 'Page saved.';
      } catch {
        status.textContent = 'Could not save the page.';
      } finally {
        save.disabled = false;
      }
    });
  } catch {
    status.textContent = 'Could not open the reading list.';
  }
}

init();
