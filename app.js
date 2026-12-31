'use strict';

const root = document.body.dataset.root || '';
const KIND = { work: 'Built project', demo: 'Live demo', design: 'Design sample' };

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const imageFor = project => root + 'assets/projects/' + (project.img || project.id + '.jpg');
const linkFor = project => project.app ? root + 'demos/apps/index.html?app=' + project.app : project.href ? root + project.href : '';

const dialog = document.querySelector('#detail');

function showDetails(project) {
  const body = el('div', { className: 'dialog-body' },
    el('span', { className: 'kicker', textContent: KIND[project.kind] }),
    el('h2', { id: 'detail-title', textContent: project.title }),
    el('p', { textContent: project.text }),
    el('p', { className: 'dialog-about', textContent: project.about || '' }),
    el('ul', {}, ...(project.points || []).map(point => el('li', { textContent: point }))),
    el('ul', { className: 'chips' }, ...project.tags.map(tag => el('li', { textContent: tag }))),
    el('div', { className: 'actions' },
      ...(linkFor(project) ? [el('a', { className: 'btn btn-ghost', href: linkFor(project), textContent: project.action || 'Open it' })] : []))
  );
  const close = el('button', { className: 'close', type: 'button', textContent: '×' });
  close.setAttribute('aria-label', 'Close');
  close.onclick = () => dialog.close();
  dialog.replaceChildren(close, el('img', { className: 'dialog-img', src: imageFor(project), alt: '' }), body);
  dialog.showModal();
  dialog.scrollTop = 0;
}

function card(project) {
  const link = linkFor(project);
  const picture = [
    el('img', { src: imageFor(project), alt: project.title, loading: 'lazy', width: 800, height: 500 }),
    el('span', { className: 'tag-kind', textContent: KIND[project.kind] })
  ];
  const shot = link
    ? el('a', { className: 'shot', href: link }, ...picture)
    : el('button', { className: 'shot', type: 'button', onclick: () => showDetails(project) }, ...picture);

  const actions = el('div', { className: 'card-actions' });
  if (link) {
    actions.append(el('a', { className: 'btn btn-primary btn-sm', href: link, textContent: (project.action || (project.kind === 'design' ? 'Open site' : 'Open demo')) + ' ↗' }));
  }
  actions.append(el('button', { className: 'btn btn-ghost btn-sm', type: 'button', textContent: link ? 'Details' : 'View details', onclick: () => showDetails(project) }));

  const node = el('article', { className: 'card' }, shot,
    el('div', { className: 'card-body' },
      el('h3', { textContent: project.title }),
      el('p', { textContent: project.text }),
      el('ul', { className: 'chips' }, ...project.tags.map(tag => el('li', { textContent: tag }))),
      actions));
  node.dataset.cats = project.cats.join(' ');
  node.dataset.search = [project.title, project.text, project.about || '', ...project.tags].join(' ').toLowerCase();
  return node;
}

const grid = document.querySelector('#projects');
if (grid) {
  const list = 'featured' in grid.dataset ? PROJECTS.filter(p => p.featured) : PROJECTS;
  grid.append(...list.map(card));
}

const filters = document.querySelector('#filters');
if (filters) {
  const search = document.querySelector('#search');
  let current = 'all';
  const update = () => {
    const term = search.value.trim().toLowerCase();
    let visible = 0;
    for (const node of grid.children) {
      node.hidden = !((current === 'all' || node.dataset.cats.split(' ').includes(current)) && node.dataset.search.includes(term));
      if (!node.hidden) visible++;
    }
    document.querySelector('#count').textContent = visible ? 'Showing ' + visible + ' of ' + grid.children.length : 'No projects match this search.';
  };
  filters.addEventListener('click', event => {
    const button = event.target.closest('[data-filter]');
    if (!button) return;
    current = button.dataset.filter;
    filters.querySelectorAll('[data-filter]').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
    update();
  });
  search.addEventListener('input', update);
  update();
}

document.querySelectorAll('[data-count]').forEach(node => { node.textContent = PROJECTS.length + '+'; });

// Rotating role under the name
const role = document.querySelector('[data-roles]');
if (role && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const roles = role.dataset.roles.split('|');
  let index = 0, length = roles[0].length, step = -1;
  const tick = () => {
    length += step;
    role.textContent = roles[index].slice(0, length);
    let wait = step > 0 ? 70 : 35;
    if (step > 0 && length === roles[index].length) { step = -1; wait = 1800; }
    else if (step < 0 && length === 0) { step = 1; index = (index + 1) % roles.length; wait = 300; }
    setTimeout(tick, wait);
  };
  setTimeout(tick, 1800);
}

// Duplicate marquee items so the loop has no gap
document.querySelectorAll('.marquee ul').forEach(list => {
  [...list.children].forEach(item => {
    const copy = item.cloneNode(true);
    copy.setAttribute('aria-hidden', 'true');
    list.append(copy);
  });
});
