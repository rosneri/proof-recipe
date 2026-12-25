import { reelStyle } from "../reel-view.js";

/** Each colour means one thing: green held, red didn't. Everything else is ink on paper. */
export const style: string = `
:root{color-scheme:dark light;--bg:#16191c;--panel:#1f2327;--row:#2a3036;--ink:#eef1f3;--mute:#a9b3bb;--line:#434b53;--edge:#6b757e;--now:#eef1f3;--on-now:#16191c;--ok:#4cd38a;--bad:#ff8579;--stage:#0c0e10}
@media(prefers-color-scheme:light){:root{--bg:#fff;--panel:#f4f6f7;--row:#e6eaed;--ink:#181c1f;--mute:#56616a;--line:#cfd6db;--edge:#7d8891;--now:#181c1f;--on-now:#fff;--ok:#0b7a43;--bad:#c02a1d;--stage:#e6eaed}}
*{box-sizing:border-box;min-width:0}
[hidden]{display:none!important}
html{scroll-padding-top:60px;overflow-anchor:none}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,sans-serif}
h1,h2,h3{font-size:22px;line-height:1.25;margin:0;overflow-wrap:anywhere;text-wrap:balance}h3{font-size:18px}h4{font-size:13px;font-weight:500;color:var(--mute);margin:0}
p{margin:0;overflow-wrap:anywhere}
button,select{min-height:34px;padding:0 12px;border-radius:7px;border:1px solid var(--line);background:none;color:inherit;font:inherit;font-size:13px;cursor:pointer}
select{background:var(--bg)}
button:hover:not(:disabled){background:var(--row)}button:disabled{opacity:.45;cursor:default}
:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
h2:focus,h3:focus{outline:none}
.mute{color:var(--mute);font-size:13px}
.good{color:var(--ok)}.bad{color:var(--bad)}.none{color:var(--mute)}
.sign{flex:none;font-weight:700}
.offscreen{position:fixed;left:-9999px}
details>summary{cursor:pointer}
ul{margin:0;padding:0;list-style:none}
pre{margin:0;padding:10px 12px;border-radius:8px;background:var(--panel);font:13px/1.5 ui-monospace,monospace;white-space:pre-wrap;overflow-wrap:anywhere;max-height:40vh;overflow:auto}

#topbar{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:8px;padding:7px max(2vw,14px);background:var(--panel);border-bottom:1px solid var(--line)}
#topbar .all{display:flex;gap:8px;align-items:center;font-size:15px;overflow:hidden;white-space:nowrap}#topbar .all b{overflow:hidden;text-overflow:ellipsis}
#topbar .brief{display:none}.gap{flex:1}.place{font-size:13px;color:var(--mute);white-space:nowrap}
#topbar button{flex:none;white-space:nowrap}#topbar .all{flex:0 1 auto}
.icon{min-width:36px;padding:0 8px}
header{padding:18px max(2vw,14px) 6px}
header .mute{margin-top:4px}
p.subject{margin:4px 0 0}.where{overflow-wrap:anywhere}.subject b{color:var(--ink)}.subject a{color:inherit}body:not(.focus) .where .subject{display:none}
.filenote{padding:0 max(2vw,14px)}.filenote p{padding-top:8px}
.unsafe{font-weight:600}
footer{padding:12px max(2vw,14px) 28px}
.carries{font-size:13px;color:var(--mute)}.carries ul{margin:6px 0 0;padding-inline-start:20px;list-style:disc}.carries .bad{color:var(--bad)}.carries .warn{color:var(--ink)}
#flows{padding:10px max(2vw,14px)}
.shell{padding-bottom:36px}.shell:not(:has(.proof,.claim)){min-height:80vh}
body.focus header{position:absolute;width:1px;height:1px;padding:0;overflow:hidden;clip-path:inset(50%)}body.focus header>:not(h1),body.focus .shell:not(.current){display:none}
body.focus .shell{padding-bottom:12px}

.top,.claim-top{display:flex;flex-direction:column;gap:3px;margin-bottom:10px}
.came{font-weight:600}.came .reason,.came span{font-weight:400;color:var(--ink)}
.came .jump{min-height:0;padding:0 2px;border:0;border-bottom:1px solid currentColor;border-radius:0;font-size:inherit;font-weight:600;color:inherit}
.claim .proof .came{font-size:15px}
.tabs{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px}
.tab{border-radius:999px;font-weight:500;text-align:start}.tab.on,.whose .on{background:var(--now);color:var(--on-now);border-color:var(--now)}.tab.on .sign{color:inherit}.tab.on:hover,.whose .on:hover,.dtabs [aria-pressed=true]:hover{background:var(--now)!important}
.claim .proof:not(.earlier) h3{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}

.play-area{--ar:1.7778;--room:calc(100dvh - 320px);--wide:max(calc(var(--room)*var(--ar)),620px);display:grid;grid-template-columns:minmax(0,var(--wide)) minmax(330px,1fr);gap:16px;align-items:start}
.player{display:flex;flex-direction:column;gap:6px}
.screen{position:relative;width:100%;aspect-ratio:var(--ar);max-height:var(--room);border-radius:8px;overflow:hidden;background:var(--stage);box-shadow:0 0 0 1px var(--line)}
${reelStyle}
.reel{height:100%;aspect-ratio:auto;background:none;cursor:pointer}.reel>video{background:none}
.reel>.nofilm{color:var(--mute);background:var(--stage)}
.screen.html .reel,.screen.opening .reel{visibility:hidden}
.page{position:absolute;border:0;background:#fff;transform-origin:0 0}
.loading{position:absolute;inset:0;display:grid;place-items:center;color:var(--mute);pointer-events:none}
.lead{position:absolute;inset:0;display:flex;align-items:flex-end;padding:18px;isolation:isolate}
.lead .still{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;z-index:-1}
.sheet{display:flex;flex-direction:column;gap:14px;max-width:min(54%,560px);max-height:100%;padding:16px 20px 18px;border-radius:10px;background:#101315;color:#eef1f3;box-shadow:0 6px 30px rgba(0,0,0,.3)}
.words{display:flex;flex-direction:column;gap:6px;overflow-y:auto}
.words .about{font-size:15px;color:#d5dbe0}.words .what{color:#eef1f3}
.words .kicker{margin-top:6px;font-weight:600}
.words .detail{font-size:13px;color:#a9b3bb}
.words ul{display:flex;flex-direction:column;gap:3px}.words li{display:flex;gap:8px}.words .go{display:flex;gap:8px;min-height:0;padding:0;border:0;background:none!important;color:inherit;font:inherit;text-align:start}.words .go:hover{text-decoration:underline}
.lead .good{color:#4cd38a}.lead .bad{color:#ff8579}
.start{align-self:flex-start;flex:none;display:flex;align-items:center;gap:10px;min-height:48px;padding:0 20px;border:0;border-radius:999px;background:#fff;color:#16191c;font-size:18px;font-weight:600}.start:hover:not(:disabled){background:#dfe4e8}.start .length{font-weight:400}
.lead :focus-visible{outline-color:#fff}
.whose.later{visibility:hidden}
.whose{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:13px;color:var(--mute)}
.whose button{min-height:28px;padding:0 10px;border-radius:999px;color:var(--ink)}
.caption{display:flex;align-items:flex-start;gap:12px;min-height:74px;padding:4px 2px}
.lines{flex:1}
.at-step{font-size:13px;color:var(--mute);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-height:1.5em}
.said-now{font-weight:500;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
.pagebar{flex:none;display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:flex-end;font-size:13px;color:var(--mute);max-width:50%}.pagebar button{min-height:28px;padding:0 8px;color:var(--ink)}
.track{position:relative;height:34px;margin:0 9px}
.segments{position:absolute;left:0;right:0;bottom:6px;height:6px}
.segment{position:absolute;top:0;bottom:0;border-inline-end:2px solid var(--bg)}.segment i{position:absolute;inset:0 auto 0 0;background:var(--ink)}.segment::before{content:"";position:absolute;inset:0;background:var(--line)}
.scrub{position:absolute;left:-7px;right:-7px;bottom:0;width:calc(100% + 14px);height:18px;margin:0;-webkit-appearance:none;appearance:none;background:none;cursor:pointer}
.scrub::-webkit-slider-runnable-track{background:none}.scrub::-moz-range-track{background:none}
.scrub::-webkit-slider-thumb{-webkit-appearance:none;width:14px;height:14px;border-radius:50%;border:2px solid var(--bg);background:var(--ink)}
.scrub::-moz-range-thumb{width:10px;height:10px;border-radius:50%;border:2px solid var(--bg);background:var(--ink)}
.marks{position:absolute;inset:0 0 16px}
.mk{position:absolute;top:0;width:18px;height:18px;min-height:0;margin-left:-9px;padding:0;border:0;border-radius:50%;background:var(--ok);color:var(--bg);font:700 11px/18px system-ui,sans-serif;text-align:center}
.mk:hover:not(:disabled){background:var(--ok);filter:brightness(1.15)}
.mk.fail,.mk.fail:hover:not(:disabled){background:var(--bad);border-radius:4px;z-index:2}
.mk.overview,.mk.step,.mk.hint,.mk.snapshot,.mk.overview:hover:not(:disabled),.mk.step:hover:not(:disabled),.mk.hint:hover:not(:disabled),.mk.snapshot:hover:not(:disabled){background:none}
.mk.overview::before,.mk.step::before,.mk.hint::before,.mk.snapshot::before{content:"";position:absolute;left:50%;bottom:0;transform:translateX(-50%);width:3px;height:10px;background:var(--mute)}
.mk.overview::before{height:14px}.mk.snapshot::before{width:10px;height:10px;background:none;border:2px solid var(--mute);bottom:4px}.mk.hint::before{height:6px}
.mk.sev-minor:not(.fail){transform:scale(.75)}
.mk.picked{outline:2px solid var(--ink);outline-offset:2px;z-index:3}.mk.overview.picked{z-index:0}
.dense .mk.check{width:6px;margin-left:-3px;border-radius:3px;font-size:0}.dense .mk.sev-critical:not(.fail){width:8px;margin-left:-4px}
.tip{position:absolute;top:calc(100% + 4px);z-index:4;width:280px;max-width:100%;padding:10px;border-radius:8px;background:var(--bg);border:1px solid var(--edge);font-size:13px;pointer-events:none;transform:translateX(-50%)}
.tip .line{display:flex;flex-wrap:wrap;gap:0 6px}.tip .line p{flex-basis:100%}.tip .line+.line{margin-top:6px}
.tip .when{margin-inline-start:auto}.tip .kind,.tip .when{color:var(--mute)}
.tip img{display:block;width:100%;margin-top:6px;border-radius:4px}
.controls{position:relative;display:flex;align-items:center;gap:6px}
.controls .icon{height:38px;min-width:42px;font-size:16px}.controls .play{background:var(--now);color:var(--on-now);border-color:var(--now);min-width:54px}.controls .play:hover{background:var(--now);opacity:.88}
.controls .hop{font-size:22px;line-height:1}
.controls select{height:38px}
.time{margin-inline-start:6px;font-variant-numeric:tabular-nums;white-space:nowrap}
.settings{position:absolute;right:0;bottom:calc(100% + 6px);z-index:6;overscroll-behavior:contain;width:min(360px,100%);max-height:70vh;overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding:12px;border-radius:10px;background:var(--bg);border:1px solid var(--edge);box-shadow:0 8px 30px rgba(0,0,0,.35)}
.setting{display:flex;flex-direction:column;gap:4px;margin-top:4px}
.choices{display:flex;flex-wrap:wrap;gap:6px}
.settings>.switch{display:flex;justify-content:space-between;align-items:center;gap:10px;border:0;padding:0 4px;text-align:start;font-size:14px}
.settings>.switch::after{content:"off";content:"off" / "";color:var(--mute)}.settings>.switch[aria-checked=true]::after{content:"on";content:"on" / "";color:var(--ink);font-weight:600}
.choices .switch::before{content:"✓ ";content:"✓ " / "";visibility:hidden}.choices .switch[aria-checked=true]::before{visibility:visible}.choices .switch[aria-checked=true]{background:var(--row);border-color:var(--edge)}
.also{display:flex;flex-wrap:wrap;gap:10px}.also figure{margin:8px 0 0;width:min(280px,100%)}.also img{display:block;width:100%;border-radius:6px}.also figcaption{font-size:13px;color:var(--mute);margin-bottom:4px}

.side{display:flex;flex-direction:column;overflow:hidden;background:var(--panel);border-radius:10px}
.bar{display:flex;gap:8px;align-items:center;justify-content:space-between;padding:7px 12px;border-bottom:1px solid var(--line);color:var(--mute);font-size:13px}.bar button{flex:none;color:var(--ink)}
.list{flex:1;overflow-y:auto;padding:8px}
.step{margin-bottom:6px;border-radius:8px}
.head{display:flex;align-items:center;border-radius:8px;background:var(--row)}
.head button,.ev button{border:0;border-radius:6px;background:none}
.chev{padding:0;width:28px;flex:none}.closed .chev{transform:rotate(-90deg)}.closed .body{display:none}
.go{flex:1;display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 8px;padding:7px 4px;text-align:start;font-size:14px}
.go .what{flex:1 1 190px;overflow-wrap:anywhere}
.head .go{display:grid;grid-template-columns:minmax(0,1fr) auto;font-weight:500;padding-inline-start:0}.head .n{grid-column:1/3}
.head .n,.head .t{font-size:13px;font-weight:400;color:var(--mute);white-space:nowrap}
.unseen{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 12px;font-size:13px;border-bottom:1px solid var(--line)}.unseen button{min-height:28px}
.step.now>.head{background:var(--now);color:var(--on-now)}.step.now>.head .n,.step.now>.head .t{color:inherit}.step.now>.head button:hover{background:none;text-decoration:underline}
.step.fail>.head{box-shadow:inset 4px 0 0 var(--bad)}
.copy{flex:none;width:30px;padding:0;opacity:0}.head:hover .copy,.ev:hover .copy,.copy:focus-visible{opacity:1}
.body{padding:2px 0 2px 14px}
.ev{display:flex;align-items:flex-start;color:var(--mute)}.ev.on{color:var(--ink)}.ev .go{padding:4px;gap:0 8px}
.ev .why,.ev .tested{flex-basis:100%;padding-inline-start:22px}.ev .why{color:var(--ink)}.tested{font-size:13px;color:var(--mute);overflow-wrap:anywhere}
.pg,.sevtag{margin-inline-end:4px;font-size:12px;border:1px solid var(--line);border-radius:4px;padding:0 5px;color:var(--mute)}.sevtag.critical{color:var(--ink);border-color:var(--edge);font-weight:600}
.r{border-radius:6px;font:13px/1.4 ui-monospace,monospace}.r summary{display:grid;grid-template-columns:14px minmax(0,1fr) auto;gap:8px;align-items:center;padding:4px 6px;list-style:none;overflow-wrap:anywhere}.r summary::-webkit-details-marker{display:none}.r summary:hover{background:var(--row)}
.r.bad .name{color:var(--bad)}
.d{width:8px;height:8px;margin-inline-start:3px;border-radius:50%;background:var(--mute)}.d.write,.d.destructive{background:var(--ink)}.d.system{background:none;border:2px solid var(--ink)}.d.test{background:none;border:2px dashed var(--mute);border-radius:2px}
.ms{color:var(--mute)}
.more-row{padding:0 6px 6px 28px;font-family:system-ui,sans-serif;color:var(--mute)}.more-row span{display:inline-block;margin-inline-end:12px}
.kid{margin-inline-start:16px;border-inline-start:2px dashed var(--line)}
.fold>summary{font-size:13px;color:var(--mute);padding:4px 6px}.apart{margin-top:4px;border-top:1px dashed var(--line)}
.fork{margin:10px 0;padding:8px 10px;border:1px dashed var(--edge);border-radius:8px}.fork p{font-size:13px;font-weight:600;margin-bottom:6px}

.more{display:flex;flex-direction:column;gap:10px;margin-top:14px}
.more>details>summary{padding:3px 0;font-size:14px;color:var(--mute);width:fit-content}.more>details[open]>summary{margin-bottom:6px}
.more>details>ul{padding-inline-start:20px;list-style:disc;font-size:14px}
.again{display:flex;gap:8px;align-items:flex-start}.again pre{flex:0 1 auto}
.tries{display:flex;gap:8px;flex-wrap:wrap}
.earlier{margin-top:12px;padding-top:12px;border-top:1px dashed var(--line)}
.diagrams{background:var(--panel);border-radius:10px;overflow:hidden}
.dtabs{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 12px;border-bottom:1px solid var(--line)}.dtabs span{margin-inline-start:auto}
.dtabs button[aria-pressed=true]{background:var(--now);color:var(--on-now)}
.view{overflow-x:auto;padding:12px}.view svg{display:block;max-width:none}
.seek{cursor:pointer}.seek:hover text{text-decoration:underline}

.changed-said{font-weight:600;margin:0 0 8px}.said.changed{border-color:var(--now);border-style:dashed}.said b{margin-inline-start:auto;padding:0 6px;border-radius:999px;background:var(--now);color:var(--on-now);font-size:12px;white-space:nowrap}
.compare{overflow-x:auto;display:flex;flex-direction:column;gap:10px}
.compare .row{display:grid;grid-template-columns:repeat(var(--columns),minmax(230px,1fr));gap:10px;align-items:start}
.compare .steps{grid-template-rows:auto auto auto;row-gap:0}.compare .steps .cell{display:grid;grid-row:span 3;grid-template-rows:subgrid;gap:0;row-gap:5px}.st{align-self:stretch}
.compare .names{position:sticky;top:0}
.compare .view-at img{display:block;max-width:100%;max-height:min(46vh,380px);width:auto}
.cell{display:flex;flex-direction:column;gap:5px;align-items:stretch;font-size:14px}
.cell .open{font-size:15px;font-weight:600;text-align:start;padding:6px 10px}
.cell img{display:block;width:100%;border-radius:6px;border:1px solid var(--line);cursor:pointer}
.cell button{height:auto;text-align:start;font-size:14px}
.st{border:0;background:var(--panel);padding:7px 10px}.st.diff{box-shadow:inset 0 0 0 1.5px var(--ink);font-weight:500}
.said{display:flex;gap:8px;border:0;min-height:0;padding:3px 10px}
.same>summary{color:var(--mute);font-size:14px;padding:4px 0}.same .row{margin-top:8px}

dialog{border:1px solid var(--edge);border-radius:12px;background:var(--bg);color:var(--ink);padding:16px 18px;max-width:min(680px,94vw);width:100%;max-height:86vh;overflow-y:auto}
dialog::backdrop{background:rgba(0,0,0,.5)}
.drawer{margin:0;max-width:min(560px,94vw);height:100dvh;max-height:none;border-radius:0 12px 12px 0;border-width:0 1px 0 0}
.dialog-top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:10px}
dl{display:grid;grid-template-columns:auto 1fr;gap:8px 18px;margin:0}dt{font:600 14px ui-monospace,monospace}dd{margin:0}
.proofs h3{font-size:13px;font-weight:500;color:var(--mute);margin:12px 0 4px}
.proofs li ul{margin-inline-start:24px}
.proofs .to{display:grid;grid-template-columns:18px minmax(0,1fr) auto;gap:0 8px;width:100%;height:auto;padding:8px 10px;border:0;text-align:start;font-size:15px}
.proofs .name{overflow-wrap:anywhere}
.proofs .sub{padding-block:5px;font-size:14px}
.proofs .why{grid-column:2/4;color:var(--mute);font-size:13px}
.proofs [aria-current]{background:var(--row)}
#verdicts{max-width:900px;margin-top:6px}

body.present #topbar,body.present .side,body.present .top,body.present .claim-top,body.present .tabs,body.present .more:not(:has(.presented)),body.present .filenote,body.present footer,body.present .also{display:none}
body.present{overflow:hidden}body.present #flows{padding:0}body.present .play-area{display:block}
body.present .presented{position:fixed;inset:0;z-index:20;background:var(--bg);height:100dvh;padding:10px 16px 12px}
body.present .screen{flex:1;aspect-ratio:auto;max-height:none;border-radius:0;background:var(--bg)}
body.present .caption{font-size:19px;min-height:64px}body.present .at-step{font-size:15px;white-space:normal}
body.present .tip{top:auto;bottom:calc(100% + 4px)}

.plain{max-width:800px}.plain article{margin-bottom:28px}.plain img{display:block;max-width:100%;border-radius:8px;margin:10px 0}.plain ol{padding-inline-start:20px;margin:8px 0}.plain ol ul{margin:2px 0 6px}
.noscripts{margin:10px max(2vw,14px);padding:10px 14px;border:1px solid var(--edge);border-radius:8px;animation:later 0s 12s both}@keyframes later{from{visibility:hidden}to{visibility:visible}}
.ready .noscripts{display:none}
.toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:40;max-width:90vw;padding:8px 14px;border-radius:8px;background:var(--now);color:var(--on-now);font-size:14px;pointer-events:none}

@media(max-width:720px){
#topbar{gap:6px}#topbar .long,#topbar .spread,#topbar [title="All keys (?)"]{display:none}
#topbar button{min-height:44px}#topbar .all .brief{display:inline}#topbar .turn{width:44px;padding:0;font-size:22px}
.play-area{grid-template-columns:minmax(0,1fr)}
h1,h2{font-size:19px}
.lead{padding:12px;justify-content:center;align-items:center}.sheet{padding:0;background:none;border-radius:999px;max-width:none}
.words{padding:4px 2px}.words .go{min-height:30px}.words .about,.words .what{color:inherit}.words .detail{color:var(--mute)}.player+.words .good{color:var(--ok)}
.controls .icon,.controls select{height:44px}.controls .icon{min-width:44px}.controls{flex-wrap:wrap}.controls .hop{flex:1}.controls .time{order:-1;flex-basis:100%;margin:-4px 2px 0;font-size:13px}
.controls .gap{display:none}
.go,.proofs .to{min-height:44px;align-content:center}.copy{opacity:1;min-height:44px}
.list{overflow:visible}
.caption{flex-direction:column;gap:4px}.pagebar{max-width:none;justify-content:flex-start}
.tip{display:none}
.dtabs span{display:none}
}
@media(forced-colors:active){.mk{border:1px solid;forced-color-adjust:none;background:Canvas;color:CanvasText}.mk.fail{background:CanvasText;color:Canvas}.segment i{background:Highlight;forced-color-adjust:none}.segment::before{background:GrayText;forced-color-adjust:none}.step.now>.head,.tab.on{outline:2px solid Highlight}}
@media(prefers-reduced-motion:no-preference){.chev{transition:transform .15s}}
@media print{
#topbar,.controls,.track,.caption,.whose,.start,.copy,.chev,.toast,.bar button,.dtabs button{display:none!important}
.play-area{display:block}.side{height:auto!important;overflow:visible;margin-top:12px}.list{overflow:visible}.closed .body{display:block}
.tab.on,.step.now>.head{background:none!important;color:inherit!important;border-color:currentColor;font-weight:700}.lead,.lead[hidden]{position:static;padding:0;display:block!important}.page,.pointing{display:none}.panels>[role=tabpanel][hidden]{display:block!important;break-before:page}.claim .proof:not(.earlier) h3{position:static;width:auto;height:auto;clip-path:none}.sheet{max-width:none;background:none;color:inherit;box-shadow:none;padding:12px 0}.lead .still{position:static;height:auto}.screen{aspect-ratio:auto;max-height:none;overflow:visible}.reel{display:none}
.words .about,.words .what{color:inherit}.lead .good{color:var(--ok)}.lead .bad{color:var(--bad)}
}
`;
