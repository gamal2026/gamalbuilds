'use strict';
const status = document.getElementById('status');

document.getElementById('group').addEventListener('click', async () => {
  const tabs = await chrome.tabs.query({ currentWindow: true, pinned: false });
  const sites = new Map();
  for (const tab of tabs) {
    if (!/^https?:/.test(tab.url || '')) continue;
    const host = new URL(tab.url).hostname.replace(/^www\./, '');
    sites.set(host, [...(sites.get(host) || []), tab.id]);
  }
  let groups = 0;
  for (const [host, tabIds] of sites) {
    if (tabIds.length < 2) continue;
    const groupId = await chrome.tabs.group({ tabIds });
    await chrome.tabGroups.update(groupId, { title: host });
    groups++;
  }
  status.textContent = groups ? groups + ' group(s) created.' : 'No website has two or more tabs.';
});

document.getElementById('ungroup').addEventListener('click', async () => {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  const grouped = tabs.filter(tab => tab.groupId !== -1).map(tab => tab.id);
  if (grouped.length) await chrome.tabs.ungroup(grouped);
  status.textContent = grouped.length ? 'Tabs ungrouped.' : 'There are no groups.';
});
