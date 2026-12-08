// 動かすチームの一覧。content script（src/teams.ts）と同じキー・初期値を使う
const KEY = 'teams';
const DEFAULT_TEAMS = ['linklive'];
const list = document.getElementById('list');
const input = document.getElementById('add');
const msg = document.getElementById('msg');
let teams = [];

function draw() {
  list.textContent = '';
  for (const t of teams) {
    const li = document.createElement('li');
    const code = document.createElement('code');
    code.textContent = t;
    const del = document.createElement('button');
    del.textContent = '削除';
    del.addEventListener('click', () => save(teams.filter((x) => x !== t)));
    li.append(code, del);
    list.append(li);
  }
  if (teams.length === 0) {
    const li = document.createElement('li');
    li.textContent = '（チームがありません。どのチームでも動きません）';
    list.append(li);
  }
}

function save(next) {
  teams = next;
  chrome.storage.sync.set({ [KEY]: teams }).then(draw);
}

function add() {
  const v = input.value.trim();
  msg.textContent = '';
  if (!v) return;
  if (!/^[A-Za-z0-9_-]+$/.test(v)) return (msg.textContent = 'チーム ID は、英数字・ハイフン・アンダースコアで入れてください。');
  if (teams.includes(v)) return (msg.textContent = 'すでに入っています。');
  input.value = '';
  save([...teams, v]);
}

document.getElementById('addBtn').addEventListener('click', add);
input.addEventListener('keydown', (e) => e.key === 'Enter' && add());
chrome.storage.sync.get(KEY).then((r) => {
  teams = Array.isArray(r[KEY]) ? r[KEY] : DEFAULT_TEAMS;
  draw();
});
