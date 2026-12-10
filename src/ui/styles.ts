// Shadow DOM の中だけに効く。色・角丸・影は stock-web に合わせ、
// 列の見出し・カード・ステータスの丸い札は Backlog のボードに寄せている。
export const CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
.root {
  position: fixed; inset: 50px 0 0 0;
  /* Stock のメッセージ一覧（z-index 6）とチャット画面（101）より下、一覧の中の部品（2 以下）より上 */
  z-index: 5;
  display: flex; flex-direction: column;
  background: #fff; color: #333;
  font: 13px/1.5 'Helvetica Neue', Arial, 'Hiragino Kaku Gothic ProN', 'Hiragino Sans', Meiryo, sans-serif;
}
button, input, select, textarea { font: inherit; color: inherit; }
button { cursor: pointer; }

.bar { display: flex; align-items: center; gap: 8px; padding: 8px 16px; border-bottom: 1px solid #ddd; background: #efefef; flex-wrap: wrap; }
.bar h1 { font-size: 16px; font-weight: 600; color: #555; margin: 0 12px 0 0; }
.tabs { display: flex; border: 1px solid #ddd; border-radius: 4px; overflow: hidden; }
.tabs button { border: 0; background: #fff; padding: 4px 14px; color: #777; }
.tabs button + button { border-left: 1px solid #ddd; }
.tabs button.on { background: #3b394d; color: #fff; }
.grow { flex: 1; }

.btn { background: #f8f8f8; border: 1px solid #ddd; border-radius: 4px; padding: 0 12px; line-height: 28px; color: #444; white-space: nowrap; }
.btn:hover { background: #eee; }
.btn.blue { background: #387ef5; border-color: #387ef5; color: #fff; }
.btn.blue:hover { background: #2f6fe0; }
.btn.red { background: #ef473a; border-color: #ef473a; color: #fff; }
.btn.link { background: none; border: 0; color: #337ab7; padding: 0 4px; }
.btn:disabled { opacity: .5; cursor: default; }
.x { border: 0; background: none; font-size: 20px; line-height: 1; color: #777; padding: 0 6px; }

.filters { display: flex; align-items: center; gap: 8px; padding: 8px 16px; border-bottom: 1px solid #ddd; flex-wrap: wrap; }
.filters input[type=search] { border: 1px solid #ccc; border-radius: 4px; padding: 0 8px; line-height: 26px; width: 180px; }
.filters.detail { background: #fafafa; padding-top: 6px; padding-bottom: 6px; }
.tabs.purpose button { padding: 3px 12px; white-space: nowrap; }
.filters .toggle { background: #fff; border: 1px solid #ccc; border-radius: 4px; padding: 0 10px; line-height: 26px; color: #555; white-space: nowrap; }
.filters .toggle.on { border-color: #e2493f; background: #fdecea; color: #c0392b; }
.filters .more { white-space: nowrap; }
.filters .more.active { font-weight: bold; }
.filters .clear { color: #777; }
.filters label.chk, .set label.chk { display: inline-flex; align-items: center; gap: 4px; color: #555; }
.sel { position: relative; }
.sel > button { background: #fff; border: 1px solid #ccc; border-radius: 4px; padding: 0 22px 0 8px; line-height: 26px; position: relative; max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sel > button::after { content: ''; position: absolute; right: 8px; top: 11px; border: 4px solid transparent; border-top-color: #777; }
.sel > button.active { border-color: #387ef5; color: #387ef5; }
.pop { position: absolute; top: 30px; left: 0; z-index: 10; min-width: 180px; max-height: 320px; overflow: auto; background: #fff; border: 1px solid #ccc; border-radius: 4px; box-shadow: 0 5px 10px rgba(0,0,0,.2); padding: 4px 0; }
.pop label, .pop .item { display: flex; align-items: center; gap: 6px; padding: 4px 12px; white-space: nowrap; cursor: pointer; }
.pop label:hover, .pop .item:hover { background: #f5f5f5; }
.pop .sep { border-top: 1px solid #ddd; margin: 4px 0; }
.pop.right { left: auto; right: 0; }
.fb { position: relative; }
.fb .pop { min-width: 260px; max-height: none; }
.fb .pop .note { padding: 4px 12px 6px; font-size: 11px; color: #888; white-space: normal; line-height: 1.5; }
.pop .item .del { margin-left: auto; color: #999; border: 0; background: none; }

.main { flex: 1; overflow: auto; min-height: 0; }
.msg { padding: 40px; text-align: center; color: #777; }
.info { margin: 8px 16px; padding: 6px 12px; border: 1px solid #b9d3f0; border-radius: 4px; color: #2b4a6f; background: #f2f7fd; display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.err { margin: 8px 16px; padding: 8px 12px; border: 1px solid #ef473a; border-radius: 4px; color: #c7254e; background: #fdf3f2; white-space: pre-wrap; }

/* ボード */
.board { display: flex; gap: 12px; padding: 12px 16px; height: 100%; align-items: stretch; min-width: min-content; }
.col { width: 280px; flex: none; display: flex; flex-direction: column; background: #f0f0f0; border-radius: 4px; }
.col.over { background: #e6edf8; }
.col.slotcol { width: 200px; align-self: flex-start; }
.col .slot { margin: 0 8px 8px; min-height: 84px; border: 2px dashed #bbb; border-radius: 4px; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; color: #888; font-size: 12px; padding: 8px; }
.col.slotcol.over .slot { border-color: #4a7bd0; color: #2b5ab0; background: #f5f9ff; }
.col > header { display: flex; align-items: center; gap: 8px; padding: 10px 12px; }
.pill { display: inline-block; border-radius: 12px; padding: 0 10px; line-height: 22px; color: #fff; font-size: 12px; font-weight: 600; white-space: nowrap; }
.col > header .n { color: #777; }
.col > header .h { margin-left: auto; color: #777; font-size: 12px; }
.cards { flex: 1; overflow-y: auto; padding: 0 8px 8px; display: flex; flex-direction: column; gap: 6px; min-height: 60px; }
.card { background: #fff; border: 1px solid #ddd; border-radius: 4px; padding: 8px 10px; box-shadow: 0 1px 2px rgba(0,0,0,.08); cursor: grab; }
.card:hover { border-color: #aaa; }
.card .jump { text-decoration: none; font-size: 12px; opacity: .7; }
.card .jump:hover { opacity: 1; }
.tabs.mini { display: flex; flex-direction: column; width: fit-content; margin-top: 4px; }
.tabs.mini button { padding: 2px 8px; font-size: 11px; white-space: nowrap; text-align: left; }
.tabs.mini button + button { border-left: 0; border-top: 1px solid #ddd; }
.mdbox { border: 1px solid #ddd; border-radius: 4px; padding: 6px 10px; min-height: 120px; max-height: 320px; overflow-y: auto; background: #fafafa; }
.mdbox.editable { background: #fff; border-color: #ccc; outline: none; cursor: text; white-space: pre-wrap; }
.mdbox.editable:focus { border-color: #387ef5; box-shadow: 0 0 0 2px rgba(56,126,245,.2); }
.mdbox.editable:empty::before { content: '見た目のまま書けます。「# 」で見出し、「- 」で箇条書き（欄の外を押すと整います）'; color: #aaa; }
.md > :first-child { margin-top: 0; } .md > :last-child { margin-bottom: 0; }
.md p, .md ul, .md ol, .md pre, .md blockquote { margin: 0 0 8px; }
.md h3, .md h4, .md h5, .md h6 { margin: 10px 0 6px; font-weight: bold; }
.md h3 { font-size: 16px; } .md h4 { font-size: 15px; } .md h5, .md h6 { font-size: 14px; }
.md ul, .md ol { padding-left: 22px; }
.md li.check { list-style: none; margin-left: -18px; }
.md li.check input { margin-right: 6px; }
.md code { background: #eee; border-radius: 3px; padding: 0 4px; font-family: ui-monospace, Menlo, monospace; font-size: 12px; }
.md pre { background: #f0f0f0; border-radius: 4px; padding: 8px; overflow-x: auto; }
.md pre code { background: none; padding: 0; }
.md blockquote { border-left: 3px solid #ccc; padding-left: 10px; color: #666; }
.md a { color: #337ab7; word-break: break-all; }
.md table { border-collapse: collapse; margin: 0 0 8px; }
.md th, .md td { border: 1px solid #ccc; padding: 3px 10px; text-align: left; }
.md th { background: #eee; }
.md hr { border: 0; border-top: 1px solid #ddd; margin: 10px 0; }
.pick { margin-top: 4px; }
.pickbar { display: flex; gap: 6px; }
.pickbar input { flex: 1; }
.picklist { border: 1px solid #ddd; border-radius: 4px; margin-top: 4px; max-height: 190px; overflow-y: auto; background: #fff; }
.pickrow { display: block; width: 100%; text-align: left; border: 0; border-bottom: 1px solid #eee; background: #fff; padding: 5px 8px; cursor: pointer; line-height: 1.4; }
.pickrow:hover { background: #eef4fb; }
.chosen { display: flex; gap: 8px; align-items: baseline; }
.chosen a, .child a { color: #337ab7; }
.child { display: flex; gap: 8px; align-items: baseline; padding: 2px 0; }
.card .req { display: inline-flex; align-items: center; gap: 2px; opacity: .75; }
.card .req .av { width: 16px; height: 16px; line-height: 16px; font-size: 9px; }
.card .req .arrow { font-size: 9px; color: #999; }
.card .fam { font-size: 11px; color: #888; margin-top: 2px; }
.dash { padding: 12px 16px 24px; overflow-y: auto; height: 100%; }
.dhead { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; margin-bottom: 12px; }
.dhead select { border: 1px solid #ccc; border-radius: 4px; padding: 4px 8px; background: #fff; }
.dsum { flex: 1; min-width: 260px; padding: 6px 12px; border-radius: 4px; font-weight: bold; background: #f2f2f2; border-left: 4px solid #999; }
.dsum.bad { border-left-color: #dc3c3d; background: #fdf1f1; }
.dsum.warn { border-left-color: #fbb315; background: #fff9ea; }
.dsum.good { border-left-color: #0aac23; background: #f0faf1; }
.tiles { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 10px; margin-bottom: 12px; }
.tile { background: #fff; border: 1px solid #ddd; border-top: 4px solid #ccc; border-radius: 4px; padding: 8px 12px; }
.tile .tl { color: #555; font-size: 12px; }
.tile .tv { font-size: 30px; font-weight: bold; line-height: 1.2; color: #222; }
.tile .tv small { font-size: 12px; font-weight: normal; color: #777; margin-left: 3px; }
.tile .ts { font-size: 11px; color: #777; }
.dgrid { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 10px; }
.panel { background: #fff; border: 1px solid #ddd; border-radius: 4px; padding: 10px 12px; min-width: 0; }
.panel h3 { margin: 0 0 8px; font-size: 14px; font-weight: bold; }
.panel h3 small { font-weight: normal; color: #888; font-size: 11px; margin-left: 6px; }
.alist { display: flex; flex-direction: column; }
.arow { display: flex; gap: 8px; align-items: baseline; text-align: left; border: 0; border-bottom: 1px solid #eee; background: #fff; padding: 5px 2px; cursor: pointer; }
.arow:hover { background: #eef4fb; }
.abadge { flex: none; width: 112px; font-size: 11px; border: 1px solid #ccc; border-radius: 10px; padding: 0 8px; text-align: center; white-space: nowrap; }
.attl { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hbars { display: flex; flex-direction: column; gap: 6px; }
.hbar { display: grid; grid-template-columns: 130px minmax(0, 1fr) auto; gap: 8px; align-items: center; }
.hbar .hl { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; }
.hbar .ht { height: 14px; background: #f3f3f3; border-radius: 0 4px 4px 0; }
.hbar .hf { display: block; height: 100%; border-radius: 0 4px 4px 0; min-width: 2px; }
.hbar .hv { font-weight: bold; white-space: nowrap; }
.hbar .hv small { font-weight: normal; color: #777; font-size: 11px; }
.legend { display: flex; gap: 14px; font-size: 11px; color: #555; margin-bottom: 4px; }
.legend i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 4px; }
.weeks { display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 6px; }
.week { text-align: center; }
.week .wb { height: 96px; display: flex; gap: 2px; align-items: flex-end; justify-content: center; border-bottom: 1px solid #ccc; }
.week .wb span { width: 12px; border-radius: 4px 4px 0 0; min-height: 0; }
.week:hover .wb { background: #f6f9fd; }
.week .wl { font-size: 11px; color: #555; }
.week .wn { font-size: 10px; color: #999; }
/* ドラッグ中: 元の場所のカードは畳み、落とす先にカード 1 枚分の空き（破線の枠）を作る。
   空きはカードの余白で作るので、要素は増えない。並びの間隔（gap: 6px）は負の余白で打ち消す */
.card { position: relative; transition: margin .12s ease; }
.card.drag { opacity: 0; height: 0; min-height: 0; padding: 0 !important; margin: 0 0 -6px; border: 0 !important; overflow: hidden; }
.card.ins-before { margin-top: calc(var(--gap) + 6px); }
.card.ins-after { margin-bottom: calc(var(--gap) + 6px); }
.card.ins-before::before, .card.ins-after::after, .cards.ins-empty::before {
  content: ''; box-sizing: border-box; height: var(--gap); border: 2px dashed #387ef5; border-radius: 4px; background: rgba(56,126,245,.06); pointer-events: none;
}
.card.ins-before::before, .card.ins-after::after { position: absolute; left: -1px; right: -1px; }
.card.ins-before::before { top: calc(-7px - var(--gap)); }
.card.ins-after::after { top: calc(100% + 7px); }
.cards.ins-empty::before { flex: none; }
.card .top { display: flex; align-items: center; gap: 6px; font-size: 11px; color: #999; }
.card .ttl { margin: 2px 0 6px; color: #333; word-break: break-word; }
.card .btm { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #777; flex-wrap: wrap; }
.card .due.late { color: #c7254e; font-weight: 600; }
.modal:has(.setwrap) { width: 980px; }
.setwrap { display: flex; gap: 16px; align-items: flex-start; }
.setnav { flex: none; width: 190px; display: flex; flex-direction: column; gap: 2px; position: sticky; top: 0; }
.setnav button { text-align: left; border: 0; background: none; padding: 6px 10px; border-radius: 4px; cursor: pointer; font: inherit; color: #555; display: flex; align-items: center; gap: 6px; }
.setnav button:hover { background: #f2f2f2; }
.setnav button.on { background: #e6f0fe; color: #1a5fd0; font-weight: 600; }
.setnav .cap { font-size: 11px; color: #999; padding: 10px 10px 2px; }
.setnav .dot { width: 10px; height: 10px; border-radius: 50%; flex: none; }
.setwrap .set { flex: 1; min-width: 0; }
.tag.proj { background: #fff; border: 1px solid; line-height: 16px; max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tag.dept { background: #eef1f4; color: #3d4a57; border: 1px solid #d3dae1; line-height: 16px; max-width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.owners { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; }
.owner { display: inline-flex; align-items: center; gap: 4px; background: #f3f4f6; border-radius: 12px; padding: 1px 4px 1px 2px; font-size: 12px; }
.owner .av { width: 18px; height: 18px; font-size: 10px; }
.owner button { border: 0; background: none; cursor: pointer; color: #888; padding: 0 2px; font-size: 13px; line-height: 1; }
.owner button:hover { color: #c7254e; }
.owners select { width: auto; min-width: 140px; }
.tag { border-radius: 3px; padding: 0 6px; line-height: 18px; font-size: 11px; color: #fff; }
.prio { font-weight: 700; }
.av { width: 20px; height: 20px; border-radius: 50%; background: #5d5a79 center/cover; color: #fff; font-size: 10px; line-height: 20px; text-align: center; flex: none; overflow: hidden; }
.star { color: #f3c768; }

/* カレンダー */
.calnav { display: flex; align-items: center; gap: 8px; padding: 8px 16px; }
.calnav b { font-size: 15px; min-width: 150px; }
.calwrap { display: flex; flex-direction: column; height: 100%; }
.calnav select { height: 28px; border: 1px solid #ccc; border-radius: 4px; background: #fff; }
.calscroll { flex: 1; min-height: 0; overflow-y: auto; position: relative; }
.cal { display: grid; grid-template-columns: repeat(7, minmax(120px, 1fr)); border-left: 1px solid #ddd; margin: 0 16px 16px; }
.cal .dow { position: sticky; top: 0; z-index: 1; border-top: 1px solid #ddd; background: #efefef; text-align: center; color: #777; padding: 2px; border-right: 1px solid #ddd; border-bottom: 1px solid #ddd; font-size: 12px; }
.day { min-height: 110px; padding: 2px 4px 6px; border-right: 1px solid #ddd; border-bottom: 1px solid #ddd; display: flex; flex-direction: column; gap: 2px; }
.cal.week .day { min-height: 420px; }
.day.out { background: #fafafa; }
.day.out .dn { color: #bbb; }
.day.today .dn { background: #387ef5; color: #fff; border-radius: 10px; padding: 0 6px; }
.day.sat .dn { color: #337ab7; } .day.sun .dn { color: #c7254e; }
.day.over { background: #eaf2fe; }
.dn { align-self: flex-start; font-size: 12px; color: #555; }
.day .sum { margin-left: auto; font-size: 11px; color: #999; }
.day .hd { display: flex; align-items: center; }
.chip { display: flex; align-items: center; gap: 4px; border-left: 4px solid #999; background: #f5f5f5; border-radius: 3px; padding: 1px 6px; font-size: 12px; cursor: pointer; overflow: hidden; white-space: nowrap; }
.chip.fz { border: 1px dashed #999; border-left: 4px solid #999; background: #fff; }
.chip span.t { overflow: hidden; text-overflow: ellipsis; }
.chip.mid { opacity: .55; }
.chip.done span.t { text-decoration: line-through; color: #999; }
.chip:hover { background: #e8e8e8; }
.more { font-size: 11px; color: #337ab7; background: none; border: 0; text-align: left; padding: 0 4px; }

/* モーダル */
.veil { position: fixed; inset: 0; z-index: 1000; background: rgba(0,0,0,.4); display: flex; align-items: flex-start; justify-content: center; padding: 40px 16px; overflow: auto; }
.modal { width: 800px; max-width: 100%; max-height: calc(100vh - 80px); display: flex; flex-direction: column; background: #fff; border-radius: 4px; box-shadow: 0 2px 4px rgba(0,0,0,.2); }
.modal > header { display: flex; align-items: center; height: 42px; padding: 0 12px 0 25px; background: #efefef; border-radius: 4px 4px 0 0; color: #777; font-size: 16px; }
.modal > .body { padding: 15px 25px; overflow: auto; min-height: 0; }
.modal > header, .modal > footer { flex: none; }
.pop .save { display: flex; gap: 4px; padding: 4px 8px; }
.pop .save input { flex: 1; min-width: 140px; border: 1px solid #ccc; border-radius: 4px; padding: 0 6px; line-height: 26px; }
.modal > footer { display: flex; justify-content: flex-end; gap: 8px; padding: 12px 25px; border-top: 1px solid #ddd; }
.modal > footer .btn { min-width: 150px; line-height: 34px; }
.form { display: grid; grid-template-columns: 110px 1fr 110px 1fr; gap: 10px 12px; align-items: center; }
.form > label { color: #777; align-self: start; padding-top: 5px; }
.form .wide { grid-column: 2 / 5; }
.form .duebox { display: flex; gap: 6px; min-width: 0; }
.form .duebox select { width: auto; flex: none; max-width: 50%; }
.form .duebox input { flex: 1; min-width: 0; }
.form input[type=text], .form input[type=date], .form input[type=number], .form select, .form textarea, .set input[type=text] { width: 100%; border: 1px solid #ccc; border-radius: 4px; padding: 4px 8px; background: #fff; }
.form textarea { min-height: 120px; resize: vertical; }
.checks { display: flex; flex-wrap: wrap; gap: 4px 12px; max-height: 96px; overflow: auto; }
.hint { color: #999; font-size: 12px; }

/* 設定 */
.set h3 { font-size: 14px; margin: 16px 0 6px; color: #555; }
.set .row { display: flex; align-items: center; gap: 8px; margin-bottom: 6px; }
.set .row .deptname { width: 300px; padding: 4px 8px; border: 1px solid #ddd; border-radius: 4px; background: #fafafa; }
.set .row input[type=color] { width: 32px; height: 28px; padding: 0; border: 1px solid #ccc; border-radius: 4px; background: #fff; }
table.pv { border-collapse: collapse; width: 100%; font-size: 12px; }
table.pv th, table.pv td { border: 1px solid #ddd; padding: 3px 6px; text-align: left; }
table.pv th { background: #efefef; color: #777; white-space: nowrap; }
table.pv td:not(:nth-child(2)) { white-space: nowrap; }
/* ガント */
.gwrap { display: flex; flex-direction: column; height: 100%; }
.gwrap .calnav { flex-wrap: wrap; }
.ghl { font-size: 12px; padding: 2px 10px; border-radius: 12px; }
.ghl.late { background: #fdecea; color: #b3261e; }
.ghl.ok { background: #eaf5ec; color: #2e7d32; }
.gscroll { flex: 1; min-height: 0; overflow: auto; border-top: 1px solid #ddd; }
.ginner { position: relative; min-height: 100%; }
.ghead { position: sticky; top: 0; z-index: 4; display: flex; background: #efefef; border-bottom: 1px solid #ddd; }
.ghead .gl { background: #efefef; color: #777; font-size: 12px; align-items: flex-end; padding-bottom: 4px; z-index: 5; }
.gcells { display: flex; height: 22px; }
.gcells span { flex: none; box-sizing: border-box; border-left: 1px solid #ddd; padding: 2px 4px; font-size: 11px; color: #777; white-space: nowrap; overflow: hidden; }
.gcells span.now { background: #387ef5; color: #fff; }
.gl { position: sticky; left: 0; z-index: 3; flex: none; box-sizing: border-box; width: 280px; display: flex; align-items: center; gap: 6px; padding: 0 8px 0 12px; background: #fff; border-right: 1px solid #ddd; cursor: pointer; overflow: hidden; white-space: nowrap; }
.gl.child { padding-left: 30px; }
.gl.done .gtitle { color: #999; }
.gl .tw { width: 12px; color: #777; }
.gl .dot { width: 10px; height: 10px; border-radius: 50%; flex: none; }
.gtitle { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.gsub { flex: none; max-width: 90px; overflow: hidden; text-overflow: ellipsis; font-size: 11px; color: #999; }
.grow-g, .grow-t { display: flex; border-bottom: 1px solid #eee; position: relative; }
.grow-g { background: #f7f7f9; }
.grow-g .gl { background: #f7f7f9; width: auto; min-width: 280px; border-right: 0; overflow: visible; }
.grow-t:hover, .grow-t:hover .gl { background: #f5f9ff; }
.glatetxt { color: #b3261e; }
.gt { position: relative; flex: none; z-index: 1; display: flex; align-items: flex-start; }
.gweekend { position: absolute; bottom: 0; background: #f6f6f6; }
.gtoday { position: absolute; bottom: 0; width: 2px; background: #c62828; z-index: 2; pointer-events: none; }
.gdates { position: relative; }
.gnow { position: absolute; top: 4px; transform: translateX(-50%); background: #c62828; color: #fff; font-size: 10px; line-height: 14px; padding: 0 6px; border-radius: 7px; white-space: nowrap; z-index: 1; }
.gbar { position: absolute; top: 6px; height: 18px; cursor: grab; touch-action: none; user-select: none; }
.gbar.drag { cursor: grabbing; opacity: .75; z-index: 3; }
.gbar.ms { display: flex; align-items: center; justify-content: center; }
.gdia { width: 12px; height: 12px; transform: rotate(45deg); border-radius: 2px; }
.gsolid { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 4px; }
.gfuzzy { position: absolute; right: 0; top: 0; bottom: 0; box-sizing: border-box; border: 2px dashed; border-radius: 4px; background: #fff; font-size: 10px; line-height: 14px; text-align: center; overflow: hidden; white-space: nowrap; }
.gh { position: absolute; top: 0; bottom: 0; width: 7px; cursor: ew-resize; }
.gh.l { left: 0; } .gh.r { right: 0; }
.gbar:hover .gh { background: rgba(0,0,0,.18); }
.glate { position: absolute; top: 13px; height: 4px; background: #c62828; border-radius: 2px; }
.gtray { border-top: 1px solid #ddd; background: #fafafa; padding: 6px 16px 8px; max-height: 92px; overflow-y: auto; }
.gchips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 4px; }
.gchip { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; background: #fff; border: 1px solid #ccc; border-radius: 3px; padding: 1px 8px; font-size: 12px; cursor: grab; }
.goff { position: sticky; left: 288px; margin-top: 5px; flex: none; height: 20px; border: 0; background: none; color: #999; font-size: 11px; cursor: pointer; white-space: nowrap; }
.goff:hover { color: #387ef5; }
.calpick { height: 28px; border: 1px solid transparent; border-radius: 4px; background: transparent; font: inherit; font-size: 15px; font-weight: 700; padding: 0 4px; cursor: pointer; }
.calpick:hover, .calpick:focus { border-color: #ccc; background: #fff; }
.calpick.small { font-size: 12px; font-weight: 400; border-color: #ccc; background: #fff; }
.form .sep { grid-column: 1 / 5; border-top: 1px solid #eee; margin: 2px 0; }
.form input.title { font-size: 15px; padding: 6px 10px; }
.form input.date { max-width: 170px; }
.form .duebox input.date { flex: 1; min-width: 0; max-width: 160px; }
.form select.short { max-width: 170px; }
.form .hours { display: flex; gap: 20px; align-items: center; }
.form .hours label { display: inline-flex; align-items: center; gap: 6px; color: #555; }
.form .hours input { width: 84px; }
.form .chosen { min-height: 28px; align-items: center; flex-wrap: wrap; }
`;
