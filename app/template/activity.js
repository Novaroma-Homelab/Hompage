// Activity page: menu toggle + latest commits for every repo listed in site-data.json.
(function (root) {
  var PER_REPO = 3;
  var MAX_ITEMS = 24;

  function commitItem(repo, message, date) {
    var item = document.createElement('div');
    item.className = 'commit-item';
    var name = document.createElement('p');
    name.className = 'commit-repo';
    name.textContent = date ? repo.split('/')[1] + ' • ' + date : repo.split('/')[1];
    var text = document.createElement('p');
    text.className = 'commit-msg';
    text.textContent = message;
    item.appendChild(name);
    item.appendChild(text);
    return item;
  }

  function formatDate(iso) {
    var d = new Date(iso);
    return isNaN(d) ? '' : d.toISOString().slice(0, 10);
  }

  async function fetchRepo(repo) {
    var res = await fetch('/github/repos/' + repo + '/commits?per_page=' + PER_REPO);
    if (!res.ok) throw new Error('commit request failed');
    var commits = await res.json();
    return commits.map(function (c) {
      var when = (c.commit.committer || c.commit.author || {}).date || '';
      return { repo: repo, message: c.commit.message.split('\n')[0], when: when };
    });
  }

  function render(list, commits, failed, only) {
    list.innerHTML = '';
    if (only) {
      commits = commits.filter(function (c) { return c.repo === only; });
      failed = failed.filter(function (r) { return r === only; });
    }
    failed.forEach(function (repo) { list.appendChild(commitItem(repo, 'Could not load commits.')); });
    if (!commits.length && !failed.length) {
      var empty = document.createElement('p');
      empty.className = 'loading-msg';
      empty.textContent = 'No commits to show.';
      list.appendChild(empty);
    }
    commits.sort(function (a, b) { return b.when < a.when ? -1 : b.when > a.when ? 1 : 0; });
    commits.slice(0, MAX_ITEMS).forEach(function (c) {
      list.appendChild(commitItem(c.repo, c.message, formatDate(c.when)));
    });
  }

  // Static hosting: commits.json is rebuilt hourly by the Pages workflow.
  async function loadSnapshot() {
    var res = await fetch('/commits.json');
    if (!res.ok) throw new Error('no snapshot');
    var snap = await res.json();
    return { commits: snap.commits, failed: snap.failed || [] };
  }

  // nginx deployment: live commits through the cached GitHub proxy.
  async function loadLive() {
    var res = await fetch('/site-data.json');
    if (!res.ok) throw new Error('site data request failed');
    var repos = (await res.json()).repos.map(function (r) { return r.owner + '/' + r.name; });
    var results = await Promise.all(repos.map(function (repo) {
      return fetchRepo(repo).catch(function () { return { failed: repo }; });
    }));
    var commits = [], failed = [];
    results.forEach(function (r) {
      if (r.failed) failed.push(r.failed);
      else commits = commits.concat(r);
    });
    return { commits: commits, failed: failed };
  }

  async function loadCommits() {
    var list = document.getElementById('commit-list');
    var data;
    try {
      data = await loadSnapshot();
    } catch (e) {
      try {
        data = await loadLive();
      } catch (err) {
        list.innerHTML = '';
        list.appendChild(commitItem('github', 'Could not load commits.'));
        return;
      }
    }
    render(list, data.commits, data.failed);
    bindTabs(list, data);
  }

  // Repo tabs are real buttons: aria-pressed marks the current filter.
  function bindTabs(list, data) {
    var tabs = document.querySelectorAll('.repo-tab');
    Array.prototype.forEach.call(tabs, function (tab) {
      tab.addEventListener('click', function () {
        Array.prototype.forEach.call(tabs, function (t) {
          var on = t === tab;
          t.setAttribute('aria-pressed', on ? 'true' : 'false');
          t.classList.toggle('active-tab', on);
        });
        render(list, data.commits, data.failed, tab.getAttribute('data-repo'));
      });
    });
  }

  function init() {
    var btn = document.getElementById('menu-btn');
    btn.addEventListener('click', function () {
      var open = document.getElementById('nav-links').classList.toggle('open');
      btn.classList.toggle('open', open);
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    loadCommits();
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { loadCommits: loadCommits, commitItem: commitItem };
  else init();
})(this);
